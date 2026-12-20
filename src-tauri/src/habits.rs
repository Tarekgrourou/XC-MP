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

pub const DAY: i64 = 86_400_000;

/// Counted plays per track in [?1, ?2), read in (track_id, played_at) index order: no sort, no temp b-tree.
pub const PC: &str = "WITH pc AS MATERIALIZED (SELECT track_id, COUNT(*) AS n FROM play_events INDEXED BY play_events_track
    WHERE played_at >= ?1 AND played_at < ?2 GROUP BY track_id)";

/// Loved tracks whose last counted play is older than ?1 (or never), oldest first.
const FORGOTTEN: &str = "SELECT f.track_id, (SELECT MAX(played_at) FROM play_events p WHERE p.track_id = f.track_id) AS last
    FROM favorites f JOIN tracks t ON t.id = f.track_id WHERE t.missing = 0 AND COALESCE(last, 0) < ?1
    ORDER BY COALESCE(last, 0), f.track_id";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Period {
    Days7,
    Days30,
    Months12,
    /// since 1 January, local time (1.3 Most played)
    Year,
    All,
}

/// Top artists by counted plays in `PC` (?3 rows). Plays of tracks removed from the library still count for an artist
/// that is still in it.
pub const TOP_ARTISTS: &str = "SELECT id, SUM(n) AS n FROM (
       SELECT ta.artist_id AS id, pc.n FROM pc JOIN track_artists ta ON ta.track_id = pc.track_id AND ta.pos = 0
       UNION ALL SELECT ar.id, pc.n FROM pc JOIN removed_tracks r ON r.id = pc.track_id JOIN artists ar ON ar.fold = r.artist_fold)
     GROUP BY id ORDER BY n DESC, id LIMIT ?3";
/// Top albums, the same way.
pub const TOP_ALBUMS: &str = "SELECT id, SUM(n) AS n FROM (
       SELECT t.album_id AS id, pc.n FROM pc JOIN tracks t ON t.id = pc.track_id WHERE t.album_id IS NOT NULL
       UNION ALL SELECT al.id, pc.n FROM pc JOIN removed_tracks r ON r.id = pc.track_id JOIN albums al ON al.gkey = r.album_gkey)
     GROUP BY id ORDER BY n DESC, id LIMIT ?3";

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
    /// 1.3 (N12): albums in the library with at least one track of this genre
    pub albums: u32,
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
            Period::Year => Some(now - crate::lists::year_start(now, tz_min)),
            Period::All => None,
        };
        let from = match span {
            Some(s) => Some(now - s),
            None => first,
        };
        let start = from.unwrap_or(now);
        // Plays are counted per track first (`PC`, one pass over the (track_id, played_at) index), then joined:
        // joining every play to its track was ~0.7 s at 100k plays.
        let totals = |a: i64, b: i64| -> rusqlite::Result<Totals> {
            c.query_row(
                &format!("{PC} SELECT COALESCE(SUM(COALESCE(t.duration_ms, r.duration_ms, 0) * pc.n), 0), COALESCE(SUM(pc.n), 0), COUNT(*)
                     FROM pc LEFT JOIN tracks t ON t.id = pc.track_id LEFT JOIN removed_tracks r ON r.id = pc.track_id"),
                params![a, b],
                |r| Ok(Totals { listen_ms: r.get(0)?, plays: r.get::<_, i64>(1)? as u32, tracks: r.get::<_, i64>(2)? as u32 }),
            )
        };
        let end = now + 1;
        let cur = totals(start, end)?;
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
            &format!("{PC} SELECT COALESCE(SUM(pc.n), 0) FROM pc JOIN favorites f ON f.track_id = pc.track_id"),
            params![start, end],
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
            c.prepare(&format!("{PC} {sql}"))?.query_map(params![start, end, top_n as i64], |r| Ok((r.get(0)?, r.get::<_, i64>(1)? as u32)))?.collect()
        };
        // Plays of tracks removed from the library still count for an artist, album or genre that is still in it.
        let artists = top(TOP_ARTISTS)?;
        let albums = top(TOP_ALBUMS)?;
        let genres: Vec<(i64, String, u32)> = c
            .prepare(&format!(
                "{PC} SELECT g.id, g.name, SUM(x.n) AS n FROM (
                   SELECT tg.genre_id AS id, pc.n FROM pc JOIN track_genres tg ON tg.track_id = pc.track_id
                   UNION ALL SELECT g2.id, pc.n FROM pc JOIN removed_tracks r ON r.id = pc.track_id JOIN json_each(r.genres) j JOIN genres g2 ON g2.name = j.value) x
                 JOIN genres g ON g.id = x.id GROUP BY g.id ORDER BY n DESC, g.id LIMIT ?3"
            ))?
            .query_map(params![start, end, top_n as i64], |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, i64>(2)? as u32)))?
            .collect::<rusqlite::Result<_>>()?;
        // N12: album count per shown genre (the track_genres(genre_id, track_id) index, then tracks by id)
        let mut st = c.prepare_cached("SELECT COUNT(DISTINCT t.album_id) FROM track_genres tg JOIN tracks t ON t.id = tg.track_id WHERE tg.genre_id = ?1 AND t.album_id IS NOT NULL")?;
        let genre_albums: Vec<u32> = genres.iter().map(|g| st.query_row([g.0], |r| r.get::<_, i64>(0)).map(|n| n as u32)).collect::<rusqlite::Result<_>>()?;
        drop(st);
        let cutoff = now - 90 * DAY;
        let forgotten_ids: Vec<(i64, Option<i64>)> =
            c.prepare_cached(FORGOTTEN)?.query_map(params![cutoff], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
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
        let top_genres = genres.into_iter().zip(genre_albums).map(|((id, name, plays_in), albums)| TopGenre { id, name, plays_in, albums }).collect();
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
        let v = c.prepare_cached(FORGOTTEN)?.query_map(params![cutoff], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// N12 timing on a library copy (never the live one): `XCMP_BENCH_DB=<copy> cargo test --release --lib
    /// genre_albums_timing -- --ignored --nocapture`. Worst case: the five genres with the most tracks.
    #[test]
    #[ignore]
    fn genre_albums_timing() {
        let Ok(db) = std::env::var("XCMP_BENCH_DB") else { return };
        let c = crate::db::open_reader(std::path::Path::new(&db)).unwrap();
        let ids: Vec<(i64, i64)> = c
            .prepare("SELECT genre_id, COUNT(*) n FROM track_genres GROUP BY genre_id ORDER BY n DESC LIMIT 5")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        let t = std::time::Instant::now();
        let mut st = c.prepare_cached("SELECT COUNT(DISTINCT t.album_id) FROM track_genres tg JOIN tracks t ON t.id = tg.track_id WHERE tg.genre_id = ?1 AND t.album_id IS NOT NULL").unwrap();
        let n: Vec<i64> = ids.iter().map(|g| st.query_row([g.0], |r| r.get(0)).unwrap()).collect();
        println!("top 5 genres by tracks {:?}: albums {:?}, {:.2} ms", ids.iter().map(|g| g.1).collect::<Vec<_>>(), n, t.elapsed().as_secs_f64() * 1e3);
    }

    #[test]
    fn weekday_from_local_ms() {
        assert_eq!(weekday(0), 3); // 1970-01-01, a Thursday
        assert_eq!(weekday(4 * DAY), 0); // Monday
        assert_eq!(weekday(-DAY), 2); // Wednesday
    }
}
