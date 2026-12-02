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
    pub unsupported: usize,
    pub unreadable_dirs: usize,
    pub walk_ms: u128,
    pub read_ms: u128,
    pub write_ms: u128,
    pub total_ms: u128,
}

struct Existing {
    id: i64,
    mtime: i64,
    size: i64,
    missing: bool,
}

/// In-memory id caches so the writer doesn't look up artists / albums / genres per row.
#[derive(Default)]
struct Caches {
    artists: HashMap<String, i64>,
    genres: HashMap<String, i64>,
    albums: HashMap<String, i64>,
}

impl Caches {
    fn load(c: &Connection) -> rusqlite::Result<Self> {
        let mut me = Caches::default();
        for (table, map) in [("artists", &mut me.artists), ("genres", &mut me.genres)] {
            let mut st = c.prepare(&format!("SELECT fold, id FROM {table}"))?;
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

    fn genre(&mut self, c: &Connection, name: &str) -> rusqlite::Result<i64> {
        let f = fold(name);
        if let Some(id) = self.genres.get(&f) {
            return Ok(*id);
        }
        c.execute("INSERT INTO genres(name, fold) VALUES (?1, ?2)", params![name, f])?;
        let id = c.last_insert_rowid();
        self.genres.insert(f, id);
        Ok(id)
    }
}

fn file_stamp(md: &std::fs::Metadata) -> (i64, i64) {
    let mtime = md
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    (mtime, md.len() as i64)
}

pub fn add_source(c: &Connection, path: &str) -> rusqlite::Result<i64> {
    c.execute("INSERT OR IGNORE INTO sources(path, status) VALUES (?1, 'scanning')", params![path])?;
    c.query_row("SELECT id FROM sources WHERE path = ?1", params![path], |r| r.get(0))
}

fn set_status(c: &Connection, id: i64, status: &str, issue: Option<&str>) -> rusqlite::Result<()> {
    c.execute("UPDATE sources SET status = ?2, issue = ?3 WHERE id = ?1", params![id, status, issue])?;
    Ok(())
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

    // S-09 / S-08: is the root reachable and readable at all?
    match std::fs::read_dir(root) {
        Ok(_) => {}
        Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => {
            set_status(c, source_id, "cant_read", Some("permission denied"))?;
            st.status = "cant_read".into();
            return Ok(st);
        }
        Err(_) => {
            set_status(c, source_id, "offline", None)?;
            st.status = "offline".into();
            return Ok(st);
        }
    }
    set_status(c, source_id, "scanning", None)?;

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
    let mut todo: Vec<(PathBuf, i64, i64, Option<i64>)> = Vec::new();
    let mut seen: HashSet<String> = HashSet::with_capacity(existing.len());
    let mut restore: Vec<i64> = Vec::new();
    for entry in walkdir::WalkDir::new(root).follow_links(false) {
        let entry = match entry {
            Ok(e) => e,
            Err(e) => {
                if e.io_error().is_some_and(|io| io.kind() == std::io::ErrorKind::PermissionDenied) {
                    st.unreadable_dirs += 1;
                }
                continue;
            }
        };
        if !entry.file_type().is_file() || !tags::is_audio_ext(entry.path()) {
            continue;
        }
        let Ok(md) = entry.metadata() else { continue };
        let (mtime, size) = file_stamp(&md);
        let path = entry.path().to_string_lossy().to_string();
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
            Some(e) => todo.push((entry.into_path(), mtime, size, Some(e.id))),
            None => todo.push((entry.into_path(), mtime, size, None)),
        }
        seen.insert(path);
    }
    st.walk_ms = tw.elapsed().as_millis();

    // ---- read + write in chunks ----
    let mut caches = Caches::load(c)?;
    let total = todo.len();
    progress(Progress { source_id, phase: Phase::Reading, found: st.found, read: 0, to_read: total });
    for chunk in todo.chunks(CHUNK) {
        while pause.load(Ordering::Relaxed) {
            std::thread::sleep(std::time::Duration::from_millis(200));
        }
        let tr = Instant::now();
        let parsed: Vec<ReadResult> = chunk.par_iter().map(|(p, ..)| tags::read(p)).collect();
        st.read_ms += tr.elapsed().as_millis();
        let tx_t = Instant::now();
        let tx = c.transaction()?;
        for ((path, mtime, size, prev), res) in chunk.iter().zip(parsed) {
            let added = write_track(&tx, &mut caches, source_id, path, *mtime, *size, *prev, res, &mut st)?;
            if added { st.added += 1 } else { st.updated += 1 }
        }
        tx.commit()?;
        st.write_ms += tx_t.elapsed().as_millis();
        st.read += chunk.len();
        progress(Progress { source_id, phase: Phase::Reading, found: st.found, read: st.read, to_read: total });
    }

    // ---- missing / restored (never delete) ----
    progress(Progress { source_id, phase: Phase::Finishing, found: st.found, read: st.read, to_read: total });
    let tx = c.transaction()?;
    {
        let mut miss = tx.prepare_cached("UPDATE tracks SET missing = 1 WHERE id = ?1 AND missing = 0")?;
        for (p, e) in &existing {
            if !seen.contains(p) && !e.missing {
                st.marked_missing += miss.execute(params![e.id])?;
            }
        }
        let mut back = tx.prepare_cached("UPDATE tracks SET missing = 0 WHERE id = ?1")?;
        for id in &restore {
            st.restored += back.execute(params![id])?;
        }
        // Albums / artists / genres no track points at any more (after re-tagging) are removed; tracks never are.
        tx.execute_batch(
            "DELETE FROM albums WHERE id NOT IN (SELECT album_id FROM tracks WHERE album_id IS NOT NULL);
             DELETE FROM artists WHERE id NOT IN (SELECT artist_id FROM track_artists)
                                   AND id NOT IN (SELECT album_artist_id FROM albums WHERE album_artist_id IS NOT NULL);
             DELETE FROM genres WHERE id NOT IN (SELECT genre_id FROM tracks WHERE genre_id IS NOT NULL);",
        )?;
    }
    tx.commit()?;
    let issue = (st.unreadable_dirs > 0).then(|| format!("{} folder(s) could not be read", st.unreadable_dirs));
    c.execute("UPDATE sources SET status = 'ok', issue = ?2, last_scan = ?3 WHERE id = ?1", params![source_id, issue, now_ms()])?;
    st.status = "ok".into();
    st.total_ms = t0.elapsed().as_millis();
    progress(Progress { source_id, phase: Phase::Done, found: st.found, read: st.read, to_read: total });
    Ok(st)
}

#[allow(clippy::too_many_arguments)]
fn write_track(
    c: &Connection,
    caches: &mut Caches,
    source_id: i64,
    path: &Path,
    mtime: i64,
    size: i64,
    prev: Option<i64>,
    res: ReadResult,
    st: &mut ScanStats,
) -> rusqlite::Result<bool> {
    let path_s = path.to_string_lossy().to_string();
    let folder = path.parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
    let (p, unsupported) = match res {
        ReadResult::Ok(p) => (p, false),
        ReadResult::Unsupported { codec, .. } => {
            st.unsupported += 1;
            (tags::Parsed { codec, ..Default::default() }, true)
        }
    };

    let album_id = if unsupported {
        None
    } else {
        let ident = album_identity(p.mb_release_group.as_deref(), p.album.as_deref(), p.album_artist.as_deref(), p.compilation, p.year, &folder);
        Some(match caches.albums.get(&ident.key) {
            Some(id) => *id,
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
    let genre_id = match p.genre.as_deref() {
        Some(g) => Some(caches.genre(c, g)?),
        None => None,
    };
    let artist_text = (!p.artists.is_empty()).then(|| p.artists.join(" / "));
    let dur = p.duration_ms.map(|d| d as i64);

    let id = if let Some(id) = prev {
        c.prepare_cached(
            "UPDATE tracks SET mtime=?2, size=?3, title=?4, artist_text=?5, album_id=?6, disc=?7, track_no=?8, year=?9, genre_id=?10,
             duration_ms=?11, codec=?12, sample_rate=?13, bit_depth=?14, bitrate=?15, missing=0, unsupported=?16 WHERE id=?1",
        )?
        .execute(params![id, mtime, size, p.title, artist_text, album_id, p.disc, p.track_no, p.year, genre_id, dur, p.codec, p.sample_rate, p.bit_depth, p.bitrate, unsupported])?;
        c.prepare_cached("DELETE FROM track_artists WHERE track_id = ?1")?.execute(params![id])?;
        c.prepare_cached("DELETE FROM tracks_fts WHERE rowid = ?1")?.execute(params![id])?;
        id
    } else {
        c.prepare_cached(
            "INSERT INTO tracks(source_id, path, mtime, size, title, artist_text, album_id, disc, track_no, year, genre_id, duration_ms,
             codec, sample_rate, bit_depth, bitrate, unsupported, added_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18)",
        )?
        .execute(params![source_id, path_s, mtime, size, p.title, artist_text, album_id, p.disc, p.track_no, p.year, genre_id, dur, p.codec, p.sample_rate, p.bit_depth, p.bitrate, unsupported, now_ms()])?;
        c.last_insert_rowid()
    };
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
    Ok(prev.is_none())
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
    let mut q = c.prepare(
        "SELECT s.id, s.path, s.status, s.issue,
           (SELECT COUNT(*) FROM tracks t WHERE t.source_id = s.id AND t.unsupported = 0),
           (SELECT COUNT(*) FROM tracks t WHERE t.source_id = s.id AND t.missing = 1),
           (SELECT COUNT(*) FROM tracks t WHERE t.source_id = s.id AND t.unsupported = 1),
           (SELECT COUNT(DISTINCT album_id) FROM tracks t WHERE t.source_id = s.id),
           s.last_scan
         FROM sources s ORDER BY s.id",
    )?;
    let rows = q.query_map([], |r| {
        Ok(SourceInfo { id: r.get(0)?, path: r.get(1)?, status: r.get(2)?, issue: r.get(3)?, tracks: r.get(4)?, missing: r.get(5)?, unsupported: r.get(6)?, albums: r.get(7)?, last_scan: r.get(8)? })
    })?;
    rows.collect()
}

pub fn source_path(c: &Connection, id: i64) -> rusqlite::Result<Option<String>> {
    c.query_row("SELECT path FROM sources WHERE id = ?1", params![id], |r| r.get(0)).optional()
}

/// Explicit user action (S-08 "Remove"): the source and its tracks leave the library.
pub fn remove_source(c: &mut Connection, id: i64) -> rusqlite::Result<()> {
    let tx = c.transaction()?;
    tx.execute("DELETE FROM tracks_fts WHERE rowid IN (SELECT id FROM tracks WHERE source_id = ?1)", params![id])?;
    tx.execute("DELETE FROM track_artists WHERE track_id IN (SELECT id FROM tracks WHERE source_id = ?1)", params![id])?;
    tx.execute("DELETE FROM favorites WHERE track_id IN (SELECT id FROM tracks WHERE source_id = ?1)", params![id])?;
    tx.execute("DELETE FROM playlist_items WHERE track_id IN (SELECT id FROM tracks WHERE source_id = ?1)", params![id])?;
    crate::collections::renumber_all(&tx)?;
    tx.execute("DELETE FROM tracks WHERE source_id = ?1", params![id])?;
    tx.execute("DELETE FROM sources WHERE id = ?1", params![id])?;
    tx.execute_batch(
        "DELETE FROM albums WHERE id NOT IN (SELECT album_id FROM tracks WHERE album_id IS NOT NULL);
         DELETE FROM artists WHERE id NOT IN (SELECT artist_id FROM track_artists)
                               AND id NOT IN (SELECT album_artist_id FROM albums WHERE album_artist_id IS NOT NULL);",
    )?;
    tx.commit()
}

/// S-09 "Locate…": the drive came back under another path. Track ids (and favorites) are kept.
pub fn relocate_source(c: &mut Connection, id: i64, new_path: &str) -> rusqlite::Result<()> {
    let Some(old) = source_path(c, id)? else { return Ok(()) };
    let tx = c.transaction()?;
    tx.execute(
        "UPDATE tracks SET path = ?2 || substr(path, length(?3) + 1) WHERE source_id = ?1 AND substr(path, 1, length(?3)) = ?3",
        params![id, new_path, old],
    )?;
    tx.execute("UPDATE albums SET folder = ?1 || substr(folder, length(?2) + 1) WHERE substr(folder, 1, length(?2)) = ?2", params![new_path, old])?;
    // folder-based album keys (cascade step 4 and the folder + album fallback) follow the new path
    tx.execute(
        "UPDATE albums SET gkey = replace(gkey, ?1, ?2) WHERE gkey LIKE 'dir:%' OR gkey LIKE 'fa:%'",
        params![fold(&old), fold(new_path)],
    )?;
    // album favorites and pins refer to albums by grouping key: they follow too
    tx.execute("UPDATE fav_albums SET gkey = replace(gkey, ?1, ?2) WHERE gkey LIKE 'dir:%' OR gkey LIKE 'fa:%'", params![fold(&old), fold(new_path)])?;
    tx.execute("UPDATE pins SET ref = replace(ref, ?1, ?2) WHERE kind = 'album' AND (ref LIKE 'dir:%' OR ref LIKE 'fa:%')", params![fold(&old), fold(new_path)])?;
    tx.execute("UPDATE sources SET path = ?2, status = 'scanning' WHERE id = ?1", params![id, new_path])?;
    tx.commit()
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
    let lower = new_path.to_lowercase();
    let src = sources
        .iter()
        .filter(|s| lower.starts_with(&s.path.to_lowercase()))
        .max_by_key(|s| s.path.len())
        .ok_or("outside-sources")?;
    let tx = c.transaction().map_err(|e| e.to_string())?;
    let dup: Option<i64> = tx.query_row("SELECT id FROM tracks WHERE path = ?1 AND id <> ?2", params![new_path, id], |r| r.get(0)).optional().map_err(|e| e.to_string())?;
    if let Some(d) = dup {
        tx.execute("INSERT OR IGNORE INTO favorites(track_id, added_at) SELECT ?1, added_at FROM favorites WHERE track_id = ?2", params![id, d]).map_err(|e| e.to_string())?;
        tx.execute("UPDATE play_events SET track_id = ?1 WHERE track_id = ?2", params![id, d]).map_err(|e| e.to_string())?;
        tx.execute("UPDATE playlist_items SET track_id = ?1 WHERE track_id = ?2", params![id, d]).map_err(|e| e.to_string())?;
        for sql in ["DELETE FROM favorites WHERE track_id = ?1", "DELETE FROM track_artists WHERE track_id = ?1", "DELETE FROM tracks_fts WHERE rowid = ?1", "DELETE FROM tracks WHERE id = ?1"] {
            tx.execute(sql, params![d]).map_err(|e| e.to_string())?;
        }
    }
    // mtime 0 forces the next scan to re-read this file's tags
    tx.execute("UPDATE tracks SET path = ?2, source_id = ?3, mtime = 0, missing = 0 WHERE id = ?1", params![id, new_path, src.id]).map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(src.id)
}
