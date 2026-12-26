//! Remove from library (Stage R) and its way back.
//!
//! - `remove_tracks`: tracks leave the database; files on disk are never touched. Remove source uses it too.
//! - An excluded path stays out of every scan (`excluded`). The row keeps what the track needs to come back as itself:
//!   its id, rating, favorite, added date; `excluded_slots` keeps its playlist positions. Plays stay in `play_events`
//!   under the old id, and `removed_tracks` keeps the length, artist, album and genres of those plays for Habits.
//! - `add_path` / `add_paths`: one file into the library without walking a folder, inside a source or outside all of
//!   them. An excluded path comes back with its old id. Restore uses it; so do dropped files (dropped.rs).
//! - Ids are never used twice (`track_id_floor`, see db.rs v9).

use crate::collections::set_positions;
use crate::db::now_ms;
use crate::repair::{containing_source, is_within, norm};
use crate::scan::{self, Caches, ScanStats};
use crate::tags::{self, ReadResult};
use crate::trash::Reason;
use rayon::prelude::*;
use rusqlite::types::Value;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::{Mutex, MutexGuard};

type R<T> = rusqlite::Result<T>;

/// Removing and adding take turns with a running scan: the scanner holds this while it writes one chunk, and looks at
/// the counter to know that rows it loaded earlier may be gone.
static GATE: Mutex<u64> = Mutex::new(0);

pub fn gate() -> MutexGuard<'static, u64> {
    GATE.lock().unwrap_or_else(|e| e.into_inner())
}

/// The gate for a change the scanner must notice.
pub fn gate_for_change() -> MutexGuard<'static, u64> {
    let mut g = gate();
    *g += 1;
    g
}

fn arr(ids: &[i64]) -> Rc<Vec<Value>> {
    Rc::new(ids.iter().map(|i| Value::Integer(*i)).collect())
}

pub fn find_loose(c: &Connection) -> R<Option<i64>> {
    c.query_row("SELECT id FROM sources WHERE kind = 'files'", [], |r| r.get(0)).optional()
}

/// Playable tracks that lie in no library folder.
pub fn loose_count(c: &Connection) -> R<i64> {
    let Some(id) = find_loose(c)? else { return Ok(0) };
    c.query_row("SELECT COUNT(*) FROM tracks WHERE source_id = ?1 AND unsupported = 0", [id], |r| r.get(0))
}

/// The hidden source of files that lie in no library folder. Created when first needed; never listed or watched.
fn loose_source(c: &Connection) -> R<i64> {
    if let Some(id) = find_loose(c)? {
        return Ok(id);
    }
    c.execute("INSERT INTO sources(path, status, kind) VALUES ('', 'ok', 'files')", [])?;
    Ok(c.last_insert_rowid())
}

/// A folder became source `id`: single files added earlier from inside it move to it (ids unchanged).
pub fn adopt_loose(c: &Connection, id: i64, folder: &str) -> R<()> {
    let Some(loose) = find_loose(c)? else { return Ok(()) };
    for table in ["tracks", "excluded"] {
        let paths: Vec<String> = c.prepare(&format!("SELECT path FROM {table} WHERE source_id = ?1"))?.query_map([loose], |r| r.get(0))?.collect::<R<_>>()?;
        for p in paths.iter().filter(|p| is_within(p, folder)) {
            c.execute(&format!("UPDATE {table} SET source_id = ?2 WHERE path = ?1"), params![p, id])?;
        }
    }
    Ok(())
}

/// Paths of a source that scans leave out.
pub fn excluded_paths(c: &Connection, source: i64) -> R<HashSet<String>> {
    c.prepare("SELECT path FROM excluded WHERE source_id = ?1")?.query_map([source], |r| r.get(0))?.collect()
}

// ---------- remove ----------

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Impact {
    pub tracks: i64,
    pub favorites: i64,
    pub playlist_entries: i64,
}

pub fn impact(c: &Connection, ids: &[i64]) -> R<Impact> {
    c.query_row(
        "SELECT (SELECT COUNT(*) FROM tracks WHERE id IN rarray(?1)), (SELECT COUNT(*) FROM favorites WHERE track_id IN rarray(?1)),
                (SELECT COUNT(*) FROM playlist_items i JOIN playlists p ON p.id = i.playlist_id WHERE p.deleted_at IS NULL AND i.track_id IN rarray(?1))",
        params![arr(ids)],
        |r| Ok(Impact { tracks: r.get(0)?, favorites: r.get(1)?, playlist_entries: r.get(2)? }),
    )
}

/// Tracks leave the library with everything that hangs on them, in the caller's transaction. Plays are kept.
/// `exclude`: the paths stay out of later scans and can be restored; else (Remove source) they are forgotten.
pub fn remove_tracks(tx: &Connection, ids: &[i64], exclude: bool) -> R<()> {
    remove_rows(tx, ids, exclude)?;
    crate::repair::cleanup(tx)
}

/// `remove_tracks` without tidying up the albums, artists and genres that are empty now: the caller does that.
fn remove_rows(tx: &Connection, ids: &[i64], exclude: bool) -> R<()> {
    let a = arr(ids);
    // a removed track that is playing can still count a play, so an excluded one always gets a row
    tx.execute(
        "INSERT OR REPLACE INTO removed_tracks(id, duration_ms, artist_fold, album_gkey, genres)
         SELECT t.id, t.duration_ms, (SELECT ar.fold FROM track_artists ta JOIN artists ar ON ar.id = ta.artist_id WHERE ta.track_id = t.id AND ta.pos = 0),
                (SELECT gkey FROM albums WHERE id = t.album_id),
                (SELECT json_group_array(g.name) FROM track_genres tg JOIN genres g ON g.id = tg.genre_id WHERE tg.track_id = t.id)
         FROM tracks t WHERE t.id IN rarray(?1) AND (?2 OR EXISTS (SELECT 1 FROM play_events p WHERE p.track_id = t.id))",
        params![a, exclude],
    )?;
    if exclude {
        tx.execute(
            "INSERT OR REPLACE INTO excluded(path, source_id, title, artist_text, excluded_at, track_id, duration_ms, rating, rated_at, added_at, fav_at,
                                             album_title, album_artist)
             SELECT t.path, t.source_id, t.title, t.artist_text, ?2, t.id, t.duration_ms, t.rating, t.rated_at, t.added_at, f.added_at,
                    al.title, (SELECT name FROM artists WHERE id = al.artist_id)
             FROM tracks t LEFT JOIN favorites f ON f.track_id = t.id LEFT JOIN albums al ON al.id = t.album_id
             WHERE t.id IN rarray(?1)",
            params![a, now_ms()],
        )?;
    }
    let out: HashSet<i64> = ids.iter().copied().collect();
    let playlists: Vec<i64> =
        tx.prepare("SELECT DISTINCT playlist_id FROM playlist_items WHERE track_id IN rarray(?1)")?.query_map(params![a], |r| r.get(0))?.collect::<R<_>>()?;
    for p in playlists {
        rewrite_playlist(tx, p, &out, &HashSet::new(), exclude)?;
    }
    for sql in [
        "DELETE FROM tracks_fts WHERE rowid IN (SELECT id FROM tracks WHERE id IN rarray(?1))",
        "DELETE FROM track_artists WHERE track_id IN rarray(?1)",
        "DELETE FROM track_genres WHERE track_id IN rarray(?1)",
        "DELETE FROM favorites WHERE track_id IN rarray(?1)",
        "DELETE FROM tracks WHERE id IN rarray(?1)",
    ] {
        tx.execute(sql, params![a])?;
    }
    Ok(())
}

struct Slot {
    before: i64,
    track: i64,
    added: i64,
}

/// A removed track leaves a slot behind: the live position it sat before, and its order among the slots there.
/// Walks entries and slots together, so positions stay exact whatever is removed or put back, in any order.
/// `out`: tracks that leave (as slots when `keep`); `back`: tracks whose slots become entries again.
fn rewrite_playlist(tx: &Connection, playlist: i64, out: &HashSet<i64>, back: &HashSet<i64>, keep: bool) -> R<()> {
    let live: Vec<(i64, i64, i64)> = tx
        .prepare_cached("SELECT id, track_id, added_at FROM playlist_items WHERE playlist_id = ?1 ORDER BY pos, id")?
        .query_map([playlist], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<R<_>>()?;
    let slots: Vec<Slot> = tx
        .prepare_cached("SELECT before_pos, track_id, added_at FROM excluded_slots WHERE playlist_id = ?1 ORDER BY before_pos, ord")?
        .query_map([playlist], |r| Ok(Slot { before: r.get(0)?, track: r.get(1)?, added: r.get(2)? }))?
        .collect::<R<_>>()?;
    tx.execute("DELETE FROM excluded_slots WHERE playlist_id = ?1", [playlist])?;
    let mut put_slot = tx.prepare_cached("INSERT INTO excluded_slots(playlist_id, before_pos, ord, track_id, added_at) VALUES (?1, ?2, ?3, ?4, ?5)")?;
    let mut put_item = tx.prepare_cached("INSERT INTO playlist_items(playlist_id, pos, track_id, added_at) VALUES (?1, ?2, ?3, ?4)")?;
    let mut drop_item = tx.prepare_cached("DELETE FROM playlist_items WHERE id = ?1")?;
    let (mut pos, mut ord, mut moved) = (0i64, 0i64, Vec::new());
    let mut slots = slots.into_iter().peekable();
    for i in 0..=live.len() {
        while let Some(s) = slots.next_if(|s| s.before <= i as i64 || i == live.len()) {
            if back.contains(&s.track) {
                put_item.execute(params![playlist, pos, s.track, s.added])?;
                pos += 1;
            } else {
                put_slot.execute(params![playlist, pos, ord, s.track, s.added])?;
                ord += 1;
            }
        }
        let Some((id, track, added)) = live.get(i).copied() else { break };
        if out.contains(&track) {
            drop_item.execute([id])?;
            if keep {
                put_slot.execute(params![playlist, pos, ord, track, added])?;
                ord += 1;
            }
        } else {
            moved.push((id, pos));
            pos += 1;
        }
    }
    set_positions(tx, &moved)
}

// ---------- delete files (Part 2) ----------

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteImpact {
    pub files: i64,
    pub bytes: i64,
    pub favorites: i64,
    pub playlist_entries: i64,
    /// missing or offline: no file to delete, left out
    pub skipped_missing: i64,
    /// the first file names
    pub names: Vec<String>,
}

/// The tracks among `ids` whose file should be there, in the given order.
fn deletable(c: &Connection, ids: &[i64]) -> R<Vec<(i64, String, i64)>> {
    let mut rows: HashMap<i64, (String, i64)> = c
        .prepare(
            "SELECT t.id, t.path, t.size FROM tracks t JOIN sources s ON s.id = t.source_id
             WHERE t.id IN rarray(?1) AND t.missing = 0 AND s.status NOT IN ('offline', 'not_found')",
        )?
        .query_map(params![arr(ids)], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))?
        .collect::<R<_>>()?;
    Ok(ids.iter().filter_map(|i| rows.remove(i).map(|(p, s)| (*i, p, s))).collect())
}

pub fn delete_impact(c: &Connection, ids: &[i64]) -> R<DeleteImpact> {
    let rows = deletable(c, ids)?;
    let left: Vec<i64> = rows.iter().map(|r| r.0).collect();
    let i = impact(c, &left)?;
    let all = impact(c, ids)?.tracks;
    Ok(DeleteImpact {
        files: rows.len() as i64,
        bytes: rows.iter().map(|r| r.2).sum(),
        favorites: i.favorites,
        playlist_entries: i.playlist_entries,
        skipped_missing: all - rows.len() as i64,
        names: rows.iter().take(5).map(|(_, p, _)| p.rsplit(['\\', '/']).next().unwrap_or(p).to_string()).collect(),
    })
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct Skipped {
    pub id: i64,
    pub path: String,
    pub reason: Reason,
}

#[derive(Debug, Clone, Default, serde::Serialize)]
pub struct DeleteReport {
    pub recycled: Vec<i64>,
    pub skipped: Vec<Skipped>,
}

/// Sends each file away with `recycle`, then removes exactly those tracks from the library, batch by batch, so the
/// folder watcher finds nothing to mark missing. No exclusion: a file restored from the bin comes back as new.
pub fn delete_files(c: &mut Connection, ids: &[i64], busy: &HashSet<i64>, recycle: &dyn Fn(&Path) -> Result<(), Reason>, progress: &dyn Fn(usize, usize)) -> R<DeleteReport> {
    let mut rep = DeleteReport::default();
    let done = delete_batches(c, ids, busy, recycle, progress, &mut rep);
    // M11: once for all files, also when it stopped half-way (it looks at every album, a second at 100k)
    if !rep.recycled.is_empty() {
        let _g = gate_for_change();
        let tx = c.transaction()?;
        crate::repair::cleanup(&tx)?;
        tx.commit()?;
    }
    done.map(|()| rep)
}

fn delete_batches(c: &mut Connection, ids: &[i64], busy: &HashSet<i64>, recycle: &dyn Fn(&Path) -> Result<(), Reason>, progress: &dyn Fn(usize, usize), rep: &mut DeleteReport) -> R<()> {
    const BATCH: usize = 25;
    let rows = deletable(c, ids)?;
    let mut done = 0;
    for batch in rows.chunks(BATCH) {
        let mut gone = Vec::new();
        for (id, path, _) in batch {
            match if busy.contains(id) { Err(Reason::Playing) } else { recycle(Path::new(path)) } {
                Ok(()) => gone.push(*id),
                Err(reason) => rep.skipped.push(Skipped { id: *id, path: path.clone(), reason }),
            }
        }
        if !gone.is_empty() {
            let _g = gate_for_change();
            let tx = c.transaction()?;
            remove_rows(&tx, &gone, false)?;
            tx.commit()?;
        }
        rep.recycled.append(&mut gone);
        done += batch.len();
        progress(done, rows.len());
    }
    Ok(())
}

// ---------- add / restore ----------

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase", tag = "kind", content = "id")]
pub enum Added {
    /// a new track
    New(i64),
    /// an excluded track is back with its old id and everything it had
    Restored(i64),
    /// the path is in the library already
    Exists(i64),
    /// no such file (an exclusion stays)
    NotFound,
    /// not a music file XC-MP knows
    NotAudio,
}

impl Added {
    pub fn id(&self) -> Option<i64> {
        match self {
            Added::New(i) | Added::Restored(i) | Added::Exists(i) => Some(*i),
            _ => None,
        }
    }
}

/// Adds this one file to the library; see `add_paths`.
pub fn add_path(c: &mut Connection, path: &Path) -> R<Added> {
    Ok(add_paths(c, &[path.to_path_buf()])?.remove(0))
}

/// Adds files to the library by path, without walking any folder: to the source they lie in, else to the hidden one.
/// Clears the exclusion of each path that is added. One answer per path, in order. Takes the gate itself; the caller
/// rebuilds the index and tells the UI.
pub fn add_paths(c: &mut Connection, paths: &[PathBuf]) -> R<Vec<Added>> {
    const CHUNK: usize = 500;
    let mut out = Vec::with_capacity(paths.len());
    for chunk in paths.chunks(CHUNK) {
        // read outside the gate: a slow disk must not hold up a scan
        let look = |p: &PathBuf| {
            let md = std::fs::metadata(p).ok().filter(|m| m.is_file()).ok_or(Added::NotFound)?;
            if !tags::is_audio_ext(p) {
                return Err(Added::NotAudio);
            }
            let (mtime, size) = scan::file_stamp(&md);
            Ok((mtime, size, tags::read(p)))
        };
        let read: Vec<Result<(i64, i64, ReadResult), Added>> = scan::pool().install(|| chunk.par_iter().map(look).collect());
        let _g = gate_for_change();
        let tx = c.transaction()?;
        let mut caches = Caches::load(&tx)?;
        let mut back = HashSet::new();
        for (p, res) in chunk.iter().zip(read) {
            out.push(match res {
                Err(e) => e,
                Ok((mtime, size, res)) => add_one(&tx, &mut caches, p, mtime, size, res, &mut back)?,
            });
        }
        let playlists: Vec<i64> = tx
            .prepare("SELECT DISTINCT s.playlist_id FROM excluded_slots s JOIN playlists p ON p.id = s.playlist_id WHERE s.track_id IN rarray(?1)")?
            .query_map(params![arr(&back.iter().copied().collect::<Vec<_>>())], |r| r.get(0))?
            .collect::<R<_>>()?;
        for p in playlists {
            rewrite_playlist(&tx, p, &HashSet::new(), &back, true)?;
        }
        caches.carry.refresh_albums(&tx)?;
        crate::repair::cleanup(&tx)?;
        caches.carry.settle(&tx)?;
        tx.commit()?;
    }
    Ok(out)
}

struct Kept {
    track_id: i64,
    duration_ms: Option<i64>,
    rating: i64,
    rated_at: Option<i64>,
    added_at: i64,
    fav_at: Option<i64>,
}

/// The file now at an excluded path is the one that was removed: same length (within a second; a retag keeps it).
fn same_length(old: Option<i64>, new: Option<i64>) -> bool {
    match (old, new) {
        (Some(a), Some(b)) => (a - b).abs() <= 1000,
        _ => true,
    }
}

fn add_one(tx: &Connection, caches: &mut Caches, path: &Path, mtime: i64, size: i64, res: ReadResult, back: &mut HashSet<i64>) -> R<Added> {
    let given = path.to_string_lossy().replace('/', "\\");
    // inside a source: spelled like the paths its scans find (the source's own spelling, then the rest)
    let (source, path) = match containing_source(tx, &given)? {
        Some(s) => {
            let root = s.path.trim_end_matches(['\\', '/']);
            let rest: String = given.chars().skip(root.chars().count()).collect();
            (s.id, if norm(root) == norm(&given) { given } else { format!("{root}{rest}") })
        }
        None => (loose_source(tx)?, given),
    };
    let mut st = ScanStats::default();
    let file = Path::new(&path);
    let here = tx.query_row("SELECT id, missing FROM tracks WHERE path = ?1", [&path], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, bool>(1)?))).optional()?;
    if let Some((id, missing)) = here {
        if missing {
            scan::write_track(tx, caches, source, file, mtime, size, Some(id), None, res, &mut st)?;
        }
        return Ok(Added::Exists(id));
    }
    let kept = tx
        .query_row("SELECT track_id, duration_ms, rating, rated_at, added_at, fav_at FROM excluded WHERE path = ?1", [&path], |r| {
            Ok(Kept { track_id: r.get(0)?, duration_ms: r.get(1)?, rating: r.get(2)?, rated_at: r.get(3)?, added_at: r.get(4)?, fav_at: r.get(5)? })
        })
        .optional()?;
    tx.execute("DELETE FROM excluded WHERE path = ?1", [&path])?;
    let same = kept.as_ref().filter(|k| same_length(k.duration_ms, scan::parsed_duration(&res)));
    let id = scan::write_track(tx, caches, source, file, mtime, size, None, same.map(|k| k.track_id), res, &mut st)?.0;
    let Some(k) = same else {
        if let Some(k) = &kept {
            // another file took the path: the old track is not coming back
            tx.execute("DELETE FROM excluded_slots WHERE track_id = ?1", [k.track_id])?;
        }
        return Ok(Added::New(id));
    };
    tx.execute("UPDATE tracks SET rating = ?2, rated_at = ?3, added_at = ?4 WHERE id = ?1", params![id, k.rating, k.rated_at, k.added_at])?;
    if let Some(at) = k.fav_at {
        tx.execute("INSERT OR REPLACE INTO favorites(track_id, added_at) VALUES (?1, ?2)", params![id, at])?;
    }
    tx.execute("DELETE FROM removed_tracks WHERE id = ?1", [id])?;
    back.insert(id);
    Ok(Added::Restored(id))
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExcludedRow {
    pub path: String,
    pub title: Option<String>,
    pub artist: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct ExcludedList {
    pub total: i64,
    pub rows: Vec<ExcludedRow>,
}

/// Settings › Library sources › Excluded files, newest first. `after`: the last path already shown (keyset).
pub fn excluded_list(c: &Connection, after: Option<&str>, limit: usize) -> R<ExcludedList> {
    let total = c.query_row("SELECT COUNT(*) FROM excluded", [], |r| r.get(0))?;
    let rows = c
        .prepare_cached(
            "SELECT path, title, artist_text FROM excluded
             WHERE ?1 IS NULL OR (excluded_at, path) < (SELECT excluded_at, path FROM excluded WHERE path = ?1)
             ORDER BY excluded_at DESC, path DESC LIMIT ?2",
        )?
        .query_map(params![after, limit as i64], |r| Ok(ExcludedRow { path: r.get(0)?, title: r.get(1)?, artist: r.get(2)? }))?
        .collect::<R<_>>()?;
    Ok(ExcludedList { total, rows })
}

#[derive(Debug, Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreReport {
    pub restored: usize,
    /// files that are not there any more: they stay excluded
    pub not_found: Vec<String>,
}

/// Restores excluded files (all when `paths` is None).
pub fn restore(c: &mut Connection, paths: Option<Vec<String>>) -> R<RestoreReport> {
    let paths = match paths {
        Some(p) => p,
        None => c.prepare("SELECT path FROM excluded")?.query_map([], |r| r.get(0))?.collect::<R<_>>()?,
    };
    let files: Vec<PathBuf> = paths.iter().map(PathBuf::from).collect();
    let mut rep = RestoreReport::default();
    for (p, a) in paths.into_iter().zip(add_paths(c, &files)?) {
        match a.id() {
            Some(_) => rep.restored += 1,
            None => rep.not_found.push(p),
        }
    }
    Ok(rep)
}

/// 1.3 CR-30 Removed page: albums whose every track was removed (their album row is gone) form the Albums section;
/// every other removed file is a Tracks row. `gone` = the album keys of removed files with no album left.
const GONE: &str = "WITH gone AS (
    SELECT DISTINCT r.album_gkey AS k FROM excluded e JOIN removed_tracks r ON r.id = e.track_id
    WHERE r.album_gkey IS NOT NULL AND NOT EXISTS (SELECT 1 FROM albums a WHERE a.gkey = r.album_gkey))";

#[derive(Debug, Clone, Copy, PartialEq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RemovedSort {
    /// newest removal first
    Recent,
    /// A to Z (the file name when a file has no title)
    Title,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemovedTrack {
    pub path: String,
    pub title: String,
    pub artist: Option<String>,
    pub album: Option<String>,
    /// when it was removed (ms)
    pub at: i64,
    /// the album, when it is still in the library (its cover)
    pub album_id: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemovedAlbum {
    pub key: String,
    pub title: String,
    pub artist: Option<String>,
    pub tracks: i64,
    /// the latest removal of its tracks (ms)
    pub at: i64,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemovedPage {
    /// every removed file
    pub total: i64,
    /// rows in the Tracks section
    pub tracks: i64,
    pub albums: Vec<RemovedAlbum>,
}

fn file_name(path: &str) -> String {
    Path::new(path).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| path.to_string())
}
fn folder_name(path: &str) -> String {
    Path::new(path).parent().and_then(|p| p.file_name()).map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| path.to_string())
}

/// The page's counts and its Albums section (all of them: one row per album, so few next to the files).
pub fn removed_page(c: &Connection, sort: RemovedSort) -> R<RemovedPage> {
    let total = c.query_row("SELECT COUNT(*) FROM excluded", [], |r| r.get(0))?;
    let mut albums: Vec<RemovedAlbum> = c
        .prepare_cached(&format!(
            "{GONE} SELECT r.album_gkey, MAX(e.album_title), MAX(COALESCE(e.album_artist, e.artist_text)), COUNT(*), MAX(e.excluded_at), MIN(e.path)
             FROM excluded e JOIN removed_tracks r ON r.id = e.track_id WHERE r.album_gkey IN (SELECT k FROM gone)
             GROUP BY r.album_gkey"
        ))?
        .query_map([], |r| {
            let title: Option<String> = r.get(1)?;
            let path: String = r.get(5)?;
            Ok(RemovedAlbum { key: r.get(0)?, title: title.unwrap_or_else(|| folder_name(&path)), artist: r.get(2)?, tracks: r.get(3)?, at: r.get(4)? })
        })?
        .collect::<R<_>>()?;
    match sort {
        RemovedSort::Recent => albums.sort_by(|a, b| b.at.cmp(&a.at).then_with(|| a.key.cmp(&b.key))),
        RemovedSort::Title => albums.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()).then_with(|| a.key.cmp(&b.key))),
    }
    let in_albums: i64 = albums.iter().map(|a| a.tracks).sum();
    Ok(RemovedPage { total, tracks: total - in_albums, albums })
}

/// One page of the Tracks section in `sort` order, after the row with path `after` (keyset).
pub fn removed_tracks(c: &Connection, sort: RemovedSort, after: Option<&str>, limit: usize) -> R<Vec<RemovedTrack>> {
    let (key, cmp, order) = match sort {
        RemovedSort::Recent => ("e.excluded_at", "<", "DESC"),
        RemovedSort::Title => ("lower(COALESCE(e.title, e.path))", ">", "ASC"),
    };
    let sql = format!(
        "{GONE}, cur AS (SELECT {key} AS k, e.path AS p FROM excluded e WHERE e.path = ?1)
         SELECT e.path, e.title, e.artist_text, e.album_title, e.excluded_at, (SELECT a.id FROM albums a WHERE a.gkey = r.album_gkey)
         FROM excluded e LEFT JOIN removed_tracks r ON r.id = e.track_id
         WHERE (r.album_gkey IS NULL OR r.album_gkey NOT IN (SELECT k FROM gone))
           AND (?1 IS NULL OR ({key}, e.path) {cmp} (SELECT k, p FROM cur))
         ORDER BY {key} {order}, e.path {order} LIMIT ?2"
    );
    let rows = c
        .prepare_cached(&sql)?
        .query_map(params![after, limit as i64], |r| {
            let path: String = r.get(0)?;
            let title: Option<String> = r.get(1)?;
            Ok(RemovedTrack { title: title.unwrap_or_else(|| file_name(&path)), path, artist: r.get(2)?, album: r.get(3)?, at: r.get(4)?, album_id: r.get(5)? })
        })?
        .collect::<R<_>>()?;
    Ok(rows)
}

/// The files of removed albums (by key), for Restore on an album row.
pub fn removed_album_paths(c: &Connection, keys: &[String]) -> R<Vec<String>> {
    let ks: Rc<Vec<Value>> = Rc::new(keys.iter().map(|k| Value::Text(k.clone())).collect());
    c.prepare_cached("SELECT e.path FROM excluded e JOIN removed_tracks r ON r.id = e.track_id WHERE r.album_gkey IN rarray(?1)")?
        .query_map(params![ks], |r| r.get(0))?
        .collect()
}

enum Found {
    Gone,
    Same,
    Read(i64, i64, ReadResult),
}

/// Rescan of the single files: each stored path is checked by itself (no folder walk). Gone → missing, changed → read
/// again, back → available. Rows are never deleted. Returns true when something changed.
pub fn scan_loose(c: &mut Connection) -> R<bool> {
    let Some(source) = find_loose(c)? else { return Ok(false) };
    let known: HashMap<String, (i64, i64, i64, bool)> = c
        .prepare("SELECT path, id, mtime, size, missing FROM tracks WHERE source_id = ?1")?
        .query_map([source], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))))?
        .collect::<R<_>>()?;
    let found: Vec<(&String, i64, Found)> = scan::pool().install(|| known
        .par_iter()
        .filter_map(|(p, (id, mtime, size, missing))| match std::fs::metadata(p) {
            Err(_) => (!missing).then_some((p, *id, Found::Gone)),
            Ok(md) => {
                let (m, s) = scan::file_stamp(&md);
                if (m, s) == (*mtime, *size) {
                    missing.then_some((p, *id, Found::Same))
                } else {
                    Some((p, *id, Found::Read(m, s, tags::read(Path::new(p)))))
                }
            }
        })
        .collect());
    if found.is_empty() {
        return Ok(false);
    }
    let _g = gate();
    let tx = c.transaction()?;
    let mut caches = Caches::load(&tx)?;
    let mut st = ScanStats::default();
    for (p, id, f) in found {
        // removed, or moved to a new source, since the list was made
        let here: bool = tx.query_row("SELECT COUNT(*) FROM tracks WHERE id = ?1 AND source_id = ?2", params![id, source], |r| r.get(0))?;
        if !here {
            continue;
        }
        match f {
            Found::Gone => {
                tx.execute("UPDATE tracks SET missing = 1 WHERE id = ?1", [id])?;
            }
            Found::Same => {
                tx.execute("UPDATE tracks SET missing = 0 WHERE id = ?1", [id])?;
            }
            Found::Read(m, s, res) => {
                scan::write_track(&tx, &mut caches, source, Path::new(p), m, s, Some(id), None, res, &mut st)?;
            }
        }
    }
    caches.carry.refresh_albums(&tx)?;
    crate::repair::cleanup(&tx)?;
    caches.carry.settle(&tx)?;
    tx.commit()?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::habits::Period;
    use crate::library::Library;
    use lofty::config::WriteOptions;
    use lofty::tag::{Accessor, ItemKey, Tag, TagExt, TagType};
    use std::sync::atomic::AtomicBool;

    struct T {
        dir: PathBuf,
        c: Connection,
        src: i64,
    }

    /// A tagged 16-bit mono WAV of `ms` milliseconds.
    fn wav(path: &Path, ms: u32, title: &str, artist: &str, album: &str) {
        let rate = 8000u32;
        let data = rate * ms / 1000 * 2;
        let mut b = Vec::new();
        b.extend_from_slice(b"RIFF");
        b.extend_from_slice(&(36 + data).to_le_bytes());
        b.extend_from_slice(b"WAVEfmt ");
        b.extend_from_slice(&16u32.to_le_bytes());
        b.extend_from_slice(&1u16.to_le_bytes());
        b.extend_from_slice(&1u16.to_le_bytes());
        b.extend_from_slice(&rate.to_le_bytes());
        b.extend_from_slice(&(rate * 2).to_le_bytes());
        b.extend_from_slice(&2u16.to_le_bytes());
        b.extend_from_slice(&16u16.to_le_bytes());
        b.extend_from_slice(b"data");
        b.extend_from_slice(&data.to_le_bytes());
        b.resize(b.len() + data as usize, 0);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, b).unwrap();
        let mut t = Tag::new(TagType::Id3v2);
        t.set_title(title.into());
        t.set_artist(artist.into());
        t.set_album(album.into());
        t.set_genre("Dub".into());
        t.insert_text(ItemKey::AlbumArtist, artist.into());
        t.save_to_path(path, WriteOptions::default()).unwrap();
    }

    /// A source "lib" with album A (3 tracks, Ann) and album B (1 track, Bob), scanned.
    fn setup(name: &str) -> T {
        let dir = std::env::temp_dir().join(format!("xcmp-rm-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        // the long name: the temp folder can come in its short form (RUNNER~1), and the Recycle Bin records the long one
        let dir = dir.canonicalize().map(|d| PathBuf::from(d.to_string_lossy().trim_start_matches(r"\\?\"))).unwrap();
        let root = dir.join("lib");
        for i in 1..=3u32 {
            wav(&root.join("A").join(format!("{i}.wav")), 2000 * i, &format!("a{i}"), "Ann", "A");
        }
        wav(&root.join("B").join("1.wav"), 3000, "b1", "Bob", "B");
        let c = crate::db::open(&dir.join("library.db")).unwrap();
        let src = scan::add_source(&c, &root.to_string_lossy()).unwrap();
        let mut t = T { dir, c, src };
        t.scan();
        t
    }

    impl T {
        fn root(&self) -> PathBuf {
            self.dir.join("lib")
        }
        fn scan(&mut self) -> ScanStats {
            let root = self.root();
            scan::scan_source(&mut self.c, self.src, &root, false, &AtomicBool::new(false), &|_| {}).unwrap()
        }
        fn q(&self, sql: &str) -> i64 {
            self.c.query_row(sql, [], |r| r.get(0)).unwrap()
        }
        fn id(&self, title: &str) -> i64 {
            self.c.query_row("SELECT id FROM tracks WHERE title = ?1", [title], |r| r.get(0)).unwrap()
        }
        fn remove(&mut self, ids: &[i64]) {
            let _g = gate_for_change();
            let tx = self.c.transaction().unwrap();
            remove_tracks(&tx, ids, true).unwrap();
            tx.commit().unwrap();
        }
        fn playlist(&self, id: i64, tracks: &[i64]) {
            self.c.execute("INSERT INTO playlists(id, name, created_at, updated_at) VALUES (?1, 'p', 0, 0)", [id]).unwrap();
            for (i, t) in tracks.iter().enumerate() {
                self.c.execute("INSERT INTO playlist_items(playlist_id, pos, track_id, added_at) VALUES (?1, ?2, ?3, ?2 + 100)", params![id, i as i64, t]).unwrap();
            }
        }
        fn items(&self, p: i64) -> Vec<(i64, i64)> {
            self.c.prepare("SELECT pos, track_id FROM playlist_items WHERE playlist_id = ?1 ORDER BY pos").unwrap().query_map([p], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().map(|r| r.unwrap()).collect()
        }
        fn play(&self, id: i64, n: i64) {
            for i in 0..n {
                self.c.execute("INSERT INTO play_events(track_id, played_at) VALUES (?1, ?2)", params![id, now_ms() - 1000 * (i + 1)]).unwrap();
            }
        }
    }

    /// M11: deleting many files tidies albums, artists and genres once at the end, not after every batch; also when it
    /// stops half-way.
    #[test]
    fn a_long_deletion_tidies_up_once() {
        let mut t = setup("tidy");
        let ids: Vec<i64> = (0..60)
            .map(|i| {
                let id = 5000 + i;
                t.c.execute("INSERT INTO albums(id, gkey, folder) VALUES (?1, ?1, 'f')", [id]).unwrap();
                t.c.execute("INSERT INTO tracks(id, source_id, path, mtime, size, title, album_id, added_at) VALUES (?1, ?2, 'X:/' || ?1, 0, 1, 't', ?1, 0)", params![id, t.src]).unwrap();
                id
            })
            .collect();
        let runs = || crate::repair::CLEANUPS.with(|n| n.replace(0));
        let left = |t: &T| t.q("SELECT COUNT(*) FROM albums WHERE id >= 5000");
        // the third batch fails: the first two are gone, with their albums
        t.c.execute_batch("CREATE TRIGGER stop BEFORE DELETE ON tracks WHEN old.id = 5055 BEGIN SELECT RAISE(ABORT, 'stop'); END").unwrap();
        runs();
        assert!(delete_files(&mut t.c, &ids, &HashSet::new(), &|_| Ok(()), &|_, _| {}).is_err());
        assert_eq!((runs(), left(&t)), (1, 10));
        t.c.execute_batch("DROP TRIGGER stop").unwrap();
        assert_eq!(delete_files(&mut t.c, &ids, &HashSet::new(), &|_| Ok(()), &|_, _| {}).unwrap().recycled.len(), 10);
        assert_eq!((runs(), left(&t)), (1, 0));
        // nothing deleted: nothing to tidy
        delete_files(&mut t.c, &ids, &HashSet::new(), &|_| Ok(()), &|_, _| {}).unwrap();
        assert_eq!(runs(), 0);
        let _ = std::fs::remove_dir_all(&t.dir);
    }

    /// CR-30: a fully removed album is one Albums row (with its tag title, kept by v10); a partly removed one leaves
    /// Tracks rows that still show its cover. Both orders page by keyset without gaps or repeats.
    #[test]
    fn removed_page_groups_and_pages() {
        let mut t = setup("page");
        let (a1, a2, b) = (t.id("a1"), t.id("a2"), t.id("b1"));
        t.remove(&[b]);
        t.c.execute("UPDATE excluded SET excluded_at = excluded_at - 5000", []).unwrap();
        t.remove(&[a2]);
        t.c.execute("UPDATE excluded SET excluded_at = excluded_at - 5000 WHERE title = 'a2'", []).unwrap();
        t.remove(&[a1]);
        let page = removed_page(&t.c, RemovedSort::Recent).unwrap();
        assert_eq!((page.total, page.tracks), (3, 2));
        assert_eq!(page.albums.len(), 1);
        assert_eq!((page.albums[0].title.as_str(), page.albums[0].artist.as_deref(), page.albums[0].tracks), ("B", Some("Bob"), 1));
        let rows = removed_tracks(&t.c, RemovedSort::Recent, None, 10).unwrap();
        assert_eq!(rows.iter().map(|r| r.title.as_str()).collect::<Vec<_>>(), ["a1", "a2"], "newest first");
        assert!(rows.iter().all(|r| r.album.as_deref() == Some("A") && r.album_id.is_some()), "album A is still there");
        let first = removed_tracks(&t.c, RemovedSort::Title, None, 1).unwrap();
        let next = removed_tracks(&t.c, RemovedSort::Title, Some(&first[0].path), 5).unwrap();
        assert_eq!((first[0].title.as_str(), next.iter().map(|r| r.title.as_str()).collect::<Vec<_>>()), ("a1", vec!["a2"]));
        let next = removed_tracks(&t.c, RemovedSort::Recent, Some(&rows[0].path), 5).unwrap();
        assert_eq!(next.iter().map(|r| r.title.as_str()).collect::<Vec<_>>(), ["a2"]);

        // restoring album B brings it back and leaves the A tracks listed
        let paths = removed_album_paths(&t.c, &[page.albums[0].key.clone()]).unwrap();
        assert_eq!(restore(&mut t.c, Some(paths)).unwrap().restored, 1);
        let page = removed_page(&t.c, RemovedSort::Title).unwrap();
        assert_eq!((page.total, page.tracks, page.albums.len()), (2, 2, 0));
        let _ = std::fs::remove_dir_all(&t.dir);
    }

    /// The Removed page on a copy of the 100k library: removes 5,000 tracks once (every 20th track, plus 40 whole
    /// albums), then times the page and two Tracks pages in each order.
    /// `XCMP_BENCH_DB=<copy> cargo test --release --lib removed_timing -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn removed_timing() {
        let Ok(db) = std::env::var("XCMP_BENCH_DB") else { return };
        let mut c = crate::db::open(Path::new(&db)).unwrap();
        if c.query_row("SELECT COUNT(*) FROM excluded", [], |r| r.get::<_, i64>(0)).unwrap() == 0 {
            let ids: Vec<i64> = c
                .prepare("SELECT id FROM tracks WHERE id % 20 = 0 OR album_id IN (SELECT id FROM albums ORDER BY id LIMIT 40)")
                .unwrap()
                .query_map([], |r| r.get(0))
                .unwrap()
                .map(|r| r.unwrap())
                .collect();
            let tx = c.transaction().unwrap();
            remove_tracks(&tx, &ids, true).unwrap();
            crate::repair::cleanup(&tx).unwrap();
            tx.commit().unwrap();
        }
        let time = |label: &str, f: &dyn Fn() -> String| {
            let mut ms = Vec::new();
            let mut out = String::new();
            for _ in 0..5 {
                let t = std::time::Instant::now();
                out = f();
                ms.push(t.elapsed().as_secs_f64() * 1e3);
            }
            ms.sort_by(|a, b| a.partial_cmp(b).unwrap());
            println!("{label}: median {:.2} ms, max {:.2} ms ({out})", ms[2], ms[4]);
        };
        for sort in [RemovedSort::Recent, RemovedSort::Title] {
            time(&format!("removed_page {sort:?}"), &|| {
                let p = removed_page(&c, sort).unwrap();
                format!("{} total · {} tracks · {} albums", p.total, p.tracks, p.albums.len())
            });
            let first = removed_tracks(&c, sort, None, 200).unwrap();
            time(&format!("removed_tracks {sort:?} first"), &|| format!("{}", removed_tracks(&c, sort, None, 200).unwrap().len()));
            let last = first.last().unwrap().path.clone();
            time(&format!("removed_tracks {sort:?} next"), &|| format!("{}", removed_tracks(&c, sort, Some(&last), 200).unwrap().len()));
        }
    }

    #[test]
    fn remove_and_restore_round_trip() {
        let mut t = setup("trip");
        let (a1, a2, a3, b) = (t.id("a1"), t.id("a2"), t.id("a3"), t.id("b1"));
        t.c.execute("INSERT INTO favorites VALUES (?1, 77)", [a2]).unwrap();
        t.c.execute("UPDATE tracks SET rating = 4, rated_at = 55, added_at = 9 WHERE id = ?1", [a2]).unwrap();
        t.c.execute("INSERT INTO album_art(album_id, kind) SELECT id, 'none' FROM albums", []).unwrap();
        t.playlist(1, &[a1, a2, b, a2, a3]);
        let full = t.items(1);
        t.play(a2, 3);
        assert_eq!(impact(&t.c, &[a1, a2]).unwrap(), Impact { tracks: 2, favorites: 1, playlist_entries: 3 });

        t.remove(&[a1, a2]);
        assert_eq!(t.q("SELECT COUNT(*) FROM tracks"), 2);
        assert_eq!(t.q("SELECT COUNT(*) FROM albums"), 2, "album A keeps a track");
        assert_eq!(t.items(1), vec![(0, b), (1, a3)]);
        assert_eq!(t.q("SELECT COUNT(*) FROM favorites"), 0);
        assert_eq!(t.q("SELECT COUNT(*) FROM play_events"), 3, "plays are kept");
        assert_eq!(t.q("SELECT COUNT(*) FROM tracks_fts WHERE tracks_fts MATCH '\"Ann\"'"), 1);

        t.remove(&[a3]); // the rest of the album
        assert_eq!((t.q("SELECT COUNT(*) FROM albums"), t.q("SELECT COUNT(*) FROM album_art")), (1, 1));
        assert_eq!(t.q("SELECT COUNT(*) FROM artists WHERE name = 'Ann'"), 0);
        for p in ["A/1.wav", "A/2.wav", "A/3.wav"] {
            assert!(t.root().join(p).exists(), "files are never touched");
        }
        let st = t.scan();
        assert_eq!((st.added, st.marked_missing), (0, 0));
        assert_eq!(t.q("SELECT COUNT(*) FROM tracks"), 1, "a rescan does not bring them back");

        // a new file never gets a removed id
        wav(&t.root().join("B").join("2.wav"), 1000, "b2", "Bob", "B");
        t.scan();
        let b2 = t.id("b2");
        assert!(![a1, a2, a3, b].contains(&b2));

        // restore, one at a time and out of order
        let list = excluded_list(&t.c, None, 2).unwrap();
        assert_eq!((list.total, list.rows.len()), (3, 2));
        let next = excluded_list(&t.c, Some(&list.rows[1].path), 2).unwrap();
        assert_eq!(next.rows.len(), 1);
        for f in ["2.wav", "3.wav", "1.wav"] {
            let p = t.root().join("A").join(f).to_string_lossy().to_string();
            assert_eq!(restore(&mut t.c, Some(vec![p])).unwrap().restored, 1);
        }
        assert_eq!((t.id("a1"), t.id("a2"), t.id("a3")), (a1, a2, a3), "old ids");
        assert_eq!(t.items(1), full, "every playlist slot is back in its place");
        let a: (i64, i64, i64, i64) = t
            .c
            .query_row("SELECT rating, rated_at, added_at, (SELECT added_at FROM favorites WHERE track_id = id) FROM tracks WHERE id = ?1", [a2], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .unwrap();
        assert_eq!(a, (4, 55, 9, 77));
        assert_eq!(t.q(&format!("SELECT COUNT(*) FROM play_events WHERE track_id = {a2}")), 3);
        assert_eq!(t.q("SELECT (SELECT COUNT(*) FROM excluded) + (SELECT COUNT(*) FROM excluded_slots) + (SELECT COUNT(*) FROM removed_tracks)"), 0);
        assert_eq!(t.scan().added, 0);
    }

    #[test]
    fn missing_stays_excluded_and_another_file_is_new() {
        let mut t = setup("miss");
        let (a1, a2) = (t.id("a1"), t.id("a2"));
        t.playlist(1, &[a1, a2]);
        t.remove(&[a1, a2]);
        std::fs::remove_file(t.root().join("A").join("1.wav")).unwrap();
        wav(&t.root().join("A").join("2.wav"), 9000, "other", "Cleo", "C"); // a different recording
        let rep = restore(&mut t.c, None).unwrap();
        assert_eq!((rep.restored, rep.not_found.len()), (1, 1));
        assert_eq!(t.q("SELECT COUNT(*) FROM excluded"), 1);
        assert_ne!(t.id("other"), a2, "an id never means another file");
        assert_eq!(t.items(1), vec![], "the other file does not take the playlist slot");
        assert_eq!(t.q("SELECT COUNT(*) FROM excluded_slots"), 1, "the missing one keeps its slot");
    }

    #[test]
    fn add_path_anywhere() {
        let mut t = setup("add");
        // inside a source, spelled differently: the same row a scan makes
        let p = t.root().join("B").join("9.wav");
        wav(&p, 1000, "b9", "Bob", "B");
        let odd = PathBuf::from(p.to_string_lossy().replace('\\', "/"));
        assert!(matches!(add_path(&mut t.c, &odd).unwrap(), Added::New(_)));
        assert_eq!(t.scan().added, 0);
        let b9 = t.id("b9");
        assert_eq!(add_path(&mut t.c, &p).unwrap(), Added::Exists(b9));
        // outside every source
        let out = t.dir.join("drop").join("x.wav");
        wav(&out, 1000, "x", "Xen", "X");
        let Added::New(x) = add_path(&mut t.c, &out).unwrap() else { panic!() };
        assert_eq!(scan::sources(&t.c).unwrap().len(), 1, "the hidden source is not listed");
        t.scan();
        assert!(!scan_loose(&mut t.c).unwrap());
        assert_eq!(t.q(&format!("SELECT missing FROM tracks WHERE id = {x}")), 0, "rescans keep it");
        // excluded, then added again
        t.remove(&[x]);
        assert_eq!(add_path(&mut t.c, &out).unwrap(), Added::Restored(x));
        // gone, then back
        let aside = t.dir.join("x.bak");
        std::fs::rename(&out, &aside).unwrap();
        assert!(scan_loose(&mut t.c).unwrap());
        assert_eq!(t.q(&format!("SELECT missing FROM tracks WHERE id = {x}")), 1);
        std::fs::rename(&aside, &out).unwrap();
        assert!(scan_loose(&mut t.c).unwrap());
        assert_eq!(t.q(&format!("SELECT missing FROM tracks WHERE id = {x}")), 0);
        // its folder becomes a source: same id, not read twice
        let folder = t.dir.join("drop");
        let s = scan::add_source(&t.c, &folder.to_string_lossy()).unwrap();
        adopt_loose(&t.c, s, &folder.to_string_lossy()).unwrap();
        let st = scan::scan_source(&mut t.c, s, &folder, false, &AtomicBool::new(false), &|_| {}).unwrap();
        assert_eq!((st.added, t.id("x")), (0, x));
        // not music, not there
        let txt = t.dir.join("n.txt");
        std::fs::write(&txt, "x").unwrap();
        assert_eq!(add_path(&mut t.c, &txt).unwrap(), Added::NotAudio);
        assert_eq!(add_path(&mut t.c, &t.dir.join("none.wav")).unwrap(), Added::NotFound);
    }

    /// rc2-3: the dropped-files source is listed under Sources while it holds tracks; Remove empties it, and a
    /// library folder that contains the files adopts them (same ids, nothing twice).
    #[test]
    fn dropped_files_row() {
        let mut t = setup("droprow");
        assert!(scan::dropped(&t.c).unwrap().is_none(), "no row before a drop");
        let out = t.dir.join("Many");
        for i in 0..20u32 {
            wav(&out.join(format!("{i:02}.wav")), 1000, &format!("m{i}"), "Many", "M");
        }
        let one = t.dir.join("One").join("o.wav");
        wav(&one, 1000, "o", "One", "O");
        std::fs::write(t.dir.join("One").join("x.opus"), "not decoded in v1").unwrap();
        crate::dropped::add(&mut t.c, &[one.clone()], false, &|_, _| {}).unwrap();
        let row = scan::dropped(&t.c).unwrap().expect("row after one file");
        assert_eq!((row.path.as_str(), row.tracks), ("", 1));
        crate::dropped::add(&mut t.c, &[out.clone(), t.dir.join("One").join("x.opus")], false, &|_, _| {}).unwrap();
        let row = scan::dropped(&t.c).unwrap().unwrap();
        assert_eq!((row.tracks, row.unsupported), (21, 1), "20 more playable, the Opus file skipped");
        assert_eq!(scan::sources(&t.c).unwrap().len(), 1, "folder sources unchanged");
        // the One folder becomes a library folder: its files leave the row, ids kept, nothing added twice
        let o = t.id("o");
        let folder = t.dir.join("One");
        let s = scan::add_source(&t.c, &folder.to_string_lossy()).unwrap();
        adopt_loose(&t.c, s, &folder.to_string_lossy()).unwrap();
        let st = scan::scan_source(&mut t.c, s, &folder, false, &AtomicBool::new(false), &|_| {}).unwrap();
        assert_eq!((st.added, t.id("o")), (0, o));
        let row = scan::dropped(&t.c).unwrap().unwrap();
        assert_eq!((row.tracks, row.unsupported), (20, 0));
        // Remove on the row: its tracks leave the library, the row goes
        let gone = scan::remove_source(&mut t.c, row.id).unwrap();
        assert_eq!(gone.len(), 20);
        assert!(scan::dropped(&t.c).unwrap().is_none());
        assert_eq!(t.q("SELECT COUNT(*) FROM tracks WHERE title LIKE 'm%'"), 0);
        // dropping again starts a new row
        crate::dropped::add(&mut t.c, &[out.join("00.wav")], false, &|_, _| {}).unwrap();
        assert_eq!(scan::dropped(&t.c).unwrap().unwrap().tracks, 1);
    }

    #[test]
    fn dropped_files_join_the_library() {
        let mut t = setup("drop");
        let out = t.dir.join("Out");
        wav(&out.join("b.wav"), 1000, "ob", "Out", "O");
        wav(&out.join("A.wav"), 1000, "oa", "Out", "O");
        wav(&out.join("sub").join("c.wav"), 1000, "oc", "Out", "O");
        std::fs::write(out.join("cover.jpg"), "x").unwrap();
        std::fs::write(out.join("list.m3u"), "x").unwrap();
        let before: Vec<_> = walkdir::WalkDir::new(&t.dir).into_iter().flatten().filter(|e| e.path().starts_with(&out)).map(|e| (e.path().to_path_buf(), std::fs::metadata(e.path()).unwrap().modified().unwrap(), std::fs::read(e.path()).ok())).collect();
        let (a1, a2) = (t.id("a1"), t.id("a2"));
        let a = t.root().join("A");
        t.remove(&[a2]);
        // a folder, a file in it again, a library file, an excluded one, a file that is not music
        let drop = [out.clone(), out.join("b.wav"), a.join("1.wav"), a.join("2.wav"), out.join("cover.jpg")];
        let rep = crate::dropped::add(&mut t.c, &drop, false, &|_, _| {}).unwrap();
        let (oa, ob, oc) = (t.id("oa"), t.id("ob"), t.id("oc"));
        assert_eq!(rep.ids, vec![oa, ob, oc, a1, a2]);
        assert_eq!(rep.added, vec![oa, ob, oc, a2], "the drop wins over the exclusion");
        assert_eq!((rep.exists, rep.name.as_str(), loose_count(&t.c).unwrap()), (1, t.dir.file_name().unwrap().to_str().unwrap(), 3));
        assert_eq!(t.q("SELECT COUNT(*) FROM excluded"), 0);
        assert_eq!(scan::sources(&t.c).unwrap().len(), 1, "a dropped folder is no library folder");
        // a rescan keeps them
        t.scan();
        assert!(!scan_loose(&mut t.c).unwrap());
        assert_eq!(t.q("SELECT COUNT(*) FROM tracks WHERE missing = 0"), 7);
        // the same drop again adds nothing
        let again = crate::dropped::add(&mut t.c, &drop, false, &|_, _| {}).unwrap();
        assert_eq!((again.added.len(), again.exists, again.ids), (0, 5, rep.ids.clone()));
        // undo: only what the drop added, and it stays out
        t.remove(&rep.added);
        t.scan();
        scan_loose(&mut t.c).unwrap();
        assert_eq!((t.q("SELECT COUNT(*) FROM tracks"), t.q("SELECT COUNT(*) FROM excluded")), (3, 4));
        // first run: folders are handed back, files are added
        let first = crate::dropped::add(&mut t.c, &[out.clone(), out.join("sub").join("c.wav")], true, &|_, _| {}).unwrap();
        assert_eq!((first.added, first.folders.len(), first.name.as_str()), (vec![oc], 1, "sub"));
        for (p, m, bytes) in before {
            assert_eq!((p.metadata().unwrap().modified().unwrap(), std::fs::read(&p).ok()), (m, bytes), "nothing on disk changed");
        }
    }

    #[test]
    fn played_source_can_be_removed() {
        let mut t = setup("src");
        let (a1, b) = (t.id("a1"), t.id("b1"));
        t.play(a1, 2);
        t.play(b, 1);
        t.remove(&[b]);
        scan::remove_source(&mut t.c, t.src).unwrap();
        assert_eq!(t.q("SELECT (SELECT COUNT(*) FROM tracks) + (SELECT COUNT(*) FROM track_genres) + (SELECT COUNT(*) FROM excluded) + (SELECT COUNT(*) FROM sources)"), 0);
        assert_eq!(t.q("SELECT COUNT(*) FROM play_events"), 3);
        let root = t.root();
        t.src = scan::add_source(&t.c, &root.to_string_lossy()).unwrap();
        t.scan();
        assert_eq!(t.q("SELECT COUNT(*) FROM tracks"), 4, "adding the folder again brings everything");
        assert!(t.q("SELECT MIN(id) FROM tracks") > b.max(a1));
    }

    /// Tracks are removed while a scan has loaded their rows and is about to write them again.
    #[test]
    fn remove_during_a_scan() {
        let mut t = setup("race");
        let a1 = t.id("a1");
        wav(&t.root().join("A").join("1.wav"), 2000, "a1 new tag", "Ann", "A"); // changed: the scan reads it again
        let db = t.dir.join("library.db");
        let fired = AtomicBool::new(false);
        let root = t.root();
        let progress = |p: scan::Progress| {
            if matches!(p.phase, scan::Phase::Reading) && !fired.swap(true, std::sync::atomic::Ordering::SeqCst) {
                let mut c = crate::db::open(&db).unwrap();
                let _g = gate_for_change();
                let tx = c.transaction().unwrap();
                remove_tracks(&tx, &[a1], true).unwrap();
                tx.commit().unwrap();
            }
        };
        scan::scan_source(&mut t.c, t.src, &root, false, &AtomicBool::new(false), &progress).unwrap();
        assert!(fired.load(std::sync::atomic::Ordering::SeqCst), "the removal ran inside the scan");
        assert_eq!(t.q("SELECT COUNT(*) FROM tracks"), 3);
        assert_eq!(t.q("SELECT COUNT(*) FROM track_artists WHERE track_id NOT IN (SELECT id FROM tracks)"), 0);
        assert_eq!(t.q("SELECT COUNT(*) FROM tracks_fts"), 3);
    }

    #[cfg(windows)]
    #[test]
    fn delete_files_to_the_bin() {
        use crate::trash::{self, tests as bin};
        use std::os::windows::fs::OpenOptionsExt;
        let mut t = setup("del");
        let (a1, a2, a3, b) = (t.id("a1"), t.id("a2"), t.id("a3"), t.id("b1"));
        let path = |t: &T, id: i64| PathBuf::from(t.c.query_row("SELECT path FROM tracks WHERE id = ?1", [id], |r| r.get::<_, String>(0)).unwrap());
        let (p1, p2, p3, pb) = (path(&t, a1), path(&t, a2), path(&t, a3), path(&t, b));
        let cover = t.root().join("A").join("cover.jpg");
        std::fs::write(&cover, "x").unwrap();
        t.playlist(1, &[a1, a3, a2]);
        t.play(a1, 2);
        t.c.execute("INSERT INTO favorites VALUES (?1, 1)", [a1]).unwrap();
        t.c.execute("UPDATE tracks SET missing = 1 WHERE id = ?1", [b]).unwrap();
        let i = delete_impact(&t.c, &[a1, a2, a3, b]).unwrap();
        assert_eq!((i.files, i.favorites, i.playlist_entries, i.skipped_missing, i.names.len()), (3, 1, 3, 1, 3));
        assert_eq!(i.bytes as u64, [&p1, &p2, &p3].iter().map(|p| p.metadata().unwrap().len()).sum::<u64>());

        // a2 plays, a3 is open elsewhere, b is missing: only a1 goes
        let hold = std::fs::OpenOptions::new().read(true).share_mode(1).open(&p3).unwrap();
        let rep = trash::on_shell_thread(|| delete_files(&mut t.c, &[a1, a2, a3, b], &HashSet::from([a2]), &trash::recycle, &|_, _| {}).unwrap());
        drop(hold);
        assert_eq!(rep.recycled, vec![a1]);
        assert_eq!(rep.skipped.iter().map(|s| (s.id, s.reason)).collect::<Vec<_>>(), vec![(a2, Reason::Playing), (a3, Reason::InUse)]);
        assert!(!p1.exists() && p2.exists() && p3.exists() && pb.exists() && cover.exists());
        assert_eq!(t.items(1), vec![(0, a3), (1, a2)]);
        assert_eq!(t.q("SELECT (SELECT COUNT(*) FROM favorites) + (SELECT COUNT(*) FROM excluded) + (SELECT COUNT(*) FROM excluded_slots)"), 0);
        assert_eq!(t.q("SELECT COUNT(*) FROM play_events"), 2);
        let st = t.scan();
        assert_eq!((st.added, st.marked_missing), (0, 0));

        // put back from the bin by hand: a new track
        let (info, kept) = bin::in_bin(&p1).expect("in the Recycle Bin");
        std::fs::copy(&kept, &p1).unwrap();
        std::fs::remove_file(kept).unwrap();
        std::fs::remove_file(info).unwrap();
        t.scan();
        assert!(t.id("a1") > a3.max(b), "a new id");
    }

    #[test]
    fn habits_with_removed_tracks() {
        let mut t = setup("habits");
        let (a1, a2, b) = (t.id("a1"), t.id("a2"), t.id("b1"));
        t.play(a1, 5);
        t.play(a2, 1);
        t.play(b, 3);
        let db = t.dir.join("library.db");
        let read = || {
            let lib = Library::open(&db).unwrap();
            lib.rebuild().unwrap();
            lib.habits(Period::Days30, 0, 5, 5).unwrap()
        };
        let before = read();
        t.remove(&[a1]);
        let h = read();
        assert_eq!((h.now.plays, h.now.tracks, h.now.listen_ms), (before.now.plays, before.now.tracks, before.now.listen_ms));
        assert_eq!(h.now.plays, 9);
        assert_eq!(h.top_artists.iter().map(|a| (a.artist.name.clone(), a.plays_in)).collect::<Vec<_>>(), vec![("Ann".to_string(), 6), ("Bob".to_string(), 3)]);
        assert_eq!(h.top_albums.iter().map(|a| a.plays_in).collect::<Vec<_>>(), vec![6, 3]);
        assert_eq!(h.top_genres[0].plays_in, 9);
        assert_eq!((before.top_genres[0].albums, h.top_genres[0].albums), (2, 2), "N12: albums with a track of the genre");
        // the whole album and artist gone: the lists skip them, the totals stay
        let a3 = t.id("a3");
        t.remove(&[a2, a3]);
        let h = read();
        assert_eq!((h.now.plays, h.now.listen_ms), (9, before.now.listen_ms));
        assert_eq!(h.top_genres[0].albums, 1, "N12: an album with no tracks left in the library no longer counts");
        assert_eq!((h.top_artists.len(), h.top_albums.len()), (1, 1));
        // back again: exactly as before
        restore(&mut t.c, None).unwrap();
        let h = read();
        assert_eq!((h.now.listen_ms, h.top_artists[0].plays_in, h.top_albums[0].plays_in), (before.now.listen_ms, 6, 6));
    }
}
