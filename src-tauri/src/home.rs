//! Home (1.1 CR-07, G2 01–05, G3 01–02): four sections, each answering one question, from play history and
//! dates the library already has; nothing invented. A section with nothing to show comes back empty and the UI
//! skips it. An album appears in one section only (first one wins, in Home order).
//! - Resume + Also unfinished: albums with a counted play in the last 30 days where not every track was played
//!   within those same 30 days (max 1 + 3; the UI labels them "approx.").
//! - New in library: albums added in the last 30 days; under 5 → the newest 20. When every track was added in
//!   one scan (first scan), the file date stands in and the UI says so.
//! - Rediscover: under 6 months of history → never played; after → last played 6+ months ago. Shuffled daily
//!   (seed = local date + a random library id); Refresh re-seeds for the day.
//! - Heavy rotation: tracks by plays in the last 30 days, shown from 20 plays.
//! - First run (no plays): the UI shows the library card; `newest_album` feeds "Play newest album".

use crate::albums::AlbumRow;
use crate::db::now_ms;
use crate::library::{Library, Row};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::collections::HashSet;
use std::time::Instant;

const DAY: i64 = 86_400_000;
const WINDOW: i64 = 30 * DAY;
const HALF_YEAR: i64 = 182 * DAY;
const ROTATION_MIN: u32 = 20;
const RECENT_N: usize = 8;
const LIBRARY_ID: &str = "library_id";
const REDISCOVER_SEED: &str = "home_rediscover_seed";

/// Where an unfinished album goes on (Home and the album page, 1.4 N17).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResumeAt {
    /// 1-based position of the next track to play (album order, files that are there)
    pub at: u32,
    pub track_id: i64,
    pub next_title: String,
    #[serde(skip)]
    heard: u32,
    #[serde(skip)]
    left_sec: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unfinished {
    #[serde(flatten)]
    pub album: AlbumRow,
    /// 1-based position of the next track to play (album order)
    pub at: u32,
    pub track_id: i64,
    pub next_title: String,
    pub last_played: i64,
    /// distinct tracks played in the last 30 days
    pub heard: u32,
    /// length of the tracks not played in the last 30 days
    pub left_sec: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dated {
    #[serde(flatten)]
    pub album: AlbumRow,
    /// added (or file date, see `added_file_date`), or last played for Rediscover (absent: never played)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub when: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Rotation {
    #[serde(flatten)]
    pub row: Row,
    pub plays30: u32,
}

/// 1.3 N8 Home › Recently played: a track and its latest counted play
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Recent {
    #[serde(flatten)]
    pub row: Row,
    pub at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeData {
    pub ms: f64,
    pub now: i64,
    pub tracks: usize,
    pub albums: usize,
    pub artists: usize,
    /// counted plays ever (0 → first run) and in the last 30 days
    pub plays_total: u32,
    pub plays30: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resume: Option<Unfinished>,
    pub unfinished: Vec<Unfinished>,
    pub added: Vec<Dated>,
    /// albums added in the last 30 days (0 with `added_newest`)
    pub added_total: u32,
    /// fewer than 5 albums in 30 days: `added` is the newest 20 instead
    pub added_newest: bool,
    /// one scan date for the whole library: dates are file dates
    pub added_file_date: bool,
    /// when the library was scanned (the first scan, with `added_file_date`)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scanned_at: Option<i64>,
    pub rediscover: Vec<Dated>,
    /// less than 6 months of history: Rediscover shows never-played albums
    pub rediscover_never: bool,
    /// tracks by plays in the last 30 days; empty under 20 plays
    pub rotation: Vec<Rotation>,
    /// 1.3 N8: the last 8 different tracks played, newest first (tracks no longer in the library skipped)
    pub recent: Vec<Recent>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub newest_album: Option<i64>,
}

/// splitmix64: a small deterministic shuffle source (the daily Rediscover order).
struct Mix(u64);
impl Mix {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
}

fn session_get(c: &Connection, key: &str) -> rusqlite::Result<Option<String>> {
    c.query_row("SELECT value FROM session WHERE key = ?1", [key], |r| r.get(0)).optional()
}

/// Local day number from the frontend's time-zone offset (`Date.getTimezoneOffset()`, minutes west of UTC).
pub fn local_day(now: i64, tz_min: i32) -> i64 {
    (now - tz_min as i64 * 60_000).div_euclid(DAY)
}

impl Library {
    /// The library's random id (session table), created on first use.
    fn library_id(&self) -> rusqlite::Result<u64> {
        if let Some(v) = session_get(&self.reader(), LIBRARY_ID)?.and_then(|v| v.parse().ok()) {
            return Ok(v);
        }
        let id = {
            use std::hash::{BuildHasher, Hasher};
            let mut h = std::collections::hash_map::RandomState::new().build_hasher();
            h.write_i64(now_ms());
            h.finish() >> 1 // fits i64 text round trips
        };
        self.write(|tx| {
            tx.execute("INSERT OR IGNORE INTO session(key, value) VALUES (?1, ?2)", params![LIBRARY_ID, id.to_string()])?;
            tx.query_row("SELECT value FROM session WHERE key = ?1", [LIBRARY_ID], |r| r.get::<_, String>(0))
        })
        .map(|v| v.parse().unwrap_or(id))
    }

    /// Today's Rediscover round: 0 until Refresh is pressed today.
    fn rediscover_round(c: &Connection, day: i64) -> rusqlite::Result<u64> {
        Ok(session_get(c, REDISCOVER_SEED)?
            .and_then(|v| v.split_once(':').and_then(|(d, n)| (d.parse::<i64>().ok() == Some(day)).then(|| n.parse().ok()).flatten()))
            .unwrap_or(0))
    }

    /// Home › Rediscover › Refresh: a new order for the rest of the day.
    pub fn home_rediscover_refresh(&self, tz_min: i32) -> rusqlite::Result<()> {
        let day = local_day(now_ms(), tz_min);
        let round = Self::rediscover_round(&self.reader(), day)? + 1;
        self.write(|tx| {
            tx.execute("INSERT OR REPLACE INTO session(key, value) VALUES (?1, ?2)", params![REDISCOVER_SEED, format!("{day}:{round}")])?;
            Ok(())
        })
    }

    /// The album page's half of Home's Resume: None when the album is finished, a single, not played in the last 30 days,
    /// or offline.
    pub fn album_resume(&self, id: i64) -> rusqlite::Result<Option<ResumeAt>> {
        let favs = self.favs.read().unwrap().clone();
        if self.album_index().and_then(|a| a.get(id, &favs)).is_none_or(|a| a.offline) {
            return Ok(None);
        }
        resume_at(&self.reader(), id, now_ms())
    }

    pub fn home(&self, tz_min: i32) -> rusqlite::Result<HomeData> {
        let t0 = Instant::now();
        let now = now_ms();
        let library_id = self.library_id()?;
        let ai = self.album_index();
        let favs = self.favs.read().unwrap().clone();
        let row = |id: i64| ai.as_ref().and_then(|a| a.get(id, &favs)).filter(|a| !a.offline);
        let mut used: HashSet<i64> = HashSet::new();
        // the reader lock is held only for the queries; rows_by_ids below takes it again
        let (plays_total, plays30, resume, unfinished, added, added_total, added_newest, added_file_date, scanned_at, newest_album, rediscover, rediscover_never, rotation_ids, recent_ids) = {
            let c = self.reader();
            let plays_total: u32 = c.query_row("SELECT COUNT(*) FROM play_events", [], |r| r.get(0))?;
            let plays30: u32 = c.query_row("SELECT COUNT(*) FROM play_events WHERE played_at >= ?1", params![now - WINDOW], |r| r.get(0))?;

            // ---- Resume + Also unfinished: not every track played within the same 30 days ----
            let recent: Vec<(i64, i64)> = c
                .prepare_cached(
                    "SELECT t.album_id, MAX(p.played_at) FROM play_events p JOIN tracks t ON t.id = p.track_id
                     WHERE p.played_at >= ?1 AND t.album_id IS NOT NULL GROUP BY t.album_id ORDER BY MAX(p.played_at) DESC LIMIT 40",
                )?
                .query_map(params![now - WINDOW], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<rusqlite::Result<_>>()?;
            let mut found = Vec::new();
            for (album, last) in recent {
                if found.len() >= 4 {
                    break;
                }
                let Some(a) = row(album) else { continue };
                let Some(r) = resume_at(&c, album, now)? else { continue };
                used.insert(album);
                found.push(Unfinished { album: a, at: r.at, track_id: r.track_id, next_title: r.next_title, last_played: last, heard: r.heard, left_sec: r.left_sec });
            }
            let mut it = found.into_iter();
            let resume = it.next();
            let unfinished: Vec<Unfinished> = it.collect();

            // ---- New in library ----
            let (first, latest, n): (Option<i64>, Option<i64>, i64) = c.query_row("SELECT MIN(added_at), MAX(added_at), COUNT(*) FROM tracks WHERE missing = 0", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
            let file_date = n > 0 && matches!((first, latest), (Some(a), Some(b)) if b - a < DAY);
            let scanned_at = if file_date { latest } else { None };
            let date = if file_date { "MAX(mtime)" } else { "MIN(added_at)" };
            let in_window: Vec<(i64, i64)> = c
                .prepare_cached(&format!("SELECT album_id, {date} AS a FROM tracks WHERE album_id IS NOT NULL AND missing = 0 GROUP BY album_id HAVING a >= ?1 ORDER BY a DESC, album_id DESC"))?
                .query_map(params![now - WINDOW], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<rusqlite::Result<_>>()?;
            let newest_only = in_window.len() < 5;
            let added_total = if newest_only { 0 } else { in_window.len() as u32 };
            let pool: Vec<(i64, i64)> = if newest_only {
                c.prepare_cached(&format!("SELECT album_id, {date} AS a FROM tracks WHERE album_id IS NOT NULL AND missing = 0 GROUP BY album_id ORDER BY a DESC, album_id DESC LIMIT 60"))?
                    .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                    .collect::<rusqlite::Result<_>>()?
            } else {
                in_window
            };
            let newest_album = pool.iter().map(|p| p.0).find(|id| row(*id).is_some());
            let mut added = Vec::new();
            for (album, when) in pool {
                if added.len() >= 20 {
                    break;
                }
                if used.contains(&album) {
                    continue;
                }
                if let Some(a) = row(album) {
                    used.insert(album);
                    added.push(Dated { album: a, when: Some(when) });
                }
            }

            // ---- Rediscover ----
            let history_from: Option<i64> = c.query_row("SELECT MIN(played_at) FROM play_events", [], |r| r.get(0))?;
            let never = history_from.is_none_or(|f| now - f < HALF_YEAR);
            let mut candidates: Vec<(i64, Option<i64>)> = if never {
                let played: HashSet<i64> = c
                    .prepare_cached("SELECT DISTINCT t.album_id FROM play_events p JOIN tracks t ON t.id = p.track_id WHERE t.album_id IS NOT NULL")?
                    .query_map([], |r| r.get(0))?
                    .collect::<rusqlite::Result<_>>()?;
                ai.as_ref().map(|a| a.ids().iter().copied().filter(|id| !played.contains(id)).map(|id| (id, None)).collect()).unwrap_or_default()
            } else {
                c.prepare_cached(
                    "SELECT t.album_id, MAX(p.played_at) AS l FROM play_events p JOIN tracks t ON t.id = p.track_id
                     WHERE t.album_id IS NOT NULL GROUP BY t.album_id HAVING l < ?1",
                )?
                .query_map(params![now - HALF_YEAR], |r| Ok((r.get(0)?, Some(r.get(1)?))))?
                .collect::<rusqlite::Result<_>>()?
            };
            candidates.sort_unstable_by_key(|c| c.0);
            let day = local_day(now, tz_min);
            let round = Self::rediscover_round(&c, day)?;
            let mut mix = Mix(library_id ^ (day as u64).wrapping_mul(0x2545_F491_4F6C_DD1D) ^ round.wrapping_mul(0x9E37_79B9));
            let mut rediscover = Vec::new();
            // partial Fisher–Yates: draw until 8 albums are taken
            let mut k = 0;
            while k < candidates.len() && rediscover.len() < 8 {
                let j = k + (mix.next() % (candidates.len() - k) as u64) as usize;
                candidates.swap(k, j);
                let (album, when) = candidates[k];
                k += 1;
                if used.contains(&album) {
                    continue;
                }
                if let Some(a) = row(album) {
                    used.insert(album);
                    rediscover.push(Dated { album: a, when });
                }
            }

            // ---- Heavy rotation: tracks, from 20 plays in 30 days ----
            let rotation_ids: Vec<(i64, u32)> = if plays30 >= ROTATION_MIN {
                c.prepare_cached(
                    "SELECT p.track_id, COUNT(*) FROM play_events p JOIN tracks t ON t.id = p.track_id
                     WHERE p.played_at >= ?1 AND t.missing = 0 GROUP BY p.track_id ORDER BY COUNT(*) DESC, MAX(p.played_at) DESC LIMIT 8",
                )?
                .query_map(params![now - WINDOW], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<rusqlite::Result<_>>()?
            } else {
                vec![]
            };
            // ---- 1.3 N8 Recently played: newest plays first (played_at index), until 8 different tracks ----
            let mut recent_ids: Vec<(i64, i64)> = Vec::new();
            {
                let mut st = c.prepare_cached("SELECT p.track_id, p.played_at FROM play_events p INDEXED BY play_events_time JOIN tracks t ON t.id = p.track_id ORDER BY p.played_at DESC")?;
                let mut rows = st.query([])?;
                while let Some(r) = rows.next()? {
                    let id: i64 = r.get(0)?;
                    if !recent_ids.iter().any(|x| x.0 == id) {
                        recent_ids.push((id, r.get(1)?));
                        if recent_ids.len() >= RECENT_N {
                            break;
                        }
                    }
                }
            }
            (plays_total, plays30, resume, unfinished, added, added_total, newest_only, file_date, scanned_at, newest_album, rediscover, never, rotation_ids, recent_ids)
        };

        let ids: Vec<i64> = rotation_ids.iter().map(|r| r.0).collect();
        let rows = self.rows_by_ids(&ids)?;
        let rotation = rows.into_iter().filter_map(|row| rotation_ids.iter().find(|r| r.0 == row.id).map(|r| Rotation { plays30: r.1, row })).collect();
        let ids: Vec<i64> = recent_ids.iter().map(|r| r.0).collect();
        let mut rows: std::collections::HashMap<i64, Row> = self.rows_by_ids(&ids)?.into_iter().map(|r| (r.id, r)).collect();
        let recent = recent_ids.iter().filter_map(|(id, at)| rows.remove(id).map(|row| Recent { row, at: *at })).collect();
        Ok(HomeData {
            ms: t0.elapsed().as_secs_f64() * 1000.0,
            now,
            tracks: self.total(),
            albums: ai.as_ref().map_or(0, |a| a.len()),
            artists: self.artist_index().map_or(0, |a| a.len()),
            plays_total,
            plays30,
            resume,
            unfinished,
            added,
            added_total,
            added_newest,
            added_file_date,
            scanned_at,
            rediscover,
            rediscover_never,
            rotation,
            recent,
            newest_album,
        })
    }
}

/// The one rule for "unfinished": a counted play in the last 30 days, and not every track played within those days.
fn resume_at(c: &Connection, album: i64, now: i64) -> rusqlite::Result<Option<ResumeAt>> {
    let order: Vec<(i64, Option<String>, String, i64)> = c
        .prepare_cached("SELECT id, title, path, COALESCE(duration_ms, 0) FROM tracks WHERE album_id = ?1 AND missing = 0 ORDER BY COALESCE(disc, 1), track_no, path, id")?
        .query_map(params![album], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
        .collect::<rusqlite::Result<_>>()?;
    if order.len() < 2 {
        return Ok(None); // a single
    }
    // tracks played in the window, newest first
    let played: Vec<i64> = c
        .prepare_cached(
            "SELECT p.track_id FROM play_events p JOIN tracks t ON t.id = p.track_id
             WHERE t.album_id = ?1 AND p.played_at >= ?2 GROUP BY p.track_id ORDER BY MAX(p.played_at) DESC",
        )?
        .query_map(params![album, now - WINDOW], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    if played.is_empty() {
        return Ok(None);
    }
    let heard: HashSet<i64> = played.iter().copied().collect();
    // next: the first unheard track after the last one played, else the first unheard one; none: finished within the window
    let pos = played.first().and_then(|id| order.iter().position(|o| o.0 == *id)).unwrap_or(0);
    let unheard = |(_, o): &(usize, &(i64, Option<String>, String, i64))| !heard.contains(&o.0);
    let Some((i, (track_id, title, path, _))) = order.iter().enumerate().skip(pos + 1).find(unheard).or_else(|| order.iter().enumerate().find(unheard)) else { return Ok(None) };
    let left_sec = order.iter().filter(|o| !heard.contains(&o.0)).map(|o| o.3).sum::<i64>() as f64 / 1000.0;
    let next_title = title.clone().unwrap_or_else(|| std::path::Path::new(path).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default());
    Ok(Some(ResumeAt { at: i as u32 + 1, track_id: *track_id, next_title, heard: heard.len() as u32, left_sec }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_day_follows_the_offset() {
        // 2026-12-06 23:30 UTC is already the 7th at UTC+1 (offset -60)
        let t = 1_796_599_800_000; // 2026-12-06T23:30:00Z
        assert_eq!(local_day(t, 0) + 1, local_day(t, -60));
        assert_eq!(local_day(t, 0), local_day(t, 60));
    }

    /// N17: the album page and Home give the same answer for the same album, through the real database.
    #[test]
    fn album_resume_is_homes_answer() {
        let dir = std::env::temp_dir().join(format!("xcmp-resume-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("library.db");
        let now = now_ms();
        {
            let c = crate::db::open(&db).unwrap();
            c.execute_batch("INSERT INTO sources(path, status) VALUES ('M:/', 'ok'); INSERT INTO artists(id, name, fold) VALUES (1, 'A', 'a');").unwrap();
            // 10: two discs, the last track of disc 1 heard, one file missing · 20: finished · 30: a single · 40: heard long ago
            // 50: never played · 60: only its last track heard, so it goes back to the first
            for (album, n) in [(10, 5), (20, 2), (30, 1), (40, 3), (50, 3), (60, 3)] {
                c.execute("INSERT INTO albums(id, gkey, folder, title, artist_id) VALUES (?1, ?1, 'f', 'Al' || ?1, 1)", params![album]).unwrap();
                for k in 1..=n {
                    let (disc, no) = if album == 10 && k > 3 { (2, k - 3) } else { (1, k) };
                    c.execute(
                        "INSERT INTO tracks(id, source_id, path, mtime, size, title, duration_ms, added_at, album_id, disc, track_no, missing) VALUES (?1, 1, 'M:/' || ?1, 0, 1, 't' || ?1, 1000, 0, ?2, ?3, ?4, ?5)",
                        params![album + k, album, disc, no, album == 10 && k == 1],
                    )
                    .unwrap();
                }
            }
            for (track, days) in [(12, 3), (13, 2), (21, 4), (22, 4), (31, 1), (41, 40), (63, 5)] {
                c.execute("INSERT INTO play_events(track_id, played_at) VALUES (?1, ?2)", params![track, now - days * DAY]).unwrap();
            }
        }
        let lib = Library::open(&db).unwrap();
        lib.rebuild().unwrap();
        let h = lib.home(0).unwrap();
        let home: Vec<_> = h.resume.iter().chain(&h.unfinished).map(|u| (u.album.id, u.at, u.track_id, u.next_title.clone())).collect();
        // the missing first file leaves the places: disc 2's first track is the third that is there
        assert_eq!(home, vec![(10, 3, 14, "t14".to_string()), (60, 1, 61, "t61".to_string())]);
        for album in [10, 20, 30, 40, 50, 60, 999] {
            let page = lib.album_resume(album).unwrap().map(|r| (album, r.at, r.track_id, r.next_title));
            assert_eq!(page, home.iter().find(|u| u.0 == album).cloned(), "album {album}");
        }
        drop(lib);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn shuffle_is_deterministic_per_seed() {
        let a: Vec<u64> = { let mut m = Mix(7); (0..5).map(|_| m.next()).collect() };
        let b: Vec<u64> = { let mut m = Mix(7); (0..5).map(|_| m.next()).collect() };
        let c: Vec<u64> = { let mut m = Mix(8); (0..5).map(|_| m.next()).collect() };
        assert_eq!(a, b);
        assert_ne!(a, c);
    }
}
