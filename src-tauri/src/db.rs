//! SQLite: one writer connection (scanner) + read connections (UI queries). WAL so reads never wait on a scan (S-02).

use rusqlite::{Connection, OpenFlags, TransactionBehavior};
use std::path::Path;

const SCHEMA_VERSION: i32 = 11;

const SCHEMA_V1: &str = r#"
CREATE TABLE sources(
  id INTEGER PRIMARY KEY,
  path TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'scanning',   -- scanning | ok | cant_read | offline
  issue TEXT,
  last_scan INTEGER
);
CREATE TABLE artists(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  fold TEXT NOT NULL UNIQUE                  -- case / accent folded identity
);
CREATE TABLE genres(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  fold TEXT NOT NULL UNIQUE
);
CREATE TABLE albums(
  id INTEGER PRIMARY KEY,
  gkey TEXT NOT NULL UNIQUE,                 -- grouping key from the identity cascade
  title TEXT,                                -- NULL when the files have no album tag
  album_artist_id INTEGER REFERENCES artists(id),
  year INTEGER,
  compilation INTEGER NOT NULL DEFAULT 0,
  mb_release_group TEXT,
  folder TEXT NOT NULL
);
CREATE TABLE tracks(
  id INTEGER PRIMARY KEY,
  source_id INTEGER NOT NULL REFERENCES sources(id),
  path TEXT NOT NULL UNIQUE,
  mtime INTEGER NOT NULL,
  size INTEGER NOT NULL,
  title TEXT,
  artist_text TEXT,                          -- display string, artists joined with " / "
  album_id INTEGER REFERENCES albums(id),
  disc INTEGER,
  track_no INTEGER,
  year INTEGER,
  genre_id INTEGER REFERENCES genres(id),
  duration_ms INTEGER,
  codec TEXT,
  sample_rate INTEGER,
  bit_depth INTEGER,
  bitrate INTEGER,
  missing INTEGER NOT NULL DEFAULT 0,        -- never deleted automatically (favorites and ids survive)
  unsupported INTEGER NOT NULL DEFAULT 0,
  added_at INTEGER NOT NULL
);
CREATE INDEX tracks_source ON tracks(source_id);
CREATE INDEX tracks_album ON tracks(album_id, disc, track_no);
CREATE TABLE track_artists(
  track_id INTEGER NOT NULL REFERENCES tracks(id),
  artist_id INTEGER NOT NULL REFERENCES artists(id),
  pos INTEGER NOT NULL,
  PRIMARY KEY(track_id, pos)
);
CREATE INDEX track_artists_artist ON track_artists(artist_id);
CREATE TABLE favorites(
  track_id INTEGER PRIMARY KEY REFERENCES tracks(id),
  added_at INTEGER NOT NULL
);
CREATE VIRTUAL TABLE tracks_fts USING fts5(
  title, artists, album, album_artist,
  content='', contentless_delete=1,
  tokenize='trigram remove_diacritics 1'
);
"#;

/// v5 (Stage 5D): album and artist favorites, playlists, pins. App database only, never file tags.
/// Album favorites are keyed by the album's grouping key and artist favorites by the artist's folded name, so they
/// survive rescans; when a retag changes the key they follow it (`carry.rs`, R-02b). Playlist positions are contiguous
/// from 0 (keyset fetch by position). `deleted_at` keeps a deleted playlist for Undo; purged at the next start.
const SCHEMA_V5: &str = r#"
CREATE TABLE IF NOT EXISTS fav_albums(gkey TEXT PRIMARY KEY, added_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS fav_artists(fold TEXT PRIMARY KEY, added_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS favorites_added ON favorites(added_at);
CREATE TABLE IF NOT EXISTS playlists(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE TABLE IF NOT EXISTS playlist_items(
  id INTEGER PRIMARY KEY,
  playlist_id INTEGER NOT NULL,
  pos INTEGER NOT NULL,
  track_id INTEGER NOT NULL,
  added_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS playlist_items_pos ON playlist_items(playlist_id, pos);
CREATE INDEX IF NOT EXISTS playlist_items_track ON playlist_items(track_id);
CREATE TABLE IF NOT EXISTS pins(
  kind TEXT NOT NULL,                        -- album (gkey) | artist (fold) | playlist (id)
  ref TEXT NOT NULL,
  pos INTEGER NOT NULL,
  PRIMARY KEY(kind, ref)
);
"#;

/// v7 (1.1 Stage C, CR-06): when playback last started from a playlist (unix ms; NULL = never).
const SCHEMA_V7: &str = "ALTER TABLE playlists ADD COLUMN played_at INTEGER;";
/// v9 (Stage R): Remove from library. `excluded` keeps scans away from a removed path and holds what the track needs to
/// come back as itself; `excluded_slots` its playlist places; `removed_tracks` what Habits needs about plays of tracks
/// that are gone. `play_events` no longer refers to `tracks`: plays outlive the track (the old reference made every
/// removal of a played track fail). `track_id_floor`: the highest id ever deleted, so an id never means another file.
/// `sources.kind` 'files' = the hidden source of single files outside every library folder.
const SCHEMA_V9: &str = r#"
CREATE TABLE excluded(
  path TEXT PRIMARY KEY,
  source_id INTEGER NOT NULL,
  title TEXT,
  artist_text TEXT,
  excluded_at INTEGER NOT NULL,
  track_id INTEGER NOT NULL,
  duration_ms INTEGER,
  rating INTEGER NOT NULL DEFAULT 0,
  rated_at INTEGER,
  added_at INTEGER NOT NULL,
  fav_at INTEGER                             -- NULL = was not a favorite
);
CREATE INDEX excluded_source ON excluded(source_id);
CREATE TABLE excluded_slots(
  playlist_id INTEGER NOT NULL,
  before_pos INTEGER NOT NULL,               -- the entry (position) the slot sits before
  ord INTEGER NOT NULL,                      -- order among slots
  track_id INTEGER NOT NULL,
  added_at INTEGER NOT NULL
);
CREATE INDEX excluded_slots_playlist ON excluded_slots(playlist_id, before_pos, ord);
CREATE INDEX excluded_slots_track ON excluded_slots(track_id);
CREATE TABLE removed_tracks(
  id INTEGER PRIMARY KEY,
  duration_ms INTEGER,
  artist_fold TEXT,
  album_gkey TEXT,
  genres TEXT                                -- JSON array of names
);
CREATE TABLE play_events_v9(
  track_id INTEGER NOT NULL,
  played_at INTEGER NOT NULL
);
INSERT INTO play_events_v9(track_id, played_at) SELECT track_id, played_at FROM play_events ORDER BY rowid;
DROP TABLE play_events;
ALTER TABLE play_events_v9 RENAME TO play_events;
CREATE INDEX play_events_track ON play_events(track_id, played_at);
CREATE INDEX play_events_time ON play_events(played_at);
CREATE TABLE track_id_floor(v INTEGER NOT NULL);
INSERT INTO track_id_floor(v) SELECT COALESCE(MAX(track_id), 0) FROM play_events;
CREATE TRIGGER tracks_floor AFTER DELETE ON tracks BEGIN
  UPDATE track_id_floor SET v = OLD.id WHERE v < OLD.id;
END;
ALTER TABLE sources ADD COLUMN kind TEXT NOT NULL DEFAULT 'folder';
"#;

/// v11 (1.3 Stage S, CR-27 smart playlists): a rule set, never its tracks (results are worked out when shown).
/// `rules`: JSON array of `smart::Rule`. `sort_key` / `sort_dir`: the Results order (a `library::SortKey`).
/// Deleted with Undo like playlists (`deleted_at`), removed for good at the next start.
const SCHEMA_V11: &str = "CREATE TABLE smart_playlists(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  match_any INTEGER NOT NULL DEFAULT 0,
  rules TEXT NOT NULL,
  sort_key TEXT NOT NULL DEFAULT 'added',
  sort_dir INTEGER NOT NULL DEFAULT -1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  played_at INTEGER,
  deleted_at INTEGER
);";

/// v10 (1.3 Stage R, CR-30 Removed page): the album a removed file belonged to, kept with it, because the album row
/// (and its cover) goes once its last track leaves. Files removed before v10 have none: the page shows their folder name.
/// `excluded_time`: the page's Recently removed order, keyset paged.
const SCHEMA_V10: &str = "ALTER TABLE excluded ADD COLUMN album_title TEXT;
ALTER TABLE excluded ADD COLUMN album_artist TEXT;
CREATE INDEX excluded_time ON excluded(excluded_at, path);";

/// v8 (1.1 Stage F): when a track was rated (CR-17 "Loved/rated" date and sort). Ratings from before v8 have no
/// date (NULL): they sort last and show no date, rather than a file date that says nothing about the rating.
const SCHEMA_V8: &str = "ALTER TABLE tracks ADD COLUMN rated_at INTEGER;";

/// v6 (1.1 Stage A): rating (CR-08, app database only), multi-genre per track with names exactly as tagged (CR-03),
/// release type / label / comment tags (CR-09). `genres` is rebuilt so a name is unique as written ("rock" and "Rock"
/// are two genres; ids are kept). Existing tracks get `track_genres` from their 1.0 genre now; the one-time tag
/// re-read (`retag::run`, flag `session.retag_v6`) fills in the rest in the background.
const SCHEMA_V6: &str = r#"
CREATE TABLE genres_v6(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  fold TEXT NOT NULL
);
INSERT INTO genres_v6(id, name, fold) SELECT id, name, fold FROM genres;
DROP TABLE genres;
ALTER TABLE genres_v6 RENAME TO genres;
CREATE INDEX genres_fold ON genres(fold);
ALTER TABLE tracks ADD COLUMN rating INTEGER NOT NULL DEFAULT 0 CHECK(rating BETWEEN 0 AND 5);
ALTER TABLE tracks ADD COLUMN release_type TEXT;
ALTER TABLE tracks ADD COLUMN label TEXT;
ALTER TABLE tracks ADD COLUMN comment TEXT;
CREATE TABLE track_genres(
  track_id INTEGER NOT NULL,
  genre_id INTEGER NOT NULL,
  pos INTEGER NOT NULL,
  PRIMARY KEY(track_id, pos)
);
CREATE INDEX track_genres_genre ON track_genres(genre_id, track_id);
ALTER TABLE albums ADD COLUMN artist_id INTEGER;            -- CR-04: album artist, else track artist; NULL = Unknown
CREATE INDEX albums_artist ON albums(artist_id);
INSERT INTO track_genres(track_id, genre_id, pos) SELECT id, genre_id, 0 FROM tracks WHERE genre_id IS NOT NULL;
"#;

/// Session flag for the one-time tag re-read after the v6 migration.
pub const RETAG_FLAG: &str = "retag_v6";

/// v4 (Stage 5C): Home looks at play history by date window.
const SCHEMA_V4: &str = "CREATE INDEX IF NOT EXISTS play_events_time ON play_events(played_at);";

/// v3 (Stage 5B): artwork source per album, so thumbnails regenerate when their source changes.
/// kind: 'folder' | 'embedded' | 'none'. src_* identify the source file (cache key = path + size + mtime);
/// for 'none', probe = folder mtime + newest track mtime, re-checked before looking again.
const SCHEMA_V3: &str = r#"
CREATE TABLE IF NOT EXISTS album_art(
  album_id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  src_path TEXT,
  src_size INTEGER,
  src_mtime INTEGER,
  probe INTEGER NOT NULL DEFAULT 0
);
"#;

/// v2 (Stage 4): playback session (queue, position) and play events (the play-count rule).
const SCHEMA_V2: &str = r#"
CREATE TABLE session(
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE play_events(
  track_id INTEGER NOT NULL REFERENCES tracks(id),
  played_at INTEGER NOT NULL
);
CREATE INDEX play_events_track ON play_events(track_id, played_at);
"#;

fn configure(c: &Connection) -> rusqlite::Result<()> {
    c.pragma_update(None, "journal_mode", "WAL")?;
    c.pragma_update(None, "synchronous", "NORMAL")?;
    c.pragma_update(None, "temp_store", "MEMORY")?;
    c.pragma_update(None, "cache_size", -65536)?; // 64 MB
    c.pragma_update(None, "mmap_size", 268_435_456i64)?;
    c.busy_timeout(std::time::Duration::from_secs(5))?;
    rusqlite::vtab::array::load_module(c)?;
    Ok(())
}

/// The library was written by a newer XC-MP (its version): this one neither reads nor changes it.
#[derive(Debug)]
pub struct Newer(pub i32);
impl std::fmt::Display for Newer {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "newer-library: version {}, this app knows {SCHEMA_VERSION}", self.0)
    }
}
impl std::error::Error for Newer {}

/// The library's version when it is newer than this app knows. Reads only: the file is not changed.
pub fn newer(path: &Path) -> Option<i32> {
    if !path.exists() {
        return None;
    }
    let c = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX).ok()?;
    c.busy_timeout(std::time::Duration::from_secs(5)).ok()?;
    let v: i32 = c.pragma_query_value(None, "user_version", |r| r.get(0)).ok()?;
    (v > SCHEMA_VERSION).then_some(v)
}

/// The upgrade steps in order: (the version it makes, its SQL).
const STEPS: [(i32, &str); SCHEMA_VERSION as usize] = [
    (1, SCHEMA_V1),
    (2, SCHEMA_V2),
    (3, SCHEMA_V3),
    (4, SCHEMA_V4),
    (5, SCHEMA_V5),
    (6, SCHEMA_V6),
    (7, SCHEMA_V7),
    (8, SCHEMA_V8),
    (9, SCHEMA_V9),
    (10, SCHEMA_V10),
    (11, SCHEMA_V11),
];

/// One upgrade step as one transaction that holds its own version number: after a crash the step is there or it is not.
/// `existing`: the library is older than this start (not a new one being created).
fn step(c: &Connection, to: i32, sql: &str, existing: bool) -> rusqlite::Result<()> {
    let run = || -> rusqlite::Result<()> {
        let tx = rusqlite::Transaction::new_unchecked(c, rusqlite::TransactionBehavior::Immediate)?;
        tx.execute_batch(sql)?;
        if to == 6 {
            let broken: i64 = tx.query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |r| r.get(0))?;
            if broken > 0 {
                log::error!("v6 migration: {broken} foreign key problems after the genres rebuild");
            }
            crate::repair::refresh_album_artists(&tx)?;
            // only a library that existed before 1.1 needs its tags read again (a new one is read in full by its scan)
            if existing {
                tx.execute("INSERT OR REPLACE INTO session(key, value) VALUES (?1, 'pending')", [RETAG_FLAG])?;
            }
        }
        tx.pragma_update(None, "user_version", to)?;
        tx.commit()
    };
    if to != 6 {
        return run();
    }
    // rebuilding `genres` follows SQLite's table-rebuild recipe: foreign keys off around the transaction (the PRAGMA
    // does nothing inside one; ids are kept, so every reference stays valid), then checked
    let fk: i32 = c.pragma_query_value(None, "foreign_keys", |r| r.get(0))?;
    c.pragma_update(None, "foreign_keys", 0)?;
    let done = run();
    c.pragma_update(None, "foreign_keys", fk)?;
    done
}

/// Opens (and if needed creates / migrates) the library database.
pub fn open(path: &Path) -> rusqlite::Result<Connection> {
    open_with(path, &STEPS)
}

fn open_with(path: &Path, steps: &[(i32, &str)]) -> rusqlite::Result<Connection> {
    if let Some(v) = newer(path) {
        return Err(rusqlite::Error::ToSqlConversionFailure(Box::new(Newer(v))));
    }
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let c = Connection::open(path)?;
    configure(&c)?;
    let v: i32 = c.pragma_query_value(None, "user_version", |r| r.get(0))?;
    // a migration of an existing library is preceded by a backup (ISSUES A9 safety rule)
    if v >= 1 && v < SCHEMA_VERSION {
        crate::repair::backup(&c, path)?;
    }
    for (to, sql) in steps.iter().filter(|s| s.0 > v) {
        step(&c, *to, sql, v >= 1)?;
    }
    // One writer at a time: a transaction asks for the write lock when it starts and waits for it. One that reads first
    // and asks later fails at once when another writer was in between ("database is locked"), however long it may wait.
    let mut c = c;
    c.set_transaction_behavior(TransactionBehavior::Immediate);
    c.busy_timeout(WRITER_WAIT)?;
    Ok(c)
}

/// A write waits this long for its turn (a scan writes in short chunks, its last one takes a second at 100k).
const WRITER_WAIT: std::time::Duration = std::time::Duration::from_secs(30);

/// A read-only connection for UI queries (concurrent with the scanner's writer under WAL).
pub fn open_reader(path: &Path) -> rusqlite::Result<Connection> {
    let c = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
    c.pragma_update(None, "cache_size", -32768)?;
    c.pragma_update(None, "mmap_size", 268_435_456i64)?;
    c.busy_timeout(std::time::Duration::from_secs(5))?;
    rusqlite::vtab::array::load_module(&c)?;
    Ok(c)
}

pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A 1.0 (v5) library migrates to v6 with a backup, keeps its data, and asks for the one-time re-read.
    #[test]
    fn migrates_v5_to_v6() {
        let dir = std::env::temp_dir().join(format!("xcmp-v6-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("library.db");
        {
            let c = Connection::open(&path).unwrap();
            for s in [SCHEMA_V1, SCHEMA_V2, SCHEMA_V3, SCHEMA_V4, SCHEMA_V5] {
                c.execute_batch(s).unwrap();
            }
            c.execute_batch(
                "INSERT INTO sources(id, path) VALUES (1, 'D:/m');
                 INSERT INTO artists(id, name, fold) VALUES (1, 'Björk', 'bjork'), (2, 'Guest', 'guest');
                 INSERT INTO genres(id, name, fold) VALUES (7, 'Rock', 'rock');
                 INSERT INTO albums(id, gkey, title, album_artist_id, folder) VALUES (1, 'aa:x', 'Post', 1, 'D:/m/a'), (2, 'fa:y', 'Loose', NULL, 'D:/m/b'), (3, 'dir:z', NULL, NULL, 'D:/m/c');
                 INSERT INTO tracks(id, source_id, path, mtime, size, album_id, genre_id, added_at) VALUES
                   (1, 1, 'D:/m/a/1.flac', 0, 0, 1, 7, 0), (2, 1, 'D:/m/b/1.flac', 0, 0, 2, NULL, 0), (3, 1, 'D:/m/c/1.flac', 0, 0, 3, NULL, 0);
                 INSERT INTO track_artists VALUES (1, 1, 0), (2, 2, 0);
                 INSERT INTO favorites VALUES (1, 5);
                 PRAGMA user_version = 5;",
            )
            .unwrap();
        }
        let c = open(&path).unwrap();
        let v: i32 = c.pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
        assert_eq!(v, SCHEMA_VERSION);
        let backups = std::fs::read_dir(&dir).unwrap().filter(|e| e.as_ref().unwrap().file_name().to_string_lossy().contains(".bak-")).count();
        assert_eq!(backups, 1, "backup before the migration");
        let q = |sql: &str| -> i64 { c.query_row(sql, [], |r| r.get(0)).unwrap() };
        assert_eq!(q("SELECT COUNT(*) FROM tracks"), 3);
        assert_eq!(q("SELECT COUNT(*) FROM favorites"), 1);
        assert_eq!(q("SELECT genre_id FROM track_genres WHERE track_id = 1 AND pos = 0"), 7, "genre ids kept");
        assert_eq!(q("SELECT SUM(rating) FROM tracks"), 0);
        assert_eq!(q("SELECT COUNT(*) FROM pragma_table_info('playlists') WHERE name = 'played_at'"), 1, "v7 column");
        // CR-04: album artist → track artist → Unknown (NULL)
        assert_eq!(q("SELECT artist_id FROM albums WHERE id = 1"), 1);
        assert_eq!(q("SELECT artist_id FROM albums WHERE id = 2"), 2);
        assert_eq!(q("SELECT artist_id IS NULL FROM albums WHERE id = 3"), 1);
        assert_eq!(q(&format!("SELECT COUNT(*) FROM session WHERE key = '{RETAG_FLAG}' AND value = 'pending'")), 1);
        // genre names are exact now: "rock" is a second genre next to "Rock"
        c.execute("INSERT INTO genres(name, fold) VALUES ('rock', 'rock')", []).unwrap();
        assert!(c.execute("UPDATE tracks SET rating = 6 WHERE id = 1", []).is_err(), "rating is 0–5");
        drop(c);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// H6: an upgrade cut short inside any step leaves the version before it, whole; the next start finishes the job.
    #[test]
    fn an_upgrade_cut_short_can_be_finished() {
        let dir = std::env::temp_dir().join(format!("xcmp-cut-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let schema = |c: &Connection| -> Vec<(String, String)> {
            c.prepare("SELECT name, COALESCE(sql, '') FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").unwrap().query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().map(|r| r.unwrap()).collect()
        };
        let full = schema(&open(&dir.join("new.db")).unwrap());
        for cut in 1..=SCHEMA_VERSION {
            let path = dir.join(format!("cut{cut}.db"));
            // a library at the version before `cut`
            if cut > 1 {
                let c = Connection::open(&path).unwrap();
                configure(&c).unwrap();
                for (to, sql) in STEPS.iter().filter(|s| s.0 < cut) {
                    step(&c, *to, sql, false).unwrap();
                    if *to == 1 {
                        c.execute_batch(
                            "INSERT INTO sources(id, path) VALUES (1, 'D:/m');
                             INSERT INTO artists(id, name, fold) VALUES (1, 'Ann', 'ann');
                             INSERT INTO genres(id, name, fold) VALUES (7, 'Rock', 'rock');
                             INSERT INTO albums(id, gkey, title, album_artist_id, folder) VALUES (1, 'aa:x', 'Post', 1, 'D:/m/a');
                             INSERT INTO tracks(id, source_id, path, mtime, size, album_id, genre_id, added_at) VALUES (1, 1, 'D:/m/a/1.flac', 0, 0, 1, 7, 0);
                             INSERT INTO favorites VALUES (1, 5);",
                        )
                        .unwrap();
                    }
                    if *to == 2 {
                        c.execute("INSERT INTO play_events VALUES (1, 9)", []).unwrap();
                    }
                }
                c.pragma_update(None, "user_version", cut - 1).unwrap();
            }
            let broken: Vec<(i32, String)> = STEPS.iter().map(|(to, sql)| (*to, if *to == cut { format!("{sql}; SELECT * FROM cut_short;") } else { sql.to_string() })).collect();
            let broken: Vec<(i32, &str)> = broken.iter().map(|(to, sql)| (*to, sql.as_str())).collect();
            assert!(open_with(&path, &broken).is_err());
            let c = open(&path).unwrap_or_else(|e| panic!("step {cut} cut short: the library no longer opens: {e}"));
            let v: i32 = c.pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
            assert_eq!(v, SCHEMA_VERSION);
            assert_eq!(schema(&c), full, "step {cut}");
            if cut > 1 {
                let q = |sql: &str| -> i64 { c.query_row(sql, [], |r| r.get(0)).unwrap() };
                assert_eq!((q("SELECT COUNT(*) FROM tracks"), q("SELECT track_id FROM favorites"), q("SELECT genre_id FROM track_genres")), (1, 1, 7), "step {cut}");
                assert_eq!(q("SELECT COUNT(*) FROM play_events"), i64::from(cut > 2));
                assert_eq!(q("SELECT artist_id FROM albums"), 1, "step {cut}: album artists filled in");
                if cut <= 6 {
                    assert_eq!(q(&format!("SELECT COUNT(*) FROM session WHERE key = '{RETAG_FLAG}'")), 1, "step {cut}: tags are read again");
                }
                assert_eq!(q("PRAGMA foreign_keys"), 1);
            }
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// H6: a library from a newer version is refused, and not one byte of it changes.
    #[test]
    fn a_newer_library_is_left_alone() {
        let dir = std::env::temp_dir().join(format!("xcmp-newer-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("library.db");
        open(&path).unwrap().pragma_update(None, "user_version", SCHEMA_VERSION + 1).unwrap();
        let before = std::fs::read(&path).unwrap();
        assert_eq!(newer(&path), Some(SCHEMA_VERSION + 1));
        assert!(open(&path).unwrap_err().to_string().contains("newer-library"));
        assert_eq!(std::fs::read(&path).unwrap(), before);
        assert_eq!(std::fs::read_dir(&dir).unwrap().filter(|e| e.as_ref().unwrap().file_name().to_string_lossy().contains(".bak-")).count(), 0);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
