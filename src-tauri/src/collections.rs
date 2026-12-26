//! Stage 5D: favorites (tracks, albums, artists), playlists and pins. App database only, never file tags.
//!
//! Album favorites are keyed by the album's grouping key, artist favorites by the artist's folded name
//! (they survive rescans; `carry.rs` moves them when a retag changes the key). Playlist positions are contiguous from 0, so a row's position is its
//! index and rows are fetched with an indexed `WHERE pos >= ?` (no OFFSET). Every change returns what its
//! Undo needs.

use crate::albums::AlbumRow;
use crate::artists::ArtistRow;
use crate::db;
use crate::library::{Library, Row};
use rusqlite::types::Value;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::rc::Rc;

type R<T> = rusqlite::Result<T>;

/// Favorite album keys and artist names, in memory for row flags and filters.
#[derive(Debug, Clone, Default)]
pub struct FavSets {
    pub albums: HashSet<String>,
    pub artists: HashSet<String>,
    /// 1.1 (CR-08) per album id: (sum of ratings, rated tracks), for the card average
    pub album_ratings: std::collections::HashMap<i64, (u32, u32)>,
}

impl FavSets {
    pub fn load(c: &Connection) -> R<FavSets> {
        let albums = c.prepare("SELECT gkey FROM fav_albums")?.query_map([], |r| r.get(0))?.collect::<R<_>>()?;
        let artists = c.prepare("SELECT fold FROM fav_artists")?.query_map([], |r| r.get(0))?.collect::<R<_>>()?;
        Ok(FavSets { albums, artists, album_ratings: crate::rating::album_ratings(c)? })
    }
}

/// Playlists deleted (with Undo) in an earlier session are removed for good at start-up.
pub fn purge_deleted(c: &Connection) -> R<()> {
    c.execute_batch(
        "DELETE FROM playlist_items WHERE playlist_id IN (SELECT id FROM playlists WHERE deleted_at IS NOT NULL);
         DELETE FROM pins WHERE kind = 'playlist' AND ref IN (SELECT CAST(id AS TEXT) FROM playlists WHERE deleted_at IS NOT NULL);
         DELETE FROM playlists WHERE deleted_at IS NOT NULL;
         DELETE FROM pins WHERE kind = 'smart' AND ref IN (SELECT CAST(id AS TEXT) FROM smart_playlists WHERE deleted_at IS NOT NULL);
         DELETE FROM smart_playlists WHERE deleted_at IS NOT NULL;
         DELETE FROM excluded_slots WHERE playlist_id NOT IN (SELECT id FROM playlists);",
    )
}

/// Writes entry positions (entry id, position), only where they change.
pub fn set_positions(c: &Connection, items: &[(i64, i64)]) -> R<()> {
    let mut up = c.prepare_cached("UPDATE playlist_items SET pos = ?2 WHERE id = ?1 AND pos <> ?2")?;
    for (id, pos) in items {
        up.execute(params![id, pos])?;
    }
    Ok(())
}

/// Positions back to 0..n per playlist after rows left (source removed, tracks removed).
pub fn renumber_all(c: &Connection) -> R<()> {
    c.execute_batch(
        "UPDATE playlist_items SET pos = r.rn - 1
         FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY playlist_id ORDER BY pos, id) AS rn FROM playlist_items) AS r
         WHERE playlist_items.id = r.id AND playlist_items.pos <> r.rn - 1;",
    )
}

fn renumber(c: &Connection, playlist: i64) -> R<()> {
    c.execute(
        "UPDATE playlist_items SET pos = r.rn - 1
         FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY pos, id) AS rn FROM playlist_items WHERE playlist_id = ?1) AS r
         WHERE playlist_items.id = r.id AND playlist_items.pos <> r.rn - 1",
        params![playlist],
    )?;
    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum FavKind {
    Track,
    Album,
    Artist,
}

impl FavKind {
    fn table(self) -> (&'static str, &'static str) {
        match self {
            FavKind::Track => ("favorites", "track_id"),
            FavKind::Album => ("fav_albums", "gkey"),
            FavKind::Artist => ("fav_artists", "fold"),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FavOverview {
    pub tracks: u32,
    pub albums: u32,
    pub artists: u32,
    pub duration_sec: f64,
    /// Overview "Recently favorited": tracks, albums and artists together, newest first
    pub recent: Vec<RecentFav>,
    /// Overview "Most played favorites": favorite tracks by play count (played at least once)
    pub most_played: Vec<Row>,
    /// newest first
    pub recent_albums: Vec<AlbumRow>,
    pub recent_artists: Vec<ArtistRow>,
    /// header mosaic: up to 4 album ids
    pub mosaic: Vec<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RecentFav {
    Track(Row),
    Album(AlbumRow),
    Artist(ArtistRow),
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistInfo {
    pub id: i64,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub tracks: u32,
    pub duration_sec: f64,
    pub missing: u32,
    pub created_at: i64,
    pub updated_at: i64,
    /// playback last started from this playlist (CR-06)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub played_at: Option<i64>,
    /// mosaic: the first 4 different albums in playlist order (CR-06)
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub mosaic: Vec<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistRow {
    pub pos: u32,
    #[serde(flatten)]
    pub row: Row,
}

/// A removed playlist entry, kept by the UI for Undo.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemovedItem {
    pub pos: u32,
    pub track_id: i64,
    pub added_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PinInfo {
    /// "album" | "artist" | "playlist"
    pub kind: String,
    pub id: i64,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sub: Option<String>,
}

impl Library {
    /// Runs `f` on the writer connection (opened on first use) inside a transaction.
    pub(crate) fn write<T>(&self, f: impl FnOnce(&rusqlite::Transaction) -> R<T>) -> R<T> {
        let mut g = self.writer.lock().unwrap();
        if g.is_none() {
            *g = Some(db::open(self.db_path())?);
        }
        let c = g.as_mut().unwrap();
        let tx = c.transaction()?;
        let out = f(&tx)?;
        tx.commit()?;
        Ok(out)
    }

    /// Keys for album / artist ids (grouping key, folded name); track ids are their own key.
    fn fav_keys(&self, kind: FavKind, ids: &[i64]) -> R<Vec<Option<Value>>> {
        Ok(match kind {
            FavKind::Track => ids.iter().map(|i| Some(Value::Integer(*i))).collect(),
            FavKind::Album => {
                let c = self.reader();
                let mut st = c.prepare_cached("SELECT gkey FROM albums WHERE id = ?1")?;
                ids.iter().map(|i| st.query_row(params![i], |r| r.get::<_, String>(0)).optional().map(|k| k.map(Value::Text))).collect::<R<_>>()?
            }
            FavKind::Artist => {
                let c = self.reader();
                let mut st = c.prepare_cached("SELECT fold FROM artists WHERE id = ?1")?;
                ids.iter().map(|i| st.query_row(params![i], |r| r.get::<_, String>(0)).optional().map(|k| k.map(Value::Text))).collect::<R<_>>()?
            }
        })
    }

    fn sync_favs(&self, kind: FavKind, keys: &[Option<Value>], on: &[bool]) {
        if kind == FavKind::Track {
            return;
        }
        let mut f = self.favs.write().unwrap();
        let set = if kind == FavKind::Album { &mut f.albums } else { &mut f.artists };
        for (k, on) in keys.iter().zip(on) {
            if let Some(Value::Text(k)) = k {
                if *on {
                    set.insert(k.clone());
                } else {
                    set.remove(k);
                }
            }
        }
    }

    /// Adds or removes favorites. Returns each item's previous `added_at` (None: it was not a favorite), for Undo.
    pub fn fav_set(&self, kind: FavKind, ids: &[i64], on: bool) -> R<Vec<Option<i64>>> {
        let keys = self.fav_keys(kind, ids)?;
        let (t, col) = kind.table();
        let now = db::now_ms();
        let _user = self.user_data.lock().unwrap();
        let prev = self.write(|tx| {
            let mut get = tx.prepare_cached(&format!("SELECT added_at FROM {t} WHERE {col} = ?1"))?;
            let mut ins = tx.prepare_cached(&format!("INSERT OR IGNORE INTO {t}({col}, added_at) VALUES (?1, ?2)"))?;
            let mut del = tx.prepare_cached(&format!("DELETE FROM {t} WHERE {col} = ?1"))?;
            let mut prev = Vec::with_capacity(keys.len());
            for (i, k) in keys.iter().enumerate() {
                let Some(k) = k else {
                    prev.push(None);
                    continue;
                };
                prev.push(get.query_row(params![k], |r| r.get::<_, i64>(0)).optional()?);
                if on {
                    // one millisecond apart, the last one now: "newest first" keeps the selection's order, never in the future
                    ins.execute(params![k, now - (keys.len() - 1 - i) as i64])?;
                } else {
                    del.execute(params![k])?;
                }
            }
            Ok(prev)
        })?;
        self.sync_favs(kind, &keys, &vec![on; keys.len()]);
        Ok(prev)
    }

    /// Undo for `fav_set`: puts each item back as it was (with its original date).
    pub fn fav_restore(&self, kind: FavKind, ids: &[i64], prev: &[Option<i64>]) -> R<()> {
        let keys = self.fav_keys(kind, ids)?;
        let (t, col) = kind.table();
        let _user = self.user_data.lock().unwrap();
        self.write(|tx| {
            let mut put = tx.prepare_cached(&format!("INSERT OR REPLACE INTO {t}({col}, added_at) VALUES (?1, ?2)"))?;
            let mut del = tx.prepare_cached(&format!("DELETE FROM {t} WHERE {col} = ?1"))?;
            for (k, p) in keys.iter().zip(prev) {
                let Some(k) = k else { continue };
                match p {
                    Some(at) => put.execute(params![k, at])?,
                    None => del.execute(params![k])?,
                };
            }
            Ok(())
        })?;
        let on: Vec<bool> = prev.iter().map(|p| p.is_some()).collect();
        self.sync_favs(kind, &keys, &on);
        Ok(())
    }

    /// Favorite track ids (Favorites → Tracks scope, play / shuffle all), newest first.
    pub fn favorite_track_ids(&self) -> R<Vec<i64>> {
        let c = self.reader();
        let v = c.prepare_cached("SELECT track_id FROM favorites ORDER BY added_at DESC")?.query_map([], |r| r.get(0))?.collect::<R<_>>()?;
        Ok(v)
    }

    fn favorite_album_ids(&self, limit: i64) -> R<Vec<i64>> {
        let c = self.reader();
        let v = c
            .prepare_cached("SELECT al.id FROM fav_albums f JOIN albums al ON al.gkey = f.gkey ORDER BY f.added_at DESC LIMIT ?1")?
            .query_map(params![limit], |r| r.get(0))?
            .collect::<R<_>>()?;
        Ok(v)
    }

    fn favorite_artist_ids(&self, limit: i64) -> R<Vec<i64>> {
        let c = self.reader();
        let v = c
            .prepare_cached("SELECT ar.id FROM fav_artists f JOIN artists ar ON ar.fold = f.fold ORDER BY f.added_at DESC LIMIT ?1")?
            .query_map(params![limit], |r| r.get(0))?
            .collect::<R<_>>()?;
        Ok(v)
    }

    /// Artist rows for any artist ids (featured-only included), in the given order.
    pub(crate) fn artist_rows(&self, ids: &[i64]) -> R<Vec<ArtistRow>> {
        let favs = self.favs.read().unwrap().clone();
        let c = self.reader();
        let mut st = c.prepare_cached(
            "SELECT ar.id, ar.name, ar.fold,
                    (SELECT COUNT(*) FROM albums al WHERE al.artist_id = ar.id),
                    (SELECT COUNT(*) FROM track_artists ta WHERE ta.artist_id = ar.id),
                    (SELECT COUNT(*) FROM play_events p JOIN track_artists ta ON ta.track_id = p.track_id WHERE ta.artist_id = ar.id)
             FROM artists ar WHERE ar.id = ?1",
        )?;
        let mut out = Vec::with_capacity(ids.len());
        for id in ids {
            if let Some(r) = st
                .query_row(params![id], |r| {
                    Ok(ArtistRow {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        favorite: favs.artists.contains(&r.get::<_, String>(2)?),
                        albums: r.get::<_, i64>(3)? as u32,
                        tracks: r.get::<_, i64>(4)? as u32,
                        plays: r.get::<_, i64>(5)? as u32,
                    })
                })
                .optional()?
            {
                out.push(r);
            }
        }
        Ok(out)
    }

    /// Favorites → Artists: every favorite artist (album artists and featured-only), by name.
    pub fn favorite_artists(&self) -> R<Vec<ArtistRow>> {
        let ids = self.favorite_artist_ids(i64::MAX)?;
        let mut rows = self.artist_rows(&ids)?;
        let c = crate::identity::fold;
        rows.sort_by_cached_key(|r| c(&r.name));
        Ok(rows)
    }

    /// Favorites page header and Overview shelves.
    pub fn favorites_overview(&self, recent_n: usize, most_n: usize, albums_n: usize, artists_n: usize) -> R<FavOverview> {
        let (tracks, duration_ms, albums, artists, recent_keys, most_ids, mosaic_src) = {
            let c = self.reader();
            let (tracks, duration_ms): (i64, Option<i64>) =
                c.query_row("SELECT COUNT(*), SUM(t.duration_ms) FROM favorites f JOIN tracks t ON t.id = f.track_id", [], |r| Ok((r.get(0)?, r.get(1)?)))?;
            let albums: i64 = c.query_row("SELECT COUNT(*) FROM fav_albums f JOIN albums al ON al.gkey = f.gkey", [], |r| r.get(0))?;
            let artists: i64 = c.query_row("SELECT COUNT(*) FROM fav_artists f JOIN artists ar ON ar.fold = f.fold", [], |r| r.get(0))?;
            // newest favorites of every kind: 0 track · 1 album · 2 artist
            let recent_keys: Vec<(u8, i64)> = c
                .prepare_cached(
                    "SELECT k, id FROM (
                       SELECT 0 AS k, f.track_id AS id, f.added_at AS at FROM favorites f JOIN tracks t ON t.id = f.track_id
                       UNION ALL SELECT 1, al.id, f.added_at FROM fav_albums f JOIN albums al ON al.gkey = f.gkey
                       UNION ALL SELECT 2, ar.id, f.added_at FROM fav_artists f JOIN artists ar ON ar.fold = f.fold)
                     ORDER BY at DESC LIMIT ?1",
                )?
                .query_map(params![recent_n as i64], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<R<_>>()?;
            let most_ids: Vec<i64> = c
                .prepare_cached(
                    "SELECT f.track_id FROM favorites f JOIN play_events p ON p.track_id = f.track_id
                     GROUP BY f.track_id ORDER BY COUNT(*) DESC, MAX(p.played_at) DESC LIMIT ?1",
                )?
                .query_map(params![most_n as i64], |r| r.get(0))?
                .collect::<R<_>>()?;
            // mosaic: albums of the newest favorite tracks, then favorite albums
            let mosaic_src: Vec<i64> = c
                .prepare_cached("SELECT t.album_id FROM favorites f JOIN tracks t ON t.id = f.track_id WHERE t.album_id IS NOT NULL ORDER BY f.added_at DESC LIMIT 200")?
                .query_map([], |r| r.get(0))?
                .collect::<R<_>>()?;
            (tracks, duration_ms, albums, artists, recent_keys, most_ids, mosaic_src)
        };
        let ai = self.album_index();
        let favs = self.favs.read().unwrap().clone();
        let album_row = |id: i64| ai.as_ref().and_then(|a| a.get(id, &favs));
        let album_ids = self.favorite_album_ids(albums_n.max(4) as i64)?;
        let recent_albums: Vec<AlbumRow> = album_ids.iter().take(albums_n).filter_map(|a| album_row(*a)).collect();
        // recent: resolve each kind in one call, keep the order
        let rt: Vec<i64> = recent_keys.iter().filter(|k| k.0 == 0).map(|k| k.1).collect();
        let ra: Vec<i64> = recent_keys.iter().filter(|k| k.0 == 2).map(|k| k.1).collect();
        let (track_rows, artist_rows) = (self.rows_by_ids(&rt)?, self.artist_rows(&ra)?);
        let recent: Vec<RecentFav> = recent_keys
            .iter()
            .filter_map(|(k, id)| match k {
                0 => track_rows.iter().find(|r| r.id == *id).cloned().map(RecentFav::Track),
                1 => album_row(*id).map(RecentFav::Album),
                _ => artist_rows.iter().find(|r| r.id == *id).cloned().map(RecentFav::Artist),
            })
            .collect();
        let mut mosaic: Vec<i64> = Vec::new();
        for a in mosaic_src.iter().chain(album_ids.iter()) {
            if !mosaic.contains(a) {
                mosaic.push(*a);
                if mosaic.len() == 4 {
                    break;
                }
            }
        }
        Ok(FavOverview {
            tracks: tracks as u32,
            albums: albums as u32,
            artists: artists as u32,
            duration_sec: duration_ms.unwrap_or(0) as f64 / 1000.0,
            recent,
            most_played: self.rows_by_ids(&most_ids)?,
            recent_albums,
            recent_artists: self.artist_rows(&self.favorite_artist_ids(artists_n as i64)?)?,
            mosaic,
        })
    }

    // ---------- playlists ----------

    fn playlist_info(&self, c: &Connection, id: i64) -> R<Option<PlaylistInfo>> {
        c.query_row(
            "SELECT p.id, p.name, p.description, p.created_at, p.updated_at,
                    COUNT(i.id), COALESCE(SUM(t.duration_ms), 0), COALESCE(SUM(t.missing), 0), p.played_at
             FROM playlists p LEFT JOIN playlist_items i ON i.playlist_id = p.id LEFT JOIN tracks t ON t.id = i.track_id
             WHERE p.id = ?1 AND p.deleted_at IS NULL GROUP BY p.id",
            params![id],
            |r| {
                Ok(PlaylistInfo {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    description: r.get(2)?,
                    created_at: r.get(3)?,
                    updated_at: r.get(4)?,
                    tracks: r.get::<_, i64>(5)? as u32,
                    duration_sec: r.get::<_, i64>(6)? as f64 / 1000.0,
                    missing: r.get::<_, i64>(7)? as u32,
                    played_at: r.get(8)?,
                    mosaic: vec![],
                })
            },
        )
        .optional()
    }

    /// Sidebar list and the Playlists page (with mosaics), by name; the page sorts on its own.
    pub fn playlists(&self) -> R<Vec<PlaylistInfo>> {
        let c = self.reader();
        let ids: Vec<i64> = c.prepare_cached("SELECT id FROM playlists WHERE deleted_at IS NULL")?.query_map([], |r| r.get(0))?.collect::<R<_>>()?;
        let mut out: Vec<PlaylistInfo> = ids.iter().filter_map(|id| self.playlist_info(&c, *id).transpose()).collect::<R<_>>()?;
        for p in &mut out {
            p.mosaic = mosaic(&c, p.id)?;
        }
        out.sort_by_cached_key(|p| (crate::identity::fold(&p.name), p.id));
        Ok(out)
    }

    /// Playlist page header (with the mosaic).
    pub fn playlist_detail(&self, id: i64) -> R<Option<PlaylistInfo>> {
        let c = self.reader();
        let Some(mut p) = self.playlist_info(&c, id)? else { return Ok(None) };
        p.mosaic = mosaic(&c, id)?;
        Ok(Some(p))
    }

    /// Playback started from this playlist (Play, Shuffle, or a row in it): its "Last played" (CR-06).
    pub fn playlist_played(&self, id: i64) -> R<()> {
        self.write(|tx| {
            tx.execute("UPDATE playlists SET played_at = ?2 WHERE id = ?1", params![id, db::now_ms()])?;
            Ok(())
        })
    }

    /// Rows from position `start` (keyset on the position index).
    pub fn playlist_rows(&self, id: i64, start: u32, n: u32) -> R<Vec<PlaylistRow>> {
        let items: Vec<(u32, i64, i64)> = {
            let c = self.reader();
            let v = c
                .prepare_cached("SELECT pos, track_id, added_at FROM playlist_items WHERE playlist_id = ?1 AND pos >= ?2 ORDER BY pos LIMIT ?3")?
                .query_map(params![id, start, n], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<R<_>>()?;
            v
        };
        let ids: Vec<i64> = items.iter().map(|i| i.1).collect();
        let rows = self.rows_by_ids(&ids)?;
        // rows_by_ids drops ids it cannot find; match by id in order
        let mut it = rows.into_iter().peekable();
        let mut out = Vec::with_capacity(items.len());
        // CR-09: Added is when the track joined the playlist
        for (pos, tid, added) in items {
            if it.peek().is_some_and(|r| r.id == tid) {
                let mut row = it.next().unwrap();
                row.added_at = added;
                out.push(PlaylistRow { pos, row });
            }
        }
        Ok(out)
    }

    /// `playlist_rows` in the compact binary row format (the scroll path; positions are start + k).
    pub fn playlist_rows_bin(&self, id: i64, start: u32, n: u32) -> R<Vec<u8>> {
        let rows: Vec<Row> = self.playlist_rows(id, start, n)?.into_iter().map(|r| r.row).collect();
        Ok(crate::library::encode_rows(&rows))
    }

    pub fn playlist_track_ids(&self, id: i64) -> R<Vec<i64>> {
        let c = self.reader();
        let v = c.prepare_cached("SELECT track_id FROM playlist_items WHERE playlist_id = ?1 ORDER BY pos")?.query_map(params![id], |r| r.get(0))?.collect::<R<_>>()?;
        Ok(v)
    }

    pub fn playlist_create(&self, name: &str, ids: &[i64]) -> R<i64> {
        let now = db::now_ms();
        let id = self.write(|tx| {
            tx.execute("INSERT INTO playlists(name, created_at, updated_at) VALUES (?1, ?2, ?2)", params![name.trim(), now])?;
            let id = tx.last_insert_rowid();
            insert_items(tx, id, 0, ids, now)?;
            Ok(id)
        })?;
        Ok(id)
    }

    pub fn playlist_rename(&self, id: i64, name: &str, description: Option<&str>) -> R<()> {
        let desc = description.map(str::trim).filter(|d| !d.is_empty());
        self.write(|tx| {
            tx.execute("UPDATE playlists SET name = ?2, description = ?3, updated_at = ?4 WHERE id = ?1", params![id, name.trim(), desc, db::now_ms()])?;
            Ok(())
        })
    }

    /// Delete with Undo: hidden until `playlist_undelete`, removed for good at the next start.
    pub fn playlist_delete(&self, id: i64, deleted: bool) -> R<()> {
        self.write(|tx| {
            tx.execute("UPDATE playlists SET deleted_at = ?2 WHERE id = ?1", params![id, deleted.then(db::now_ms)])?;
            Ok(())
        })
    }

    /// Adds tracks at `at` (end when None). Returns the first position used.
    pub fn playlist_add(&self, id: i64, ids: &[i64], at: Option<u32>) -> R<u32> {
        let now = db::now_ms();
        self.write(|tx| {
            let count: u32 = tx.query_row("SELECT COUNT(*) FROM playlist_items WHERE playlist_id = ?1", params![id], |r| r.get(0))?;
            let at = at.unwrap_or(count).min(count);
            if at < count {
                tx.execute("UPDATE playlist_items SET pos = pos + ?3 WHERE playlist_id = ?1 AND pos >= ?2", params![id, at, ids.len() as i64])?;
            }
            insert_items(tx, id, at, ids, now)?;
            tx.execute("UPDATE playlists SET updated_at = ?2 WHERE id = ?1", params![id, now])?;
            Ok(at)
        })
    }

    /// Removes the rows at `positions`. Returns them for Undo.
    pub fn playlist_remove(&self, id: i64, positions: &[u32]) -> R<Vec<RemovedItem>> {
        let pos: Rc<Vec<Value>> = Rc::new(positions.iter().map(|p| Value::Integer(*p as i64)).collect());
        self.write(|tx| {
            let removed: Vec<RemovedItem> = tx
                .prepare_cached("SELECT pos, track_id, added_at FROM playlist_items WHERE playlist_id = ?1 AND pos IN rarray(?2) ORDER BY pos")?
                .query_map(params![id, pos.clone()], |r| Ok(RemovedItem { pos: r.get(0)?, track_id: r.get(1)?, added_at: r.get(2)? }))?
                .collect::<R<_>>()?;
            tx.execute("DELETE FROM playlist_items WHERE playlist_id = ?1 AND pos IN rarray(?2)", params![id, pos])?;
            renumber(tx, id)?;
            tx.execute("UPDATE playlists SET updated_at = ?2 WHERE id = ?1", params![id, db::now_ms()])?;
            Ok(removed)
        })
    }

    /// Undo for `playlist_remove`: puts the entries back at their old positions.
    pub fn playlist_restore(&self, id: i64, items: &[RemovedItem]) -> R<()> {
        self.write(|tx| {
            let mut order: Vec<(i64, i64)> = tx
                .prepare_cached("SELECT track_id, added_at FROM playlist_items WHERE playlist_id = ?1 ORDER BY pos")?
                .query_map(params![id], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<R<_>>()?;
            let mut items = items.to_vec();
            items.sort_by_key(|i| i.pos);
            for i in &items {
                let p = (i.pos as usize).min(order.len());
                order.insert(p, (i.track_id, i.added_at));
            }
            rewrite(tx, id, &order)
        })
    }

    /// Moves the rows at `from` (any positions) so they sit, in their order, before the row now at `to`
    /// (`to` = length: the end). Returns the moved rows' new first position.
    pub fn playlist_move(&self, id: i64, from: &[u32], to: u32) -> R<u32> {
        self.write(|tx| {
            let items: Vec<i64> = tx
                .prepare_cached("SELECT id FROM playlist_items WHERE playlist_id = ?1 ORDER BY pos")?
                .query_map(params![id], |r| r.get(0))?
                .collect::<R<_>>()?;
            let (order, first) = move_block(&items, from, to);
            let mut up = tx.prepare_cached("UPDATE playlist_items SET pos = ?2 WHERE id = ?1")?;
            for (p, (a, b)) in items.iter().zip(order.iter()).enumerate() {
                if a != b {
                    up.execute(params![b, p as i64])?;
                }
            }
            Ok(first)
        })
    }

    // ---------- pins ----------

    fn pin_ref(&self, kind: &str, id: i64) -> R<Option<String>> {
        Ok(match kind {
            "album" => self.album_index().and_then(|a| a.gkey_of(id).map(str::to_string)),
            "artist" => self.reader().query_row("SELECT fold FROM artists WHERE id = ?1", params![id], |r| r.get(0)).optional()?,
            "playlist" | "smart" => Some(id.to_string()),
            // CR-10: a genre by its folded name (0 = No genre tag), a decade by its first year (-1 = Unknown year)
            "genre" if id == 0 => Some("0".into()),
            "genre" => self.reader().query_row("SELECT fold FROM genres WHERE id = ?1", params![id], |r| r.get(0)).optional()?,
            "decade" => Some(id.to_string()),
            _ => None,
        })
    }

    /// Sidebar Pinned section, in the user's order. Pins whose item is gone are skipped (and kept).
    pub fn pins(&self) -> R<Vec<PinInfo>> {
        let c = self.reader();
        let pins: Vec<(String, String)> = c.prepare_cached("SELECT kind, ref FROM pins ORDER BY pos")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<R<_>>()?;
        let mut out = Vec::new();
        for (kind, rf) in pins {
            let hit: Option<(i64, String, Option<String>)> = match kind.as_str() {
                "album" => c
                    .query_row(
                        "SELECT al.id, COALESCE(al.title, al.folder), ar.name FROM albums al LEFT JOIN artists ar ON ar.id = al.artist_id WHERE al.gkey = ?1",
                        params![rf],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                    )
                    .optional()?,
                "artist" => c.query_row("SELECT id, name FROM artists WHERE fold = ?1", params![rf], |r| Ok((r.get(0)?, r.get(1)?, None))).optional()?,
                "playlist" => c
                    .query_row("SELECT id, name FROM playlists WHERE id = CAST(?1 AS INTEGER) AND deleted_at IS NULL", params![rf], |r| Ok((r.get(0)?, r.get(1)?, None)))
                    .optional()?,
                // 1.3 CR-27
                "smart" => c
                    .query_row("SELECT id, name FROM smart_playlists WHERE id = CAST(?1 AS INTEGER) AND deleted_at IS NULL", params![rf], |r| Ok((r.get(0)?, r.get(1)?, None)))
                    .optional()?,
                // names of No genre tag / decades are the UI's (translated): sent empty
                "genre" if rf == "0" => Some((0, String::new(), None)),
                "genre" => c.query_row("SELECT id, name FROM genres WHERE fold = ?1", params![rf], |r| Ok((r.get(0)?, r.get(1)?, None))).optional()?,
                "decade" => rf.parse::<i64>().ok().map(|d| (d, String::new(), None)),
                _ => None,
            };
            if let Some((id, mut name, sub)) = hit {
                if kind == "album" {
                    // a folder-titled album shows the folder name, not its path
                    if let Some(f) = std::path::Path::new(&name).file_name() {
                        name = f.to_string_lossy().to_string();
                    }
                }
                out.push(PinInfo { kind, id, name, sub });
            }
        }
        Ok(out)
    }

    pub fn pin_set(&self, kind: &str, id: i64, on: bool) -> R<()> {
        let Some(rf) = self.pin_ref(kind, id)? else { return Ok(()) };
        self.write(|tx| {
            if on {
                tx.execute("INSERT OR IGNORE INTO pins(kind, ref, pos) VALUES (?1, ?2, (SELECT COALESCE(MAX(pos), -1) + 1 FROM pins))", params![kind, rf])?;
            } else {
                tx.execute("DELETE FROM pins WHERE kind = ?1 AND ref = ?2", params![kind, rf])?;
            }
            Ok(())
        })
    }

    /// New order of the Pinned section: (kind, id) pairs, first to last.
    pub fn pins_reorder(&self, order: &[(String, i64)]) -> R<()> {
        let refs: Vec<(String, String)> = order.iter().filter_map(|(k, id)| self.pin_ref(k, *id).ok().flatten().map(|r| (k.clone(), r))).collect();
        self.write(|tx| {
            let mut up = tx.prepare_cached("UPDATE pins SET pos = ?3 WHERE kind = ?1 AND ref = ?2")?;
            for (i, (k, r)) in refs.iter().enumerate() {
                up.execute(params![k, r, i as i64])?;
            }
            Ok(())
        })
    }
}

fn insert_items(tx: &Connection, playlist: i64, at: u32, ids: &[i64], now: i64) -> R<()> {
    let mut ins = tx.prepare_cached("INSERT INTO playlist_items(playlist_id, pos, track_id, added_at) VALUES (?1, ?2, ?3, ?4)")?;
    for (i, t) in ids.iter().enumerate() {
        ins.execute(params![playlist, at as i64 + i as i64, t, now])?;
    }
    Ok(())
}

fn rewrite(tx: &Connection, playlist: i64, order: &[(i64, i64)]) -> R<()> {
    tx.execute("DELETE FROM playlist_items WHERE playlist_id = ?1", params![playlist])?;
    let mut ins = tx.prepare_cached("INSERT INTO playlist_items(playlist_id, pos, track_id, added_at) VALUES (?1, ?2, ?3, ?4)")?;
    for (i, (t, at)) in order.iter().enumerate() {
        ins.execute(params![playlist, i as i64, t, at])?;
    }
    Ok(())
}

/// `items` in position order; returns the new order and the moved block's first position.
fn move_block(items: &[i64], from: &[u32], to: u32) -> (Vec<i64>, u32) {
    let moving: HashSet<u32> = from.iter().copied().filter(|p| (*p as usize) < items.len()).collect();
    let block: Vec<i64> = (0..items.len() as u32).filter(|p| moving.contains(p)).map(|p| items[p as usize]).collect();
    let mut rest: Vec<i64> = Vec::with_capacity(items.len());
    let mut insert_at = 0usize;
    for (p, it) in items.iter().enumerate() {
        if (p as u32) < to && !moving.contains(&(p as u32)) {
            insert_at += 1;
        }
        if !moving.contains(&(p as u32)) {
            rest.push(*it);
        }
    }
    let first = insert_at as u32;
    rest.splice(insert_at..insert_at, block);
    (rest, first)
}

/// The first 4 different albums in playlist order (looks at the first 400 items).
fn mosaic(c: &Connection, id: i64) -> R<Vec<i64>> {
    let mut st = c.prepare_cached(
        "SELECT t.album_id FROM playlist_items i JOIN tracks t ON t.id = i.track_id
         WHERE i.playlist_id = ?1 AND t.album_id IS NOT NULL ORDER BY i.pos LIMIT 400",
    )?;
    let mut out = Vec::new();
    for a in st.query_map(params![id], |r| r.get::<_, i64>(0))? {
        let a = a?;
        if !out.contains(&a) {
            out.push(a);
            if out.len() == 4 {
                break;
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::move_block;
    use crate::library::Library;
    use rusqlite::params;

    /// H11: a rating or a favorite while a scan writes waits for its turn; it used to fail with "database is locked".
    #[test]
    fn a_change_during_a_scan_waits() {
        let dir = std::env::temp_dir().join(format!("xcmp-scanbusy-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("library.db");
        let lib = Library::open(&db).unwrap();
        let mut scan = crate::db::open(&db).unwrap();
        scan.execute("INSERT INTO sources(id, path, status) VALUES (1, 'X:', 'ok')", []).unwrap();
        for id in 1..=20 {
            scan.execute("INSERT INTO tracks(id, source_id, path, mtime, size, title, added_at) VALUES (?1, 1, ?1, 0, 1, 't', 0)", params![id]).unwrap();
        }
        let done = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let stop = done.clone();
        let (go, started) = std::sync::mpsc::channel();
        let writer = std::thread::spawn(move || {
            while !stop.load(std::sync::atomic::Ordering::Relaxed) {
                let tx = scan.transaction().unwrap();
                tx.execute("UPDATE tracks SET size = size + 1", []).unwrap();
                let _ = go.send(());
                std::thread::sleep(std::time::Duration::from_millis(40));
                tx.commit().unwrap();
                std::thread::sleep(std::time::Duration::from_millis(5));
            }
        });
        started.recv().unwrap();
        let results: Vec<_> = (1..=20).map(|id| (lib.rating_set(&[id], 4).err(), lib.fav_set(super::FavKind::Track, &[id], true).err())).collect();
        done.store(true, std::sync::atomic::Ordering::Relaxed);
        writer.join().unwrap();
        assert!(results.iter().all(|r| r.0.is_none() && r.1.is_none()), "{results:?}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn moves() {
        let v = [10, 11, 12, 13, 14];
        // Alt ↓ on row 1: before the row now at 3
        assert_eq!(move_block(&v, &[1], 3), (vec![10, 12, 11, 13, 14], 2));
        // Alt ↑ on row 3: before row 2
        assert_eq!(move_block(&v, &[3], 2), (vec![10, 11, 13, 12, 14], 2));
        // a selection to the top, keeping its order
        assert_eq!(move_block(&v, &[4, 2], 0), (vec![12, 14, 10, 11, 13], 0));
        // to the end
        assert_eq!(move_block(&v, &[0], 5), (vec![11, 12, 13, 14, 10], 4));
        // out of range ignored
        assert_eq!(move_block(&v, &[9], 0), (v.to_vec(), 0));
    }
}
