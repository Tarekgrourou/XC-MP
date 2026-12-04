//! Home (Stage 5C): every section from play history and dates the library already has; nothing invented.
//! A section with nothing to show comes back empty and the UI skips it. An album appears in one section only
//! (first one wins, in Home order).

use crate::albums::AlbumRow;
use crate::db::now_ms;
use crate::library::{Library, Row};
use rusqlite::params;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::time::Instant;

const DAY: i64 = 86_400_000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unfinished {
    #[serde(flatten)]
    pub album: AlbumRow,
    /// 1-based position of the next track to play (album order)
    pub at: u32,
    pub next_title: String,
    pub last_played: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Counted {
    #[serde(flatten)]
    pub album: AlbumRow,
    pub plays: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dated {
    #[serde(flatten)]
    pub album: AlbumRow,
    pub when: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistPlays {
    pub id: i64,
    pub name: String,
    pub plays: u32,
    pub albums: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeData {
    pub ms: f64,
    pub now: i64,
    pub tracks: usize,
    pub albums: usize,
    pub artists: usize,
    pub plays30: u32,
    /// most recent unfinished album (played in the last 6 days)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cont: Option<Unfinished>,
    /// up to 3 more unfinished albums this week
    pub unfinished: Vec<Unfinished>,
    /// most-played albums in the last 30 days (up to 8)
    pub rotation: Vec<Counted>,
    /// favorite tracks, newest first (up to 5); the section is skipped while there are none
    pub favorites: Vec<Row>,
    pub favorites_total: u32,
    /// most-played album artists in the last 30 days (up to 5)
    pub artists_back: Vec<ArtistPlays>,
    /// albums added in the last 30 days, newest first (up to 8), and how many there are
    pub added: Vec<Dated>,
    pub added_total: u32,
    /// albums last played 180 days ago or more, longest ago first (up to 5)
    pub rediscover: Vec<Dated>,
}

impl Library {
    pub fn home(&self) -> rusqlite::Result<HomeData> {
        let t0 = Instant::now();
        let now = now_ms();
        let ai = self.album_index();
        let favs = self.favs.read().unwrap().clone();
        let row = |id: i64| ai.as_ref().and_then(|a| a.get(id, &favs));
        let mut used: HashSet<i64> = HashSet::new();
        // the reader lock is held only for the queries; rows_by_ids below takes it again
        let (cont, unfinished, plays30, rotation, fav_ids, favorites_total, artists_back, added, added_total, rediscover) = {
        let c = self.reader();

        // ---- unfinished this week: albums with plays in the last 6 days whose furthest track is not the last ----
        let mut q = c.prepare_cached(
            "SELECT t.album_id, MAX(p.played_at) FROM play_events p JOIN tracks t ON t.id = p.track_id
             WHERE p.played_at >= ?1 AND t.album_id IS NOT NULL GROUP BY t.album_id ORDER BY MAX(p.played_at) DESC LIMIT 40",
        )?;
        let recent: Vec<(i64, i64)> = q.query_map(params![now - 6 * DAY], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        let mut unfinished_all = Vec::new();
        for (album, last) in recent {
            // album order, and the last track played in this album during the window
            let order: Vec<(i64, Option<String>, String)> = c
                .prepare_cached("SELECT id, title, path FROM tracks WHERE album_id = ?1 ORDER BY COALESCE(disc, 1), track_no, path, id")?
                .query_map(params![album], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<rusqlite::Result<_>>()?;
            let last_track: Option<i64> = c
                .prepare_cached("SELECT p.track_id FROM play_events p JOIN tracks t ON t.id = p.track_id WHERE t.album_id = ?1 ORDER BY p.played_at DESC LIMIT 1")?
                .query_row(params![album], |r| r.get(0))
                .ok();
            let Some(pos) = last_track.and_then(|id| order.iter().position(|o| o.0 == id)) else { continue };
            if pos + 1 >= order.len() || order.len() < 2 {
                continue; // finished, or a single
            }
            let Some(a) = row(album) else { continue };
            if a.offline {
                continue;
            }
            let (_, title, path) = &order[pos + 1];
            let next_title = title.clone().unwrap_or_else(|| std::path::Path::new(path).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default());
            unfinished_all.push(Unfinished { album: a, at: (pos + 2) as u32, next_title, last_played: last });
        }
        let mut it = unfinished_all.into_iter();
        let cont = it.next();
        if let Some(u) = &cont {
            used.insert(u.album.id);
        }
        let unfinished: Vec<Unfinished> = it.take(3).collect();
        used.extend(unfinished.iter().map(|u| u.album.id));

        // ---- plays in the last 30 days ----
        let plays30: u32 = c.query_row("SELECT COUNT(*) FROM play_events WHERE played_at >= ?1", params![now - 30 * DAY], |r| r.get(0))?;
        let mut q = c.prepare_cached(
            "SELECT t.album_id, COUNT(*) FROM play_events p JOIN tracks t ON t.id = p.track_id
             WHERE p.played_at >= ?1 AND t.album_id IS NOT NULL GROUP BY t.album_id ORDER BY COUNT(*) DESC, MAX(p.played_at) DESC LIMIT 40",
        )?;
        let by_album: Vec<(i64, u32)> = q.query_map(params![now - 30 * DAY], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        let mut rotation = Vec::new();
        for (album, plays) in by_album {
            if rotation.len() >= 8 || used.contains(&album) {
                continue;
            }
            if let Some(a) = row(album).filter(|a| !a.offline) {
                used.insert(album);
                rotation.push(Counted { album: a, plays });
            }
        }

        // ---- favorites (tracks), newest first ----
        let fav_ids: Vec<i64> = c
            .prepare_cached("SELECT track_id FROM favorites ORDER BY added_at DESC LIMIT 5")?
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        let favorites_total: u32 = c.query_row("SELECT COUNT(*) FROM favorites", [], |r| r.get(0))?;

        // ---- album artists you came back to (last 30 days) ----
        let mut q = c.prepare_cached(
            "SELECT al.album_artist_id, ar.name, COUNT(*) FROM play_events p JOIN tracks t ON t.id = p.track_id
             JOIN albums al ON al.id = t.album_id JOIN artists ar ON ar.id = al.album_artist_id
             WHERE p.played_at >= ?1 GROUP BY al.album_artist_id ORDER BY COUNT(*) DESC LIMIT 5",
        )?;
        let artists_raw: Vec<(i64, String, u32)> = q.query_map(params![now - 30 * DAY], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<rusqlite::Result<_>>()?;
        let mut album_counts: HashMap<i64, u32> = HashMap::new();
        for (id, _, _) in &artists_raw {
            let n: u32 = c.query_row("SELECT COUNT(*) FROM albums WHERE album_artist_id = ?1", params![id], |r| r.get(0))?;
            album_counts.insert(*id, n);
        }
        let artists_back = artists_raw.into_iter().map(|(id, name, plays)| ArtistPlays { id, name, plays, albums: album_counts[&id] }).collect();

        // ---- added in the last 30 days (album added = its first track's added date) ----
        let mut q = c.prepare_cached(
            "SELECT album_id, MIN(added_at) AS a FROM tracks WHERE album_id IS NOT NULL GROUP BY album_id HAVING a >= ?1 ORDER BY a DESC, album_id DESC",
        )?;
        let added_all: Vec<(i64, i64)> = q.query_map(params![now - 30 * DAY], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        let added_total = added_all.len() as u32;
        let mut added = Vec::new();
        for (album, when) in added_all {
            if added.len() >= 8 {
                break;
            }
            if used.contains(&album) {
                continue;
            }
            if let Some(a) = row(album).filter(|a| !a.offline) {
                used.insert(album);
                added.push(Dated { album: a, when });
            }
        }

        // ---- rediscover: last played 180+ days ago ----
        let mut q = c.prepare_cached(
            "SELECT t.album_id, MAX(p.played_at) AS l FROM play_events p JOIN tracks t ON t.id = p.track_id
             WHERE t.album_id IS NOT NULL GROUP BY t.album_id HAVING l < ?1 ORDER BY l ASC LIMIT 40",
        )?;
        let old: Vec<(i64, i64)> = q.query_map(params![now - 180 * DAY], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        let mut rediscover = Vec::new();
        for (album, when) in old {
            if rediscover.len() >= 5 || used.contains(&album) {
                continue;
            }
            if let Some(a) = row(album).filter(|a| !a.offline) {
                used.insert(album);
                rediscover.push(Dated { album: a, when });
            }
        }
        (cont, unfinished, plays30, rotation, fav_ids, favorites_total, artists_back, added, added_total, rediscover)
        };

        let favorites = self.rows_by_ids(&fav_ids)?;
        Ok(HomeData {
            ms: t0.elapsed().as_secs_f64() * 1000.0,
            now,
            tracks: self.total(),
            albums: ai.as_ref().map_or(0, |a| a.len()),
            artists: self.artist_index().map_or(0, |a| a.len()),
            plays30,
            cont,
            unfinished,
            rotation,
            favorites,
            favorites_total,
            artists_back,
            added,
            added_total,
            rediscover,
        })
    }
}
