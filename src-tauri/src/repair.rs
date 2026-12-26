//! Library repairs (ISSUES A1, A9):
//! - nested sources: a source inside another one is absorbed by it (one file = one source, one track id);
//! - duplicates after a source folder was renamed or moved: the old track (in a source that is offline, not found,
//!   or flagged missing) and the new one for the same file are merged. The OLD id is kept, so favorites, playlist
//!   entries and play history stay attached; it takes the new path.
//! - a database backup (`library.db.bak-<timestamp>`, last 3 kept) before any boot repair or migration writes.

use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

const KEEP_BACKUPS: usize = 3;

/// Lower-case, `/` → `\`, no trailing separator. Windows paths compare case-insensitively.
pub fn norm(p: &str) -> String {
    let s = p.replace('/', "\\").to_lowercase();
    s.trim_end_matches('\\').to_string()
}

/// `child` is `parent` itself or a folder inside it.
pub fn is_within(child: &str, parent: &str) -> bool {
    let (c, p) = (norm(child), norm(parent));
    c == p || (c.len() > p.len() && c.starts_with(&p) && c.as_bytes()[p.len()] == b'\\')
}

/// Copies the database to `<db>.bak-<yyyymmdd-hhmmss>` (a consistent copy: VACUUM INTO) and keeps the last 3.
pub fn backup(c: &Connection, db: &Path) -> rusqlite::Result<PathBuf> {
    let stamp = chrono_like_stamp();
    let name = format!("{}.bak-{stamp}", db.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "library.db".into()));
    let out = db.with_file_name(name);
    let _ = std::fs::remove_file(&out);
    c.execute("VACUUM INTO ?1", params![out.to_string_lossy()])?;
    log::info!("library backup: {}", out.display());
    prune_backups(db);
    Ok(out)
}

fn prune_backups(db: &Path) {
    let (Some(dir), Some(base)) = (db.parent(), db.file_name().map(|n| n.to_string_lossy().to_string())) else { return };
    let prefix = format!("{base}.bak-");
    let mut found: Vec<PathBuf> = std::fs::read_dir(dir)
        .map(|rd| rd.filter_map(|e| e.ok()).map(|e| e.path()).filter(|p| p.file_name().is_some_and(|n| n.to_string_lossy().starts_with(&prefix))).collect())
        .unwrap_or_default();
    found.sort(); // the stamp sorts by time
    while found.len() > KEEP_BACKUPS {
        let _ = std::fs::remove_file(found.remove(0));
    }
}

/// Local time as yyyymmdd-hhmmss without a date crate (UTC; the stamp only has to sort and be readable).
fn chrono_like_stamp() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
    let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    // civil-from-days (Howard Hinnant)
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}{m:02}{d:02}-{:02}{:02}{:02}", rem / 3600, rem % 3600 / 60, rem % 60)
}

/// 1.4-A: the daily safety copy. `<db folder>/backups/<db>-<yyyymmdd-hhmmss>.db`, at most one a day (the first launch),
/// the last 3 kept. A folder of its own, so launch copies never prune the pre-migration / repair backups above.
/// Reads through its own read-only connection: run it off the startup path.
pub fn launch_backup(db: &Path) -> rusqlite::Result<Option<PathBuf>> {
    let (Some(parent), Some(stem)) = (db.parent(), db.file_stem().map(|n| n.to_string_lossy().to_string())) else { return Ok(None) };
    if !db.exists() {
        return Ok(None);
    }
    let dir = parent.join("backups");
    let _ = std::fs::create_dir_all(&dir);
    let prefix = format!("{stem}-");
    let mut found: Vec<PathBuf> = std::fs::read_dir(&dir)
        .map(|rd| rd.filter_map(|e| e.ok()).map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "db") && p.file_name().is_some_and(|n| n.to_string_lossy().starts_with(&prefix))).collect())
        .unwrap_or_default();
    found.sort(); // the stamp sorts by time
    let stamp = chrono_like_stamp();
    let today = &stamp[..8];
    if found.last().and_then(|p| p.file_name()).is_some_and(|n| n.to_string_lossy()[prefix.len()..].starts_with(today)) {
        return Ok(None);
    }
    let out = dir.join(format!("{prefix}{stamp}.db"));
    let part = dir.join(format!("{prefix}{stamp}.db.part"));
    // copies cut short on an earlier launch
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.filter_map(|e| e.ok()) {
            if e.file_name().to_string_lossy().ends_with(".db.part") {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
    let c = Connection::open_with_flags(db, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
    c.busy_timeout(std::time::Duration::from_secs(10))?;
    c.execute("VACUUM INTO ?1", params![part.to_string_lossy()])?;
    drop(c);
    // a copy cut short (app closed mid-way) never counts as a backup: only a finished file gets the .db name
    std::fs::rename(&part, &out).map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
    found.push(out.clone());
    while found.len() > KEEP_BACKUPS {
        let _ = std::fs::remove_file(found.remove(0));
    }
    log::info!("daily library backup: {}", out.display());
    Ok(Some(out))
}

#[derive(Debug, Clone)]
pub struct SourceRow {
    pub id: i64,
    pub path: String,
    pub status: String,
}

/// Library folders (the hidden source of single files is not one).
pub fn source_rows(c: &Connection) -> rusqlite::Result<Vec<SourceRow>> {
    let mut q = c.prepare("SELECT id, path, status FROM sources WHERE kind = 'folder' ORDER BY id")?;
    let rows = q.query_map([], |r| Ok(SourceRow { id: r.get(0)?, path: r.get(1)?, status: r.get(2)? }))?;
    rows.collect()
}

/// The source that contains `path` (or is it), if any.
pub fn containing_source(c: &Connection, path: &str) -> rusqlite::Result<Option<SourceRow>> {
    Ok(source_rows(c)?.into_iter().find(|s| is_within(path, &s.path)))
}

/// (child, parent) pairs: sources that lie inside another source. The outermost parent is chosen.
pub fn nested_pairs(sources: &[SourceRow]) -> Vec<(i64, i64)> {
    let mut out = Vec::new();
    for s in sources {
        let parent = sources
            .iter()
            .filter(|p| p.id != s.id && is_within(&s.path, &p.path) && norm(&s.path) != norm(&p.path))
            .min_by_key(|p| norm(&p.path).len());
        if let Some(p) = parent {
            out.push((s.id, p.id));
        }
    }
    out
}

/// Moves the child source's tracks to the parent and deletes the child. Paths and track ids are unchanged.
pub fn absorb(c: &Connection, child: i64, parent: i64) -> rusqlite::Result<()> {
    c.execute("UPDATE tracks SET source_id = ?2 WHERE source_id = ?1", params![child, parent])?;
    c.execute("UPDATE excluded SET source_id = ?2 WHERE source_id = ?1", params![child, parent])?;
    c.execute("DELETE FROM sources WHERE id = ?1", params![child])?;
    Ok(())
}

/// A track that lost its file: its source is offline / not found, or the file is flagged missing.
#[derive(Debug, Clone)]
pub struct Orphan {
    pub id: i64,
    /// path relative to its source root, lower-case, starting with `\`
    pub rel: String,
    pub duration_ms: Option<i64>,
}

/// Orphans keyed by size: candidates for re-linking a file found elsewhere. `except_source` is left out.
/// `offline`: also tracks of a source whose drive is gone (it may come back with its files).
pub fn orphans_by_size(c: &Connection, except_source: Option<i64>, offline: bool) -> rusqlite::Result<HashMap<i64, Vec<Orphan>>> {
    let mut q = c.prepare(
        "SELECT t.id, t.path, s.path, t.size, t.duration_ms FROM tracks t JOIN sources s ON s.id = t.source_id
         WHERE (t.missing = 1 OR s.status IN ('offline', 'not_found')) AND s.id IS NOT ?1 AND (?2 OR s.status <> 'offline')",
    )?;
    let mut out: HashMap<i64, Vec<Orphan>> = HashMap::new();
    for r in q.query_map(params![except_source, offline], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?, r.get::<_, Option<i64>>(4)?)))? {
        let (id, path, root, size, duration_ms) = r?;
        let (p, root) = (norm(&path), norm(&root));
        let rel = if p.starts_with(&root) { p[root.len()..].to_string() } else { format!("\\{}", p.rsplit('\\').next().unwrap_or(&p)) };
        out.entry(size).or_default().push(Orphan { id, rel, duration_ms });
    }
    Ok(out)
}

/// The orphan for a file found at `path` with `size`: same size, and its path relative to its old source root is
/// the end of the new path (on a folder boundary). Several candidates → the longest relative path wins.
pub fn match_orphan<'a>(orphans: &'a HashMap<i64, Vec<Orphan>>, path: &str, size: i64) -> Option<&'a Orphan> {
    let p = norm(path);
    orphans.get(&size)?.iter().filter(|o| p.ends_with(&o.rel)).max_by_key(|o| o.rel.len())
}

/// Merges track `drop` into track `keep`: `keep` takes `drop`'s file (path, source, tags) and everything that
/// pointed at `drop` (favorite, playlist entries, plays). `drop` is deleted.
pub fn merge_track(c: &Connection, keep: i64, drop: i64) -> rusqlite::Result<()> {
    if keep == drop {
        return Ok(());
    }
    c.execute("UPDATE OR IGNORE favorites SET track_id = ?1 WHERE track_id = ?2", params![keep, drop])?;
    c.execute("DELETE FROM favorites WHERE track_id = ?1", params![drop])?;
    c.execute("UPDATE playlist_items SET track_id = ?1 WHERE track_id = ?2", params![keep, drop])?;
    c.execute("UPDATE play_events SET track_id = ?1 WHERE track_id = ?2", params![keep, drop])?;
    c.execute("DELETE FROM track_artists WHERE track_id = ?1", params![keep])?;
    c.execute("UPDATE track_artists SET track_id = ?1 WHERE track_id = ?2", params![keep, drop])?;
    c.execute("DELETE FROM track_genres WHERE track_id = ?1", params![keep])?;
    c.execute("UPDATE track_genres SET track_id = ?1 WHERE track_id = ?2", params![keep, drop])?;
    // a rating survives the merge (the higher one when both have one)
    c.execute(
        "UPDATE tracks SET rating = d.rating, rated_at = d.rated_at FROM (SELECT rating, rated_at FROM tracks WHERE id = ?2) d WHERE tracks.id = ?1 AND d.rating > tracks.rating",
        params![keep, drop],
    )?;
    c.execute("DELETE FROM tracks_fts WHERE rowid IN (?1, ?2)", params![keep, drop])?;
    let row: Option<Vec<rusqlite::types::Value>> = c
        .query_row(
            "SELECT source_id, path, mtime, size, title, artist_text, album_id, disc, track_no, year, genre_id, duration_ms,
                    codec, sample_rate, bit_depth, bitrate, unsupported, release_type, label, comment FROM tracks WHERE id = ?1",
            params![drop],
            |r| (0..20).map(|i| r.get::<_, rusqlite::types::Value>(i)).collect(),
        )
        .optional()?;
    let Some(v) = row else { return Ok(()) };
    c.execute("DELETE FROM tracks WHERE id = ?1", params![drop])?;
    c.execute(
        "UPDATE tracks SET source_id=?2, path=?3, mtime=?4, size=?5, title=?6, artist_text=?7, album_id=?8, disc=?9, track_no=?10,
         year=?11, genre_id=?12, duration_ms=?13, codec=?14, sample_rate=?15, bit_depth=?16, bitrate=?17, unsupported=?18,
         release_type=?19, label=?20, comment=?21, missing=0 WHERE id=?1",
        rusqlite::params_from_iter(std::iter::once(rusqlite::types::Value::Integer(keep)).chain(v)),
    )?;
    reindex_fts(c, keep)
}

/// Re-creates one track's search row from the database (the FTS table is contentless).
pub fn reindex_fts(c: &Connection, id: i64) -> rusqlite::Result<()> {
    c.execute(
        "INSERT INTO tracks_fts(rowid, title, artists, album, album_artist)
         SELECT t.id, COALESCE(t.title, replace(t.path, rtrim(t.path, replace(t.path, '\\', '')), '')), t.artist_text, al.title, ar.name
         FROM tracks t LEFT JOIN albums al ON al.id = t.album_id LEFT JOIN artists ar ON ar.id = al.album_artist_id WHERE t.id = ?1",
        params![id],
    )?;
    Ok(())
}

/// CR-04 artist fallback, stored in `albums.artist_id`: the album artist; else the track artist most of the album's
/// tracks list first (ties: the earliest track); else NULL = "Unknown artist". Only rows that change are written.
pub fn refresh_album_artists(c: &Connection) -> rusqlite::Result<()> {
    const TRACK_ARTIST: &str = "(SELECT ta.artist_id FROM tracks t JOIN track_artists ta ON ta.track_id = t.id AND ta.pos = 0
        WHERE t.album_id = albums.id
        GROUP BY ta.artist_id ORDER BY COUNT(*) DESC, MIN(COALESCE(t.disc, 0) * 100000 + COALESCE(t.track_no, 0)), ta.artist_id LIMIT 1)";
    c.execute_batch(&format!(
        "UPDATE albums SET artist_id = album_artist_id WHERE album_artist_id IS NOT NULL AND artist_id IS NOT album_artist_id;
         UPDATE albums SET artist_id = {TRACK_ARTIST} WHERE album_artist_id IS NULL AND artist_id IS NOT {TRACK_ARTIST};"
    ))
}

#[cfg(test)]
thread_local!(pub(crate) static CLEANUPS: std::cell::Cell<usize> = const { std::cell::Cell::new(0) });

/// Albums / artists / genres no track points at any more, and unavailable sources that have no tracks left.
/// Then the CR-04 artist fallback for albums whose tracks changed.
pub fn cleanup(c: &Connection) -> rusqlite::Result<()> {
    #[cfg(test)]
    CLEANUPS.with(|n| n.set(n.get() + 1));
    refresh_album_artists(c)?;
    c.execute_batch(
        "DELETE FROM albums WHERE id NOT IN (SELECT album_id FROM tracks WHERE album_id IS NOT NULL);
         DELETE FROM artists WHERE id NOT IN (SELECT artist_id FROM track_artists)
                               AND id NOT IN (SELECT album_artist_id FROM albums WHERE album_artist_id IS NOT NULL);
         DELETE FROM genres WHERE id NOT IN (SELECT genre_id FROM track_genres)
                              AND id NOT IN (SELECT genre_id FROM tracks WHERE genre_id IS NOT NULL);
         DELETE FROM sources WHERE status IN ('offline', 'not_found') AND id NOT IN (SELECT DISTINCT source_id FROM tracks)
                               AND id NOT IN (SELECT source_id FROM excluded);
         DELETE FROM album_art WHERE album_id NOT IN (SELECT id FROM albums);", // album ids are used again: no stale cover
    )
}

/// Existing duplicates: (old orphan id, new available id) for the same file (same size and duration, and the old
/// path relative to its source root ends the new path). Never from an offline source: with the drive back, its
/// tracks are a second copy, not the old place of this one.
pub fn duplicate_pairs(c: &Connection) -> rusqlite::Result<Vec<(i64, i64)>> {
    let mut orphans = orphans_by_size(c, None, false)?;
    if orphans.is_empty() {
        return Ok(vec![]);
    }
    let mut q = c.prepare(
        "SELECT t.id, t.path, t.size, t.duration_ms FROM tracks t JOIN sources s ON s.id = t.source_id
         WHERE t.missing = 0 AND s.status NOT IN ('offline', 'not_found')",
    )?;
    let mut out = Vec::new();
    for r in q.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?, r.get::<_, Option<i64>>(3)?)))? {
        let (id, path, size, dur) = r?;
        let Some(o) = match_orphan(&orphans, &path, size) else { continue };
        if o.duration_ms != dur {
            continue;
        }
        let old = o.id;
        out.push((old, id));
        if let Some(v) = orphans.get_mut(&size) {
            v.retain(|x| x.id != old); // one new file per old track
        }
    }
    Ok(out)
}

#[derive(Debug, Default, serde::Serialize)]
pub struct RepairReport {
    pub backup: Option<String>,
    pub absorbed_sources: Vec<(i64, i64)>,
    pub merged_tracks: usize,
    pub removed_sources: usize,
}

/// Boot repair. Writes (after a backup) only when there is something to repair.
pub fn boot_repair(db: &Path) -> rusqlite::Result<RepairReport> {
    let mut c = crate::db::open(db)?;
    crate::smart::name_stored_rules(&c)?; // the cleanup below can remove a genre or artist a rule names
    let mut rep = RepairReport::default();
    let nested = nested_pairs(&source_rows(&c)?);
    let dups = duplicate_pairs(&c)?;
    if nested.is_empty() && dups.is_empty() {
        return Ok(rep);
    }
    rep.backup = Some(backup(&c, db)?.to_string_lossy().to_string());
    let before: i64 = c.query_row("SELECT COUNT(*) FROM sources", [], |r| r.get(0))?;
    let tx = c.transaction()?;
    for (child, parent) in &nested {
        absorb(&tx, *child, *parent)?;
    }
    for (old, new) in &dups {
        merge_track(&tx, *old, *new)?;
    }
    crate::collections::renumber_all(&tx)?;
    cleanup(&tx)?;
    tx.commit()?;
    let after: i64 = c.query_row("SELECT COUNT(*) FROM sources", [], |r| r.get(0))?;
    rep.absorbed_sources = nested;
    rep.merged_tracks = dups.len();
    rep.removed_sources = (before - after) as usize - rep.absorbed_sources.len();
    log::info!("boot repair: {rep:?}");
    Ok(rep)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 1.4-A: one copy a day, last 3 kept, an unfinished copy never counts, and the copy opens with the same rows.
    #[test]
    fn launch_backup_daily_and_rotates() {
        let dir = std::env::temp_dir().join(format!("xcmp-lb-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("backups")).unwrap();
        let db = dir.join("library.db");
        {
            let c = Connection::open(&db).unwrap();
            c.execute_batch("CREATE TABLE t(x); INSERT INTO t VALUES (1),(2),(3);").unwrap();
        }
        // three older days and a leftover partial copy
        for d in ["20000101-000000", "20000102-000000", "20000103-000000"] {
            std::fs::write(dir.join("backups").join(format!("library-{d}.db")), b"old").unwrap();
        }
        std::fs::write(dir.join("backups").join("library-29991231-000000.db.part"), b"cut").unwrap();
        let out = launch_backup(&db).unwrap().expect("first launch of the day copies");
        let names: Vec<String> = std::fs::read_dir(dir.join("backups")).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().to_string()).filter(|n| n.ends_with(".db")).collect();
        assert_eq!(names.len(), 3, "last 3 kept: {names:?}");
        assert!(!names.iter().any(|n| n.contains("20000101")), "oldest pruned");
        let n: i64 = Connection::open(&out).unwrap().query_row("SELECT count(*) FROM t", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 3);
        assert!(!dir.join("backups").join("library-29991231-000000.db.part").exists(), "partial copies cleared");
        assert!(launch_backup(&db).unwrap().is_none(), "second launch the same day: no copy");
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn lib() -> (Connection, PathBuf) {
        let dir = std::env::temp_dir().join(format!("xcmp-repair-{}-{}", std::process::id(), rand_suffix()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("library.db");
        (crate::db::open(&db).unwrap(), db)
    }
    fn rand_suffix() -> u128 {
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    }
    fn src(c: &Connection, path: &str, status: &str) -> i64 {
        c.execute("INSERT INTO sources(path, status) VALUES (?1, ?2)", params![path, status]).unwrap();
        c.last_insert_rowid()
    }
    fn track(c: &Connection, source: i64, path: &str, size: i64, dur: i64) -> i64 {
        c.execute(
            "INSERT INTO tracks(source_id, path, mtime, size, title, duration_ms, added_at) VALUES (?1, ?2, 0, ?3, 't', ?4, 0)",
            params![source, path, size, dur],
        )
        .unwrap();
        c.last_insert_rowid()
    }

    #[test]
    fn within() {
        assert!(is_within(r"E:\v31\Album", r"E:\v31"));
        assert!(is_within(r"e:\V31\", r"E:\v31"));
        assert!(!is_within(r"E:\v311", r"E:\v31"));
        assert!(!is_within(r"E:\v3", r"E:\v31"));
    }

    /// M2: an unplugged drive comes back with its files: its tracks are not duplicates of a copy elsewhere.
    #[test]
    fn an_offline_source_is_never_merged() {
        let (c, db) = lib();
        let off = src(&c, r"F:\Music", "offline");
        let on = src(&c, r"E:\Copy", "ok");
        let gone = track(&c, off, r"F:\Music\A\02.flac", 200, 2000);
        c.execute("UPDATE tracks SET missing = 1 WHERE id = ?1", [gone]).unwrap();
        track(&c, off, r"F:\Music\A\01.flac", 100, 1000);
        track(&c, on, r"E:\Copy\A\01.flac", 100, 1000);
        track(&c, on, r"E:\Copy\A\02.flac", 200, 2000);
        drop(c);
        assert_eq!(boot_repair(&db).unwrap().merged_tracks, 0);
        let c = crate::db::open(&db).unwrap();
        assert_eq!(c.query_row("SELECT COUNT(*) FROM tracks", [], |r| r.get::<_, i64>(0)).unwrap(), 4);
    }

    #[test]
    fn renamed_source_duplicates_merge_into_old_ids() {
        let (c, db) = lib();
        // the old source was the album folder itself; the new one is its renamed parent
        let old = src(&c, r"E:\v3\A Hundred Days Off (2002)", "not_found");
        let new = src(&c, r"E:\v31", "ok");
        let a = track(&c, old, r"E:\v3\A Hundred Days Off (2002)\01.flac", 100, 1000);
        let b = track(&c, old, r"E:\v3\A Hundred Days Off (2002)\02.flac", 200, 2000);
        let a2 = track(&c, new, r"E:\v31\A Hundred Days Off (2002)\01.flac", 100, 1000);
        let b2 = track(&c, new, r"E:\v31\A Hundred Days Off (2002)\02.flac", 200, 2001); // different duration: not the same file
        c.execute("INSERT INTO favorites(track_id, added_at) VALUES (?1, 0)", params![a]).unwrap();
        c.execute("INSERT INTO play_events(track_id, played_at) VALUES (?1, 5)", params![a2]).unwrap();
        drop(c);
        let rep = boot_repair(&db).unwrap();
        assert_eq!(rep.merged_tracks, 1);
        assert!(rep.backup.is_some());
        let c = crate::db::open(&db).unwrap();
        let (path, sid): (String, i64) = c.query_row("SELECT path, source_id FROM tracks WHERE id = ?1", params![a], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!((path.as_str(), sid), (r"E:\v31\A Hundred Days Off (2002)\01.flac", new));
        assert_eq!(c.query_row("SELECT COUNT(*) FROM tracks WHERE id = ?1", params![a2], |r| r.get::<_, i64>(0)).unwrap(), 0);
        assert_eq!(c.query_row("SELECT COUNT(*) FROM favorites WHERE track_id = ?1", params![a], |r| r.get::<_, i64>(0)).unwrap(), 1);
        assert_eq!(c.query_row("SELECT COUNT(*) FROM play_events WHERE track_id = ?1", params![a], |r| r.get::<_, i64>(0)).unwrap(), 1);
        // b (different duration) is left alone, so the old source keeps one track and stays
        assert_eq!(c.query_row("SELECT COUNT(*) FROM tracks WHERE id IN (?1, ?2)", params![b, b2], |r| r.get::<_, i64>(0)).unwrap(), 2);
        assert_eq!(c.query_row("SELECT COUNT(*) FROM sources", [], |r| r.get::<_, i64>(0)).unwrap(), 2);
        // nothing left to repair: no second backup
        drop(c);
        assert!(boot_repair(&db).unwrap().backup.is_none());
    }

    #[test]
    fn nested_sources_are_absorbed_and_empty_gone_sources_removed() {
        let (c, db) = lib();
        let parent = src(&c, r"F:\Music", "ok");
        let child = src(&c, r"F:\Music\Album", "scanning"); // stuck child (A1)
        let gone = src(&c, r"F:\Old\Album", "not_found");
        let t = track(&c, parent, r"F:\Music\Album\01.flac", 100, 1000);
        let o = track(&c, gone, r"F:\Old\Album\01.flac", 100, 1000);
        drop(c);
        let rep = boot_repair(&db).unwrap();
        assert_eq!(rep.absorbed_sources, vec![(child, parent)]);
        assert_eq!(rep.merged_tracks, 1);
        assert_eq!(rep.removed_sources, 1); // the gone source has no tracks left
        let c = crate::db::open(&db).unwrap();
        let ids: Vec<i64> = c.prepare("SELECT id FROM sources").unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect();
        assert_eq!(ids, vec![parent]);
        assert_eq!(c.query_row("SELECT id FROM tracks", [], |r| r.get::<_, i64>(0)).unwrap(), o); // the old id survives
        let _ = t;
    }

    #[test]
    fn backups_keep_three() {
        let (c, db) = lib();
        for i in 0..5 {
            let p = db.with_file_name(format!("library.db.bak-2026120{i}-000000"));
            std::fs::write(&p, b"x").unwrap();
        }
        backup(&c, &db).unwrap();
        let n = std::fs::read_dir(db.parent().unwrap()).unwrap().filter(|e| e.as_ref().unwrap().file_name().to_string_lossy().contains(".bak-")).count();
        assert_eq!(n, 3);
    }
}
