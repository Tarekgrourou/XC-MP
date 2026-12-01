pub mod db;
pub mod identity;
pub mod library;
pub mod scan;
pub mod tags;

use library::{Library, Row, SortSpec, ViewInfo};
use notify_debouncer_full::{new_debouncer, notify::RecursiveMode, DebounceEventResult};
use scan::{Progress, SourceInfo};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager, State};

enum ScanJob {
    /// Boot / manual rescan of every source (incremental unless `cold`).
    All { cold: bool },
    Source { id: i64, cold: bool },
}

struct AppState {
    lib: Arc<Library>,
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
        sources: scan::sources(&c).map_err(err)?,
        scanning: st.progress.lock().unwrap().clone(),
        paused: st.paused.load(Ordering::Relaxed),
    })
}

#[tauri::command(rename_all = "camelCase")]
fn library_query(st: State<AppState>, sort: SortSpec, filter: String, hide_unavailable: bool, block_start: usize, n: usize) -> Res<ViewInfo> {
    st.lib.query(sort, &filter, hide_unavailable, block_start, n).map_err(err)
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

#[tauri::command]
fn source_add(st: State<AppState>, path: String) -> Res<i64> {
    let c = db::open(st.lib.db_path()).map_err(err)?;
    let id = scan::add_source(&c, &path).map_err(err)?;
    st.jobs.send(ScanJob::Source { id, cold: true }).map_err(err)?;
    Ok(id)
}

#[tauri::command]
fn source_remove(app: tauri::AppHandle, st: State<AppState>, id: i64) -> Res<()> {
    let mut c = db::open(st.lib.db_path()).map_err(err)?;
    scan::remove_source(&mut c, id).map_err(err)?;
    st.lib.rebuild().map_err(err)?;
    let _ = app.emit("library-changed", st.lib.total());
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
fn source_relocate(st: State<AppState>, id: i64, new_path: String) -> Res<()> {
    let mut c = db::open(st.lib.db_path()).map_err(err)?;
    scan::relocate_source(&mut c, id, &new_path).map_err(err)?;
    st.jobs.send(ScanJob::Source { id, cold: false }).map_err(err)
}

#[tauri::command]
fn scan_pause(st: State<AppState>, paused: bool) {
    st.paused.store(paused, Ordering::Relaxed);
}

#[tauri::command]
fn rescan(st: State<AppState>) -> Res<()> {
    st.jobs.send(ScanJob::All { cold: false }).map_err(err)
}

/// Scan worker: owns the writer connection, runs jobs in order, rebuilds the index and notifies the UI.
fn spawn_scanner(app: tauri::AppHandle, lib: Arc<Library>, paused: Arc<AtomicBool>, progress: Arc<Mutex<Option<Progress>>>) -> Sender<ScanJob> {
    let (tx, rx) = channel::<ScanJob>();
    std::thread::spawn(move || {
        let Ok(mut c) = db::open(lib.db_path()) else { return };
        let mut watchers: Vec<(i64, Watcher)> = Vec::new();
        while let Ok(job) = rx.recv() {
            let targets: Vec<(i64, String, bool)> = match job {
                ScanJob::All { cold } => scan::sources(&c).unwrap_or_default().into_iter().map(|s| (s.id, s.path, cold)).collect(),
                ScanJob::Source { id, cold } => scan::source_path(&c, id).ok().flatten().map(|p| vec![(id, p, cold)]).unwrap_or_default(),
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
                let _ = scan::scan_source(&mut c, id, Path::new(&path), cold, &paused, &on_progress);
                *progress.lock().unwrap() = None;
                let _ = lib.rebuild();
                let _ = app.emit("library-changed", lib.total());
            }
            // Watch folders after the boot scan, and re-create watchers when the set of sources changes.
            if sources_changed(&c, &watchers) {
                watchers = watch_sources(&c, WATCH_TX.lock().unwrap().clone());
            }
        }
    });
    tx
}

type Watcher = notify_debouncer_full::Debouncer<notify_debouncer_full::notify::RecommendedWatcher, notify_debouncer_full::RecommendedCache>;

// Watchers send rescan jobs to the scanner; set in `run` once the scanner exists.
static WATCH_TX: Mutex<Option<Sender<ScanJob>>> = Mutex::new(None);

fn sources_changed(c: &rusqlite::Connection, watchers: &[(i64, Watcher)]) -> bool {
    let ids: Vec<i64> = scan::sources(c).unwrap_or_default().iter().map(|s| s.id).collect();
    ids.len() != watchers.len() || ids.iter().zip(watchers).any(|(a, (b, _))| a != b)
}

fn watch_sources(c: &rusqlite::Connection, tx: Option<Sender<ScanJob>>) -> Vec<(i64, Watcher)> {
    let Some(tx) = tx else { return vec![] };
    let mut out = Vec::new();
    for s in scan::sources(c).unwrap_or_default() {
        let tx = tx.clone();
        let id = s.id;
        let Ok(mut d) = new_debouncer(Duration::from_secs(2), None, move |res: DebounceEventResult| {
            // Any change (or an overflow error) → incremental rescan of this source (< 3 s at 100k).
            if res.map(|evs| !evs.is_empty()).unwrap_or(true) {
                let _ = tx.send(ScanJob::Source { id, cold: false });
            }
        }) else {
            continue;
        };
        if d.watch(Path::new(&s.path), RecursiveMode::Recursive).is_ok() {
            out.push((id, d));
        }
    }
    out
}

fn db_path(app: &tauri::App) -> PathBuf {
    if let Ok(p) = std::env::var("XCMP_DB") {
        return PathBuf::from(p);
    }
    app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from(".")).join("library.db")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let path = db_path(app);
            let lib = Arc::new(Library::open(&path)?);
            let paused = Arc::new(AtomicBool::new(false));
            let progress = Arc::new(Mutex::new(None));
            let jobs = spawn_scanner(app.handle().clone(), lib.clone(), paused.clone(), progress.clone());
            *WATCH_TX.lock().unwrap() = Some(jobs.clone());
            // Index first (the UI can query right away), then the incremental boot scan.
            let (lib2, handle, jobs2) = (lib.clone(), app.handle().clone(), jobs.clone());
            std::thread::spawn(move || {
                if lib2.rebuild().is_ok() {
                    let _ = handle.emit("library-changed", lib2.total());
                }
                let _ = jobs2.send(ScanJob::All { cold: false });
            });
            app.manage(AppState { lib, jobs, paused, progress });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![library_status, library_query, library_rows, library_rows_bin, library_ids, source_add, source_remove, source_relocate, scan_pause, rescan])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
