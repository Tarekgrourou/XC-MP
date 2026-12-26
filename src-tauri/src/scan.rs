//! Scanner. Walks a source, reads tags in parallel (rayon), writes in batched transactions on one connection.
//! - Cold scan: every audio file is read.
//! - Incremental scan: only files whose (mtime, size) changed or that are new are read.
//! - Files that disappear are flagged `missing`, never deleted (favorites and track ids survive).
//! - A source root that is gone → source `offline` (S-09), its tracks are left alone.
//! - A source root (or folder inside it) that can't be read → `cant_read` / issue (S-08).

use crate::db::now_ms;
use crate::identity::{album_identity, fold};
use crate::tags::{self, ReadResult};
use rayon::prelude::*;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Instant;

const CHUNK: usize = 2000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Walking,
    Reading,
    Finishing,
    Done,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub source_id: i64,
    pub phase: Phase,
    /// audio files found so far (an estimate of the total until the walk finishes)
    pub found: usize,
    /// files read so far in this scan
    pub read: usize,
    /// files that need reading (known once the walk is done)
    pub to_read: usize,
}

#[derive(Debug, Default, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanStats {
    pub source_id: i64,
    pub status: String,
    pub found: usize,
    pub read: usize,
    pub added: usize,
    pub updated: usize,
    pub unchanged: usize,
    pub marked_missing: usize,
    pub restored: usize,
    /// files that re-used the id of a track from a renamed / moved source (A9)
    pub relinked: usize,
    /// 1.4-A (R-02): files moved or renamed since the last scan that kept their track (same size, length and tags)
    pub moved: usize,
    /// 1.4-B (R-02b): loved or pinned albums and artists whose favorite and pin followed a retag
    pub carried: usize,
    /// M8: what the library shows is different now, so the index is rebuilt and the pages refresh
    pub changed: bool,
    pub unsupported: usize,
    pub unreadable_dirs: usize,
    pub walk_ms: u128,
    pub read_ms: u128,
    pub write_ms: u128,
    pub total_ms: u128,
}

/// 1.4-A (R-02): a track whose file is gone, as a candidate for a moved or renamed file.
#[derive(Debug, Clone)]
struct Gone {
    id: i64,
    duration_ms: Option<i64>,
    key: Option<String>,
}

/// Tracks of `source_id` the walk did not find, and tracks already missing in any source, by file size.
fn gone_by_size(c: &Connection, source_id: i64, existing: &HashMap<String, Existing>, seen: &HashSet<String>) -> rusqlite::Result<HashMap<i64, Vec<Gone>>> {
    let unseen: HashSet<i64> = existing.iter().filter(|(p, _)| !seen.contains(*p)).map(|(_, e)| e.id).collect();
    let mut out: HashMap<i64, Vec<Gone>> = HashMap::new();
    let mut q = c.prepare_cached(
        "SELECT t.id, t.size, t.duration_ms, t.title, t.artist_text, al.title, t.source_id, t.missing FROM tracks t LEFT JOIN albums al ON al.id = t.album_id
         WHERE t.missing = 1 OR t.source_id = ?1",
    )?;
    let rows = q.query_map(params![source_id], |r| {
        Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, Option<i64>>(2)?, r.get::<_, Option<String>>(3)?, r.get::<_, Option<String>>(4)?, r.get::<_, Option<String>>(5)?, r.get::<_, i64>(6)?, r.get::<_, i64>(7)? != 0))
    })?;
    for row in rows {
        let (id, size, duration_ms, title, artist, album, src, missing) = row?;
        if src == source_id && !missing && !unseen.contains(&id) {
            continue; // found by this walk
        }
        out.entry(size).or_default().push(Gone { id, duration_ms, key: crate::userdata::tag_key(artist.as_deref(), album.as_deref(), title.as_deref()) });
    }
    Ok(out)
}

/// The one candidate with the new file's length and tags, or none.
fn pick_moved(cands: &[Gone], res: &ReadResult) -> Option<i64> {
    let ReadResult::Ok(p) = res else { return None };
    let artist = (!p.artists.is_empty()).then(|| p.artists.join(" / "));
    let key = crate::userdata::tag_key(artist.as_deref(), p.album.as_deref(), p.title.as_deref())?;
    let dur = p.duration_ms.map(|d| d as i64);
    let mut hit = cands.iter().filter(|g| g.key.as_deref() == Some(key.as_str()) && g.duration_ms.is_some() && g.duration_ms == dur);
    let one = hit.next()?;
    hit.next().is_none().then_some(one.id)
}

struct Existing {
    id: i64,
    mtime: i64,
    size: i64,
    missing: bool,
}

/// In-memory id caches so the writer doesn't look up artists / albums / genres per row.
#[derive(Default)]
pub(crate) struct Caches {
    artists: HashMap<String, i64>,
    genres: HashMap<String, i64>,
    albums: HashMap<String, i64>,
    /// 1.4-B: what the files read again left and joined (settled once the scan has cleaned up)
    pub(crate) carry: crate::carry::Carry,
}

impl Caches {
    pub(crate) fn load(c: &Connection) -> rusqlite::Result<Self> {
        let mut me = Caches::default();
        // artists are one identity per folded name; genres are kept exactly as tagged (v6, CR-03)
        for (sql, map) in [("SELECT fold, id FROM artists", &mut me.artists), ("SELECT name, id FROM genres", &mut me.genres)] {
            let mut st = c.prepare(sql)?;
            for r in st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))? {
                let (k, v) = r?;
                map.insert(k, v);
            }
        }
        let mut st = c.prepare("SELECT gkey, id FROM albums")?;
        for r in st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))? {
            let (k, v) = r?;
            me.albums.insert(k, v);
        }
        Ok(me)
    }

    fn artist(&mut self, c: &Connection, name: &str) -> rusqlite::Result<i64> {
        let f = fold(name);
        if let Some(id) = self.artists.get(&f) {
            return Ok(*id);
        }
        c.execute("INSERT INTO artists(name, fold) VALUES (?1, ?2)", params![name, f])?;
        let id = c.last_insert_rowid();
        self.artists.insert(f, id);
        Ok(id)
    }

    pub(crate) fn genre(&mut self, c: &Connection, name: &str) -> rusqlite::Result<i64> {
        if let Some(id) = self.genres.get(name) {
            return Ok(*id);
        }
        c.execute("INSERT INTO genres(name, fold) VALUES (?1, ?2)", params![name, fold(name)])?;
        let id = c.last_insert_rowid();
        self.genres.insert(name.to_string(), id);
        Ok(id)
    }

    /// Every genre of a track, in tag order; the first is also `tracks.genre_id` (1.0 queries).
    /// `fresh`: a track inserted just now has no rows to clear.
    pub(crate) fn set_genres(&mut self, c: &Connection, track_id: i64, genres: &[String], fresh: bool) -> rusqlite::Result<Option<i64>> {
        if !fresh {
            c.prepare_cached("DELETE FROM track_genres WHERE track_id = ?1")?.execute(params![track_id])?;
        }
        let mut first = None;
        for (pos, g) in genres.iter().enumerate() {
            let gid = self.genre(c, g)?;
            first.get_or_insert(gid);
            c.prepare_cached("INSERT INTO track_genres(track_id, genre_id, pos) VALUES (?1, ?2, ?3)")?.execute(params![track_id, gid, pos as i64])?;
        }
        Ok(first)
    }
}

pub(crate) fn file_stamp(md: &std::fs::Metadata) -> (i64, i64) {
    let mtime = md
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    (mtime, md.len() as i64)
}

pub fn add_source(c: &Connection, path: &str) -> rusqlite::Result<i64> {
    let new = c.execute("INSERT OR IGNORE INTO sources(path, status) VALUES (?1, 'scanning')", params![path])? > 0;
    let id = c.query_row("SELECT id FROM sources WHERE path = ?1", params![path], |r| r.get(0))?;
    if new {
        crate::channels::skip(c, id)?;
    }
    Ok(id)
}

pub(crate) fn parsed_duration(r: &ReadResult) -> Option<i64> {
    match r {
        ReadResult::Ok(p) => p.duration_ms.map(|d| d as i64),
        ReadResult::Unsupported { .. } => None,
    }
}

/// The drive (or share) a path is on exists (`E:` plus root for a path on drive E).
fn drive_present(root: &Path) -> bool {
    let base: PathBuf = root.components().take_while(|c| matches!(c, std::path::Component::Prefix(_) | std::path::Component::RootDir)).collect();
    !base.as_os_str().is_empty() && base.exists()
}

/// Why the source's root can't be scanned now (status, issue); None: it can.
fn root_problem(root: &Path) -> Option<(&'static str, Option<&'static str>)> {
    match std::fs::read_dir(root) {
        Ok(_) => None,
        Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => Some(("cant_read", Some("permission denied"))),
        // A3: the drive is there but the folder is not → renamed or moved ("not found"); else the drive is gone.
        Err(_) => Some((if drive_present(root) { "not_found" } else { "offline" }, None)),
    }
}

/// The file can be opened and read: a tag error is about its content, not about the drive or a lock.
fn readable(path: &Path) -> bool {
    use std::io::Read;
    std::fs::File::open(path).and_then(|mut f| f.read(&mut [0u8; 1])).is_ok()
}

fn set_status(c: &Connection, id: i64, status: &str, issue: Option<&str>) -> rusqlite::Result<()> {
    c.execute("UPDATE sources SET status = ?2, issue = ?3 WHERE id = ?1", params![id, status, issue])?;
    Ok(())
}

/// Reading music files has threads of its own: in rayon's shared ones a search would wait behind files that are still to
/// be read from the disk (seconds, during a scan).
pub fn pool() -> &'static rayon::ThreadPool {
    static POOL: std::sync::OnceLock<rayon::ThreadPool> = std::sync::OnceLock::new();
    POOL.get_or_init(|| rayon::ThreadPoolBuilder::new().thread_name(|i| format!("xcmp-files-{i}")).build().expect("file reading threads"))
}

/// Scans one source. `cold` re-reads every file; otherwise only new / changed ones.
/// `pause` is polled between chunks (S-02 Pause / Resume).
pub fn scan_source(
    c: &mut Connection,
    source_id: i64,
    root: &Path,
    cold: bool,
    pause: &AtomicBool,
    progress: &dyn Fn(Progress),
) -> rusqlite::Result<ScanStats> {
    let t0 = Instant::now();
    let mut st = ScanStats { source_id, ..Default::default() };
    // its tracks turn grey when the source goes away, and back when it is there again
    let away = |status: &str| matches!(status, "offline" | "not_found");
    let was_away = away(&c.query_row("SELECT status FROM sources WHERE id = ?1", [source_id], |r| r.get::<_, String>(0)).optional()?.unwrap_or_default());

    // S-09 / S-08: is the root reachable and readable at all?
    if let Some((status, issue)) = root_problem(root) {
        set_status(c, source_id, status, issue)?;
        st.status = status.into();
        st.changed = was_away != away(status);
        return Ok(st);
    }
    set_status(c, source_id, "scanning", None)?;
    // A4: tell the UI a scan started before the first file, so the health chip never reads "up to date" mid-scan.
    progress(Progress { source_id, phase: Phase::Walking, found: 0, read: 0, to_read: 0 });

    // Files removed from the library stay out; rows may change while this scan runs (see remove.rs).
    let mut seen_change = *crate::remove::gate();
    let mut changed = false;
    let mut excluded = crate::remove::excluded_paths(c, source_id)?;

    // Existing rows for this source.
    let mut existing: HashMap<String, Existing> = HashMap::new();
    {
        let mut q = c.prepare("SELECT path, id, mtime, size, missing FROM tracks WHERE source_id = ?1")?;
        for r in q.query_map(params![source_id], |r| {
            Ok((r.get::<_, String>(0)?, Existing { id: r.get(1)?, mtime: r.get(2)?, size: r.get(3)?, missing: r.get::<_, i64>(4)? != 0 }))
        })? {
            let (p, e) = r?;
            existing.insert(p, e);
        }
    }

    // ---- walk (metadata only; on Windows this comes from the directory listing, no file opens) ----
    let tw = Instant::now();
    let mut todo: Vec<(PathBuf, i64, i64, Option<i64>, Option<(i64, Option<i64>)>)> = Vec::new();
    let mut seen: HashSet<String> = HashSet::with_capacity(existing.len());
    let mut restore: Vec<i64> = Vec::new();
    // folders and files the walk could not look at: nothing is known about the tracks in them
    let mut unread: Vec<String> = Vec::new();
    for entry in walkdir::WalkDir::new(root).follow_links(false) {
        let entry = match entry {
            Ok(e) => e,
            Err(e) => {
                if e.io_error().is_none_or(|io| io.kind() != std::io::ErrorKind::NotFound) {
                    st.unreadable_dirs += 1;
                }
                unread.push(e.path().unwrap_or(root).to_string_lossy().to_string());
                continue;
            }
        };
        if !entry.file_type().is_file() || !tags::is_audio_ext(entry.path()) {
            continue;
        }
        let path = entry.path().to_string_lossy().to_string();
        let Ok(md) = entry.metadata() else {
            unread.push(path);
            continue;
        };
        let (mtime, size) = file_stamp(&md);
        if excluded.contains(&path) {
            continue;
        }
        st.found += 1;
        if st.found % 5000 == 0 {
            progress(Progress { source_id, phase: Phase::Walking, found: st.found, read: 0, to_read: 0 });
        }
        match existing.get(&path) {
            Some(e) if !cold && e.mtime == mtime && e.size == size => {
                st.unchanged += 1;
                if e.missing {
                    restore.push(e.id);
                }
            }
            Some(e) => todo.push((entry.into_path(), mtime, size, Some(e.id), None)),
            None => todo.push((entry.into_path(), mtime, size, None, None)),
        }
        seen.insert(path);
    }
    st.walk_ms = tw.elapsed().as_millis();
    // the drive went away during the walk: what it did not find says nothing
    if let Some((status, issue)) = root_problem(root) {
        set_status(c, source_id, status, issue)?;
        st.status = status.into();
        st.changed = was_away != away(status);
        return Ok(st);
    }
    // tracks in a part that could not be read count as seen: not missing, and not the old place of a moved file
    if !unread.is_empty() {
        let unknown: Vec<String> = existing.keys().filter(|p| !seen.contains(*p) && unread.iter().any(|u| crate::repair::is_within(p, u))).cloned().collect();
        seen.extend(unknown);
    }

    // ---- A9: a new file that is a track of a renamed / moved source re-uses that track's id ----
    if todo.iter().any(|t| t.3.is_none()) {
        let orphans = crate::repair::orphans_by_size(c, Some(source_id), true)?;
        let mut used: HashSet<i64> = HashSet::new();
        for t in todo.iter_mut().filter(|t| t.3.is_none()) {
            if let Some(o) = crate::repair::match_orphan(&orphans, &t.0.to_string_lossy(), t.2) {
                if used.insert(o.id) {
                    t.4 = Some((o.id, o.duration_ms)); // confirmed after reading: same duration
                }
            }
        }
    }

    // ---- 1.4-A (R-02): a file moved or renamed since the last scan keeps its track ----
    // Candidates: tracks of this source the walk did not find, and tracks already missing anywhere, by size. A new
    // file takes one only after reading, when exactly one candidate has its length and its artist, album and title
    // (two identical candidates: none, a wrong link is worse than a new track). A candidate is taken once per scan.
    let mut moved_cands: HashMap<usize, Vec<Gone>> = HashMap::new();
    let mut moved_ids: HashSet<i64> = HashSet::new();
    if todo.iter().any(|t| t.3.is_none() && t.4.is_none()) {
        let mut gone = gone_by_size(c, source_id, &existing, &seen)?;
        // tracks the folder re-link above already gave a file
        let taken: HashSet<i64> = todo.iter().filter_map(|t| t.4.map(|r| r.0)).collect();
        if !taken.is_empty() {
            gone.values_mut().for_each(|v| v.retain(|g| !taken.contains(&g.id)));
        }
        for (i, t) in todo.iter().enumerate().filter(|(_, t)| t.3.is_none() && t.4.is_none()) {
            if let Some(cands) = gone.get(&t.2).filter(|v| !v.is_empty()) {
                moved_cands.insert(i, cands.clone());
            }
        }
    }

    // ---- read + write in chunks ----
    let mut caches = Caches::load(c)?;
    let total = todo.len();
    let mut lost = None;
    progress(Progress { source_id, phase: Phase::Reading, found: st.found, read: 0, to_read: total });
    for (ci, chunk) in todo.chunks(CHUNK).enumerate() {
        while pause.load(Ordering::Relaxed) {
            std::thread::sleep(std::time::Duration::from_millis(200));
        }
        let tr = Instant::now();
        // false: the file could not be opened or read just now (drive gone, locked by another app)
        let parsed: Vec<(ReadResult, bool)> = pool().install(|| {
            chunk
                .par_iter()
                .map(|(p, ..)| {
                    let r = tags::read(p);
                    let ok = matches!(r, ReadResult::Ok(_)) || readable(p);
                    (r, ok)
                })
                .collect()
        });
        st.read_ms += tr.elapsed().as_millis();
        if parsed.iter().any(|(_, ok)| !ok) {
            lost = root_problem(root);
            if lost.is_some() {
                break; // the drive went away: this chunk and the rest wait for the next scan
            }
        }
        let tx_t = Instant::now();
        let gate = crate::remove::gate();
        if *gate != seen_change {
            // tracks were removed or added meanwhile: ids loaded before may be gone
            seen_change = *gate;
            changed = true;
            let carry = std::mem::take(&mut caches.carry);
            caches = Caches { carry, ..Caches::load(c)? };
            excluded = crate::remove::excluded_paths(c, source_id)?;
            if source_path(c, source_id)?.is_none() {
                st.status = "removed".into();
                st.changed = true;
                return Ok(st);
            }
        }
        let tx = c.transaction()?;
        for (j, ((path, mtime, size, prev, relink), (res, ok))) in chunk.iter().zip(parsed).enumerate() {
            if !ok && prev.is_some() {
                continue; // keeps the tags it has; the old mtime brings it back next scan
            }
            let (mut prev, mut relink) = (*prev, *relink);
            if changed {
                let p = path.to_string_lossy();
                if excluded.contains(p.as_ref()) {
                    continue;
                }
                let had = prev.is_some();
                prev = tx.query_row("SELECT id FROM tracks WHERE path = ?1", [p.as_ref()], |r| r.get(0)).optional()?;
                if had && prev.is_none() {
                    continue; // its file was deleted meanwhile (Delete file)
                }
                if let Some((old, _)) = relink {
                    let there: bool = tx.query_row("SELECT COUNT(*) FROM tracks WHERE id = ?1", [old], |r| r.get(0))?;
                    relink = relink.filter(|_| there && prev.is_none());
                }
            }
            let mut prev = match (prev, relink) {
                (None, Some((old, dur))) if parsed_duration(&res) == dur => {
                    st.relinked += 1;
                    Some(old)
                }
                _ => prev,
            };
            if prev.is_none() {
                if let Some(cands) = moved_cands.get(&(ci * CHUNK + j)) {
                    if let Some(old) = pick_moved(cands, &res) {
                        let there = !changed || tx.query_row("SELECT COUNT(*) FROM tracks WHERE id = ?1", [old], |r| r.get::<_, i64>(0))? > 0;
                        if there && moved_ids.insert(old) {
                            st.moved += 1;
                            prev = Some(old);
                        }
                    }
                }
            }
            let added = write_track(&tx, &mut caches, source_id, path, *mtime, *size, prev, None, res, &mut st)?.1;
            if added { st.added += 1 } else { st.updated += 1 }
        }
        tx.commit()?;
        drop(gate);
        st.write_ms += tx_t.elapsed().as_millis();
        st.read += chunk.len();
        progress(Progress { source_id, phase: Phase::Reading, found: st.found, read: st.read, to_read: total });
    }

    // ---- missing / restored (never delete) ----
    progress(Progress { source_id, phase: Phase::Finishing, found: st.found, read: st.read, to_read: total });
    let gate = crate::remove::gate();
    let tx = c.transaction()?;
    let before = tx.total_changes();
    {
        let mut miss = tx.prepare_cached("UPDATE tracks SET missing = 1 WHERE id = ?1 AND missing = 0")?;
        for (p, e) in &existing {
            if lost.is_none() && !seen.contains(p) && !e.missing && !moved_ids.contains(&e.id) {
                st.marked_missing += miss.execute(params![e.id])?;
            }
        }
        let mut back = tx.prepare_cached("UPDATE tracks SET missing = 0 WHERE id = ?1")?;
        for id in &restore {
            st.restored += back.execute(params![id])?;
        }
        // Albums / artists / genres no track points at any more (after re-tagging) are removed; tracks never are.
        // A source that is gone and whose tracks were all re-linked elsewhere is removed too (A9).
        caches.carry.refresh_albums(&tx)?;
        crate::repair::cleanup(&tx)?;
        st.carried = caches.carry.settle(&tx)?;
    }
    st.changed = st.added + st.updated > 0 || tx.total_changes() > before || was_away != lost.is_some_and(|l| away(l.0));
    tx.commit()?;
    drop(gate);
    if let Some((status, issue)) = lost {
        set_status(c, source_id, status, issue)?;
        st.status = status.into();
        return Ok(st);
    }
    let issue = (st.unreadable_dirs > 0).then(|| st.unreadable_dirs.to_string());
    c.execute("UPDATE sources SET status = 'ok', issue = ?2, last_scan = ?3 WHERE id = ?1", params![source_id, issue, now_ms()])?;
    st.status = "ok".into();
    st.total_ms = t0.elapsed().as_millis();
    progress(Progress { source_id, phase: Phase::Done, found: st.found, read: st.read, to_read: total });
    Ok(st)
}

/// Writes one read file: over the track `prev`, else as a new track (with the id `as_id` when a removed track comes
/// back, else one never used before). Returns its id and whether it was inserted.
#[allow(clippy::too_many_arguments)]
pub(crate) fn write_track(
    c: &Connection,
    caches: &mut Caches,
    source_id: i64,
    path: &Path,
    mtime: i64,
    size: i64,
    prev: Option<i64>,
    as_id: Option<i64>,
    res: ReadResult,
    st: &mut ScanStats,
) -> rusqlite::Result<(i64, bool)> {
    let path_s = path.to_string_lossy().to_string();
    let folder = path.parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
    // `unread`: nothing but the extension is known. A file with too many channels keeps its tags and its album.
    let (p, unsupported, unread) = match res {
        ReadResult::Ok(p) => {
            let wide = p.too_many_channels();
            st.unsupported += wide as usize;
            (p, wide, false)
        }
        ReadResult::Unsupported { codec, .. } => {
            st.unsupported += 1;
            (tags::Parsed { codec, ..Default::default() }, true, true)
        }
    };

    let was = match prev {
        Some(id) => Some(crate::carry::Carry::before(c, id)?),
        None => None,
    };
    let mut album_key = None;
    let album_id = if unread {
        None
    } else {
        let ident = album_identity(p.mb_release_group.as_deref(), p.album.as_deref(), p.album_artist.as_deref(), p.compilation, p.year, &folder);
        album_key = Some(ident.key.clone());
        Some(match caches.albums.get(&ident.key).copied() {
            Some(id) => {
                if prev.is_some() {
                    let aa = match ident.album_artist.as_deref() {
                        Some(a) => Some(caches.artist(c, a)?),
                        None => None,
                    };
                    caches.carry.album_text(&ident.key, (ident.title, aa, p.year, ident.compilation));
                }
                id
            }
            None => {
                let aa = match ident.album_artist.as_deref() {
                    Some(a) => Some(caches.artist(c, a)?),
                    None => None,
                };
                c.execute(
                    "INSERT INTO albums(gkey, title, album_artist_id, year, compilation, mb_release_group, folder) VALUES (?1,?2,?3,?4,?5,?6,?7)",
                    params![ident.key, ident.title, aa, p.year, ident.compilation, p.mb_release_group, folder],
                )?;
                let id = c.last_insert_rowid();
                caches.albums.insert(ident.key, id);
                id
            }
        })
    };
    if let Some(was) = &was {
        caches.carry.track(was, album_key.as_deref(), p.album_artist.as_deref(), &p.artists);
    }
    let genre_id = match p.genres.first() {
        Some(g) => Some(caches.genre(c, g)?),
        None => None,
    };
    let artist_text = (!p.artists.is_empty()).then(|| p.artists.join(" / "));
    let dur = p.duration_ms.map(|d| d as i64);

    let id = if let Some(id) = prev {
        c.prepare_cached(
            "UPDATE tracks SET mtime=?2, size=?3, title=?4, artist_text=?5, album_id=?6, disc=?7, track_no=?8, year=?9, genre_id=?10,
             duration_ms=?11, codec=?12, sample_rate=?13, bit_depth=?14, bitrate=?15, missing=0, unsupported=?16, source_id=?17, path=?18,
             release_type=?19, label=?20, comment=?21 WHERE id=?1",
        )?
        .execute(params![id, mtime, size, p.title, artist_text, album_id, p.disc, p.track_no, p.year, genre_id, dur, p.codec, p.sample_rate, p.bit_depth, p.bitrate, unsupported, source_id, path_s, p.release_type, p.label, p.comment])?;
        c.prepare_cached("DELETE FROM track_artists WHERE track_id = ?1")?.execute(params![id])?;
        c.prepare_cached("DELETE FROM tracks_fts WHERE rowid = ?1")?.execute(params![id])?;
        id
    } else {
        c.prepare_cached(
            "INSERT INTO tracks(source_id, path, mtime, size, title, artist_text, album_id, disc, track_no, year, genre_id, duration_ms,
             codec, sample_rate, bit_depth, bitrate, unsupported, added_at, release_type, label, comment, id)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,
                     COALESCE(?22, (SELECT MAX(v, (SELECT COALESCE(MAX(id), 0) FROM tracks)) + 1 FROM track_id_floor)))",
        )?
        .execute(params![source_id, path_s, mtime, size, p.title, artist_text, album_id, p.disc, p.track_no, p.year, genre_id, dur, p.codec, p.sample_rate, p.bit_depth, p.bitrate, unsupported, now_ms(), p.release_type, p.label, p.comment, as_id])?;
        c.last_insert_rowid()
    };
    caches.set_genres(c, id, &p.genres, prev.is_none())?;
    for (pos, a) in p.artists.iter().enumerate() {
        let aid = caches.artist(c, a)?;
        c.prepare_cached("INSERT OR IGNORE INTO track_artists(track_id, artist_id, pos) VALUES (?1, ?2, ?3)")?.execute(params![id, aid, pos as i64])?;
    }
    // Search falls back to the file name when there is no title tag.
    let stem = path.file_stem().map(|s| s.to_string_lossy().to_string());
    c.prepare_cached("INSERT INTO tracks_fts(rowid, title, artists, album, album_artist) VALUES (?1, ?2, ?3, ?4, ?5)")?.execute(params![
        id,
        p.title.clone().or(stem),
        artist_text,
        p.album,
        p.album_artist
    ])?;
    Ok((id, prev.is_none()))
}

/// Source list for the UI (Sources tab, health chip).
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceInfo {
    pub id: i64,
    pub path: String,
    pub status: String,
    pub issue: Option<String>,
    pub tracks: i64,
    pub missing: i64,
    pub unsupported: i64,
    pub albums: i64,
    pub last_scan: Option<i64>,
}

pub fn sources(c: &Connection) -> rusqlite::Result<Vec<SourceInfo>> {
    source_rows(c, "s.kind = 'folder'")
}

/// rc2-3: the hidden source of dropped files (`kind = 'files'`) as a Sources row, while it holds tracks.
pub fn dropped(c: &Connection) -> rusqlite::Result<Option<SourceInfo>> {
    Ok(source_rows(c, "s.kind = 'files'")?.into_iter().find(|s| s.tracks + s.missing + s.unsupported > 0))
}

fn source_rows(c: &Connection, filter: &str) -> rusqlite::Result<Vec<SourceInfo>> {
    let mut q = c.prepare(&format!(
        "SELECT s.id, s.path, s.status, s.issue,
           (SELECT COUNT(*) FROM tracks t WHERE t.source_id = s.id AND t.unsupported = 0),
           (SELECT COUNT(*) FROM tracks t WHERE t.source_id = s.id AND t.missing = 1),
           (SELECT COUNT(*) FROM tracks t WHERE t.source_id = s.id AND t.unsupported = 1),
           (SELECT COUNT(DISTINCT album_id) FROM tracks t WHERE t.source_id = s.id),
           s.last_scan
         FROM sources s WHERE {filter} ORDER BY s.id"
    ))?;
    let rows = q.query_map([], |r| {
        Ok(SourceInfo { id: r.get(0)?, path: r.get(1)?, status: r.get(2)?, issue: r.get(3)?, tracks: r.get(4)?, missing: r.get(5)?, unsupported: r.get(6)?, albums: r.get(7)?, last_scan: r.get(8)? })
    })?;
    rows.collect()
}

pub fn source_path(c: &Connection, id: i64) -> rusqlite::Result<Option<String>> {
    c.query_row("SELECT path FROM sources WHERE id = ?1", params![id], |r| r.get(0)).optional()
}

/// Explicit user action (S-08 "Remove"): the source and its tracks leave the library, its
/// excluded files too. Returns the removed track ids.
pub fn remove_source(c: &mut Connection, id: i64) -> rusqlite::Result<Vec<i64>> {
    let tx = c.transaction()?;
    let ids: Vec<i64> = tx.prepare("SELECT id FROM tracks WHERE source_id = ?1")?.query_map([id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    crate::remove::remove_tracks(&tx, &ids, false)?;
    tx.execute("DELETE FROM excluded_slots WHERE track_id IN (SELECT track_id FROM excluded WHERE source_id = ?1)", params![id])?;
    tx.execute("DELETE FROM excluded WHERE source_id = ?1", params![id])?;
    tx.execute("DELETE FROM sources WHERE id = ?1", params![id])?;
    tx.commit()?;
    Ok(ids)
}

/// S-09 / not found "Locate…": the source's folder is now at `new_path`. Track ids (favorites, playlists, plays)
/// are kept. A track whose file is already in the library under the new path (it was re-added: A9) is merged into
/// the old id. If the new folder lies inside another source the tracks move to it, and sources inside the new folder
/// are absorbed (A1). Returns the source to rescan.
pub fn relocate_source(c: &mut Connection, id: i64, new_path: &str) -> rusqlite::Result<i64> {
    let Some(old) = source_path(c, id)? else { return Ok(id) };
    let tx = c.transaction()?;
    let tracks: Vec<(i64, String)> = {
        let mut q = tx.prepare("SELECT id, path FROM tracks WHERE source_id = ?1")?;
        let v = q.query_map(params![id], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        v
    };
    let old_len = old.chars().count();
    for (tid, path) in tracks {
        if !crate::repair::is_within(&path, &old) {
            continue;
        }
        let moved = format!("{new_path}{}", path.chars().skip(old_len).collect::<String>());
        let other: Option<i64> = tx.query_row("SELECT id FROM tracks WHERE path = ?1 AND id <> ?2", params![moved, tid], |r| r.get(0)).optional()?;
        match other {
            Some(o) => crate::repair::merge_track(&tx, tid, o)?,
            None => {
                tx.execute("UPDATE tracks SET path = ?2 WHERE id = ?1", params![tid, moved])?;
            }
        }
    }
    let excluded: Vec<String> = tx.prepare("SELECT path FROM excluded WHERE source_id = ?1")?.query_map([id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    for path in excluded.iter().filter(|p| crate::repair::is_within(p, &old)) {
        let moved = format!("{new_path}{}", path.chars().skip(old_len).collect::<String>());
        tx.execute("UPDATE OR REPLACE excluded SET path = ?2 WHERE path = ?1", params![path, moved])?;
    }
    tx.execute("UPDATE albums SET folder = ?1 || substr(folder, length(?2) + 1) WHERE substr(folder, 1, length(?2)) = ?2", params![new_path, old])?;
    // folder-based album keys (cascade step 4 and the folder + album fallback) follow the new path
    tx.execute(
        "UPDATE OR IGNORE albums SET gkey = replace(gkey, ?1, ?2) WHERE gkey LIKE 'dir:%' OR gkey LIKE 'fa:%'",
        params![fold(&old), fold(new_path)],
    )?;
    // album favorites and pins refer to albums by grouping key: they follow too
    tx.execute("UPDATE OR IGNORE fav_albums SET gkey = replace(gkey, ?1, ?2) WHERE gkey LIKE 'dir:%' OR gkey LIKE 'fa:%'", params![fold(&old), fold(new_path)])?;
    tx.execute("UPDATE pins SET ref = replace(ref, ?1, ?2) WHERE kind = 'album' AND (ref LIKE 'dir:%' OR ref LIKE 'fa:%')", params![fold(&old), fold(new_path)])?;
    let others: Vec<crate::repair::SourceRow> = crate::repair::source_rows(&tx)?.into_iter().filter(|s| s.id != id).collect();
    let target = if let Some(parent) = others.iter().find(|s| crate::repair::is_within(new_path, &s.path)) {
        crate::repair::absorb(&tx, id, parent.id)?;
        parent.id
    } else {
        for s in others.iter().filter(|s| crate::repair::is_within(&s.path, new_path)) {
            crate::repair::absorb(&tx, s.id, id)?;
        }
        tx.execute("UPDATE sources SET path = ?2, status = 'scanning' WHERE id = ?1", params![id, new_path])?;
        id
    };
    crate::remove::adopt_loose(&tx, target, new_path)?;
    crate::collections::renumber_all(&tx)?;
    crate::repair::cleanup(&tx)?;
    tx.commit()?;
    Ok(target)
}

/// Properties dialog: everything the library knows about one file (only fields that exist are shown).
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Properties {
    pub id: i64,
    pub path: String,
    pub size: i64,
    pub modified: i64,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub album_artist: Option<String>,
    pub year: Option<i64>,
    pub genre: Option<String>,
    pub disc: Option<i64>,
    pub track_no: Option<i64>,
    pub duration_ms: Option<i64>,
    pub codec: Option<String>,
    pub sample_rate: Option<i64>,
    pub bit_depth: Option<i64>,
    pub bitrate: Option<i64>,
    pub added_at: i64,
    pub plays: i64,
    pub last_played: Option<i64>,
    pub missing: bool,
    pub unsupported: bool,
}

pub fn properties(c: &Connection, id: i64) -> rusqlite::Result<Option<Properties>> {
    c.query_row(
        "SELECT t.id, t.path, t.size, t.mtime, t.title, t.artist_text, al.title, aa.name, t.year, g.name, t.disc, t.track_no,
                t.duration_ms, t.codec, t.sample_rate, t.bit_depth, t.bitrate, t.added_at,
                (SELECT COUNT(*) FROM play_events WHERE track_id = t.id), (SELECT MAX(played_at) FROM play_events WHERE track_id = t.id),
                t.missing, t.unsupported
         FROM tracks t LEFT JOIN albums al ON al.id = t.album_id LEFT JOIN artists aa ON aa.id = al.album_artist_id
         LEFT JOIN genres g ON g.id = t.genre_id WHERE t.id = ?1",
        params![id],
        |r| {
            Ok(Properties {
                id: r.get(0)?, path: r.get(1)?, size: r.get(2)?, modified: r.get(3)?, title: r.get(4)?, artist: r.get(5)?, album: r.get(6)?,
                album_artist: r.get(7)?, year: r.get(8)?, genre: r.get(9)?, disc: r.get(10)?, track_no: r.get(11)?, duration_ms: r.get(12)?,
                codec: r.get(13)?, sample_rate: r.get(14)?, bit_depth: r.get(15)?, bitrate: r.get::<_, Option<i64>>(16)?.filter(|b| *b > 0),
                added_at: r.get(17)?, plays: r.get(18)?, last_played: r.get(19)?, missing: r.get::<_, i64>(20)? != 0, unsupported: r.get::<_, i64>(21)? != 0,
            })
        },
    )
    .optional()
}

/// Missing files (title-bar chip list, S-06).
pub fn missing(c: &Connection, limit: usize) -> rusqlite::Result<Vec<(i64, String, Option<String>, String)>> {
    let mut q = c.prepare("SELECT id, COALESCE(title, path), artist_text, path FROM tracks WHERE missing = 1 ORDER BY artist_text, title LIMIT ?1")?;
    let rows = q.query_map(params![limit as i64], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
    rows.collect()
}

/// S-06 "Locate…": point a missing track at a file the user picked. The track keeps its id, favorite and play
/// history. If that file was already scanned as its own (new) track, that newer row is merged into this one.
/// Returns the source id to rescan, or an error message for the user.
pub fn relink(c: &mut Connection, id: i64, new_path: &str) -> Result<i64, String> {
    let sources = sources(c).map_err(|e| e.to_string())?;
    let src = sources
        .iter()
        .filter(|s| crate::repair::is_within(new_path, &s.path))
        .max_by_key(|s| s.path.len())
        .ok_or("outside-sources")?;
    let _gate = crate::remove::gate_for_change(); // a running scan holds ids this may take away
    let tx = c.transaction().map_err(|e| e.to_string())?;
    let dup: Option<i64> = tx.query_row("SELECT id FROM tracks WHERE path = ?1 AND id <> ?2", params![new_path, id], |r| r.get(0)).optional().map_err(|e| e.to_string())?;
    if let Some(d) = dup {
        crate::repair::merge_track(&tx, id, d).map_err(|e| e.to_string())?;
    }
    // mtime 0 forces the next scan to re-read this file's tags
    tx.execute("UPDATE tracks SET path = ?2, source_id = ?3, mtime = 0, missing = 0 WHERE id = ?1", params![id, new_path, src.id]).map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(src.id)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A valid 16-bit mono WAV of `ms` milliseconds (lofty reads its duration).
    fn wav(path: &Path, ms: u32) {
        let rate = 8000u32;
        let n = rate * ms / 1000;
        let mut b = Vec::new();
        b.extend_from_slice(b"RIFF");
        b.extend_from_slice(&(36 + n * 2).to_le_bytes());
        b.extend_from_slice(b"WAVEfmt ");
        b.extend_from_slice(&16u32.to_le_bytes());
        b.extend_from_slice(&1u16.to_le_bytes());
        b.extend_from_slice(&1u16.to_le_bytes());
        b.extend_from_slice(&rate.to_le_bytes());
        b.extend_from_slice(&(rate * 2).to_le_bytes());
        b.extend_from_slice(&2u16.to_le_bytes());
        b.extend_from_slice(&16u16.to_le_bytes());
        b.extend_from_slice(b"data");
        b.extend_from_slice(&(n * 2).to_le_bytes());
        b.resize(b.len() + (n * 2) as usize, 0);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, b).unwrap();
    }

    /// A WAV of `ms` milliseconds with title, artist and album tags.
    fn tagged(path: &Path, ms: u32, title: &str) {
        use lofty::config::WriteOptions;
        use lofty::prelude::*;
        use lofty::tag::{Tag, TagType};
        wav(path, ms);
        let mut t = Tag::new(TagType::Id3v2);
        t.set_title(title.into());
        t.set_artist("Ann".into());
        t.set_album("Sea".into());
        t.save_to_path(path, WriteOptions::default()).unwrap();
    }

    /// 1.4-A (R-02): a file moved to another folder, or renamed, keeps its track (favorite, rating, id). Two
    /// identical files moved together link to neither; a file of the same size and length but another title stays new.
    #[test]
    fn moved_and_renamed_files_keep_their_track() {
        let dir = std::env::temp_dir().join(format!("xcmp-mv-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let root = dir.join("lib");
        tagged(&root.join("A").join("01.wav"), 1200, "Tide");
        tagged(&root.join("A").join("02.wav"), 1300, "Reef");
        tagged(&root.join("C").join("a.wav"), 1400, "Twin");
        tagged(&root.join("C").join("b.wav"), 1400, "Twin");
        tagged(&root.join("E").join("e.wav"), 1500, "Gull");
        let mut c = crate::db::open(&dir.join("library.db")).unwrap();
        let paused = AtomicBool::new(false);
        let s = add_source(&c, &root.to_string_lossy()).unwrap();
        scan_source(&mut c, s, &root, true, &paused, &|_| {}).unwrap();
        let id_of = |c: &Connection, p: &Path| -> Option<i64> { c.query_row("SELECT id FROM tracks WHERE path = ?1", [p.to_string_lossy()], |r| r.get(0)).optional().unwrap() };
        let (tide, reef, gull) = (id_of(&c, &root.join("A").join("01.wav")).unwrap(), id_of(&c, &root.join("A").join("02.wav")).unwrap(), id_of(&c, &root.join("E").join("e.wav")).unwrap());
        c.execute("INSERT INTO favorites(track_id, added_at) VALUES (?1, 0)", params![tide]).unwrap();
        c.execute("UPDATE tracks SET rating = 5 WHERE id = ?1", params![tide]).unwrap();

        std::fs::create_dir_all(root.join("B")).unwrap();
        std::fs::create_dir_all(root.join("D")).unwrap();
        std::fs::rename(root.join("A").join("01.wav"), root.join("B").join("Tide.wav")).unwrap(); // moved
        std::fs::rename(root.join("A").join("02.wav"), root.join("A").join("02 Reef.wav")).unwrap(); // renamed in place
        std::fs::rename(root.join("C").join("a.wav"), root.join("D").join("a.wav")).unwrap(); // twins moved together
        std::fs::rename(root.join("C").join("b.wav"), root.join("D").join("b.wav")).unwrap();
        std::fs::remove_file(root.join("E").join("e.wav")).unwrap();
        tagged(&root.join("E").join("f.wav"), 1500, "Tern"); // same size and length, another title
        let st = scan_source(&mut c, s, &root, false, &paused, &|_| {}).unwrap();

        assert_eq!(st.moved, 2, "{st:?}");
        assert_eq!(id_of(&c, &root.join("B").join("Tide.wav")), Some(tide));
        assert_eq!(id_of(&c, &root.join("A").join("02 Reef.wav")), Some(reef));
        let (fav, rating, missing): (i64, i64, i64) = c
            .query_row("SELECT (SELECT COUNT(*) FROM favorites WHERE track_id = ?1), rating, missing FROM tracks WHERE id = ?1", params![tide], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .unwrap();
        assert_eq!((fav, rating, missing), (1, 5, 0));
        // the twins and the other title are new tracks; their old rows are missing, never re-used
        let twin_new: Vec<i64> = [root.join("D").join("a.wav"), root.join("D").join("b.wav")].iter().map(|p| id_of(&c, p).unwrap()).collect();
        assert!(twin_new.iter().all(|id| *id != tide && *id != reef));
        assert_ne!(id_of(&c, &root.join("E").join("f.wav")), Some(gull));
        let missing: i64 = c.query_row("SELECT COUNT(*) FROM tracks WHERE missing = 1", [], |r| r.get(0)).unwrap();
        assert_eq!(missing, 3, "two twins and Gull");
        // a later scan finds nothing to do
        let st = scan_source(&mut c, s, &root, false, &paused, &|_| {}).unwrap();
        assert_eq!((st.moved, st.added), (0, 0));
        let _ = std::fs::remove_dir_all(&dir);
    }

    struct Lib {
        dir: PathBuf,
        root: PathBuf,
        c: Connection,
        source: i64,
    }
    /// A scanned library of A/01.wav "Tide" and B/02.wav "Reef".
    fn small(name: &str) -> Lib {
        let dir = std::env::temp_dir().join(format!("xcmp-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let root = dir.join("lib");
        tagged(&root.join("A").join("01.wav"), 1200, "Tide");
        tagged(&root.join("B").join("02.wav"), 1300, "Reef");
        let mut c = crate::db::open(&dir.join("library.db")).unwrap();
        let source = add_source(&c, &root.to_string_lossy()).unwrap();
        scan_source(&mut c, source, &root, true, &AtomicBool::new(false), &|_| {}).unwrap();
        Lib { dir, root, c, source }
    }
    /// (title, missing) of every track, by path; the source's status.
    fn state(l: &Lib) -> (Vec<(Option<String>, i64)>, String) {
        let t = l.c.prepare("SELECT title, missing FROM tracks ORDER BY path").unwrap().query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().map(|r| r.unwrap()).collect();
        (t, l.c.query_row("SELECT status FROM sources WHERE id = ?1", [l.source], |r| r.get(0)).unwrap())
    }
    fn both_there() -> Vec<(Option<String>, i64)> {
        vec![(Some("Tide".into()), 0), (Some("Reef".into()), 0)]
    }

    /// M1: the source goes away between the first look and the walk: its tracks are not missing, the source is.
    #[test]
    fn a_source_lost_during_the_walk_marks_nothing_missing() {
        let mut l = small("lost-walk");
        let (root, away) = (l.root.clone(), l.dir.join("away"));
        let st = scan_source(&mut l.c, l.source, &root, false, &AtomicBool::new(false), &|p| {
            if p.phase == Phase::Walking && root.exists() {
                std::fs::rename(&root, &away).unwrap();
            }
        })
        .unwrap();
        assert_eq!((state(&l), st.status.as_str()), ((both_there(), "not_found".into()), "not_found"));
        let _ = std::fs::remove_dir_all(&l.dir);
    }

    /// M1: it goes away while tags are read: the files not read keep the tags they had, and are read next time.
    #[test]
    fn a_source_lost_while_reading_keeps_its_tags() {
        let mut l = small("lost-read");
        let (root, away) = (l.root.clone(), l.dir.join("away"));
        let go = AtomicBool::new(false);
        l.c.execute("UPDATE tracks SET mtime = 1", []).unwrap(); // both look changed
        let st = scan_source(&mut l.c, l.source, &root, false, &go, &|p| {
            if p.phase == Phase::Reading && root.exists() {
                std::fs::rename(&root, &away).unwrap();
            }
        })
        .unwrap();
        assert_eq!((state(&l), st.status.as_str()), ((both_there(), "not_found".into()), "not_found"));
        std::fs::rename(&away, &root).unwrap();
        let st = scan_source(&mut l.c, l.source, &root, false, &go, &|_| {}).unwrap();
        assert_eq!((state(&l), st.updated), ((both_there(), "ok".into()), 2));
        let _ = std::fs::remove_dir_all(&l.dir);
    }

    /// M1: a folder that can't be listed says nothing about its files. A file gone from a readable one is missing.
    #[test]
    #[cfg(windows)]
    fn tracks_in_an_unreadable_folder_are_not_missing() {
        let mut l = small("locked");
        let locked = l.root.join("A");
        let icacls = |args: &[&str]| assert!(std::process::Command::new("icacls").arg(&locked).args(args).output().unwrap().status.success());
        std::fs::remove_file(l.root.join("B").join("02.wav")).unwrap();
        icacls(&["/deny", "*S-1-1-0:(RD)"]);
        let st = scan_source(&mut l.c, l.source, &l.root, false, &AtomicBool::new(false), &|_| {});
        icacls(&["/remove:d", "*S-1-1-0"]);
        let st = st.unwrap();
        assert_eq!(st.unreadable_dirs, 1, "{st:?}");
        assert_eq!(state(&l), (vec![(Some("Tide".into()), 0), (Some("Reef".into()), 1)], "ok".into()));
        let _ = std::fs::remove_dir_all(&l.dir);
    }

    /// M2: Locate on a file in "Music2" is outside the source "Music"; one the library has already is merged whole.
    #[test]
    fn locating_a_file_merges_everything() {
        let mut l = small("relink");
        let id = |c: &Connection, title: &str| -> i64 { c.query_row("SELECT id FROM tracks WHERE title = ?1", [title], |r| r.get(0)).unwrap() };
        let (old, dup) = (id(&l.c, "Tide"), id(&l.c, "Reef"));
        let next_door = format!("{}2\\x.wav", l.root.to_string_lossy());
        assert_eq!(relink(&mut l.c, old, &next_door).unwrap_err(), "outside-sources");
        l.c.execute_batch(&format!(
            "UPDATE tracks SET rating = 4, rated_at = 77 WHERE id = {dup}; INSERT INTO favorites VALUES ({dup}, 5);
             INSERT INTO genres(id, name, fold) VALUES (1, 'Rock', 'rock'); INSERT INTO track_genres VALUES ({dup}, 1, 0);"
        ))
        .unwrap();
        let before = *crate::remove::gate();
        relink(&mut l.c, old, &l.root.join("B").join("02.wav").to_string_lossy()).unwrap();
        assert!(*crate::remove::gate() > before, "a running scan is told");
        let row: (i64, i64, i64, String) = l.c.query_row("SELECT id, rating, rated_at, title FROM tracks", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))).unwrap();
        assert_eq!(row, (old, 4, 77, "Reef".into()));
        assert_eq!(l.c.query_row("SELECT track_id FROM favorites", [], |r| r.get::<_, i64>(0)).unwrap(), old);
        assert_eq!(l.c.query_row("SELECT group_concat(track_id) FROM track_genres", [], |r| r.get::<_, String>(0)).unwrap(), old.to_string());
        let _ = std::fs::remove_dir_all(&l.dir);
    }

    /// A9: the source folder is renamed and added again under its parent. The new files re-use the old ids.
    #[test]
    fn renamed_source_relinks_old_ids() {
        let dir = std::env::temp_dir().join(format!("xcmp-scan-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let old_root = dir.join("v3").join("Album");
        wav(&old_root.join("01.wav"), 1200);
        wav(&old_root.join("02.wav"), 1500);
        let mut c = crate::db::open(&dir.join("library.db")).unwrap();
        let paused = AtomicBool::new(false);
        let s1 = add_source(&c, &old_root.to_string_lossy()).unwrap();
        scan_source(&mut c, s1, &old_root, true, &paused, &|_| {}).unwrap();
        let ids: Vec<i64> = c.prepare("SELECT id FROM tracks ORDER BY path").unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect();
        c.execute("INSERT INTO favorites(track_id, added_at) VALUES (?1, 0)", params![ids[0]]).unwrap();
        // rename v3 → v31; the old source is now not found (drive present)
        std::fs::rename(dir.join("v3"), dir.join("v31")).unwrap();
        let st = scan_source(&mut c, s1, &old_root, false, &paused, &|_| {}).unwrap();
        assert_eq!(st.status, "not_found");
        let new_root = dir.join("v31");
        let s2 = add_source(&c, &new_root.to_string_lossy()).unwrap();
        let st = scan_source(&mut c, s2, &new_root, false, &paused, &|_| {}).unwrap();
        assert_eq!((st.relinked, st.added), (2, 0));
        let after: Vec<(i64, i64)> = c.prepare("SELECT id, source_id FROM tracks ORDER BY path").unwrap().query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().map(|r| r.unwrap()).collect();
        assert_eq!(after, vec![(ids[0], s2), (ids[1], s2)]);
        assert_eq!(c.query_row("SELECT COUNT(*) FROM favorites WHERE track_id = ?1", params![ids[0]], |r| r.get::<_, i64>(0)).unwrap(), 1);
        // the old source had nothing left and is gone
        assert_eq!(c.query_row("SELECT COUNT(*) FROM sources", [], |r| r.get::<_, i64>(0)).unwrap(), 1);
    }

    /// M8: a scan that finds the library as it was says so; every kind of change is noticed.
    #[test]
    fn a_scan_that_changed_nothing_says_so() {
        let mut l = small("unchanged");
        let scan = |l: &mut Lib| {
            let root = l.root.clone();
            scan_source(&mut l.c, l.source, &root, false, &AtomicBool::new(false), &|_| {}).unwrap().changed
        };
        assert!(!scan(&mut l) && !scan(&mut l));
        let reef = l.root.join("B").join("02.wav");
        let aside = l.dir.join("aside.wav");
        std::fs::rename(&reef, &aside).unwrap();
        assert!(scan(&mut l), "a file is gone");
        assert!(!scan(&mut l));
        std::fs::rename(&aside, &reef).unwrap();
        assert!(scan(&mut l), "it is back");
        assert!(!scan(&mut l));
        tagged(&reef, 1400, "Reef 2");
        assert!(scan(&mut l), "it has other tags");
        tagged(&l.root.join("C").join("03.wav"), 1500, "Kelp");
        assert!(scan(&mut l), "a new file");
        assert!(!scan(&mut l));
        let away = l.dir.join("away");
        std::fs::rename(&l.root, &away).unwrap();
        assert!(scan(&mut l), "the folder is gone");
        assert!(!scan(&mut l), "still gone");
        std::fs::rename(&away, &l.root).unwrap();
        assert!(scan(&mut l), "the folder is back");
        assert!(!scan(&mut l));
        l.c.execute("INSERT INTO albums(gkey, title, folder) VALUES ('left', 'Left over', 'x')", []).unwrap();
        assert!(scan(&mut l), "an empty album was tidied away");
        let _ = std::fs::remove_dir_all(&l.dir);
    }

    /// A1: Locate… onto a folder whose files were already re-added: one id per file, the old one.
    #[test]
    fn locate_merges_into_old_ids() {
        let dir = std::env::temp_dir().join(format!("xcmp-loc-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let old_root = dir.join("A");
        wav(&old_root.join("01.wav"), 1000);
        let mut c = crate::db::open(&dir.join("library.db")).unwrap();
        let paused = AtomicBool::new(false);
        let s1 = add_source(&c, &old_root.to_string_lossy()).unwrap();
        scan_source(&mut c, s1, &old_root, true, &paused, &|_| {}).unwrap();
        let old_id: i64 = c.query_row("SELECT id FROM tracks", [], |r| r.get(0)).unwrap();
        std::fs::rename(&old_root, dir.join("B")).unwrap();
        // a duplicate exists already (added before this fix): insert it by hand under a second source
        let new_root = dir.join("B");
        c.execute("UPDATE sources SET status = 'not_found' WHERE id = ?1", params![s1]).unwrap();
        let s2 = add_source(&c, &new_root.to_string_lossy()).unwrap();
        c.execute("INSERT INTO tracks(source_id, path, mtime, size, added_at) VALUES (?1, ?2, 0, 1, 0)", params![s2, new_root.join("01.wav").to_string_lossy()]).unwrap();
        let target = relocate_source(&mut c, s1, &new_root.to_string_lossy()).unwrap();
        assert_eq!(target, s2); // the new folder is a source already: the tracks move to it
        let rows: Vec<i64> = c.prepare("SELECT id FROM tracks").unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect();
        assert_eq!(rows, vec![old_id]);
    }
}
