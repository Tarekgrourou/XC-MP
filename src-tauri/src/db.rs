//! SQLite: one writer connection (scanner) + read connections (UI queries). WAL so reads never wait on a scan (S-02).

use rusqlite::{Connection, OpenFlags};
use std::path::Path;

const SCHEMA_VERSION: i32 = 5;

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
/// survive rescans (and are lost when a retag changes the key: RISKS R-02b). Playlist positions are contiguous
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

/// v2 (Stage 4): playback session (queue, position) and play events (the play-count rule).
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

/// Opens (and if needed creates / migrates) the library database.
pub fn open(path: &Path) -> rusqlite::Result<Connection> {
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
    if v < 1 {
        c.execute_batch(SCHEMA_V1)?;
    }
    if v < 2 {
        c.execute_batch(SCHEMA_V2)?;
    }
    if v < 3 {
        c.execute_batch(SCHEMA_V3)?;
    }
    if v < 4 {
        c.execute_batch(SCHEMA_V4)?;
    }
    if v < 5 {
        c.execute_batch(SCHEMA_V5)?;
    }
    if v < SCHEMA_VERSION {
        c.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    }
    Ok(c)
}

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
