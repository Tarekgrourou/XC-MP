//! Files and folders dropped on the window (Stage D): they join the library where they are (`remove::add_paths`; files
//! outside every library folder keep just their path), then the UI plays or queues them. Nothing on disk is changed.
//! Undo is Remove from library for exactly the tracks in `added`.

use crate::remove::{add_paths, Added};
use crate::tags::is_audio_ext;
use rusqlite::Connection;
use std::collections::HashSet;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Default, serde::Serialize)]
pub struct DropReport {
    /// every dropped track, in drop order (folders by name): what plays
    pub ids: Vec<i64>,
    /// new in the library with this drop, or back from the excluded files
    pub added: Vec<i64>,
    /// in the library already
    pub exists: usize,
    /// first run (S-01): folders, which become library folders instead
    pub folders: Vec<String>,
    pub name: String,
}

/// The music files among `paths`, folders with everything below them, each file once.
pub fn collect(paths: &[PathBuf]) -> Vec<PathBuf> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for p in paths {
        let walk = walkdir::WalkDir::new(p).follow_links(false).sort_by_key(|e| e.file_name().to_string_lossy().to_lowercase());
        for e in walk.into_iter().filter_map(|e| e.ok()) {
            if e.file_type().is_file() && is_audio_ext(e.path()) && seen.insert(crate::repair::norm(&e.path().to_string_lossy())) {
                out.push(e.into_path());
            }
        }
    }
    out
}

fn queue_name(paths: &[PathBuf]) -> String {
    let dir = match paths {
        [one] if one.is_dir() => Some(one.as_path()),
        _ => paths.first().and_then(|p| p.parent()),
    };
    dir.map(|d| d.file_name().map_or_else(|| d.to_string_lossy().to_string(), |n| n.to_string_lossy().to_string())).unwrap_or_default()
}

/// Takes the gate per batch, so a scan keeps going. An error after the first batch still reports what was added.
pub fn add(c: &mut Connection, paths: &[PathBuf], first_run: bool, progress: &dyn Fn(usize, usize)) -> rusqlite::Result<DropReport> {
    const BATCH: usize = 250;
    let (folders, paths): (Vec<PathBuf>, Vec<PathBuf>) = paths.iter().cloned().partition(|p| first_run && Path::is_dir(p));
    let files = collect(&paths);
    let mut rep = DropReport { folders: folders.iter().map(|p| p.to_string_lossy().to_string()).collect(), name: queue_name(&paths), ..Default::default() };
    for (i, batch) in files.chunks(BATCH).enumerate() {
        match add_paths(c, batch) {
            Ok(list) => {
                for a in list {
                    rep.ids.extend(a.id());
                    match a {
                        Added::New(id) | Added::Restored(id) => rep.added.push(id),
                        Added::Exists(_) => rep.exists += 1,
                        Added::NotFound | Added::NotAudio => {}
                    }
                }
            }
            Err(e) if i == 0 => return Err(e),
            Err(e) => {
                log::error!("adding dropped files stopped: {e}");
                break;
            }
        }
        progress((i * BATCH + batch.len()).min(files.len()), files.len());
    }
    Ok(rep)
}
