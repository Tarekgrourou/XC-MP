//! Player: queue + engine + library glue. Resolves track ids to files (with ReplayGain), feeds the decoder,
//! commits gapless boundaries to the queue, records plays, persists the session, and emits UI events.

use crate::audio::engine::{Engine, Event, Feed, PlayItem, Sink, State, Status};
use crate::audio::output::{self, DeviceInfo};
use crate::db;
use crate::library::{Library, Row};
use crate::queue::{Now, Queue, Repeat};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum ReplayGainMode {
    Off,
    #[default]
    Track,
    Album,
}

/// What the UI needs to show the playback bar.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerState {
    pub state: State,
    /// the play instance: changes with every track start, also when the same track starts again
    pub seq: u64,
    pub track: Option<Row>,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub output: Option<DeviceInfo>,
    pub output_lost: bool,
    pub shuffle: bool,
    pub repeat: Repeat,
    /// Signal path: Windows mixer rate the engine writes at (resampling when it differs from the file), and the
    /// ReplayGain applied to the playing track in dB (None = no gain).
    pub out_rate: Option<u32>,
    pub gain_db: Option<f32>,
    /// Play has something to start, also when no track is loaded (the queue ended)
    pub can_play: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueView {
    pub now: Option<Row>,
    pub up_next: Vec<Row>,
    pub context_name: Option<String>,
    pub context_upcoming: Vec<Row>,
    /// place of the first of them in the play order (`jump` takes this + the row number)
    pub context_start: usize,
    pub context_remaining: usize,
    /// length of everything still to come, Up next and the whole context (tracks of unknown length left out)
    pub remaining_ms: u64,
    pub history: Vec<Row>,
    pub shuffle: bool,
    pub repeat: Repeat,
}

/// UI events (the Tauri layer emits them).
pub enum UiEvent {
    State(PlayerState),
    /// Sleep timer "End of track / album / queue" stopped playback (1.2 CR-20). `resume_next`: the next track is
    /// still there (track / album): the player loads it paused.
    StopReached { resume_next: bool },
    QueueChanged,
    OutputLost(String),
    OutputRestored(String),
    /// S-07: shown once per format per session
    Unplayable { title: String, format: String },
    /// 1.3: a play was counted and stored (Home › Recently played, Most played refresh on it)
    PlayRecorded(i64),
}

struct Resolver {
    conn: Mutex<Connection>,
    rg: Mutex<ReplayGainMode>,
    /// Files opened from Windows (Open with) that are not in the library: temporary queue entries with negative
    /// ids, tags read once. They count no plays and take no rating or heart; they are gone after a restart.
    temp: Mutex<HashMap<i64, Row>>,
    /// tracks whose files are being deleted: not playable meanwhile
    blocked: Mutex<HashSet<i64>>,
    /// tracks whose files did not open: passed over until another track starts, or the user asks to play again
    failed: Mutex<HashSet<i64>>,
    #[cfg(test)]
    asked: std::sync::atomic::AtomicUsize,
}

static TEMP_ID: AtomicI64 = AtomicI64::new(-1);

struct TrackFile {
    path: PathBuf,
    duration_ms: u64,
    playable: bool,
}

impl Resolver {
    fn file(&self, id: i64) -> Option<TrackFile> {
        if id < 0 {
            let t = self.temp.lock().unwrap();
            let r = t.get(&id)?;
            return Some(TrackFile { path: PathBuf::from(&r.path), duration_ms: (r.duration_sec * 1000.0) as u64, playable: !r.unsupported });
        }
        #[cfg(test)]
        self.asked.fetch_add(1, Ordering::Relaxed);
        let c = self.conn.lock().unwrap();
        c.query_row(
            "SELECT t.path, COALESCE(t.duration_ms, 0), t.missing = 0 AND t.unsupported = 0 AND s.status NOT IN ('offline', 'not_found')
             FROM tracks t JOIN sources s ON s.id = t.source_id WHERE t.id = ?1",
            params![id],
            |r| Ok(TrackFile { path: PathBuf::from(r.get::<_, String>(0)?), duration_ms: r.get::<_, i64>(1)? as u64, playable: r.get(2)? }),
        )
        .optional()
        .ok()
        .flatten()
    }

    fn id_by_path(&self, path: &Path) -> Option<i64> {
        let c = self.conn.lock().unwrap();
        c.query_row("SELECT id FROM tracks WHERE path = ?1", params![path.to_string_lossy()], |r| r.get(0)).optional().ok().flatten()
    }

    fn playable(&self, id: i64) -> bool {
        self.allowed(id) && self.file(id).is_some_and(|f| f.playable)
    }

    fn allowed(&self, id: i64) -> bool {
        !self.blocked.lock().unwrap().contains(&id) && !self.failed.lock().unwrap().contains(&id)
    }

    /// `playable` for a search through a list. M10: the first few tracks are looked up one by one; a longer run that
    /// can't play (a drive that is gone) reads which ones can in one query.
    fn check(&self) -> impl Fn(i64) -> bool + '_ {
        const ONE_BY_ONE: u32 = 16;
        let misses = std::cell::Cell::new(0);
        let all = std::cell::OnceCell::<HashSet<i64>>::new();
        move |id| {
            if !self.allowed(id) {
                return false;
            }
            if id >= 0 && misses.get() >= ONE_BY_ONE {
                return all.get_or_init(|| self.all_playable().unwrap_or_default()).contains(&id);
            }
            let ok = self.file(id).is_some_and(|f| f.playable);
            misses.set(misses.get() + !ok as u32);
            ok
        }
    }

    fn all_playable(&self) -> rusqlite::Result<HashSet<i64>> {
        let c = self.conn.lock().unwrap();
        let mut st = c.prepare_cached(
            "SELECT t.id FROM tracks t JOIN sources s ON s.id = t.source_id
             WHERE t.missing = 0 AND t.unsupported = 0 AND s.status NOT IN ('offline', 'not_found')",
        )?;
        st.query_map([], |r| r.get(0))?.collect()
    }

    fn album_of(&self, id: Option<i64>) -> Option<i64> {
        let id = id?;
        let c = self.conn.lock().unwrap();
        c.query_row("SELECT album_id FROM tracks WHERE id = ?1", params![id], |r| r.get::<_, Option<i64>>(0)).ok().flatten()
    }

    /// `prev` / `next`: the tracks played just before and after this one (play order), for album ReplayGain.
    fn item(&self, seq: u64, track_id: i64, prev: Option<i64>, next: Option<i64>) -> Option<PlayItem> {
        if self.blocked.lock().unwrap().contains(&track_id) {
            return None;
        }
        let f = self.file(track_id)?;
        let mode = *self.rg.lock().unwrap();
        let album_context = mode == ReplayGainMode::Album && album_neighbours(self.album_of(Some(track_id)), self.album_of(prev), self.album_of(next));
        let gain = read_rg_tags(&f.path, mode).map_or(1.0, |t| choose_gain(mode, &t, album_context));
        Some(PlayItem { seq, track_id, path: f.path, gain, duration_ms: f.duration_ms })
    }
}

/// Album gain only makes sense while the album plays as an album: the track before or after it in play order
/// is from the same album. Otherwise (shuffle, a single track from an album, a mixed list) track gain is used.
pub fn album_neighbours(album: Option<i64>, prev_album: Option<i64>, next_album: Option<i64>) -> bool {
    album.is_some() && (prev_album == album || next_album == album)
}

#[derive(Debug, Default, Clone, Copy)]
pub struct RgTags {
    pub track_gain: Option<f32>,
    pub track_peak: Option<f32>,
    pub album_gain: Option<f32>,
    pub album_peak: Option<f32>,
}

/// Linear gain for a track. Album gain only with `album_context` (see `album_neighbours`); falls back to track
/// gain when the album values are missing. Capped so that peak × gain ≤ 1.0 (no clipping).
pub fn choose_gain(mode: ReplayGainMode, t: &RgTags, album_context: bool) -> f32 {
    let (g, p) = match mode {
        ReplayGainMode::Off => return 1.0,
        ReplayGainMode::Album if album_context => (t.album_gain.or(t.track_gain), t.album_peak.or(t.track_peak)),
        _ => (t.track_gain, t.track_peak),
    };
    let Some(g) = g else { return 1.0 };
    let lin = 10f32.powf(g / 20.0);
    match p.filter(|p| *p > 0.0) {
        Some(peak) => lin.min(1.0 / peak),
        None => lin,
    }
}

fn parse_db(s: &str) -> Option<f32> {
    s.trim().trim_end_matches("dB").trim_end_matches("db").trim().replace('\u{2212}', "-").parse().ok()
}

/// ReplayGain tags, read at play time (a few ms; no rescan needed).
fn read_rg_tags(path: &Path, mode: ReplayGainMode) -> Option<RgTags> {
    use lofty::file::TaggedFileExt;
    use lofty::tag::ItemKey;
    if mode == ReplayGainMode::Off {
        return None;
    }
    let opts = lofty::config::ParseOptions::new().read_cover_art(false).read_properties(false);
    let f = lofty::probe::Probe::open(path).ok()?.options(opts).guess_file_type().ok()?.read().ok()?;
    let tag = f.primary_tag().or_else(|| f.first_tag())?;
    let get = |k: ItemKey| tag.get_string(k).and_then(parse_db);
    Some(RgTags {
        track_gain: get(ItemKey::ReplayGainTrackGain),
        track_peak: get(ItemKey::ReplayGainTrackPeak),
        album_gain: get(ItemKey::ReplayGainAlbumGain),
        album_peak: get(ItemKey::ReplayGainAlbumPeak),
    })
}

/// Sleep timer "End of track / album / queue" (1.2 CR-20): where playback stops.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum StopAfter {
    #[default]
    None,
    Track,
    Album,
    Queue,
}

/// The session is saved this often while it changes.
#[cfg(not(test))]
const SAVE_EVERY: Duration = Duration::from_secs(3);
#[cfg(test)]
const SAVE_EVERY: Duration = Duration::from_millis(150);

/// A write that found the library busy is tried again after this.
const RETRY: Duration = Duration::from_millis(500);
/// Quitting waits at most this long for a busy library.
const FLUSH_MAX: Duration = Duration::from_secs(8);

enum Save {
    /// a counted play: (track, when)
    Play(i64, i64),
    /// write everything now, then answer
    Flush(Sender<()>),
    Quit,
}

struct Shared {
    /// to the saver thread, the player's only writer
    saver: Sender<Save>,
    /// set right after start
    engine: OnceLock<Engine>,
    queue: Mutex<Queue>,
    stop_after: Mutex<StopAfter>,
    /// the look-ahead was refused because of `stop_after`: the engine ends after the current track
    stop_fired: Mutex<bool>,
    resolver: Resolver,
    lib: Arc<Library>,
    db_path: PathBuf,
    last_status: Mutex<Option<Status>>,
    now_row: Mutex<Option<Row>>,
    shown_formats: Mutex<HashSet<String>>,
    /// the queue changed since it was last saved
    queue_dirty: AtomicBool,
    ui: Box<dyn Fn(UiEvent) + Send + Sync>,
}

/// Does playback stop after play instance `seq` (sleep timer end-of modes)?
fn stops_after(s: &Shared, q: &mut Queue, seq: u64) -> bool {
    let playable = s.resolver.check();
    match *s.stop_after.lock().unwrap() {
        StopAfter::None => false,
        StopAfter::Track => true,
        StopAfter::Album => {
            let (Some(cur), Some(next)) = (q.track_of(seq), q.peek_after(seq, &playable)) else { return true };
            let rows = s.rows(&[cur, next]);
            let album = |id: i64| rows.iter().find(|r| r.id == id).and_then(|r| r.album_id);
            album(cur).is_none() || album(cur) != album(next)
        }
        // the queue's own end: repeat and "Repeat queue" do not carry on past it
        StopAfter::Queue => {
            let (r, w) = (q.repeat, q.wrap_at_end);
            q.repeat = Repeat::Off;
            q.wrap_at_end = false;
            let next = q.peek_after(seq, &playable);
            q.repeat = r;
            q.wrap_at_end = w;
            next.is_none()
        }
    }
}

impl Shared {
    fn engine(&self) -> &Engine {
        self.engine.get().expect("engine started")
    }

    fn start_now(&self, now: Now, start_ms: u64, paused: impl Into<Option<bool>>) {
        let (prev, following) = {
            let q = self.queue.lock().unwrap();
            (q.history.last().copied(), q.peek_after(now.seq, &self.resolver.check()))
        };
        if let Some(item) = self.resolver.item(now.seq, now.track_id, prev, following) {
            set_now_row(self, now.track_id);
            self.engine().play(item, start_ms, paused);
        }
    }

    fn queue_changed(&self) {
        self.queue_dirty.store(true, Ordering::Release);
        (self.ui)(UiEvent::QueueChanged);
        (self.ui)(UiEvent::State(state_of(self)));
    }

    /// Library rows plus temporary entries, in the order asked (unknown ids dropped).
    fn rows(&self, ids: &[i64]) -> Vec<Row> {
        if !ids.iter().any(|i| *i < 0) {
            return self.lib.rows_by_ids(ids).unwrap_or_default();
        }
        let lib: Vec<i64> = ids.iter().copied().filter(|i| *i >= 0).collect();
        let by_id: HashMap<i64, Row> = self.lib.rows_by_ids(&lib).unwrap_or_default().into_iter().map(|r| (r.id, r)).collect();
        let temp = self.resolver.temp.lock().unwrap();
        ids.iter().filter_map(|i| if *i < 0 { temp.get(i).cloned() } else { by_id.get(i).cloned() }).collect()
    }
}

struct QueueFeed(Arc<Shared>);

impl Feed for QueueFeed {
    fn next_after(&self, seq: u64) -> Option<PlayItem> {
        let s = &self.0;
        let mut q = s.queue.lock().unwrap();
        let stop = stops_after(s, &mut q, seq);
        *s.stop_fired.lock().unwrap() = stop;
        if stop {
            return None;
        }
        let prev = q.track_of(seq);
        let playable = s.resolver.check();
        let (new_seq, id) = q.next_after(seq, &playable)?;
        let following = q.peek_after(new_seq, &playable);
        drop(q);
        s.resolver.item(new_seq, id, prev, following)
    }

    fn unplayable(&self, item: &PlayItem, _reason: &str) {
        let s = &self.0;
        s.resolver.failed.lock().unwrap().insert(item.track_id);
        let row = s.rows(&[item.track_id]).into_iter().next();
        let format = row.as_ref().and_then(|r| r.format.clone()).or_else(|| item.path.extension().map(|e| e.to_string_lossy().to_uppercase())).unwrap_or_default();
        let codec = format.split(' ').next().unwrap_or("").to_string();
        if s.shown_formats.lock().unwrap().insert(codec.clone()) {
            (s.ui)(UiEvent::Unplayable { title: row.map(|r| r.title).unwrap_or_default(), format: codec });
        }
    }
}

pub struct Player {
    s: Arc<Shared>,
    /// the volume the UI last set (the sleep timer fades from it and puts it back)
    volume: Mutex<(f32, bool)>,
}

impl Player {
    pub fn start(lib: Arc<Library>, output_device: Option<String>, ui: Box<dyn Fn(UiEvent) + Send + Sync>) -> rusqlite::Result<Player> {
        Self::start_with(lib, Sink::Device(output_device), ui)
    }

    fn start_with(lib: Arc<Library>, sink: Sink, ui: Box<dyn Fn(UiEvent) + Send + Sync>) -> rusqlite::Result<Player> {
        let db_path = lib.db_path().to_path_buf();
        let conn = db::open_reader(&db_path)?;
        let (saver, saves) = channel();
        let s = Arc::new(Shared {
            saver,
            engine: OnceLock::new(),
            queue: Mutex::new(Queue::new()),
            stop_after: Mutex::new(StopAfter::None),
            stop_fired: Mutex::new(false),
            resolver: Resolver {
                conn: Mutex::new(conn),
                rg: Mutex::new(ReplayGainMode::Track),
                temp: Mutex::new(HashMap::new()),
                blocked: Mutex::new(HashSet::new()),
                failed: Mutex::new(HashSet::new()),
                #[cfg(test)]
                asked: Default::default(),
            },
            lib,
            db_path,
            last_status: Mutex::new(None),
            now_row: Mutex::new(None),
            shown_formats: Mutex::new(HashSet::new()),
            queue_dirty: AtomicBool::new(false),
            ui,
        });
        let ev_shared = s.clone();
        let engine = Engine::start(sink, Arc::new(QueueFeed(s.clone())), Box::new(move |e| on_engine_event(&ev_shared, e)));
        let _ = s.engine.set(engine);
        let p = Player { s, volume: Mutex::new((1.0, false)) };
        p.restore_session();
        let shared = p.s.clone();
        std::thread::Builder::new().name("xcmp-player-saver".into()).spawn(move || saver_thread(&shared, saves)).expect("spawn saver thread");
        Ok(p)
    }

    fn changed(&self, reload: bool) {
        if reload {
            self.s.engine().reload();
        }
        self.s.queue_changed();
    }

    fn start_now(&self, now: Now, start_ms: u64, paused: impl Into<Option<bool>>) {
        self.s.start_now(now, start_ms, paused);
    }

    /// Double-click / Enter / row Play: play a library view from `index` (the view is snapshotted).
    pub fn play_view(&self, view_id: u64, index: usize, name: String) {
        let ids = self.s.lib.view_ids(view_id);
        self.play_ids(ids, index, name);
    }

    pub fn play_ids(&self, ids: Vec<i64>, index: usize, name: String) {
        self.s.resolver.failed.lock().unwrap().clear();
        // Play skips missing / unsupported / offline tracks: start at the first playable one from `index`
        let playable = self.s.resolver.check();
        let start = (index..ids.len()).find(|i| playable(ids[*i]));
        let Some(start) = start else { return };
        let now = self.s.queue.lock().unwrap().play_context(name, ids, start);
        if let Some(now) = now {
            self.start_now(now, 0, false);
        }
        self.changed(false);
    }

    /// Open with (CR-15): play `paths[start]` now, in a queue named `name`; `fill` brings the others in. Library files play
    /// as themselves; any other file becomes a temporary entry. None when that file can't play.
    pub fn play_opened(&self, paths: &[PathBuf], start: usize, name: &str) -> Option<u64> {
        self.s.resolver.failed.lock().unwrap().clear();
        let id = self.id_of(paths.get(start)?);
        if !self.s.resolver.playable(id) {
            return None;
        }
        let (now, no) = self.s.queue.lock().unwrap().play_opened(name.to_string(), id)?;
        self.start_now(now, 0, false);
        self.changed(false);
        Some(no)
    }

    /// The other files of an opened list, in order around the one that plays. Reading their tags takes a while: call it off
    /// the main thread. Dropped when the user starts something else meanwhile.
    pub fn fill_opened(&self, no: u64, paths: &[PathBuf], start: usize) {
        let mut ids = Vec::with_capacity(paths.len());
        for (i, p) in paths.iter().enumerate() {
            if !self.s.queue.lock().unwrap().is_context(no) {
                return self.drop_temp(&ids);
            }
            if i != start {
                ids.push(self.id_of(p));
            }
        }
        let after = ids.split_off(start.min(ids.len()));
        let all = [&ids[..], &after[..]].concat();
        let (reload, now) = {
            let mut q = self.s.queue.lock().unwrap();
            if !q.is_context(no) {
                drop(q);
                return self.drop_temp(&all);
            }
            q.fill(no, ids, after, &self.s.resolver.check())
        };
        match now {
            Some(now) => {
                self.start_now(now, 0, false);
                self.changed(false);
            }
            None => self.changed(reload),
        }
    }

    fn drop_temp(&self, ids: &[i64]) {
        let mut t = self.s.resolver.temp.lock().unwrap();
        ids.iter().filter(|i| **i < 0).for_each(|i| drop(t.remove(i)));
    }

    fn id_of(&self, path: &Path) -> i64 {
        self.s.resolver.id_by_path(path).unwrap_or_else(|| self.temp_entry(path))
    }

    /// Opened files, the list read in full first (the chosen file can't play: the next one that can).
    pub fn play_paths(&self, paths: &[PathBuf], start: usize, name: String) {
        let ids: Vec<i64> = paths.iter().map(|p| self.id_of(p)).collect();
        self.play_ids(ids, start, name);
    }

    fn temp_entry(&self, path: &Path) -> i64 {
        let id = TEMP_ID.fetch_sub(1, Ordering::Relaxed);
        let (parsed, unsupported, codec) = match crate::tags::read(path) {
            crate::tags::ReadResult::Ok(p) => {
                let wide = p.too_many_channels();
                let codec = p.codec.clone();
                (p, wide, codec)
            }
            crate::tags::ReadResult::Unsupported { codec, .. } => (Default::default(), true, codec),
        };
        let p: crate::tags::Parsed = parsed;
        let size = std::fs::metadata(path).map_or(0, |m| m.len() as i64);
        let title = p.title.clone().unwrap_or_else(|| path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default());
        let row = Row {
            id,
            title,
            artist: (!p.artists.is_empty()).then(|| p.artists.join(" / ")),
            album: p.album.clone(),
            year: p.year,
            duration_sec: p.duration_ms.unwrap_or(0) as f64 / 1000.0,
            format: if unsupported {
                codec
            } else {
                crate::library::format_label(p.codec.as_deref(), p.sample_rate.map(i64::from), p.bit_depth.map(i64::from), p.bitrate.map(i64::from))
            },
            favorite: false,
            missing: false,
            unsupported,
            offline: false,
            genre: p.genre.clone(),
            bitrate: p.bitrate.map(i64::from).filter(|b| *b > 0),
            sample_rate: p.sample_rate.map(i64::from),
            plays: 0,
            added_at: 0,
            last_played: None,
            path: path.to_string_lossy().to_string(),
            size,
            album_id: None,
            artist_id: None,
            rating: 0,
            disc: p.disc,
            track_no: p.track_no,
        };
        if let Some(art) = crate::ART.get() {
            art.add_loose(id, path);
        }
        self.s.resolver.temp.lock().unwrap().insert(id, row);
        id
    }

    /// "Shuffle" / "Shuffle library": shuffle on, start at a random playable track of the view.
    pub fn shuffle_view(&self, view_id: u64, name: String) {
        self.shuffle_ids(self.s.lib.view_ids(view_id), name);
    }

    /// Shuffle on, then play from a random playable track (Shuffle library, album Shuffle).
    pub fn shuffle_ids(&self, ids: Vec<i64>, name: String) {
        if ids.is_empty() {
            return;
        }
        let _ = self.s.queue.lock().unwrap().set_shuffle(true);
        let seed = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as usize).unwrap_or(7);
        let n = ids.len();
        let playable = self.s.resolver.check();
        let start = (0..n).map(|k| (seed + k * 7919) % n).find(|i| playable(ids[*i]));
        if let Some(i) = start {
            self.play_ids(ids, i, name);
        }
    }

    pub fn toggle(&self) {
        self.s.engine().toggle();
    }
    pub fn set_paused(&self, p: bool) {
        self.s.engine().set_paused(p);
    }
    pub fn seek(&self, ms: u64) {
        self.s.engine().seek(ms);
    }
    pub fn next(&self) {
        let now = self.s.queue.lock().unwrap().skip(&self.s.resolver.check());
        match now {
            Some(n) => self.start_now(n, 0, None),
            // the rest of an opened folder is still being read: Next follows when it is there
            None if self.s.queue.lock().unwrap().wait_for_fill() => return,
            None => self.s.engine().stop(),
        }
        self.changed(false);
    }
    /// "Then from" row: play the context track at place `at` now. False when another track is there or it can't play.
    pub fn jump(&self, at: usize, track_id: i64) -> bool {
        self.s.resolver.failed.lock().unwrap().clear();
        if !self.s.resolver.playable(track_id) {
            return false;
        }
        let now = self.s.queue.lock().unwrap().jump(at, track_id);
        let Some(now) = now else { return false };
        self.start_now(now, 0, false);
        self.changed(false);
        true
    }
    pub fn previous(&self) {
        let st = self.s.last_status.lock().unwrap().clone();
        let mut q = self.s.queue.lock().unwrap();
        // the engine may still report the track before a quick Next: its place says nothing about this one
        let pos = st.filter(|s| q.now.is_some_and(|n| n.seq == s.seq)).map_or(0, |s| s.position_ms);
        let now = q.previous(pos, &self.s.resolver.check());
        drop(q);
        if let Some(n) = now {
            self.start_now(n, 0, None);
        }
        self.changed(false);
    }
    pub fn set_volume(&self, volume: f32, muted: bool) {
        *self.volume.lock().unwrap() = (volume, muted);
        self.s.engine().set_volume(volume, muted);
    }
    /// Sleep timer fade: scales the output without changing the volume the UI set.
    pub fn fade(&self, factor: f32) {
        let (v, m) = *self.volume.lock().unwrap();
        self.s.engine().set_volume(v * factor.clamp(0.0, 1.0), m);
    }
    pub fn is_playing(&self) -> bool {
        self.s.last_status.lock().unwrap().as_ref().is_some_and(|st| st.state == State::Playing)
    }
    pub fn set_shuffle(&self, on: bool) {
        let r = self.s.queue.lock().unwrap().set_shuffle(on);
        self.changed(r);
    }
    pub fn set_repeat(&self, r: Repeat) {
        let reload = self.s.queue.lock().unwrap().set_repeat(r);
        self.changed(reload);
    }
    /// Sleep timer end-of modes (1.2 CR-20). The engine asks for its look-ahead again.
    pub fn set_stop_after(&self, m: StopAfter) {
        *self.s.stop_after.lock().unwrap() = m;
        *self.s.stop_fired.lock().unwrap() = false;
        self.s.engine().reload();
    }
    pub fn stop_after(&self) -> StopAfter {
        *self.s.stop_after.lock().unwrap()
    }
    /// The playing track is the last one before the stop point (the sleep fade starts in it).
    pub fn ends_with_current(&self) -> bool {
        let mut q = self.s.queue.lock().unwrap();
        let Some(seq) = q.now.map(|n| n.seq) else { return false };
        stops_after(&self.s, &mut q, seq)
    }
    /// Position and length of the playing track (ms), while playing.
    pub fn playing_times(&self) -> Option<(u64, u64)> {
        self.s.last_status.lock().unwrap().as_ref().filter(|st| st.state == State::Playing).map(|st| (st.position_ms, st.duration_ms))
    }
    /// After a track / album stop: the next track waits, paused at its start (Play carries on from there).
    pub fn resume_after_stop(&self) {
        let now = self.s.queue.lock().unwrap().skip(&self.s.resolver.check());
        match now {
            Some(n) => self.start_now(n, 0, true),
            None => {
                self.s.queue.lock().unwrap().ended();
                self.s.engine().stop();
            }
        }
        self.changed(false);
    }
    pub fn set_queue_end_wrap(&self, on: bool) {
        let reload = self.s.queue.lock().unwrap().set_wrap_at_end(on);
        self.changed(reload);
    }
    pub fn add(&self, ids: &[i64], next: bool) {
        let reload = self.s.queue.lock().unwrap().add(ids, next);
        self.changed(reload);
    }
    pub fn remove_up_next(&self, index: usize) {
        let reload = self.s.queue.lock().unwrap().remove_up_next(index);
        self.changed(reload);
    }
    pub fn move_up_next(&self, from: usize, to: usize) {
        let reload = self.s.queue.lock().unwrap().move_up_next(from, to);
        self.changed(reload);
    }
    pub fn clear_up_next(&self) {
        let reload = self.s.queue.lock().unwrap().clear_up_next();
        self.changed(reload);
    }
    /// Tracks left the library: they leave the queue too (the playing one plays to its end).
    pub fn forget(&self, ids: &[i64]) {
        let gone: HashSet<i64> = ids.iter().copied().collect();
        let reload = self.s.queue.lock().unwrap().purge(&gone);
        self.changed(reload);
    }
    /// Before files are deleted: which of `ids` can't be, because the file plays or is loaded to play next. The others
    /// can't start playing until `end_delete`.
    pub fn begin_delete(&self, ids: &[i64]) -> HashSet<i64> {
        let q = self.s.queue.lock().unwrap(); // held: the decoder asks for its next track under the same lock
        let used = q.in_use();
        // a file opened with Open with plays under its own id: compare paths too
        let paths: HashSet<String> = used.iter().filter_map(|i| self.s.resolver.file(*i)).map(|f| crate::repair::norm(&f.path.to_string_lossy())).collect();
        let busy: HashSet<i64> =
            ids.iter().copied().filter(|i| used.contains(i) || self.s.resolver.file(*i).is_some_and(|f| paths.contains(&crate::repair::norm(&f.path.to_string_lossy())))).collect();
        *self.s.resolver.blocked.lock().unwrap() = ids.iter().copied().filter(|i| !busy.contains(i)).collect();
        busy
    }
    pub fn end_delete(&self) {
        self.s.resolver.blocked.lock().unwrap().clear();
        // the look-ahead may have passed over tracks that stay
        self.s.queue.lock().unwrap().purge(&HashSet::new());
        self.changed(true);
    }
    /// Tracks came back to the library: the playing one may have a new album row (cover, links).
    pub fn refresh_now(&self) {
        let now = self.s.queue.lock().unwrap().now;
        if let Some(n) = now {
            set_now_row(&self.s, n.track_id);
        }
        self.changed(false);
    }
    pub fn set_output(&self, id: Option<String>) {
        self.s.engine().set_output(id);
    }
    pub fn outputs(&self, chosen: Option<&str>) -> Vec<DeviceInfo> {
        output::list_with_chosen(chosen)
    }
    pub fn set_replaygain(&self, mode: ReplayGainMode) {
        *self.s.resolver.rg.lock().unwrap() = mode;
    }
    pub fn simulate_device_loss(&self) {
        self.s.engine().simulate_device_loss();
    }

    pub fn state(&self) -> PlayerState {
        state_of(&self.s)
    }

    pub fn queue_view(&self) -> QueueView {
        // M10: only the ids are taken with the queue held; reading a long Up next must not hold up Next
        let q = self.s.queue.lock().unwrap();
        let (upcoming, remaining) = q.upcoming_context(100);
        let history: Vec<i64> = q.history.iter().rev().take(50).copied().collect();
        let up_next: Vec<i64> = q.up_next.iter().copied().collect();
        let coming = q.upcoming();
        let now = q.now;
        let (context_name, context_start) = q.context.as_ref().map_or((None, 0), |c| (Some(c.name.clone()), c.cur + 1));
        let (shuffle, repeat) = (q.shuffle, q.repeat);
        drop(q);
        // one query for every list
        let ids: Vec<i64> = now.iter().map(|n| n.track_id).chain(up_next.iter().chain(&upcoming).chain(&history).copied()).collect::<HashSet<_>>().into_iter().collect();
        let by_id: HashMap<i64, Row> = self.s.rows(&ids).into_iter().map(|r| (r.id, r)).collect();
        let rows = |ids: &[i64]| -> Vec<Row> { ids.iter().filter_map(|i| by_id.get(i).cloned()).collect() };
        let temp: u64 = {
            let t = self.s.resolver.temp.lock().unwrap();
            coming.iter().filter(|i| **i < 0).filter_map(|i| t.get(i)).map(|r| (r.duration_sec * 1000.0) as u64).sum()
        };
        QueueView {
            // a track removed from the library while it plays is known only from the row loaded when it started
            now: now.and_then(|n| by_id.get(&n.track_id).cloned().or_else(|| self.s.now_row.lock().unwrap().clone().filter(|r| r.id == n.track_id))),
            up_next: rows(&up_next),
            context_name,
            context_upcoming: rows(&upcoming),
            context_start,
            context_remaining: remaining,
            remaining_ms: temp + self.s.lib.total_ms(&coming),
            history: rows(&history),
            shuffle,
            repeat,
        }
    }

    /// Before the app quits: counted plays, the queue and the position are written when this returns (it gives up on a
    /// library that stays busy).
    pub fn save_session(&self) {
        let (tx, rx) = channel();
        if self.s.saver.send(Save::Flush(tx)).is_ok() {
            let _ = rx.recv_timeout(FLUSH_MAX + Duration::from_secs(2));
        }
    }

    /// On restore, playback is paused (CLAUDE.md § Playback).
    fn restore_session(&self) {
        let Ok(c) = db::open_reader(&self.s.db_path) else { return };
        let get = |k: &str| c.query_row("SELECT value FROM session WHERE key = ?1", params![k], |r| r.get::<_, String>(0)).optional().ok().flatten();
        let Some(q) = get("queue").and_then(|j| serde_json::from_str::<Queue>(&j).ok()) else { return };
        let pos: u64 = get("position_ms").and_then(|v| v.parse().ok()).unwrap_or(0);
        let mut queue = q;
        queue.next_seq = queue.next_seq.max(1);
        if queue.now.is_some_and(|n| self.s.resolver.file(n.track_id).is_none()) {
            queue.now = None; // removed from the library while it played, or a file opened with Open with
        }
        let now = queue.now;
        *self.s.queue.lock().unwrap() = queue;
        if let Some(n) = now {
            self.start_now(n, pos, true);
        }
        (self.s.ui)(UiEvent::QueueChanged);
    }
}

impl Drop for Player {
    fn drop(&mut self) {
        self.save_session();
        let _ = self.s.saver.send(Save::Quit);
        self.s.engine().shutdown();
    }
}

fn set_now_row(s: &Shared, track_id: i64) {
    let row = s.rows(&[track_id]).into_iter().next();
    let mut now = s.now_row.lock().unwrap();
    if row.is_some() || now.as_ref().is_none_or(|r| r.id != track_id) {
        *now = row; // a track removed while it plays keeps the row it started with
    }
}

fn state_of(s: &Shared) -> PlayerState {
    let st = s.last_status.lock().unwrap().clone();
    let q = s.queue.lock().unwrap();
    PlayerState {
        can_play: q.can_play(),
        seq: q.now.map_or(0, |n| n.seq),
        state: st.as_ref().map_or(State::Stopped, |x| x.state),
        track: if q.now.is_some() { s.now_row.lock().unwrap().clone() } else { None },
        position_ms: st.as_ref().map_or(0, |x| x.position_ms),
        duration_ms: st.as_ref().map_or(0, |x| x.duration_ms),
        output: st.as_ref().and_then(|x| x.device.clone()),
        output_lost: st.as_ref().is_some_and(|x| x.output_lost),
        shuffle: q.shuffle,
        repeat: q.repeat,
        out_rate: st.as_ref().map(|x| x.out_rate).filter(|r| *r > 0),
        gain_db: st.as_ref().map(|x| x.gain).filter(|g| (*g - 1.0).abs() > 1e-4).map(|g| (20.0 * g.log10() * 10.0).round() / 10.0),
    }
}

/// Writes counted plays, the queue (when it changed) and the position (when it moved) over one connection, so neither
/// playback nor the UI waits for the library. What finds it busy is tried again.
struct Saver<'a> {
    s: &'a Shared,
    conn: Option<Connection>,
    plays: VecDeque<(i64, i64)>,
    position: Option<u64>,
}

impl Saver<'_> {
    fn conn(&mut self) -> rusqlite::Result<&Connection> {
        if self.conn.is_none() {
            let c = db::open(&self.s.db_path)?;
            c.busy_timeout(Duration::from_secs(1))?;
            self.conn = Some(c);
        }
        Ok(self.conn.as_ref().expect("opened"))
    }

    fn write_plays(&mut self) -> rusqlite::Result<()> {
        while let Some((track, at)) = self.plays.front().copied() {
            self.conn()?.execute("INSERT INTO play_events(track_id, played_at) VALUES (?1, ?2)", params![track, at])?;
            self.plays.pop_front();
            (self.s.ui)(UiEvent::PlayRecorded(track));
        }
        Ok(())
    }

    fn write_session(&mut self) -> rusqlite::Result<()> {
        const SET: &str = "INSERT OR REPLACE INTO session(key, value) VALUES (?1, ?2)";
        if self.s.queue_dirty.swap(false, Ordering::AcqRel) {
            let json = serde_json::to_string(&*self.s.queue.lock().unwrap()).unwrap_or_default();
            if let Err(e) = self.conn().and_then(|c| c.execute(SET, params!["queue", json])) {
                self.s.queue_dirty.store(true, Ordering::Release);
                return Err(e);
            }
        }
        let pos = self.s.last_status.lock().unwrap().as_ref().filter(|x| x.track_id != 0).map(|x| x.position_ms);
        if let Some(ms) = pos.filter(|_| pos != self.position) {
            self.conn()?.execute(SET, params!["position_ms", ms.to_string()])?;
            self.position = pos;
        }
        Ok(())
    }
}

fn saver_thread(s: &Shared, rx: Receiver<Save>) {
    let mut w = Saver { s, conn: None, plays: VecDeque::new(), position: None };
    let mut due = Instant::now() + SAVE_EVERY;
    loop {
        let wait = due.saturating_duration_since(Instant::now());
        match rx.recv_timeout(if w.plays.is_empty() { wait } else { wait.min(RETRY) }) {
            Ok(Save::Play(track, at)) => w.plays.push_back((track, at)),
            Ok(Save::Flush(done)) => {
                let t = Instant::now();
                while let Err(e) = w.write_plays().and_then(|_| w.write_session()) {
                    if t.elapsed() > FLUSH_MAX {
                        log::error!("session not saved, {} plays lost: {e}", w.plays.len());
                        break;
                    }
                    std::thread::sleep(Duration::from_millis(50));
                }
                let _ = done.send(());
                continue;
            }
            Err(RecvTimeoutError::Timeout) => {}
            Ok(Save::Quit) | Err(RecvTimeoutError::Disconnected) => return,
        }
        if let Err(e) = w.write_plays() {
            log::debug!("play not stored yet: {e}");
        }
        if Instant::now() >= due {
            if let Err(e) = w.write_session() {
                log::debug!("session not saved yet: {e}");
            }
            due = Instant::now() + SAVE_EVERY;
        }
    }
}

fn on_engine_event(s: &Arc<Shared>, e: Event) {
    match e {
        Event::Status(st) => {
            let track_changed = s.last_status.lock().unwrap().as_ref().map(|x| x.track_id) != Some(st.track_id);
            if track_changed && st.track_id != 0 {
                set_now_row(s, st.track_id);
            }
            *s.last_status.lock().unwrap() = Some(st);
            (s.ui)(UiEvent::State(state_of(s)));
        }
        Event::TrackStarted { seq, track_id } => {
            s.resolver.failed.lock().unwrap().clear();
            let advanced = s.queue.lock().unwrap().advance_to(seq);
            set_now_row(s, track_id);
            if advanced {
                s.queue_dirty.store(true, Ordering::Release);
                (s.ui)(UiEvent::QueueChanged);
            }
        }
        // the user already started something else: that one goes on
        Event::Ended { after } if s.queue.lock().unwrap().now.is_some_and(|n| n.seq != after) => {}
        Event::Ended { .. } => {
            let fired = std::mem::take(&mut *s.stop_fired.lock().unwrap());
            if fired {
                let mode = std::mem::take(&mut *s.stop_after.lock().unwrap());
                // track / album: the queue keeps its place; Player::resume_after_stop loads the next one paused
                if matches!(mode, StopAfter::Track | StopAfter::Album) {
                    (s.ui)(UiEvent::StopReached { resume_next: true });
                    return;
                }
                (s.ui)(UiEvent::StopReached { resume_next: false });
            }
            {
                let mut q = s.queue.lock().unwrap();
                q.wait_for_fill();
                q.ended();
            }
            s.queue_dirty.store(true, Ordering::Release);
            (s.ui)(UiEvent::QueueChanged);
            (s.ui)(UiEvent::State(state_of(s)));
        }
        Event::PlayCounted { track_id } if track_id >= 0 => {
            let _ = s.saver.send(Save::Play(track_id, db::now_ms()));
        }
        Event::PlayCounted { .. } => {}
        // Play after the queue ended (or after Next on its last track): the same list again
        Event::NothingLoaded => {
            s.resolver.failed.lock().unwrap().clear();
            let now = s.queue.lock().unwrap().restart(&s.resolver.check());
            if let Some(now) = now {
                s.start_now(now, 0, false);
                s.queue_changed();
            }
        }
        Event::OutputLost { device } => (s.ui)(UiEvent::OutputLost(device)),
        Event::OutputRestored { device } => (s.ui)(UiEvent::OutputRestored(device)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn album_gain_needs_a_neighbour_from_the_same_album() {
        // the album plays in order: neighbours on either side count
        assert!(album_neighbours(Some(7), Some(7), Some(9)));
        assert!(album_neighbours(Some(7), None, Some(7)));
        // a single track from the album between other albums (shuffle, mixed list): no
        assert!(!album_neighbours(Some(7), Some(3), Some(9)));
        assert!(!album_neighbours(Some(7), None, None));
        // no album at all: never
        assert!(!album_neighbours(None, None, None));
    }

    #[test]
    fn chooses_album_or_track_gain() {
        let t = RgTags { track_gain: Some(-6.0), track_peak: Some(0.5), album_gain: Some(-3.0), album_peak: Some(0.9) };
        let db = |g: f32| 10f32.powf(g / 20.0);
        assert_eq!(choose_gain(ReplayGainMode::Off, &t, true), 1.0);
        assert!((choose_gain(ReplayGainMode::Track, &t, true) - db(-6.0)).abs() < 1e-6);
        assert!((choose_gain(ReplayGainMode::Album, &t, true) - db(-3.0)).abs() < 1e-6);
        // album mode without album context falls back to track gain
        assert!((choose_gain(ReplayGainMode::Album, &t, false) - db(-6.0)).abs() < 1e-6);
        // album values missing → track gain
        let only_track = RgTags { album_gain: None, album_peak: None, ..t };
        assert!((choose_gain(ReplayGainMode::Album, &only_track, true) - db(-6.0)).abs() < 1e-6);
        // clipping guard: +6 dB on a 0.8 peak is capped to 1 / 0.8
        let loud = RgTags { track_gain: Some(6.0), track_peak: Some(0.8), ..Default::default() };
        assert!((choose_gain(ReplayGainMode::Track, &loud, false) - 1.25).abs() < 1e-6);
    }

    // ---------- a player on a library of small WAV files, without a sound card ----------
    use crate::audio::testkit::{dir, until, wav};

    type Log = Arc<Mutex<Vec<String>>>;

    /// Tracks 1..=n, `ms` long; their files are `<id>.wav` in `d`.
    fn library(d: &Path, n: i64, ms: u32) -> Arc<Library> {
        let c = db::open(&d.join("library.db")).unwrap();
        c.execute("INSERT INTO sources(id, path, status) VALUES (1, ?1, 'ok')", [d.to_string_lossy()]).unwrap();
        for id in 1..=n {
            let p = d.join(format!("{id}.wav"));
            wav(&p, 8000, 1, ms, 500);
            c.execute("INSERT INTO tracks(id, source_id, path, mtime, size, title, duration_ms, added_at) VALUES (?1, 1, ?2, 0, 1, ?1, ?3, 0)", params![id, p.to_string_lossy(), ms]).unwrap();
        }
        let lib = Arc::new(Library::open(&d.join("library.db")).unwrap());
        lib.rebuild().unwrap();
        lib
    }

    fn player(lib: &Arc<Library>) -> (Player, Log) {
        let log: Log = Default::default();
        let l = log.clone();
        let sink = Sink::Capture { rate: 8000, channels: 2, out: Default::default(), realtime: true };
        let ui = move |e: UiEvent| {
            let line = match e {
                UiEvent::PlayRecorded(id) => format!("played {id}"),
                UiEvent::State(s) if s.state == State::Stopped => "stopped".into(),
                _ => return,
            };
            l.lock().unwrap().push(line);
        };
        (Player::start_with(lib.clone(), sink, Box::new(ui)).unwrap(), log)
    }
    fn now(p: &Player) -> i64 {
        p.s.queue.lock().unwrap().now.map_or(0, |n| n.track_id)
    }
    fn playing(p: &Player, id: i64) -> bool {
        until(3000, || p.s.last_status.lock().unwrap().as_ref().is_some_and(|s| s.track_id == id && s.state == State::Playing) && now(p) == id)
    }
    fn stopped(p: &Player) -> bool {
        until(3000, || p.s.last_status.lock().unwrap().as_ref().is_some_and(|s| s.state == State::Stopped))
    }

    /// H9: no file opens: playback stops, whatever repeat says; one that opens plays.
    #[test]
    fn missing_files_never_leave_a_silent_player() {
        for repeat in [Repeat::Off, Repeat::All, Repeat::One] {
            let d = dir(&format!("gone-{repeat:?}"));
            let lib = library(&d, 3, 3000);
            for id in 1..=3 {
                std::fs::remove_file(d.join(format!("{id}.wav"))).unwrap();
            }
            let (p, _) = player(&lib);
            p.set_repeat(repeat);
            p.play_ids(vec![1, 2, 3], 0, "L".into());
            std::thread::sleep(Duration::from_millis(100));
            assert!(stopped(&p), "{repeat:?}");
            // the file is back: playing it works again
            wav(&d.join("2.wav"), 8000, 1, 3000, 500);
            p.play_ids(vec![1, 2, 3], 0, "L".into());
            if repeat != Repeat::One {
                assert!(playing(&p, 2), "{repeat:?} {:?} failed {:?} {:?}", p.s.queue.lock().unwrap(), p.s.resolver.failed.lock().unwrap(), p.s.engine().status());
            }
            p.play_ids(vec![1, 2, 3], 1, "L".into());
            assert!(playing(&p, 2), "{repeat:?} {:?} failed {:?} {:?}", p.s.queue.lock().unwrap(), p.s.resolver.failed.lock().unwrap(), p.s.engine().status());
            drop(p);
            let _ = std::fs::remove_dir_all(&d);
        }
    }

    /// M4: the footer's time covers the whole rest of the queue, not the 100 rows shown. T4: a row's place jumps to it.
    #[test]
    fn queue_view_counts_every_track_to_come() {
        let d = dir("minutes");
        let lib = library(&d, 250, 100);
        let c = db::open(&d.join("library.db")).unwrap();
        c.execute_batch("UPDATE tracks SET duration_ms = 60000; UPDATE tracks SET duration_ms = NULL WHERE id IN (240, 241)").unwrap();
        let (p, _) = player(&lib);
        p.s.queue.lock().unwrap().play_context("L".into(), (1..=250).collect(), 0);
        p.s.queue.lock().unwrap().add(&[5, 5], false);
        assert_eq!(p.queue_view().remaining_ms, 249 * 100 + 200, "from the index in memory");
        lib.rebuild().unwrap();
        let v = p.queue_view();
        assert_eq!((v.remaining_ms, v.context_upcoming.len(), v.context_remaining), ((247 + 2) * 60_000, 100, 249));
        assert_eq!(p.s.lib.total_ms(&[240, 5, 5, 999]), 120_000);
        let unread = Library::open(&d.join("library.db")).unwrap(); // no index yet
        assert_eq!(unread.total_ms(&[240, 5, 5, 999]), 120_000);

        wav(&d.join("51.wav"), 8000, 1, 5000, 500); // long enough to be seen playing
        assert!(p.jump(v.context_start + 49, v.context_upcoming[49].id));
        assert!(playing(&p, 51));
        assert!(!p.jump(3, 51), "another track is there");
        assert_eq!(p.queue_view().context_upcoming[0].id, 52);
        drop((p, c));
        let _ = std::fs::remove_dir_all(&d);
    }

    /// M10: the queue's rows are read without holding the queue: Next does not wait for a long list.
    #[test]
    fn reading_the_rows_leaves_the_queue_free() {
        let d = dir("rowslock");
        let lib = library(&d, 3, 100);
        let p = Arc::new(player(&lib).0);
        {
            let mut q = p.s.queue.lock().unwrap();
            q.play_context("L".into(), vec![1, 2, 3], 0);
            q.add(&[3, 2, 3], false);
        }
        let busy = lib.reader.lock().unwrap(); // the rows are being read
        let p2 = p.clone();
        let view = std::thread::spawn(move || p2.queue_view());
        std::thread::sleep(Duration::from_millis(200));
        assert!(!view.is_finished());
        let free = p.s.queue.try_lock().is_ok();
        drop(busy);
        let v = view.join().unwrap();
        assert!(free, "the queue was held while its rows were read");
        let ids = |r: &[Row]| r.iter().map(|r| r.id).collect::<Vec<_>>();
        assert_eq!((v.now.map(|n| n.id), ids(&v.up_next), ids(&v.context_upcoming)), (Some(1), vec![3, 2, 3], vec![2, 3]));
        drop(p);
        let _ = std::fs::remove_dir_all(&d);
    }

    /// M10: a long run of tracks that can't play (a drive that is gone) is passed over in a few queries.
    #[test]
    fn a_long_run_of_missing_tracks_is_a_few_queries() {
        let d = dir("manymissing");
        let lib = library(&d, 2, 60_000);
        let mut c = db::open(&d.join("library.db")).unwrap();
        let tx = c.transaction().unwrap();
        for id in 100..2100 {
            tx.execute("INSERT INTO tracks(id, source_id, path, mtime, size, title, added_at, missing) VALUES (?1, 1, 'gone' || ?1, 0, 1, 't', 0, 1)", [id]).unwrap();
        }
        tx.commit().unwrap();
        let (p, _) = player(&lib);
        let asked = || p.s.resolver.asked.swap(0, Ordering::Relaxed);
        asked();
        p.play_ids(std::iter::once(1).chain(100..2100).chain([2]).collect(), 0, "L".into());
        assert!(playing(&p, 1));
        p.next();
        assert!(playing(&p, 2));
        let n = asked();
        assert!(n < 400, "{n} queries");
        drop((p, c));
        let _ = std::fs::remove_dir_all(&d);
    }

    /// H11: player commands given quickly one after another are carried out in that order, off the window's thread; the
    /// volume goes straight to the engine.
    #[test]
    fn quick_commands_end_in_the_right_state() {
        let d = dir("quick");
        let lib = library(&d, 6, 60_000);
        let p = Arc::new(player(&lib).0);
        let line = crate::lanes::Line::start("test-player");
        let send = |f: fn(&Player)| {
            let p = p.clone();
            line.post(move || f(&p));
        };
        for round in 0..5 {
            let t = std::time::Instant::now();
            send(|p| p.play_ids((1..=6).collect(), 0, "L".into()));
            for i in 1..=4 {
                send(|p| p.next());
                send(|p| p.seek(5_000));
                p.set_volume(i as f32 / 10.0, false);
            }
            send(|p| p.set_paused(true));
            send(|p| p.set_paused(false));
            send(|p| p.set_paused(true));
            send(|p| p.seek(30_000));
            p.set_volume(0.5, false);
            assert!(t.elapsed() < Duration::from_millis(50), "giving the commands took {:?}", t.elapsed());
            assert!(line.drain(Duration::from_secs(10)));
            assert!(
                until(3000, || p.s.last_status.lock().unwrap().as_ref().is_some_and(|s| (s.track_id, s.state, s.position_ms) == (5, State::Paused, 30_000))),
                "round {round}: {:?}",
                p.s.last_status.lock().unwrap()
            );
            assert_eq!((now(&p), *p.volume.lock().unwrap()), (5, (0.5, false)));
        }
        // Play and Next at once: the next track plays; a seek or a queue change right after moves that one
        send(|p| p.play_ids((1..=6).collect(), 0, "L".into()));
        send(|p| p.next());
        send(|p| p.seek(20_000));
        send(|p| p.set_shuffle(true));
        send(|p| p.add(&[6], true));
        assert!(line.drain(Duration::from_secs(10)));
        assert!(playing(&p, 2), "{:?}", p.s.last_status.lock().unwrap());
        assert!(until(3000, || p.s.engine().status().is_some_and(|s| s.track_id == 2 && s.position_ms >= 20_000)));
        drop(p);
        let _ = std::fs::remove_dir_all(&d);
    }

    /// H10: while a track plays only the position is saved; the queue only when it changed.
    #[test]
    fn the_queue_is_saved_only_when_it_changed() {
        let d = dir("save");
        let lib = library(&d, 3, 60_000);
        let (p, _) = player(&lib);
        let c = db::open(&d.join("library.db")).unwrap();
        let get = |k: &str| c.query_row("SELECT value FROM session WHERE key = ?1", [k], |r| r.get::<_, String>(0)).optional().unwrap();
        p.play_ids(vec![1, 2, 3], 0, "L".into());
        assert!(playing(&p, 1));
        assert!(until(3000, || get("queue").is_some() && get("position_ms").is_some_and(|v| v != "0")));
        std::thread::sleep(SAVE_EVERY * 2);
        c.execute("DELETE FROM session WHERE key = 'queue'", []).unwrap();
        let pos = get("position_ms");
        assert!(until(3000, || get("position_ms") != pos), "the position goes on being saved");
        std::thread::sleep(SAVE_EVERY * 3);
        assert_eq!(get("queue"), None, "an unchanged queue is not written again");
        p.set_repeat(Repeat::All);
        assert!(until(3000, || get("queue").is_some_and(|q| q.contains("\"repeat\":\"all\""))));
        // quitting saves both, paused at the place it was moved to
        p.set_paused(true);
        p.seek(42_000);
        assert!(until(2000, || p.state().position_ms == 42_000));
        p.add(&[2], false);
        drop(p);
        assert_eq!(get("position_ms").as_deref(), Some("42000"));
        let (p, _) = player(&lib);
        assert!(until(2000, || { let s = p.state(); s.position_ms == 42_000 && s.state == State::Paused }), "{:?}", p.state());
        assert_eq!((now(&p), p.queue_view().up_next.len()), (1, 1));
        drop((p, c));
        let _ = std::fs::remove_dir_all(&d);
    }

    /// M3: a counted play is not lost, and playback does not wait, while something else writes to the library.
    #[test]
    fn a_play_waits_for_a_busy_library() {
        let d = dir("busy");
        let lib = library(&d, 1, 1000);
        let (p, log) = player(&lib);
        let c = db::open(&d.join("library.db")).unwrap();
        c.execute_batch("BEGIN IMMEDIATE").unwrap();
        let t = std::time::Instant::now();
        on_engine_event(&p.s, Event::PlayCounted { track_id: 1 });
        assert!(t.elapsed() < Duration::from_millis(500), "the audio control thread waited {:?}", t.elapsed());
        std::thread::sleep(Duration::from_millis(1500)); // longer than one try
        assert!(log.lock().unwrap().is_empty());
        c.execute_batch("COMMIT").unwrap();
        p.save_session();
        assert_eq!(c.query_row("SELECT COUNT(*) FROM play_events", [], |r| r.get::<_, i64>(0)).unwrap(), 1);
        assert_eq!(*log.lock().unwrap(), ["played 1"]);
        drop((p, c));
        let _ = std::fs::remove_dir_all(&d);
    }

    /// T6: the opened file plays before the rest of its folder is read; Previous works once the list is in.
    #[test]
    fn open_with_plays_first_and_reads_later() {
        let d = dir("open");
        let lib = library(&d, 1, 100);
        let paths: Vec<PathBuf> = ["a", "b", "c", "d"].iter().map(|n| d.join(format!("{n}.wav"))).collect();
        paths.iter().for_each(|p| wav(p, 8000, 1, 60_000, 500));
        let (p, _) = player(&lib);
        let title = |p: &Player| p.state().track.map(|t| t.title).unwrap_or_default();
        let no = p.play_opened(&paths, 2, "Folder").unwrap();
        assert!(until(3000, || title(&p) == "c" && p.is_playing()));
        assert_eq!(p.s.resolver.temp.lock().unwrap().len(), 1, "only its own tags are read");
        let seq = p.s.queue.lock().unwrap().now.unwrap().seq;
        p.fill_opened(no, &paths, 2);
        assert_eq!(p.queue_view().context_upcoming.iter().map(|r| r.title.clone()).collect::<Vec<_>>(), ["d"]);
        assert_eq!(p.s.queue.lock().unwrap().now.unwrap().seq, seq, "the file plays on");
        p.previous();
        assert!(until(3000, || title(&p) == "b" && p.is_playing()));

        // another file is opened while the first folder is read
        let no = p.play_opened(&paths, 0, "Folder").unwrap();
        p.play_ids(vec![1], 0, "Other".into());
        let before = p.s.resolver.temp.lock().unwrap().len();
        p.fill_opened(no, &paths, 0);
        assert_eq!((p.queue_view().context_name.as_deref(), p.s.resolver.temp.lock().unwrap().len()), (Some("Other"), before));
        drop(p);
        let _ = std::fs::remove_dir_all(&d);
    }

    /// Play after the queue ended, and after Next on the last track: the list starts again.
    #[test]
    fn play_after_the_end_starts_again() {
        let d = dir("again");
        let lib = library(&d, 2, 300);
        let (p, _) = player(&lib);
        assert!(!p.state().can_play);
        p.toggle(); // nothing to play: nothing happens
        p.play_ids(vec![1, 2], 1, "L".into());
        assert!(until(5000, || now(&p) == 0));
        assert!(stopped(&p) && p.state().can_play && p.state().track.is_none());
        p.toggle();
        assert!(until(3000, || now(&p) == 1));
        p.play_ids(vec![1, 2], 1, "L".into());
        p.next();
        assert!(stopped(&p));
        p.toggle();
        assert!(until(3000, || now(&p) == 1));
        drop(p);
        let _ = std::fs::remove_dir_all(&d);
    }
}
