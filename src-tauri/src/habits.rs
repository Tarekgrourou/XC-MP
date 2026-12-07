// Favorites › Habits (1.1 CR-17, G6 05–06): all listening, not only favorites, from `play_events` (a play counts
// after 50 % or 4 min, the Home rule). Totals for the period and the one before it, a 7 × 24 "When you listen"
// grid in the PC's time zone, top artists / albums / genres, and loved tracks not played in 90 days. Totals only:
// the play-by-play list is History (1.2). Listening time = the length of each counted play's track.
use crate::albums::AlbumRow;
use crate::artists::ArtistRow;
use crate::db::now_ms;
use crate::library::{Library, Row};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

const DAY: i64 = 86_400_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Period {
    Days7,
    Days30,
    Months12,
    All,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Totals {
    pub listen_ms: i64,
    pub plays: u32,
    pub tracks: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TopArtist {
    #[serde(flatten)]
    pub artist: ArtistRow,
    pub plays_in: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TopAlbum {
    #[serde(flatten)]
    pub album: AlbumRow,
    pub plays_in: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TopGenre {
    pub id: i64,
    pub name: String,
    pub plays_in: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Forgotten {
    #[serde(flatten)]
    pub row: Row,
    /// last counted play; absent = never played
    pub last: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Habits {
    pub ms: f64,
    /// period start / end (ms); All time starts at the first play (absent when nothing was played)
    pub from: Option<i64>,
    pub to: i64,
    pub days: u32,
    pub now: Totals,
    /// the same length of time just before (absent for All time)
    pub prev: Option<Totals>,
    /// tracks played for the first time in the period
    pub new_tracks: u32,
    /// plays of tracks that are loved now
    pub loved_plays: u32,
    /// [weekday Mon = 0][hour] counted plays, local time
    pub grid: Vec<[u32; 24]>,
    pub top_artists: Vec<TopArtist>,
    pub top_albums: Vec<TopAlbum>,
    pub top_genres: Vec<TopGenre>,
    /// loved, not played in 90 days (or never), oldest first
    pub forgotten: Vec<Forgotten>,
    pub forgotten_total: u32,
}

/// Monday = 0 for a local day number (1970-01-01 was a Thursday).
fn weekday(local_ms: i64) -> usize {
    ((local_ms.div_euclid(DAY) + 3).rem_euclid(7)) as usize
}

impl Library {
    pub fn habits(&self, period: Period, tz_min: i32, top_n: usize, forgotten_n: usize) -> rusqlite::Result<Habits> {
        let t0 = std::time::Instant::now();
        let now = now_ms();
        let tz = tz_min as i64 * 60_000;
        let c = self.reader();
        let first: Option<i64> = c.query_row("SELECT MIN(played_at) FROM play_events", [], |r| r.get(0))?;
        let span = match period {
            Period::Days7 => Some(7 * DAY),
            Period::Days30 => Some(30 * DAY),
            Period::Months12 => Some(365 * DAY),
            Period::All => None,
        };
        let from = match span {
            Some(s) => Some(now - s),
            None => first,
        };
        let start = from.unwrap_or(now);
        let totals = |a: i64, b: i64| -> rusqlite::Result<Totals> {
            c.query_row(
                "SELECT COALESCE(SUM(t.duration_ms), 0), COUNT(*), COUNT(DISTINCT p.track_id)
                 FROM play_events p JOIN tracks t ON t.id = p.track_id WHERE p.played_at >= ?1 AND p.played_at < ?2",
                params![a, b],
                |r| Ok(Totals { listen_ms: r.get(0)?, plays: r.get::<_, i64>(1)? as u32, tracks: r.get::<_, i64>(2)? as u32 }),
            )
        };
        let cur = totals(start, now + 1)?;
        let prev = match span {
            Some(s) => Some(totals(start - s, start)?),
            None => None,
        };
        let new_tracks: u32 = c.query_row(
            "SELECT COUNT(*) FROM (SELECT track_id, MIN(played_at) AS f FROM play_events GROUP BY track_id) WHERE f >= ?1",
            params![start],
            |r| r.get::<_, i64>(0).map(|n| n as u32),
        )?;
        let loved_plays: u32 = c.query_row(
            "SELECT COUNT(*) FROM play_events p JOIN favorites f ON f.track_id = p.track_id WHERE p.played_at >= ?1",
            params![start],
            |r| r.get::<_, i64>(0).map(|n| n as u32),
        )?;
        let mut grid = vec![[0u32; 24]; 7];
        {
            let mut st = c.prepare_cached("SELECT played_at FROM play_events WHERE played_at >= ?1")?;
            let mut rows = st.query(params![start])?;
            while let Some(r) = rows.next()? {
                let local = r.get::<_, i64>(0)? - tz;
                grid[weekday(local)][(local.rem_euclid(DAY) / 3_600_000) as usize] += 1;
            }
        }
        let top = |sql: &str| -> rusqlite::Result<Vec<(i64, u32)>> {
            c.prepare(sql)?.query_map(params![start, top_n as i64], |r| Ok((r.get(0)?, r.get::<_, i64>(1)? as u32)))?.collect()
        };
        let artists = top(
            "SELECT ta.artist_id, COUNT(*) AS n FROM play_events p JOIN track_artists ta ON ta.track_id = p.track_id AND ta.pos = 0
             WHERE p.played_at >= ?1 GROUP BY ta.artist_id ORDER BY n DESC, ta.artist_id LIMIT ?2",
        )?;
        let albums = top(
            "SELECT t.album_id, COUNT(*) AS n FROM play_events p JOIN tracks t ON t.id = p.track_id
             WHERE p.played_at >= ?1 AND t.album_id IS NOT NULL GROUP BY t.album_id ORDER BY n DESC, t.album_id LIMIT ?2",
        )?;
        let genres: Vec<(i64, String, u32)> = c
            .prepare(
                "SELECT g.id, g.name, COUNT(*) AS n FROM play_events p JOIN track_genres tg ON tg.track_id = p.track_id JOIN genres g ON g.id = tg.genre_id
                 WHERE p.played_at >= ?1 GROUP BY g.id ORDER BY n DESC, g.id LIMIT ?2",
            )?
            .query_map(params![start, top_n as i64], |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, i64>(2)? as u32)))?
            .collect::<rusqlite::Result<_>>()?;
        let cutoff = now - 90 * DAY;
        let forgotten_ids: Vec<(i64, Option<i64>)> = c
            .prepare_cached(
                "SELECT f.track_id, (SELECT MAX(played_at) FROM play_events p WHERE p.track_id = f.track_id) AS last
                 FROM favorites f JOIN tracks t ON t.id = f.track_id WHERE t.missing = 0
                 AND COALESCE((SELECT MAX(played_at) FROM play_events p WHERE p.track_id = f.track_id), 0) < ?1
                 ORDER BY COALESCE(last, 0), f.track_id",
            )?
            .query_map(params![cutoff], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        drop(c);

        let artist_ids: Vec<i64> = artists.iter().map(|a| a.0).collect();
        let mut by_id: HashMap<i64, ArtistRow> = self.artist_rows(&artist_ids)?.into_iter().map(|a| (a.id, a)).collect();
        let top_artists = artists.iter().filter_map(|(id, n)| by_id.remove(id).map(|artist| TopArtist { artist, plays_in: *n })).collect();
        let ai = self.album_index();
        let favs = self.favs.read().unwrap().clone();
        let top_albums = albums
            .iter()
            .filter_map(|(id, n)| ai.as_ref().and_then(|a| a.get(*id, &favs)).map(|album| TopAlbum { album, plays_in: *n }))
            .collect();
        let top_genres = genres.into_iter().map(|(id, name, plays_in)| TopGenre { id, name, plays_in }).collect();
        let shown: Vec<i64> = forgotten_ids.iter().take(forgotten_n).map(|f| f.0).collect();
        let rows = self.rows_by_ids(&shown)?;
        let forgotten = forgotten_ids
            .iter()
            .take(forgotten_n)
            .filter_map(|(id, last)| rows.iter().find(|r| r.id == *id).cloned().map(|row| Forgotten { row, last: *last }))
            .collect();
        let days = (((now - start).max(0) + DAY - 1) / DAY).max(1) as u32;
        Ok(Habits {
            ms: t0.elapsed().as_secs_f64() * 1000.0,
            from,
            to: now,
            days,
            now: cur,
            prev,
            new_tracks,
            loved_plays,
            grid,
            top_artists,
            top_albums,
            top_genres,
            forgotten,
            forgotten_total: forgotten_ids.len() as u32,
        })
    }

    /// "Loved, not played in 90 days": every track id, for Play all / Add to queue.
    pub fn habits_forgotten_ids(&self) -> rusqlite::Result<Vec<i64>> {
        let c = self.reader();
        let cutoff = now_ms() - 90 * DAY;
        let v = c
            .prepare_cached(
                "SELECT f.track_id FROM favorites f JOIN tracks t ON t.id = f.track_id WHERE t.missing = 0
                 AND COALESCE((SELECT MAX(played_at) FROM play_events p WHERE p.track_id = f.track_id), 0) < ?1
                 ORDER BY COALESCE((SELECT MAX(played_at) FROM play_events p WHERE p.track_id = f.track_id), 0), f.track_id",
            )?
            .query_map(params![cutoff], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn weekday_from_local_ms() {
        assert_eq!(weekday(0), 3); // 1970-01-01, a Thursday
        assert_eq!(weekday(4 * DAY), 0); // Monday
        assert_eq!(weekday(-DAY), 2); // Wednesday
    }
}
