// 1.3 list pages (CR-29): Most played (N4) and Recently added (N5). Most played counts plays the way Favorites ›
// Habits does (a play is a `play_events` row: 50 % or 4 min, the Home rule) over All time, This year (since 1 January,
// local time) or 30 days. Tracks removed from the library drop out of the track list; their plays still count for an
// album or artist that is still in it, as in Habits. Recently added splits the last 30 days by local day: Today ·
// This week (the 6 days before) · Earlier this month. Both are bounded (100 / 50 / 50 rows, 30 days of ids).
use crate::habits::{Period, TopAlbum, TopArtist, DAY, PC, TOP_ALBUMS, TOP_ARTISTS};
use crate::home::local_day;
use crate::library::{Library, Row};
use rusqlite::params;
use serde::Serialize;
use std::collections::HashMap;

const WINDOW: i64 = 30 * DAY;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RankedTrack {
    #[serde(flatten)]
    pub row: Row,
    pub plays_in: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MostPlayed {
    pub ms: f64,
    /// start of the period (None: no plays yet, All time)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from: Option<i64>,
    pub tracks: Vec<RankedTrack>,
    pub albums: Vec<TopAlbum>,
    pub artists: Vec<TopArtist>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RecentlyAdded {
    pub ms: f64,
    /// (track id, date) newest first, in three local-day groups
    pub today: Vec<(i64, i64)>,
    pub week: Vec<(i64, i64)>,
    pub earlier: Vec<(i64, i64)>,
    /// albums those tracks belong to
    pub albums: u32,
    /// one scan date for the whole library: the dates are file dates (as on Home)
    pub file_date: bool,
}

/// Days since 1970-01-01 → (year, month, day), proleptic Gregorian (H. Hinnant's `civil_from_days`).
fn civil(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

/// (year, month, day) → days since 1970-01-01 (`days_from_civil`).
fn days_from(y: i64, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m as i64 + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d as i64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// UTC ms of local midnight on 1 January of `now`'s local year (`tz_min`: minutes west of UTC, as JS gives it).
pub fn year_start(now: i64, tz_min: i32) -> i64 {
    let (y, _, _) = civil(local_day(now, tz_min));
    days_from(y, 1, 1) * DAY + tz_min as i64 * 60_000
}

impl Library {
    pub fn most_played(&self, period: Period, tz_min: i32, tracks_n: usize, others_n: usize) -> rusqlite::Result<MostPlayed> {
        let t0 = std::time::Instant::now();
        let now = crate::db::now_ms();
        let c = self.reader();
        let from = match period {
            Period::Days7 => Some(now - 7 * DAY),
            Period::Days30 => Some(now - WINDOW),
            Period::Months12 => Some(now - 365 * DAY),
            Period::Year => Some(year_start(now, tz_min)),
            Period::All => c.query_row("SELECT MIN(played_at) FROM play_events", [], |r| r.get(0))?,
        };
        let (start, end) = (from.unwrap_or(now), now + 1);
        let tracks: Vec<(i64, u32)> = c
            .prepare_cached(&format!(
                "{PC} SELECT pc.track_id, pc.n FROM pc JOIN tracks t ON t.id = pc.track_id
                 ORDER BY pc.n DESC, (SELECT MAX(played_at) FROM play_events p WHERE p.track_id = pc.track_id) DESC LIMIT ?3"
            ))?
            .query_map(params![start, end, tracks_n as i64], |r| Ok((r.get(0)?, r.get::<_, i64>(1)? as u32)))?
            .collect::<rusqlite::Result<_>>()?;
        let top = |sql: &str| -> rusqlite::Result<Vec<(i64, u32)>> {
            c.prepare_cached(&format!("{PC} {sql}"))?.query_map(params![start, end, others_n as i64], |r| Ok((r.get(0)?, r.get::<_, i64>(1)? as u32)))?.collect()
        };
        let artists = top(TOP_ARTISTS)?;
        let albums = top(TOP_ALBUMS)?;
        drop(c);

        let ids: Vec<i64> = tracks.iter().map(|x| x.0).collect();
        let mut rows: HashMap<i64, Row> = self.rows_by_ids(&ids)?.into_iter().map(|r| (r.id, r)).collect();
        let tracks = tracks.iter().filter_map(|(id, n)| rows.remove(id).map(|row| RankedTrack { row, plays_in: *n })).collect();
        let artist_ids: Vec<i64> = artists.iter().map(|a| a.0).collect();
        let mut by_id: HashMap<i64, _> = self.artist_rows(&artist_ids)?.into_iter().map(|a| (a.id, a)).collect();
        let artists = artists.iter().filter_map(|(id, n)| by_id.remove(id).map(|artist| TopArtist { artist, plays_in: *n })).collect();
        let ai = self.album_index();
        let favs = self.favs.read().unwrap().clone();
        let albums = albums.iter().filter_map(|(id, n)| ai.as_ref().and_then(|a| a.get(*id, &favs)).map(|album| TopAlbum { album, plays_in: *n })).collect();
        Ok(MostPlayed { ms: t0.elapsed().as_secs_f64() * 1000.0, from, tracks, albums, artists })
    }

    /// Tracks added in the last 30 days, newest first, grouped by local day: today · the 6 days before · the rest.
    pub fn recently_added(&self, tz_min: i32) -> rusqlite::Result<RecentlyAdded> {
        let t0 = std::time::Instant::now();
        let now = crate::db::now_ms();
        let c = self.reader();
        let (first, latest, n): (Option<i64>, Option<i64>, i64) =
            c.query_row("SELECT MIN(added_at), MAX(added_at), COUNT(*) FROM tracks WHERE missing = 0", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        let file_date = n > 0 && matches!((first, latest), (Some(a), Some(b)) if b - a < DAY);
        let date = if file_date { "mtime" } else { "added_at" };
        let rows: Vec<(i64, i64, Option<i64>)> = c
            .prepare_cached(&format!("SELECT id, {date} AS a, album_id FROM tracks WHERE missing = 0 AND {date} >= ?1 ORDER BY a DESC, id DESC"))?
            .query_map(params![now - WINDOW], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
            .collect::<rusqlite::Result<_>>()?;
        drop(c);
        let today = local_day(now, tz_min);
        let mut out = RecentlyAdded { file_date, ..Default::default() };
        let mut albums = std::collections::HashSet::new();
        for (id, at, album) in rows {
            if let Some(a) = album {
                albums.insert(a);
            }
            let d = today - local_day(at, tz_min);
            match d {
                ..=0 => out.today.push((id, at)),
                1..=6 => out.week.push((id, at)),
                _ => out.earlier.push((id, at)),
            }
        }
        out.albums = albums.len() as u32;
        out.ms = t0.elapsed().as_secs_f64() * 1000.0;
        Ok(out)
    }
}

/// 1.3-Q Queue › History: the last `n` plays, newest first. Plays of tracks that left the library (removed, or sent
/// to the Recycle Bin, which also drops the row) are skipped by the join; a track played twice in a row shows once,
/// while real repeats further apart stay. Walks the played_at index and stops at `n` rows.
impl Library {
    pub fn play_history(&self, n: usize) -> rusqlite::Result<Vec<Row>> {
        let mut ids: Vec<i64> = Vec::with_capacity(n);
        {
            let c = self.reader.lock().unwrap();
            let mut st = c.prepare_cached("SELECT p.track_id FROM play_events p INDEXED BY play_events_time JOIN tracks t ON t.id = p.track_id ORDER BY p.played_at DESC")?;
            let mut rows = st.query([])?;
            while let Some(r) = rows.next()? {
                let id: i64 = r.get(0)?;
                if ids.last() == Some(&id) {
                    continue;
                }
                ids.push(id);
                if ids.len() >= n {
                    break;
                }
            }
        }
        let by: HashMap<i64, Row> = self.rows_by_ids(&ids)?.into_iter().map(|r| (r.id, r)).collect();
        Ok(ids.iter().filter_map(|id| by.get(id).cloned()).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn year_start_is_local_new_year() {
        // 2026-12-20 12:00 UTC; days_from(2026, 1, 1) = 20454
        let now = days_from(2026, 12, 20) * DAY + 12 * 3_600_000;
        assert_eq!(civil(days_from(2026, 12, 20)), (2026, 12, 20));
        assert_eq!(civil(days_from(2024, 2, 29)), (2024, 2, 29));
        assert_eq!(days_from(1970, 1, 1), 0);
        assert_eq!(year_start(now, 0), days_from(2026, 1, 1) * DAY);
        // UTC+1 (JS offset −60): local midnight is 23:00 UTC the day before
        assert_eq!(year_start(now, -60), days_from(2026, 1, 1) * DAY - 3_600_000);
        // 1 Jan 00:30 local at UTC+1 is still 31 Dec in UTC: the local year wins
        let early = days_from(2027, 1, 1) * DAY - 30 * 60_000;
        assert_eq!(year_start(early, -60), days_from(2027, 1, 1) * DAY - 3_600_000);
    }

    fn lib() -> (std::path::PathBuf, Library) {
        let dir = std::env::temp_dir().join(format!("xcmp-lists-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("library.db");
        let c = crate::db::open(&db).unwrap();
        let now = crate::db::now_ms();
        c.execute_batch(
            "INSERT INTO sources(id, path, status) VALUES (1, 'M:/', 'ok');
             INSERT INTO artists(id, name, fold) VALUES (1, 'Ann', 'ann'), (2, 'Bob', 'bob');
             INSERT INTO albums(id, gkey, folder, title, artist_id) VALUES (10, 'a', 'M:/A', 'A', 1), (11, 'b', 'M:/B', 'B', 2);",
        )
        .unwrap();
        // tracks 1–4 added today, 3 days ago, 20 days ago, 60 days ago
        for (id, album, artist, ago) in [(1, 10, 1, 0), (2, 10, 1, 3), (3, 11, 2, 20), (4, 11, 2, 60)] {
            c.execute(
                "INSERT INTO tracks(id, source_id, path, mtime, size, title, duration_ms, added_at, album_id)
                 VALUES (?1, 1, ?2, 0, 100, ?3, 60000, ?4, ?5)",
                params![id, format!("M:/{id}.flac"), format!("t{id}"), now - ago * DAY - 1000, album],
            )
            .unwrap();
            c.execute("INSERT INTO track_artists(track_id, artist_id, pos) VALUES (?1, ?2, 0)", params![id, artist]).unwrap();
        }
        // plays: track 3 ×3 (two of them 400 days ago), track 1 ×2, track 2 ×1; track 99 is not in the library
        for (t, ago) in [(3, 1), (3, 400), (3, 401), (1, 1), (1, 2), (2, 5), (99, 1)] {
            c.execute("INSERT INTO play_events(track_id, played_at) VALUES (?1, ?2)", params![t, now - ago * DAY]).unwrap();
        }
        drop(c);
        let lib = Library::open(&db).unwrap();
        lib.rebuild().unwrap();
        (dir, lib)
    }

    #[test]
    fn play_history_skips_removed_and_collapses_back_to_back() {
        let (_d, lib) = lib();
        let ids: Vec<i64> = lib.play_history(50).unwrap().iter().map(|r| r.id).collect();
        assert!(!ids.contains(&99), "track 99 left the library: {ids:?}");
        assert!(ids.windows(2).all(|w| w[0] != w[1]), "no track twice in a row: {ids:?}");
        assert_eq!(ids.iter().filter(|&&i| i == 3).count(), 2, "a real repeat stays, the back-to-back pair (400, 401 days) shows once: {ids:?}");
        assert_eq!(&ids[ids.len() - 2..], &[2, 3]);
        assert_eq!(lib.play_history(2).unwrap().len(), 2);
    }

    #[test]
    fn most_played_counts_per_period() {
        let (_d, lib) = lib();
        let all = lib.most_played(Period::All, 0, 100, 50).unwrap();
        assert_eq!(all.tracks.iter().map(|t| (t.row.id, t.plays_in)).collect::<Vec<_>>(), vec![(3, 3), (1, 2), (2, 1)], "track 99 is not in the library");
        assert_eq!(all.albums.iter().map(|a| (a.album.id, a.plays_in)).collect::<Vec<_>>(), vec![(10, 3), (11, 3)], "ties by id");
        let m30 = lib.most_played(Period::Days30, 0, 100, 50).unwrap();
        assert_eq!(m30.tracks.iter().map(|t| (t.row.id, t.plays_in)).collect::<Vec<_>>(), vec![(1, 2), (3, 1), (2, 1)], "ties: the latest play first");
        assert_eq!(m30.artists.iter().map(|a| (a.artist.id, a.plays_in)).collect::<Vec<_>>(), vec![(1, 3), (2, 1)]);
        let top1 = lib.most_played(Period::Days30, 0, 1, 1).unwrap();
        assert_eq!((top1.tracks.len(), top1.albums.len(), top1.artists.len()), (1, 1, 1));
    }

    #[test]
    fn recently_added_groups_by_local_day() {
        let (_d, lib) = lib();
        let r = lib.recently_added(0).unwrap();
        let ids = |v: &Vec<(i64, i64)>| v.iter().map(|x| x.0).collect::<Vec<_>>();
        // "today" is the local day: 1 s before now may still be yesterday just after midnight UTC
        let mut near = ids(&r.today);
        near.extend(ids(&r.week));
        assert_eq!(near, vec![1, 2]);
        assert_eq!(ids(&r.earlier), vec![3], "60 days ago is outside the window");
        assert_eq!((r.albums, r.file_date), (2, false));
    }

    #[test]
    fn home_recent_is_distinct_and_skips_removed() {
        let (_d, lib) = lib();
        let h = lib.home(0).unwrap();
        let ids: Vec<i64> = h.recent.iter().map(|r| r.row.id).collect();
        assert_eq!(ids.len(), 3, "track 99 is not in the library; each track once: {ids:?}");
        assert_eq!(ids[2], 2);
        assert!(h.recent.windows(2).all(|w| w[0].at >= w[1].at));
    }

    /// 1.3-H timing on a library copy (never the live one):
    /// `XCMP_BENCH_DB=<copy> cargo test --release --lib lists_timing -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn lists_timing() {
        let Ok(db) = std::env::var("XCMP_BENCH_DB") else { return };
        let lib = Library::open(std::path::Path::new(&db)).unwrap();
        lib.rebuild().unwrap();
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
        for p in [Period::All, Period::Year, Period::Days30] {
            time(&format!("most_played {p:?}"), &|| {
                let m = lib.most_played(p, 0, 100, 50).unwrap();
                format!("{} · {} · {}", m.tracks.len(), m.albums.len(), m.artists.len())
            });
        }
        time("recently_added", &|| {
            let r = lib.recently_added(0).unwrap();
            format!("{} · {} · {}", r.today.len(), r.week.len(), r.earlier.len())
        });
        time("home (with recent)", &|| format!("{}", lib.home(0).unwrap().recent.len()));
        time("play_history(50)", &|| format!("{}", lib.play_history(50).unwrap().len()));
    }
}
