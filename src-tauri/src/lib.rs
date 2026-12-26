pub mod albums;
pub mod art;
pub mod artists;
pub mod collections;
pub mod favorites;
pub mod habits;
pub mod home;
pub mod lyrics;
pub mod m3u;
pub mod audio;
pub mod browse;
pub mod carry;
pub mod channels;
pub mod classify;
pub mod db;
pub mod desktop;
pub mod media;
pub mod taskbar;
pub mod details;
pub mod identity;
pub mod lanes;
pub mod library;
pub mod player;
pub mod queue;
pub mod rating;
pub mod open;
pub mod remove;
pub mod repair;
pub mod userdata;
pub mod retag;
pub mod scan;
pub mod tags;
pub mod trash;
pub mod dropped;
pub mod versions;
pub mod lists;
pub mod smart;

use library::{Library, Row, SortSpec, ViewInfo};
use notify_debouncer_full::{new_debouncer, notify::RecursiveMode, DebounceEventResult};
use scan::{Progress, SourceInfo};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::collections::VecDeque;
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager, State};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ScanJob {
    /// Boot / manual rescan of every source (incremental unless `cold`).
    All { cold: bool },
    Source { id: i64, cold: bool },
    /// 1.1: the one-time tag re-read after the v6 migration, then the one-time channel check (no-ops when done).
    Retag,
}

/// M8: adds a job to the ones still waiting. One that a waiting job covers is not run twice: a big copy reports changes
/// in the same folder every few seconds.
fn add_job(queue: &mut VecDeque<ScanJob>, job: ScanJob) {
    for q in queue.iter_mut() {
        match (q, job) {
            (ScanJob::All { cold: c }, ScanJob::All { cold }) => {
                *c |= cold;
                return;
            }
            (ScanJob::Source { id: i, cold: c }, ScanJob::Source { id, cold }) if *i == id => {
                *c |= cold;
                return;
            }
            (ScanJob::All { cold: c }, ScanJob::Source { cold, .. }) if *c || !cold => return,
            (ScanJob::Retag, ScanJob::Retag) => return,
            _ => {}
        }
    }
    queue.push_back(job);
}

static ART: std::sync::OnceLock<Arc<art::ArtService>> = std::sync::OnceLock::new();

/// `xcart://localhost/album/<id>?s=<px>` (WebView2: `http://xcart.localhost/album/<id>?s=<px>`).
/// A negative id is a file outside the library (temporary queue entry).
/// 200 JPEG Â· 404 no art (disc placeholder) Â· 503 not now (scan running / queue full: ask again later).
fn art_protocol(req: tauri::http::Request<Vec<u8>>, responder: tauri::UriSchemeResponder) {
    let uri = req.uri();
    let id = uri.path().trim_end_matches('/').rsplit('/').next().and_then(|s| s.parse::<i64>().ok());
    let px = uri.query().and_then(|q| q.split('&').find_map(|kv| kv.strip_prefix("s="))).and_then(|s| s.parse::<u32>().ok()).unwrap_or(256);
    let respond = move |status: u16, body: Vec<u8>, cache: &str| {
        let r = tauri::http::Response::builder()
            .status(status)
            .header("Content-Type", if status == 200 { "image/jpeg" } else { "text/plain" })
            .header("Cache-Control", cache)
            .header("Access-Control-Allow-Origin", "*")
            .body(body)
            .unwrap();
        responder.respond(r);
    };
    let (Some(id), Some(svc)) = (id, ART.get()) else { return respond(404, vec![], "no-store") };
    // temporary ids start again at -1 in the next run: the WebView must not keep their images
    let keep = move |c: &'static str| if id < 0 { "no-store" } else { c };
    svc.request(
        id,
        px,
        Box::new(move |reply| match reply {
            art::Reply::Image(b) => respond(200, b, keep("max-age=300")),
            art::Reply::None => respond(404, vec![], keep("max-age=60")),
            art::Reply::Later => respond(503, vec![], "no-store"),
        }),
    );
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ArtStats {
    made: u64,
    hits: u64,
    none: u64,
    dropped: u64,
    later: u64,
    made_ms_p50: f64,
    made_ms_p95: f64,
    made_ms_max: f64,
    cache_bytes: u64,
    cache_dir: String,
}

#[tauri::command]
fn art_stats() -> Option<ArtStats> {
    use std::sync::atomic::Ordering::Relaxed;
    let s = ART.get()?;
    let mut us = s.stats.made_us.lock().unwrap().clone();
    us.sort_unstable();
    let pct = |p: f64| if us.is_empty() { 0.0 } else { us[((us.len() - 1) as f64 * p) as usize] as f64 / 1000.0 };
    Some(ArtStats {
        made: s.stats.made.load(Relaxed),
        hits: s.stats.hits.load(Relaxed),
        none: s.stats.none.load(Relaxed),
        dropped: s.stats.dropped.load(Relaxed),
        later: s.stats.later.load(Relaxed),
        made_ms_p50: pct(0.5),
        made_ms_p95: pct(0.95),
        made_ms_max: pct(1.0),
        cache_bytes: s.cache_bytes(),
        cache_dir: s.cache_dir().to_string_lossy().to_string(),
    })
}

/// Settings â€º Library â€º Artwork cache: bytes on disk.
#[tauri::command]
async fn art_cache_size() -> u64 {
    tauri::async_runtime::spawn_blocking(|| ART.get().map(|a| a.cache_bytes()).unwrap_or(0)).await.unwrap_or(0)
}

/// Settings â€º Library â€º Clear artwork cache: bytes freed.
#[tauri::command]
async fn art_cache_clear() -> u64 {
    tauri::async_runtime::spawn_blocking(|| ART.get().map(|a| a.clear_cache()).unwrap_or(0)).await.unwrap_or(0)
}

struct AppState {
    lib: Arc<Library>,
    player: player::Player,
    jobs: Sender<ScanJob>,
    paused: Arc<AtomicBool>,
    progress: Arc<Mutex<Option<Progress>>>,
}

type Res<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Status {
    total: usize,
    sources: Vec<SourceInfo>,
    scanning: Option<Progress>,
    paused: bool,
    /// playable tracks that lie in no library folder (dropped files)
    loose: i64,
    /// rc2-3: the dropped-files source as a Sources row (Rescan, Remove), while it holds tracks
    dropped: Option<SourceInfo>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct RowsReply {
    view_id: u64,
    start: usize,
    rows: Vec<Row>,
    ms: f64,
}

#[tauri::command]
fn library_status(st: State<AppState>) -> Res<Status> {
    let c = db::open_reader(st.lib.db_path()).map_err(err)?;
    Ok(Status {
        total: st.lib.total(),
        loose: remove::loose_count(&c).map_err(err)?,
        sources: scan::sources(&c).map_err(err)?,
        dropped: scan::dropped(&c).map_err(err)?,
        scanning: st.progress.lock().unwrap().clone(),
        paused: st.paused.load(Ordering::Relaxed),
    })
}

#[tauri::command(rename_all = "camelCase")]
fn library_query(st: State<AppState>, sort: SortSpec, filter: String, hide_unavailable: bool, block_start: usize, n: usize) -> Res<ViewInfo> {
    st.lib.query(sort, &filter, hide_unavailable, block_start, n).map_err(err)
}

// ---------- Browse (1.1 Stage B, CR-03) ----------

/// Browse group kinds for Play all / Shuffle: "albumArtist" (CR-04 artist key), "genre", "decade".
fn browse_kind(kind: &str) -> Option<browse::GroupKind> {
    match kind {
        "albumArtist" => Some(browse::GroupKind::Artists),
        "genre" => Some(browse::GroupKind::Genres),
        "decade" => Some(browse::GroupKind::Decades),
        _ => None,
    }
}

#[tauri::command(rename_all = "camelCase")]
#[allow(clippy::too_many_arguments)]
fn browse_query(st: State<AppState>, sort: SortSpec, grouped: bool, narrow: library::Narrow, filter: String, hide_unavailable: bool, block_start: usize, n: usize) -> Res<ViewInfo> {
    st.lib.query_browse(sort, grouped, narrow, &filter, hide_unavailable, None, block_start, n).map_err(err)
}

#[tauri::command]
fn browse_summary(st: State<AppState>, quality: u8) -> browse::BrowseSummary {
    st.lib.browse_summary(quality)
}

#[tauri::command]
fn browse_groups(st: State<AppState>, kind: browse::GroupKind, quality: u8, sort: browse::GroupSort, dir: i8, filter: String) -> Res<browse::GroupsView> {
    st.lib.browse_groups(kind, quality, sort, dir, &filter).map_err(err)
}

#[tauri::command]
fn browse_group(st: State<AppState>, kind: browse::GroupKind, key: i64) -> Res<Option<browse::GroupPage>> {
    st.lib.browse_group(kind, key).map_err(err)
}

#[tauri::command]
fn album_heads(st: State<AppState>, ids: Vec<i64>) -> Res<Vec<browse::AlbumHead>> {
    st.lib.album_heads(&ids).map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn track_genres(st: State<AppState>, track_id: i64) -> Res<Vec<browse::GenreRef>> {
    st.lib.track_genres(track_id).map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn library_rows(st: State<AppState>, view_id: u64, start: usize, n: usize) -> Res<RowsReply> {
    let t = Instant::now();
    let rows = st.lib.rows(view_id, start, n).map_err(err)?;
    Ok(RowsReply { view_id, start, rows, ms: t.elapsed().as_secs_f64() * 1000.0 })
}

/// Binary row window for the scroll path (see Library::rows_bin).
#[tauri::command(rename_all = "camelCase")]
fn library_rows_bin(st: State<AppState>, view_id: u64, start: usize, n: usize) -> Res<tauri::ipc::Response> {
    st.lib.rows_bin(view_id, start, n).map(tauri::ipc::Response::new).map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn library_ids(st: State<AppState>, view_id: u64, start: usize, end: usize) -> Vec<i64> {
    st.lib.ids(view_id, start, end)
}

#[tauri::command(rename_all = "camelCase")]
fn library_follow(st: State<AppState>, from_view: u64, to_view: u64, at: Vec<i64>) -> Vec<i64> {
    st.lib.follow(from_view, to_view, &at)
}

#[tauri::command]
fn source_add(st: State<AppState>, path: String) -> Res<i64> {
    let mut c = db::open(st.lib.db_path()).map_err(err)?;
    // A1: a folder inside a source is already in the library (one file = one track id): refuse with a message.
    if let Some(p) = repair::containing_source(&c, &path).map_err(err)? {
        return Err(if repair::norm(&p.path) == repair::norm(&path) { "source-exists".into() } else { format!("source-inside:{}", p.path) });
    }
    // A folder that contains sources absorbs them: their tracks (ids, favorites, playlists) move to the new source.
    let tx = c.transaction().map_err(err)?;
    let id = scan::add_source(&tx, &path).map_err(err)?;
    for s in repair::source_rows(&tx).map_err(err)?.into_iter().filter(|s| s.id != id && repair::is_within(&s.path, &path)) {
        repair::absorb(&tx, s.id, id).map_err(err)?;
    }
    remove::adopt_loose(&tx, id, &path).map_err(err)?;
    tx.commit().map_err(err)?;
    st.jobs.send(ScanJob::Source { id, cold: false }).map_err(err)?;
    Ok(id)
}

/// Remove source confirm: what leaves the library with it (tracks, favorites, playlist entries).
#[tauri::command]
fn source_impact(st: State<AppState>, id: i64) -> Res<(i64, i64, i64)> {
    let c = db::open_reader(st.lib.db_path()).map_err(err)?;
    c.query_row(
        "SELECT (SELECT COUNT(*) FROM tracks WHERE source_id = ?1),
                (SELECT COUNT(*) FROM favorites f JOIN tracks t ON t.id = f.track_id WHERE t.source_id = ?1),
                (SELECT COUNT(*) FROM playlist_items p JOIN tracks t ON t.id = p.track_id WHERE t.source_id = ?1)",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )
    .map_err(err)
}

/// Settings â€º Library â€º Rescan (one source).
#[tauri::command]
fn source_rescan(st: State<AppState>, id: i64) -> Res<()> {
    st.jobs.send(ScanJob::Source { id, cold: false }).map_err(err)
}

#[tauri::command]
fn source_remove(app: tauri::AppHandle, st: State<AppState>, id: i64) -> Res<()> {
    let mut c = db::open(st.lib.db_path()).map_err(err)?;
    let ids = {
        let _g = remove::gate_for_change();
        scan::remove_source(&mut c, id).map_err(err)?
    };
    st.player.forget(&ids);
    st.lib.rebuild().map_err(err)?;
    let _ = app.emit("library-changed", st.lib.total());
    Ok(())
}

// ---------- Remove from library (Stage R) ----------

/// What leaves with these tracks, for the confirm dialog.
#[tauri::command(async)]
fn library_remove_impact(st: State<AppState>, ids: Vec<i64>) -> Res<remove::Impact> {
    remove::impact(&db::open_reader(st.lib.db_path()).map_err(err)?, &ids).map_err(err)
}

/// Removes tracks from the library (never from the disk) and keeps their paths out of later scans.
#[tauri::command(async)]
fn library_remove(app: tauri::AppHandle, st: State<AppState>, ids: Vec<i64>) -> Res<()> {
    let mut c = db::open(st.lib.db_path()).map_err(err)?;
    {
        let _g = remove::gate_for_change();
        let tx = c.transaction().map_err(err)?;
        remove::remove_tracks(&tx, &ids, true).map_err(err)?;
        tx.commit().map_err(err)?;
    }
    st.player.forget(&ids);
    st.lib.rebuild().map_err(err)?;
    let _ = app.emit("library-changed", st.lib.total());
    Ok(())
}

/// What Delete file moves and what leaves the library with it. Missing and offline tracks are left out.
#[tauri::command(async)]
fn library_delete_impact(st: State<AppState>, ids: Vec<i64>) -> Res<remove::DeleteImpact> {
    remove::delete_impact(&db::open_reader(st.lib.db_path()).map_err(err)?, &ids).map_err(err)
}

/// One deletion at a time.
static DELETING: Mutex<()> = Mutex::new(());

/// Moves the tracks' files to the Recycle Bin, then those tracks leave the library. Files that can't go there stay.
#[tauri::command(async)]
fn library_delete_files(app: tauri::AppHandle, st: State<AppState>, ids: Vec<i64>) -> Res<remove::DeleteReport> {
    let _one = DELETING.lock().unwrap_or_else(|e| e.into_inner());
    let mut c = db::open(st.lib.db_path()).map_err(err)?;
    let busy = st.player.begin_delete(&ids);
    let rep = trash::on_shell_thread(|| {
        remove::delete_files(&mut c, &ids, &busy, &trash::recycle, &|done, total| {
            let _ = app.emit("delete-progress", (done, total));
        })
    });
    st.player.end_delete();
    let rep = rep.map_err(err)?;
    if !rep.recycled.is_empty() {
        st.player.forget(&rep.recycled);
        st.lib.rebuild().map_err(err)?;
        let _ = app.emit("library-changed", st.lib.total());
    }
    Ok(rep)
}

/// Files and folders dropped on the window join the library and play, or go to Up next (`queue`).
#[tauri::command(rename_all = "camelCase", async)]
fn library_drop(app: tauri::AppHandle, st: State<AppState>, paths: Vec<PathBuf>, queue: bool, first_run: bool) -> Res<dropped::DropReport> {
    let mut c = db::open(st.lib.db_path()).map_err(err)?;
    let rep = dropped::add(&mut c, &paths, first_run, &|done, total| {
        let _ = app.emit("drop-progress", (done, total));
    })
    .map_err(err)?;
    // before the index is rebuilt (most of a second at 100k): the player reads the database itself
    let (ids, name) = (rep.ids.clone(), rep.name.clone());
    if queue {
        lanes::player(&app, move |p| p.add(&ids, false));
    } else if !ids.is_empty() {
        lanes::player(&app, move |p| p.play_ids(ids, 0, name));
    }
    if !rep.added.is_empty() {
        st.lib.rebuild().map_err(err)?;
        st.player.refresh_now();
        let _ = app.emit("library-changed", st.lib.total());
    }
    Ok(rep)
}

#[tauri::command(async)]
fn library_excluded(st: State<AppState>, after: Option<String>, limit: usize) -> Res<remove::ExcludedList> {
    remove::excluded_list(&db::open_reader(st.lib.db_path()).map_err(err)?, after.as_deref(), limit).map_err(err)
}

/// Puts excluded files back (all of them without `paths`). Files that are gone stay excluded and are listed.
#[tauri::command(async)]
fn library_restore(app: tauri::AppHandle, st: State<AppState>, paths: Option<Vec<String>>) -> Res<remove::RestoreReport> {
    let mut c = db::open(st.lib.db_path()).map_err(err)?;
    let rep = remove::restore(&mut c, paths).map_err(err)?;
    if rep.restored > 0 {
        st.lib.rebuild().map_err(err)?;
        st.player.refresh_now();
        let _ = app.emit("library-changed", st.lib.total());
    }
    Ok(rep)
}

/// 1.3 Removed page (CR-30): counts and the Albums section.
#[tauri::command(async)]
fn library_removed_page(st: State<AppState>, sort: remove::RemovedSort) -> Res<remove::RemovedPage> {
    remove::removed_page(&db::open_reader(st.lib.db_path()).map_err(err)?, sort).map_err(err)
}

/// One page of the Removed page's Tracks section, after the row with path `after`.
#[tauri::command(async)]
fn library_removed_tracks(st: State<AppState>, sort: remove::RemovedSort, after: Option<String>, limit: usize) -> Res<Vec<remove::RemovedTrack>> {
    remove::removed_tracks(&db::open_reader(st.lib.db_path()).map_err(err)?, sort, after.as_deref(), limit).map_err(err)
}

/// Restore on a Removed page album row: every file of those albums.
#[tauri::command(async)]
fn library_restore_albums(app: tauri::AppHandle, st: State<AppState>, keys: Vec<String>) -> Res<remove::RestoreReport> {
    let paths = remove::removed_album_paths(&db::open_reader(st.lib.db_path()).map_err(err)?, &keys).map_err(err)?;
    library_restore(app, st, Some(paths))
}

#[tauri::command(rename_all = "camelCase")]
fn source_relocate(st: State<AppState>, id: i64, new_path: String) -> Res<()> {
    let mut c = db::open(st.lib.db_path()).map_err(err)?;
    let target = scan::relocate_source(&mut c, id, &new_path).map_err(err)?;
    st.lib.rebuild().map_err(err)?;
    st.jobs.send(ScanJob::Source { id: target, cold: false }).map_err(err)
}

#[tauri::command]
fn scan_pause(st: State<AppState>, paused: bool) {
    st.paused.store(paused, Ordering::Relaxed);
}

#[tauri::command]
fn rescan(st: State<AppState>) -> Res<()> {
    st.jobs.send(ScanJob::All { cold: false }).map_err(err)
}

// ---------- albums (Stage 5B) ----------

#[tauri::command(rename_all = "camelCase")]
#[allow(clippy::too_many_arguments)]
fn albums_query(st: State<AppState>, sort: albums::AlbumSort, dir: i8, format: albums::FormatFilter, source: Option<i64>, block_start: usize, n: usize, locate: Option<Vec<Option<i64>>>, scope: Option<albums::AlbumScope>) -> albums::AlbumViewInfo {
    st.lib.albums_query_locating(sort, dir, format, source, scope.unwrap_or_default(), block_start, n, &locate.unwrap_or_default())
}

/// Selected albums in an album view (Select all, Ctrl / Shift clicks): their ids and track ids.
#[tauri::command(rename_all = "camelCase")]
fn albums_selection(st: State<AppState>, view_id: u64, positions: Option<Vec<u32>>) -> serde_json::Value {
    let (albums, tracks) = st.lib.albums_selection(view_id, positions);
    serde_json::json!({ "albums": albums, "tracks": tracks })
}

#[tauri::command(rename_all = "camelCase")]
fn albums_rows(st: State<AppState>, view_id: u64, start: usize, n: usize) -> Vec<Option<albums::AlbumRow>> {
    st.lib.albums_rows(view_id, start, n)
}

#[tauri::command]
fn album_detail(st: State<AppState>, id: i64) -> Res<Option<albums::AlbumDetail>> {
    st.lib.album_detail(id).map_err(err)
}

// ---------- detail pages (1.1 CR-09) ----------
#[tauri::command]
fn album_extra(st: State<AppState>, id: i64) -> Res<Option<details::AlbumExtra>> {
    st.lib.album_extra(id).map_err(err)
}

#[tauri::command]
fn album_files(st: State<AppState>, id: i64) -> Res<Vec<versions::AlbumFile>> {
    st.lib.album_files(id).map_err(err)
}

#[tauri::command]
fn artist_extra(st: State<AppState>, id: i64) -> Res<Option<details::ArtistExtra>> {
    st.lib.artist_extra(id).map_err(err)
}

#[tauri::command]
fn artist_tracks_sorted(st: State<AppState>, id: i64, sort: details::TrackSort, dir: i8) -> Res<Vec<i64>> {
    st.lib.artist_tracks_sorted(id, sort, dir).map_err(err)
}

#[tauri::command]
fn tracks_rows_bin(st: State<AppState>, ids: Vec<i64>) -> Res<tauri::ipc::Response> {
    st.lib.tracks_rows_bin(&ids).map(tauri::ipc::Response::new).map_err(err)
}

#[tauri::command(async)]
fn track_states(st: State<AppState>, ids: Vec<i64>) -> Res<tauri::ipc::Response> {
    st.lib.track_states(&ids).map(tauri::ipc::Response::new).map_err(err)
}

#[tauri::command]
fn playlist_extra(st: State<AppState>, id: i64) -> Res<details::PlaylistExtra> {
    st.lib.playlist_extra(id).map_err(err)
}

#[tauri::command]
fn playlist_order(st: State<AppState>, id: i64, sort: Option<details::TrackSort>, dir: i8, filter: Option<String>) -> Res<Vec<u32>> {
    st.lib.playlist_order(id, sort, dir, filter.as_deref().unwrap_or("")).map_err(err)
}

#[tauri::command]
fn playlist_rows_at(st: State<AppState>, id: i64, positions: Vec<u32>) -> Res<tauri::ipc::Response> {
    st.lib.playlist_rows_at(id, &positions).map(tauri::ipc::Response::new).map_err(err)
}

// ---------- artists (Stage 5C) ----------

#[tauri::command(rename_all = "camelCase")]
fn artists_query(st: State<AppState>, sort: artists::ArtistSort, dir: i8, filter: String, block_start: usize, n: usize) -> artists::ArtistViewInfo {
    st.lib.artists_query(sort, dir, &filter, block_start, n)
}

#[tauri::command(rename_all = "camelCase")]
fn artists_rows(st: State<AppState>, view_id: u64, start: usize, n: usize) -> Vec<Option<artists::ArtistRow>> {
    st.lib.artists_rows(view_id, start, n)
}

#[tauri::command]
fn artist_detail(st: State<AppState>, id: i64) -> Res<Option<artists::ArtistDetail>> {
    st.lib.artist_detail(id).map_err(err)
}

#[tauri::command]
fn artist_albums(st: State<AppState>, id: i64) -> Res<Vec<albums::AlbumRow>> {
    st.lib.artist_albums(id).map_err(err)
}

/// Lyrics for the current track (its tags or the .lrc next to it). Off the command thread: reading tags touches the file.
#[tauri::command]
async fn track_lyrics(st: State<'_, AppState>, id: i64) -> Res<Option<lyrics::Lyrics>> {
    let db = st.lib.db_path().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        let c = db::open_reader(&db).map_err(err)?;
        let path: Option<String> = c.query_row("SELECT path FROM tracks WHERE id = ?1 AND missing = 0", [id], |r| r.get(0)).ok();
        Ok(path.and_then(|p| lyrics::read(std::path::Path::new(&p))))
    })
    .await
    .map_err(err)?
}

/// The UI waits for this before its first query (see client.ts TauriBackend.ready).
#[tauri::command]
fn library_ready(st: State<AppState>) -> Option<usize> {
    st.lib.ready()
}

/// Favorites â€º Habits (CR-17): `tz_min` = Date.getTimezoneOffset() for the When you listen grid.
/// Async (with Home and Favorites below): these read the whole play history, so they run off the UI thread.
#[tauri::command]
async fn habits(st: State<'_, AppState>, period: habits::Period, tz_min: i32) -> Res<habits::Habits> {
    st.lib.habits(period, tz_min, 6, 4).map_err(err)
}

#[tauri::command]
async fn habits_forgotten_ids(st: State<'_, AppState>) -> Res<Vec<i64>> {
    st.lib.habits_forgotten_ids().map_err(err)
}

/// 1.3 CR-29 N4: Most played, top 100 tracks · 50 albums · 50 artists in the period
#[tauri::command]
async fn most_played(st: State<'_, AppState>, period: habits::Period, tz_min: i32) -> Res<lists::MostPlayed> {
    st.lib.most_played(period, tz_min, 100, 50).map_err(err)
}

/// 1.3 CR-29 N5: tracks added in the last 30 days by local day
#[tauri::command]
async fn recently_added(st: State<'_, AppState>, tz_min: i32) -> Res<lists::RecentlyAdded> {
    st.lib.recently_added(tz_min).map_err(err)
}

/// 1.3-Q Queue › History: the last 50 plays still in the library, back-to-back repeats once
#[tauri::command]
async fn play_history(st: State<'_, AppState>) -> Res<Vec<library::Row>> {
    st.lib.play_history(50).map_err(err)
}

#[tauri::command]
async fn home_data(st: State<'_, AppState>, tz_min: i32) -> Res<home::HomeData> {
    st.lib.home(tz_min).map_err(err)
}

/// Home â€º Rediscover â€º Refresh: a new shuffle for the rest of the day.
#[tauri::command]
fn home_rediscover_refresh(st: State<AppState>, tz_min: i32) -> Res<()> {
    st.lib.home_rediscover_refresh(tz_min).map_err(err)
}

// ---------- library actions (Stage 5A) ----------

#[tauri::command(rename_all = "camelCase")]
fn library_search(st: State<AppState>, query: String, per_group: usize) -> Res<library::SearchResult> {
    st.lib.search(&query, per_group).map_err(err)
}

#[tauri::command]
fn library_properties(st: State<AppState>, id: i64) -> Res<Option<scan::Properties>> {
    let c = db::open_reader(st.lib.db_path()).map_err(err)?;
    scan::properties(&c, id).map_err(err)
}

/// "Show in folder": Explorer opens the folder with the file selected.
#[tauri::command]
fn library_reveal(st: State<AppState>, id: i64) -> Res<()> {
    let c = db::open_reader(st.lib.db_path()).map_err(err)?;
    let path: String = c.query_row("SELECT path FROM tracks WHERE id = ?1", [id], |r| r.get(0)).map_err(err)?;
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // raw_arg: Explorer needs /select,"path" exactly as written
        std::process::Command::new("explorer").raw_arg(format!("/select,\"{path}\"")).spawn().map_err(err)?;
    }
    Ok(())
}

/// "Show in folder" for a removed file (Removed page): only a path that is on the removed list.
#[tauri::command]
fn library_reveal_removed(st: State<AppState>, path: String) -> Res<()> {
    let c = db::open_reader(st.lib.db_path()).map_err(err)?;
    let path: String = c.query_row("SELECT path FROM excluded WHERE path = ?1", [&path], |r| r.get(0)).map_err(err)?;
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("explorer").raw_arg(format!("/select,\"{path}\"")).spawn().map_err(err)?;
    }
    #[cfg(not(windows))]
    let _ = path;
    Ok(())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct MissingTrack {
    id: i64,
    title: String,
    artist: Option<String>,
    path: String,
}

#[tauri::command]
fn library_missing(st: State<AppState>, limit: usize) -> Res<Vec<MissingTrack>> {
    let c = db::open_reader(st.lib.db_path()).map_err(err)?;
    Ok(scan::missing(&c, limit).map_err(err)?.into_iter().map(|(id, title, artist, path)| MissingTrack { id, title, artist, path }).collect())
}

/// S-06 Locateâ€¦: relink a missing track to a file the user picked; the source is then rescanned.
#[tauri::command(rename_all = "camelCase")]
fn library_relink(app: tauri::AppHandle, st: State<AppState>, id: i64, path: String) -> Res<()> {
    let mut c = db::open(st.lib.db_path()).map_err(err)?;
    let source = scan::relink(&mut c, id, &path)?;
    st.lib.rebuild().map_err(err)?;
    let _ = app.emit("library-changed", st.lib.total());
    st.jobs.send(ScanJob::Source { id: source, cold: false }).map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn player_shuffle_view(st: State<AppState>, view_id: u64, name: String) {
    st.player.shuffle_view(view_id, name);
}

/// Shuffle these tracks (1.3 list pages: Most played, Recently added)
#[tauri::command]
fn player_shuffle_ids(st: State<AppState>, ids: Vec<i64>, name: String) {
    st.player.shuffle_ids(ids, name);
}

/// Play (or queue) an album / artist. `mode`: "play" | "shuffle" | "next" | "queue".
#[tauri::command(rename_all = "camelCase")]
fn player_play_group(app: tauri::AppHandle, st: State<AppState>, kind: String, id: i64, name: String, mode: String, quality: Option<u8>) -> Res<()> {
    let ids = match browse_kind(&kind) {
        Some(k) => Ok(st.lib.browse_track_ids(k, id, quality.unwrap_or(0))),
        None => match kind.as_str() {
            "album" => st.lib.album_track_ids(id),
            "playlist" => st.lib.playlist_track_ids(id),
            "smart" => st.lib.smart_ids(id, smart::tz()),
            "favorites" => st.lib.favorites_play_ids(favorites::PlayFrom::from_index(id)),
            _ => st.lib.artist_track_ids(id),
        },
    }
    .map_err(err)?;
    match mode.as_str() {
        "next" => st.player.add(&ids, true),
        "queue" => st.player.add(&ids, false),
        "shuffle" => st.player.shuffle_ids(ids, name),
        _ => st.player.play_ids(ids, 0, name),
    }
    // "Last played" is written in its own line: the next player command does not wait for a busy library
    if matches!(mode.as_str(), "play" | "shuffle") && matches!(kind.as_str(), "playlist" | "smart") {
        lanes::write(move || {
            let st = app.state::<AppState>();
            if kind == "playlist" {
                mark_playlist_played(&app, &st, id);
            } else {
                let _ = st.lib.smart_played(id);
            }
        });
    }
    Ok(())
}

/// A row of a playlist was played from its page: the playlist's "Last played" (CR-06).
#[tauri::command]
fn playlist_played(app: tauri::AppHandle, st: State<AppState>, id: i64) {
    mark_playlist_played(&app, &st, id);
}

fn mark_playlist_played(app: &tauri::AppHandle, st: &State<AppState>, id: i64) {
    match st.lib.playlist_played(id) {
        Ok(()) => collections_changed(app, "playlists", serde_json::json!({ "id": id })),
        Err(e) => log::warn!("playlist {id} played_at: {e}"),
    }
}

// ---------- favorites, playlists, pins (Stage 5D) ----------

/// Tells every page that favorites, playlists or pins changed. `what`: "favorites" | "playlists" | "pins".
fn collections_changed(app: &tauri::AppHandle, what: &str, detail: serde_json::Value) {
    let _ = app.emit("collections-changed", serde_json::json!({ "what": what, "detail": detail }));
}

#[tauri::command(rename_all = "camelCase")]
fn fav_set(app: tauri::AppHandle, st: State<AppState>, kind: collections::FavKind, ids: Vec<i64>, on: bool) -> Res<Vec<Option<i64>>> {
    let prev = st.lib.fav_set(kind, &ids, on).map_err(err)?;
    collections_changed(&app, "favorites", serde_json::json!({ "kind": kind, "ids": ids, "on": ids.iter().map(|_| on).collect::<Vec<_>>() }));
    Ok(prev)
}

/// Rating (CR-08): 0 clears. Returns the previous values for Undo.
#[tauri::command(rename_all = "camelCase")]
fn rating_set(app: tauri::AppHandle, st: State<AppState>, ids: Vec<i64>, rating: u8) -> Res<Vec<rating::RatingPrev>> {
    let prev = st.lib.rating_set(&ids, rating).map_err(err)?;
    collections_changed(&app, "ratings", serde_json::json!({ "ids": ids, "ratings": ids.iter().map(|_| rating.min(5)).collect::<Vec<_>>() }));
    Ok(prev)
}

#[tauri::command(rename_all = "camelCase")]
fn rating_restore(app: tauri::AppHandle, st: State<AppState>, prev: Vec<rating::RatingPrev>) -> Res<()> {
    st.lib.rating_restore(&prev).map_err(err)?;
    collections_changed(&app, "ratings", serde_json::json!({ "ids": prev.iter().map(|p| p.id).collect::<Vec<_>>(), "ratings": prev.iter().map(|p| p.rating.min(5)).collect::<Vec<_>>() }));
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
fn fav_restore(app: tauri::AppHandle, st: State<AppState>, kind: collections::FavKind, ids: Vec<i64>, prev: Vec<Option<i64>>) -> Res<()> {
    st.lib.fav_restore(kind, &ids, &prev).map_err(err)?;
    collections_changed(&app, "favorites", serde_json::json!({ "kind": kind, "ids": ids, "on": prev.iter().map(|p| p.is_some()).collect::<Vec<_>>() }));
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
fn favorites_overview(st: State<AppState>) -> Res<collections::FavOverview> {
    // prototype shelves: 6 recently favorited Â· 5 most played Â· 8 albums Â· 6 artists
    st.lib.favorites_overview(6, 5, 8, 6).map_err(err)
}

/// Favorites â€º Overview (CR-17, G6 01â€“02): 8 top rated Â· 8 recently loved Â· 8 loved artists.
#[tauri::command(rename_all = "camelCase")]
async fn favorites_summary(st: State<'_, AppState>) -> Res<favorites::FavSummary> {
    st.lib.favorites_summary(5, 8, 8).map_err(err)
}

/// Favorites â€º Loved & rated (G6 03â€“04): `sort` none = loved or rated, newest first.
#[tauri::command(rename_all = "camelCase")]
async fn favorites_loved(st: State<'_, AppState>, chip: favorites::Chip, sort: Option<SortSpec>, filter: String, block_start: usize, n: usize, with_dates: bool) -> Res<favorites::LovedView> {
    st.lib.loved_query(chip, sort, &filter, block_start, n, with_dates).map_err(err)
}

/// Play favorites â€º From: the track ids to play.
#[tauri::command(rename_all = "camelCase")]
fn favorites_play_ids(st: State<AppState>, from: favorites::PlayFrom) -> Res<Vec<i64>> {
    st.lib.favorites_play_ids(from).map_err(err)
}

/// Favorites â†’ Tracks: a track view scoped to favorites (same sort / filter / rows API as All Music).
#[tauri::command(rename_all = "camelCase")]
fn favorites_query(st: State<AppState>, sort: SortSpec, filter: String, block_start: usize, n: usize) -> Res<ViewInfo> {
    let scope: std::collections::HashSet<i64> = st.lib.favorite_track_ids().map_err(err)?.into_iter().collect();
    st.lib.query_scoped(sort, &filter, false, Some(&scope), block_start, n).map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn favorite_albums_query(st: State<AppState>, sort: albums::AlbumSort, dir: i8, block_start: usize, n: usize, locate: Option<Vec<Option<i64>>>) -> albums::AlbumViewInfo {
    st.lib.albums_query_locating(sort, dir, albums::FormatFilter::All, None, albums::AlbumScope::Favorites, block_start, n, &locate.unwrap_or_default())
}

#[tauri::command(rename_all = "camelCase")]
fn favorite_artists(st: State<AppState>) -> Res<Vec<artists::ArtistRow>> {
    st.lib.favorite_artists().map_err(err)
}

// ---------- 1.3 CR-27 smart playlists ----------

/// Async since 1.3-Q: every smart playlist runs its rules here, so it stays off the UI thread.
// ---------- 1.4-A: export and restore user data ----------

/// Writes favorites, ratings, playlists, smart playlists, pins and play history to `path` (JSON).
#[tauri::command]
async fn userdata_export(app: tauri::AppHandle, st: State<'_, AppState>, path: String) -> Res<userdata::ExportSummary> {
    st.lib.userdata_export(std::path::Path::new(&path), &app.package_info().version.to_string())
}

/// What restoring `path` would add (nothing is written): the confirm dialog's counts.
#[tauri::command]
async fn userdata_preview(st: State<'_, AppState>, path: String) -> Res<userdata::RestoreReport> {
    st.lib.userdata_preview(std::path::Path::new(&path))
}

/// Adds the export at `path` to this library (never deletes, never overwrites), then tells every page.
#[tauri::command]
async fn userdata_restore(app: tauri::AppHandle, st: State<'_, AppState>, path: String) -> Res<userdata::RestoreReport> {
    let rep = st.lib.userdata_restore(std::path::Path::new(&path))?;
    let _ = app.emit("library-changed", st.lib.total());
    collections_changed(&app, "all", serde_json::Value::Null);
    Ok(rep)
}

#[tauri::command(rename_all = "camelCase")]
async fn smart_list(st: State<'_, AppState>, tz_min: i32) -> Res<Vec<smart::SmartInfo>> {
    smart::set_tz(tz_min);
    st.lib.smart_list(tz_min).map_err(err)
}

/// 1.3-Q: names only, no rules run, for the first paint of the Playlists page and sidebar
#[tauri::command]
fn smart_names(st: State<AppState>) -> Res<Vec<smart::SmartInfo>> {
    st.lib.smart_names().map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn smart_detail(st: State<AppState>, id: i64, tz_min: i32) -> Res<Option<smart::SmartInfo>> {
    smart::set_tz(tz_min);
    st.lib.smart_detail(id, tz_min).map_err(err)
}

/// Live count while the rule editor is open.
#[tauri::command(rename_all = "camelCase")]
fn smart_count(st: State<AppState>, match_any: bool, rules: Vec<smart::Rule>, tz_min: i32) -> Res<smart::SmartCount> {
    st.lib.smart_count(match_any, &rules, tz_min).map_err(err)
}

/// The Results Sort menu: kept as the playlist's own order (Play follows it).
#[tauri::command(rename_all = "camelCase")]
fn smart_set_sort(app: tauri::AppHandle, st: State<AppState>, id: i64, sort: SortSpec) -> Res<()> {
    st.lib.smart_sort(id, sort).map_err(err)?;
    collections_changed(&app, "smart", serde_json::json!({ "id": id }));
    Ok(())
}

/// Play, Shuffle, Play next, Add to queue: the results in the playlist's order.
#[tauri::command(rename_all = "camelCase")]
fn smart_track_ids(st: State<AppState>, id: i64, tz_min: i32) -> Res<Vec<i64>> {
    smart::set_tz(tz_min);
    st.lib.smart_ids(id, tz_min).map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn smart_create(app: tauri::AppHandle, st: State<AppState>, name: String, match_any: bool, rules: Vec<smart::Rule>) -> Res<i64> {
    let id = st.lib.smart_create(&name, match_any, &rules, SortSpec { key: library::SortKey::Added, dir: -1 }).map_err(err)?;
    collections_changed(&app, "smart", serde_json::json!({ "id": id }));
    Ok(id)
}

#[tauri::command(rename_all = "camelCase")]
fn smart_update(app: tauri::AppHandle, st: State<AppState>, id: i64, name: String, match_any: bool, rules: Vec<smart::Rule>) -> Res<()> {
    st.lib.smart_update(id, &name, match_any, &rules).map_err(err)?;
    collections_changed(&app, "smart", serde_json::json!({ "id": id }));
    collections_changed(&app, "pins", serde_json::Value::Null);
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
fn smart_rename(app: tauri::AppHandle, st: State<AppState>, id: i64, name: String) -> Res<()> {
    st.lib.smart_rename(id, &name).map_err(err)?;
    collections_changed(&app, "smart", serde_json::json!({ "id": id }));
    collections_changed(&app, "pins", serde_json::Value::Null);
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
fn smart_delete(app: tauri::AppHandle, st: State<AppState>, id: i64, deleted: bool) -> Res<()> {
    st.lib.smart_delete(id, deleted).map_err(err)?;
    collections_changed(&app, "smart", serde_json::json!({ "id": id }));
    collections_changed(&app, "pins", serde_json::Value::Null);
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
fn smart_played(st: State<AppState>, id: i64) {
    let _ = st.lib.smart_played(id);
}

#[tauri::command(rename_all = "camelCase")]
fn playlists_list(st: State<AppState>) -> Res<Vec<collections::PlaylistInfo>> {
    st.lib.playlists().map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn playlist_detail(st: State<AppState>, id: i64) -> Res<Option<collections::PlaylistInfo>> {
    st.lib.playlist_detail(id).map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn playlist_rows(st: State<AppState>, id: i64, start: u32, n: u32) -> Res<Vec<collections::PlaylistRow>> {
    st.lib.playlist_rows(id, start, n).map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn playlist_rows_bin(st: State<AppState>, id: i64, start: u32, n: u32) -> Res<tauri::ipc::Response> {
    st.lib.playlist_rows_bin(id, start, n).map(tauri::ipc::Response::new).map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn playlist_create(app: tauri::AppHandle, st: State<AppState>, name: String, ids: Vec<i64>) -> Res<i64> {
    let id = st.lib.playlist_create(&name, &ids).map_err(err)?;
    collections_changed(&app, "playlists", serde_json::json!({ "id": id }));
    Ok(id)
}

/// Export as M3U… (1.4-C): `kind` is playlist or smart.
#[tauri::command(rename_all = "camelCase")]
async fn playlist_export(st: State<'_, AppState>, kind: String, id: i64, path: String) -> Res<usize> {
    let ids = if kind == "smart" { st.lib.smart_ids(id, smart::tz()) } else { st.lib.playlist_track_ids(id) }.map_err(err)?;
    st.lib.m3u_export(&ids, std::path::Path::new(&path))
}

/// Import playlist… (1.4-C): an M3U / M3U8 becomes a playlist of the tracks that are in the library.
#[tauri::command]
async fn playlist_import(app: tauri::AppHandle, st: State<'_, AppState>, path: String) -> Res<m3u::Imported> {
    let rep = st.lib.m3u_import(std::path::Path::new(&path))?;
    if let Some(id) = rep.id {
        collections_changed(&app, "playlists", serde_json::json!({ "id": id }));
    }
    Ok(rep)
}

#[tauri::command(rename_all = "camelCase")]
fn playlist_rename(app: tauri::AppHandle, st: State<AppState>, id: i64, name: String, description: Option<String>) -> Res<()> {
    st.lib.playlist_rename(id, &name, description.as_deref()).map_err(err)?;
    collections_changed(&app, "playlists", serde_json::json!({ "id": id }));
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
fn playlist_delete(app: tauri::AppHandle, st: State<AppState>, id: i64, deleted: bool) -> Res<()> {
    st.lib.playlist_delete(id, deleted).map_err(err)?;
    collections_changed(&app, "playlists", serde_json::json!({ "id": id }));
    collections_changed(&app, "pins", serde_json::Value::Null);
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
fn playlist_add(app: tauri::AppHandle, st: State<AppState>, id: i64, ids: Vec<i64>, at: Option<u32>) -> Res<u32> {
    let first = st.lib.playlist_add(id, &ids, at).map_err(err)?;
    collections_changed(&app, "playlists", serde_json::json!({ "id": id, "items": true }));
    Ok(first)
}

#[tauri::command(rename_all = "camelCase")]
fn playlist_remove(app: tauri::AppHandle, st: State<AppState>, id: i64, positions: Vec<u32>) -> Res<Vec<collections::RemovedItem>> {
    let removed = st.lib.playlist_remove(id, &positions).map_err(err)?;
    collections_changed(&app, "playlists", serde_json::json!({ "id": id, "items": true }));
    Ok(removed)
}

#[tauri::command(rename_all = "camelCase")]
fn playlist_restore(app: tauri::AppHandle, st: State<AppState>, id: i64, items: Vec<collections::RemovedItem>) -> Res<()> {
    st.lib.playlist_restore(id, &items).map_err(err)?;
    collections_changed(&app, "playlists", serde_json::json!({ "id": id, "items": true }));
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
fn playlist_move(app: tauri::AppHandle, st: State<AppState>, id: i64, from: Vec<u32>, to: u32) -> Res<u32> {
    let first = st.lib.playlist_move(id, &from, to).map_err(err)?;
    collections_changed(&app, "playlists", serde_json::json!({ "id": id, "items": true }));
    Ok(first)
}

/// Track ids of an album / artist / playlist / the favorites, in play order ("Add to playlist" on a group).
#[tauri::command(rename_all = "camelCase")]
fn group_track_ids(st: State<AppState>, kind: String, id: i64, quality: Option<u8>) -> Res<Vec<i64>> {
    if let Some(k) = browse_kind(&kind) {
        return Ok(st.lib.browse_track_ids(k, id, quality.unwrap_or(0)));
    }
    match kind.as_str() {
        "album" => st.lib.album_track_ids(id),
        "playlist" => st.lib.playlist_track_ids(id),
        "smart" => st.lib.smart_ids(id, smart::tz()),
        "favorites" => st.lib.favorites_play_ids(favorites::PlayFrom::from_index(id)),
        _ => st.lib.artist_track_ids(id),
    }
    .map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn pins_list(st: State<AppState>) -> Res<Vec<collections::PinInfo>> {
    st.lib.pins().map_err(err)
}

#[tauri::command(rename_all = "camelCase")]
fn pin_set(app: tauri::AppHandle, st: State<AppState>, kind: String, id: i64, on: bool) -> Res<()> {
    st.lib.pin_set(&kind, id, on).map_err(err)?;
    collections_changed(&app, "pins", serde_json::Value::Null);
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
fn pins_reorder(app: tauri::AppHandle, st: State<AppState>, order: Vec<(String, i64)>) -> Res<()> {
    st.lib.pins_reorder(&order).map_err(err)?;
    collections_changed(&app, "pins", serde_json::Value::Null);
    Ok(())
}

// ---------- player (Stage 4) ----------

fn emit_player(app: &tauri::AppHandle, e: player::UiEvent) {
    match e {
        player::UiEvent::State(s) => {
            desktop::on_player(app, &s);
            let _ = app.emit("player-state", s);
        }
        player::UiEvent::StopReached { resume_next } => desktop::on_stop_reached(app, resume_next),
        player::UiEvent::QueueChanged => {
            let _ = app.emit("queue-changed", ());
        }
        player::UiEvent::OutputLost(d) => {
            log::warn!("output device lost: {d}");
            let _ = app.emit("output-lost", d);
        }
        player::UiEvent::OutputRestored(d) => {
            log::info!("output device back: {d}");
            let _ = app.emit("output-restored", d);
        }
        player::UiEvent::PlayRecorded(id) => {
            let _ = app.emit("play-recorded", id);
        }
        player::UiEvent::Unplayable { title, format } => {
            log::warn!("can't play {format}: {title}");
            let _ = app.emit("track-unplayable", serde_json::json!({ "title": title, "format": format }));
        }
    }
}

#[tauri::command]
fn player_state(st: State<AppState>) -> player::PlayerState {
    st.player.state()
}
#[tauri::command(rename_all = "camelCase")]
fn player_play_view(st: State<AppState>, view_id: u64, index: usize, name: String) {
    st.player.play_view(view_id, index, name);
}
#[tauri::command(rename_all = "camelCase")]
fn player_play_ids(st: State<AppState>, ids: Vec<i64>, index: usize, name: String) {
    st.player.play_ids(ids, index, name);
}
#[tauri::command]
fn player_toggle(st: State<AppState>) {
    st.player.toggle();
}
#[tauri::command]
fn player_set_paused(st: State<AppState>, paused: bool) {
    st.player.set_paused(paused);
}
#[tauri::command]
fn player_seek(st: State<AppState>, ms: u64) {
    st.player.seek(ms);
}
#[tauri::command]
fn player_next(st: State<AppState>) {
    st.player.next();
}
#[tauri::command]
fn player_previous(st: State<AppState>) {
    st.player.previous();
}
#[tauri::command]
fn player_set_volume(st: State<AppState>, volume: f32, muted: bool) {
    st.player.set_volume(volume, muted);
}
#[tauri::command]
fn player_set_shuffle(st: State<AppState>, on: bool) {
    st.player.set_shuffle(on);
}
#[tauri::command]
fn player_set_repeat(st: State<AppState>, repeat: queue::Repeat) {
    st.player.set_repeat(repeat);
}
#[tauri::command]
fn player_set_queue_end(st: State<AppState>, wrap: bool) {
    st.player.set_queue_end_wrap(wrap);
}
#[tauri::command]
fn player_outputs(st: State<AppState>) -> Vec<audio::output::DeviceInfo> {
    st.player.outputs()
}
#[tauri::command]
fn player_set_output(st: State<AppState>, id: Option<String>) {
    st.player.set_output(id);
}
#[tauri::command]
fn player_set_replaygain(st: State<AppState>, mode: player::ReplayGainMode) {
    st.player.set_replaygain(mode);
}
/// Test hook for the S-10 path (gate test); runs exactly what a real device error runs.
#[tauri::command]
fn player_simulate_loss(st: State<AppState>) {
    st.player.simulate_device_loss();
}
#[tauri::command]
fn queue_view(st: State<AppState>) -> player::QueueView {
    st.player.queue_view()
}
#[tauri::command]
fn queue_add(st: State<AppState>, ids: Vec<i64>, next: bool) {
    st.player.add(&ids, next);
}
/// Play the context track at place `at` of the play order ("Then from" row); false when another track is there now.
#[tauri::command(rename_all = "camelCase")]
fn queue_jump(st: State<AppState>, at: usize, track_id: i64) -> bool {
    st.player.jump(at, track_id)
}
#[tauri::command]
fn queue_remove(st: State<AppState>, index: usize) {
    st.player.remove_up_next(index);
}
#[tauri::command]
fn queue_move(st: State<AppState>, from: usize, to: usize) {
    st.player.move_up_next(from, to);
}

#[tauri::command(rename_all = "camelCase")]
fn queue_clear(st: State<AppState>) {
    st.player.clear_up_next();
}

/// Scan worker: owns the writer connection, runs jobs in order, rebuilds the index and notifies the UI.
fn spawn_scanner(app: tauri::AppHandle, lib: Arc<Library>, paused: Arc<AtomicBool>, progress: Arc<Mutex<Option<Progress>>>) -> Sender<ScanJob> {
    let (tx, rx) = channel::<ScanJob>();
    std::thread::spawn(move || {
        let Ok(mut c) = db::open(lib.db_path()) else { return };
        let mut watchers: Vec<(Watched, Option<Watcher>)> = Vec::new();
        let mut waiting = VecDeque::new();
        loop {
            if waiting.is_empty() {
                let Ok(job) = rx.recv() else { return };
                add_job(&mut waiting, job);
            }
            rx.try_iter().for_each(|j| add_job(&mut waiting, j));
            let Some(job) = waiting.pop_front() else { continue };
            if matches!(job, ScanJob::Retag) {
                if retag::pending(&c) {
                    let t = Instant::now();
                    match retag::run(&mut c, &paused, &|done, total| log::debug!("retag {done}/{total}")) {
                        Ok(s) => log::info!("tag re-read (v6) in {:?}: {s:?}", t.elapsed()),
                        Err(e) => log::error!("tag re-read (v6) failed, resumes next start: {e}"),
                    }
                    if lib.rebuild().is_ok() {
                        let _ = app.emit("library-changed", lib.total());
                    }
                }
                let t = Instant::now();
                match channels::run(&mut c, &paused) {
                    Ok((0, _)) => {}
                    Ok((looked, marked)) => {
                        log::info!("channel check in {:?}: {looked} files, {marked} can't play", t.elapsed());
                        if marked > 0 && lib.rebuild().is_ok() {
                            let _ = app.emit("library-changed", lib.total());
                        }
                    }
                    Err(e) => log::error!("channel check failed, resumes next start: {e}"),
                }
                continue;
            }
            // rc2-3: Rescan on the Dropped files row checks its files one by one (there is no folder to walk)
            let loose_only = matches!(job, ScanJob::Source { id, .. } if remove::find_loose(&c).ok().flatten() == Some(id));
            if matches!(job, ScanJob::All { .. }) || loose_only {
                match remove::scan_loose(&mut c) {
                    Ok(true) => {
                        let _ = lib.rebuild();
                        let _ = app.emit("library-changed", lib.total());
                        collections_changed(&app, "pins", serde_json::Value::Null);
                    }
                    Ok(false) => {}
                    Err(e) => log::error!("rescan of single files failed: {e}"),
                }
                if loose_only {
                    continue;
                }
            }
            let targets: Vec<(i64, String, bool)> = match job {
                ScanJob::All { cold } => scan::sources(&c).unwrap_or_default().into_iter().map(|s| (s.id, s.path, cold)).collect(),
                ScanJob::Source { id, cold } => scan::source_path(&c, id).ok().flatten().map(|p| vec![(id, p, cold)]).unwrap_or_default(),
                ScanJob::Retag => unreachable!(),
            };
            for (id, path, cold) in targets {
                let last_emit = Mutex::new(Instant::now() - Duration::from_secs(1));
                let last_rebuild = Mutex::new(Instant::now());
                let on_progress = |p: Progress| {
                    *progress.lock().unwrap() = Some(p.clone());
                    let mut le = last_emit.lock().unwrap();
                    if le.elapsed() >= Duration::from_millis(250) || matches!(p.phase, scan::Phase::Done) {
                        *le = Instant::now();
                        let _ = app.emit("scan-progress", &p);
                    }
                    // S-02: albums appear while the scan runs (index refresh at most every 3 s).
                    let mut lr = last_rebuild.lock().unwrap();
                    if lr.elapsed() >= Duration::from_secs(3) && matches!(p.phase, scan::Phase::Reading) {
                        *lr = Instant::now();
                        if lib.rebuild().is_ok() {
                            let _ = app.emit("library-changed", lib.total());
                        }
                    }
                };
                let (mut reread, mut changed) = (false, true);
                match scan::scan_source(&mut c, id, Path::new(&path), cold, &paused, &on_progress) {
                    Ok(s) => {
                        (reread, changed) = (s.updated > 0, s.changed);
                        log::info!("scan {} (cold {cold}): {s:?}", path)
                    }
                    Err(e) => {
                        // A1: a scan that fails never leaves its source on "Scanning"
                        log::error!("scan {path} failed: {e}");
                        let _ = c.execute("UPDATE sources SET status = 'cant_read', issue = NULL WHERE id = ?1 AND status = 'scanning'", [id]);
                    }
                }
                *progress.lock().unwrap() = None;
                // M8: the pages stay as they are when nothing changed; the scan state and the source's row are read again
                if changed {
                    let _ = lib.rebuild();
                    let _ = app.emit("library-changed", lib.total());
                } else {
                    let _ = app.emit("scan-ended", id);
                }
                // 1.4-B: a retag can rename a pinned album or move its pin
                if reread {
                    collections_changed(&app, "pins", serde_json::Value::Null);
                }
            }
            watch_sources(&c, &mut watchers);
        }
    });
    tx
}

type Watcher = notify_debouncer_full::Debouncer<notify_debouncer_full::notify::RecommendedWatcher, notify_debouncer_full::RecommendedCache>;

// Watchers send rescan jobs to the scanner; set in `run` once the scanner exists.
static WATCH_TX: Mutex<Option<Sender<ScanJob>>> = Mutex::new(None);

/// A source as it is watched: its folder, and whether it was there.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Watched {
    id: i64,
    path: String,
    there: bool,
}

/// Watches the folders after the boot scan. M8: only a source that is new, moved, gone or back gets a new watcher; the
/// others keep theirs, and one that can't be watched is not tried again after every scan.
fn watch_sources(c: &rusqlite::Connection, watchers: &mut Vec<(Watched, Option<Watcher>)>) {
    let Some(tx) = WATCH_TX.lock().unwrap().clone() else { return };
    let Ok(sources) = scan::sources(c) else { return };
    let want = sources.into_iter().map(|s| Watched { id: s.id, there: !matches!(s.status.as_str(), "offline" | "not_found"), path: s.path }).collect();
    follow_sources(watchers, want, |w| {
        let (tx, id) = (tx.clone(), w.id);
        let mut d = new_debouncer(Duration::from_secs(2), None, move |res: DebounceEventResult| {
            // Any change (or an overflow error) → incremental rescan of this source (< 3 s at 100k).
            if res.map(|evs| !evs.is_empty()).unwrap_or(true) {
                let _ = tx.send(ScanJob::Source { id, cold: false });
            }
        })
        .ok()?;
        d.watch(Path::new(&w.path), RecursiveMode::Recursive).ok()?;
        Some(d)
    });
}

fn follow_sources<W>(have: &mut Vec<(Watched, Option<W>)>, want: Vec<Watched>, watch: impl Fn(&Watched) -> Option<W>) {
    have.retain(|(w, _)| want.contains(w));
    for w in want {
        if !have.iter().any(|(h, _)| *h == w) {
            let d = if w.there { watch(&w) } else { None };
            have.push((w, d));
        }
    }
}

fn db_path(app: &tauri::App) -> PathBuf {
    if let Ok(p) = std::env::var("XCMP_DB") {
        return PathBuf::from(p);
    }
    app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from(".")).join("library.db")
}

/// Every panic goes to the log file: thread, message and location, plus a backtrace for the first few
/// (a library with many broken files must not fill the log with them). Panics in tag reading, artwork and
/// decoding are caught per file; anything else still ends the app after this is written.
fn install_panic_hook() {
    static COUNT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let n = COUNT.fetch_add(1, Ordering::Relaxed);
        let thread = std::thread::current();
        let name = thread.name().unwrap_or("unnamed");
        if n < 5 {
            log::error!("PANIC in thread {name}: {info}
{}", std::backtrace::Backtrace::force_capture());
        } else {
            log::error!("PANIC in thread {name}: {info}");
        }
        default(info);
    }));
}

/// Set when the library is newer than this app: no command runs (there is no library behind them), the app only shows
/// its message and quits.
static NEWER: AtomicBool = AtomicBool::new(false);

fn known_library(run: impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static) -> impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static {
    let run: Arc<dyn Fn(tauri::ipc::Invoke) -> bool + Send + Sync> = Arc::new(run);
    move |invoke| {
        if NEWER.load(Ordering::Relaxed) {
            invoke.resolver.reject("newer-library");
            return true;
        }
        lanes::dispatch(invoke, &run)
    }
}

/// The message for a library from a newer version, in the interface language (the window never opens, so src/i18n is
/// not there to ask). Arabic: draft.
fn refuse_newer(app: &tauri::App) {
    use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
    NEWER.store(true, Ordering::Relaxed);
    let prefs = match std::env::var("XCMP_DB") {
        Ok(_) => PathBuf::from(prefs_file()),
        Err(_) => app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from(".")).join("prefs.json"),
    };
    let arabic = std::fs::read(prefs).ok().and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok()).is_some_and(|v| v["prefs"]["lang"] == "ar");
    let (title, text) = if arabic {
        ("مكتبتك من إصدار أحدث", "فُتحت هذه المكتبة بإصدار أحدث من XC-MP، ولا يستطيع هذا الإصدار قراءتها. لم يتغير شيء فيها. ثبّت أحدث إصدار لفتحها.")
    } else {
        ("Your library is from a newer version", "This library was last opened with a newer version of XC-MP, and this version can't read it. Nothing in it was changed. Install the latest version to open it.")
    };
    let handle = app.handle().clone();
    app.dialog().message(text).title(title).kind(MessageDialogKind::Warning).show(move |_| handle.exit(0));
}

/// Preferences file for tauri-plugin-store. A throwaway database (XCMP_DB, used by benches and gates) gets its own
/// prefs file next to it, so test runs never change the user's real preferences.
#[tauri::command]
fn prefs_file() -> String {
    match std::env::var("XCMP_DB") {
        Ok(db) => PathBuf::from(db).with_extension("prefs.json").to_string_lossy().into_owned(),
        Err(_) => "prefs.json".into(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    install_panic_hook();
    let mut builder = tauri::Builder::default();
    // Open with (CR-15): one running app. A second launch hands it its files and brings it forward. Not for
    // throwaway libraries (XCMP_DB): bench and gate apps run beside the installed app.
    if std::env::var_os("XCMP_DB").is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            desktop::show_window(app);
            open::open(app, argv);
        }));
    }
    builder
        // Logs stay on this machine: one rotating file in the app's log folder, nothing is sent anywhere.
        .plugin(
            tauri_plugin_log::Builder::new()
                .clear_targets()
                .target(tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir { file_name: Some("xcmp".into()) }))
                .level(log::LevelFilter::Info)
                .max_file_size(1_000_000)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(3))
                .build(),
        )
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        // window size, position and maximized state (approved 2026-12-03)
        // not its visibility: a window closed to the tray must open shown next time (Start minimized decides that)
        .plugin(tauri_plugin_window_state::Builder::default().with_state_flags(tauri_plugin_window_state::StateFlags::all() & !tauri_plugin_window_state::StateFlags::VISIBLE).build())
        // Launch at sign-in (CR-14): the Run key, launched with --minimized
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--minimized"])))
        .register_asynchronous_uri_scheme_protocol("xcart", |_ctx, req, responder| art_protocol(req, responder))
        .setup(|app| {
            log::info!("XC-MP {} starting", app.package_info().version);
            // Stage 6 gate: prove a panic reaches the log and the app keeps running (a side thread dies, nothing else)
            if std::env::var_os("XCMP_TEST_PANIC").is_some() {
                let _ = std::thread::Builder::new().name("panic-test".into()).spawn(|| panic!("XCMP_TEST_PANIC"));
            }
            let path = db_path(app);
            // a library from a newer XC-MP is left alone: say so and quit
            if let Some(v) = db::newer(&path) {
                log::error!("the library is version {v}, newer than this app: not opened");
                refuse_newer(app);
                return Ok(());
            }
            // A1 / A9: absorb nested sources and merge duplicates of renamed / moved sources (backup first)
            if let Err(e) = repair::boot_repair(&path) {
                log::error!("boot repair failed: {e}");
            }
            let lib = Arc::new(Library::open(&path)?);
            // 1.4-A: the daily safety copy, off the startup path. Not for throwaway libraries (benches, gates) unless asked.
            if std::env::var_os("XCMP_DB").is_none() || std::env::var_os("XCMP_BACKUP").is_some() {
                let db = path.clone();
                let _ = std::thread::Builder::new().name("daily-backup".into()).spawn(move || {
                    if let Err(e) = repair::launch_backup(&db) {
                        log::error!("daily library backup failed: {e}");
                    }
                });
            }
            let paused = Arc::new(AtomicBool::new(false));
            let progress = Arc::new(Mutex::new(None));
            let jobs = spawn_scanner(app.handle().clone(), lib.clone(), paused.clone(), progress.clone());
            let art_dir = match std::env::var("XCMP_DB") {
                // throwaway databases get their own artwork cache next to them
                Ok(_) => path.with_extension("art"),
                Err(_) => app.path().app_cache_dir().unwrap_or_else(|_| PathBuf::from(".")).join("art"),
            };
            let prog = progress.clone();
            let _ = ART.set(art::ArtService::start(lib.clone(), art_dir, Arc::new(move || prog.lock().unwrap().is_some())));
            *WATCH_TX.lock().unwrap() = Some(jobs.clone());
            // Index first (the UI can query right away), then the incremental boot scan.
            let (lib2, handle, jobs2) = (lib.clone(), app.handle().clone(), jobs.clone());
            std::thread::spawn(move || {
                if lib2.rebuild().is_ok() {
                    let _ = handle.emit("library-changed", lib2.total());
                }
                let _ = jobs2.send(ScanJob::All { cold: false });
                // after the boot scan, so new and changed files come first
                let _ = jobs2.send(ScanJob::Retag);
            });
            let handle = app.handle().clone();
            let player = player::Player::start(lib.clone(), None, Box::new(move |e| emit_player(&handle, e)))?;
            app.manage(AppState { lib, player, jobs, paused, progress });
            // Stage G: tray and Close behaviour from the prefs file, before the window shows (it starts hidden)
            let prefs_path = match std::env::var("XCMP_DB") {
                Ok(_) => PathBuf::from(prefs_file()),
                Err(_) => app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from(".")).join("prefs.json"),
            };
            let cfg = desktop::read_prefs(&prefs_path);
            let hidden = desktop::start_hidden(&cfg);
            taskbar::setup(app.handle(), cfg.thumb_buttons);
            if let Err(e) = desktop::setup(app.handle(), cfg) {
                log::error!("tray: {e}");
            }
            if !hidden {
                desktop::show_window(app.handle());
            }
            // media keys + overlay: not for throwaway libraries (XCMP_DB), so a bench or gate app never takes the user's keys
            if std::env::var_os("XCMP_DB").is_none() {
                media::setup(app.handle());
            }
            // started by Open with: play the file (after the restored session, which it replaces)
            open::open(app.handle(), std::env::args().collect());
            Ok(())
        })
        .on_window_event(|w, e| {
            // keep the queue and position on exit (restored paused)
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                let to_tray = w.label() != "main" || desktop::config().close_to_tray();
                // the app goes on (tray, or only the mini player closes): the player's own timer saves
                if let Some(st) = w.try_state::<AppState>().filter(|_| !to_tray) {
                    lanes::finish();
                    st.player.save_session();
                }
                // Close button = Minimize to tray (CR-14): the main window hides; Quit in the tray menu exits
                if w.label() == "main" && desktop::config().close_to_tray() {
                    api.prevent_close();
                    let _ = w.hide();
                }
            }
        })
        .invoke_handler(known_library(tauri::generate_handler![
            prefs_file, desktop::desktop_config, desktop::sleep_state, desktop::sleep_set, desktop::sleep_add, desktop::tray_menu_size, desktop::tray_menu_sub, desktop::tray_menu_hide, desktop::tray_menu_show_app, desktop::tray_menu_quit, taskbar::taskbar_icons, taskbar::taskbar_state, taskbar::taskbar_theme,
            player_state, player_play_view, player_play_ids, player_shuffle_ids, player_toggle, player_set_paused, player_seek, player_next, player_previous,
            player_set_volume, player_set_shuffle, player_set_repeat, player_set_queue_end, player_outputs, player_set_output, player_set_replaygain, player_simulate_loss,
            queue_view, queue_jump, queue_add, queue_remove, queue_clear, queue_move, group_track_ids,
            albums_query, albums_rows, albums_selection, album_detail, art_stats, art_cache_size, art_cache_clear, artists_query, artists_rows, artist_detail, artist_albums, home_data, home_rediscover_refresh, most_played, recently_added, play_history, track_lyrics, library_ready,
            library_search, library_properties, library_reveal, library_missing, library_relink, player_shuffle_view, player_play_group,
            fav_set, fav_restore, rating_set, rating_restore, favorites_overview, favorites_query, favorites_summary, favorites_loved, favorites_play_ids, habits, habits_forgotten_ids, favorite_albums_query, favorite_artists,
            userdata_export, userdata_preview, userdata_restore, playlist_export, playlist_import,
            smart_list, smart_names, smart_detail, smart_count, smart_set_sort, smart_track_ids, smart_create, smart_update, smart_rename, smart_delete, smart_played,
            playlists_list, playlist_detail, playlist_played, playlist_rows, playlist_rows_bin, album_extra, album_files, artist_extra, artist_tracks_sorted, tracks_rows_bin, playlist_extra, playlist_order, playlist_rows_at, playlist_create, playlist_rename, playlist_delete, playlist_add, playlist_remove,
            playlist_restore, playlist_move, pins_list, pin_set, pins_reorder,
            library_status, library_query, library_rows, library_rows_bin, library_ids, library_follow, track_states, browse_query, browse_summary, browse_groups, browse_group, album_heads, track_genres, source_add, source_remove, source_relocate, source_rescan, source_impact, scan_pause, rescan,
            library_remove_impact, library_remove, library_excluded, library_restore, library_removed_page, library_removed_tracks, library_restore_albums, library_reveal_removed,
            library_delete_impact, library_delete_files, library_drop]))
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod scanner_tests {
    use super::*;

    /// M8: repeated jobs for the same source wait as one; nothing asked for is left out.
    #[test]
    fn waiting_jobs_are_merged() {
        let run = |jobs: &[ScanJob]| {
            let mut q = VecDeque::new();
            jobs.iter().for_each(|j| add_job(&mut q, *j));
            Vec::from(q)
        };
        let src = |id, cold| ScanJob::Source { id, cold };
        assert_eq!(run(&[src(1, false), src(2, false), src(1, false), src(1, false)]), [src(1, false), src(2, false)]);
        assert_eq!(run(&[src(1, false), src(1, true)]), [src(1, true)]);
        assert_eq!(run(&[ScanJob::All { cold: false }, ScanJob::Retag, src(1, false), src(2, true), ScanJob::Retag]), [ScanJob::All { cold: false }, ScanJob::Retag, src(2, true)]);
        assert_eq!(run(&[ScanJob::All { cold: false }, ScanJob::All { cold: true }, src(3, true)]), [ScanJob::All { cold: true }]);
    }

    /// M8: an offline source does not start the watchers anew after every scan; back online it is watched.
    #[test]
    fn watchers_follow_the_sources() {
        let w = |id: i64, path: &str, there| Watched { id, path: path.into(), there };
        let made = std::cell::RefCell::new(Vec::new());
        let mut have = Vec::new();
        let mut step = |want: Vec<Watched>| {
            follow_sources(&mut have, want, |x| {
                made.borrow_mut().push(x.id);
                (x.id != 3).then_some(()) // 3 can't be watched
            });
            assert!(have.iter().all(|(h, d)| d.is_some() == (h.there && h.id != 3)));
            made.take()
        };
        let first = vec![w(1, "C:/a", true), w(2, "D:/b", false), w(3, "Z:/c", true)];
        assert_eq!(step(first.clone()), [1, 3]);
        assert_eq!(step(first), [0i64; 0], "nothing new");
        assert_eq!(step(vec![w(1, "C:/a", true), w(2, "D:/b", true), w(3, "Z:/c", true)]), [2], "the drive is back");
        assert_eq!(step(vec![w(1, "C:/a2", true), w(3, "Z:/c", true), w(4, "C:/d", true)]), [1, 4], "located elsewhere, one added, one removed");
    }
}
