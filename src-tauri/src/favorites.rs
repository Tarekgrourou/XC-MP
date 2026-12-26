//! Favorites page 1.1 (CR-17, G6 01–04): Overview and Loved & rated. Loved = the heart (`favorites`), rated =
//! `tracks.rating > 0`; both live in the app database only. Habits (G6 05–07) comes later.

use crate::albums::AlbumRow;
use crate::artists::ArtistRow;
use crate::library::{Library, Row, SortSpec, ViewInfo};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

type R<T> = rusqlite::Result<T>;

/// Loved & rated filter chips (G6 03).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum Chip {
    #[default]
    All,
    Loved,
    Five,
    FourUp,
    Rated,
    NotRated,
}

/// Play favorites › From (G6 01).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PlayFrom {
    Loved,
    LovedFourUp,
    Five,
}

impl PlayFrom {
    /// the play-group id the page sends: 0 loved · 1 loved + 4★ and up · 2 5★ only
    pub fn from_index(i: i64) -> Self {
        match i {
            1 => Self::LovedFourUp,
            2 => Self::Five,
            _ => Self::Loved,
        }
    }
}

/// One loved or rated track: when it was loved, when it was rated (none before v8), its stars.
#[derive(Debug, Clone, Copy)]
pub struct Entry {
    pub id: i64,
    pub loved_at: Option<i64>,
    pub rated_at: Option<i64>,
    pub rating: u8,
}

impl Entry {
    pub fn passes(&self, chip: Chip) -> bool {
        match chip {
            Chip::All => true,
            Chip::Loved => self.loved_at.is_some(),
            Chip::Five => self.rating == 5,
            Chip::FourUp => self.rating >= 4,
            Chip::Rated => self.rating > 0,
            Chip::NotRated => self.rating == 0,
        }
    }
    /// "Loved or rated" date: the later of the two; none for a track rated before v8 and not loved.
    pub fn date(&self) -> Option<i64> {
        self.loved_at.max(self.rated_at)
    }
    /// 1.3 (CR-28): the date and whether it is the loved one ("loved yesterday") or the rated one ("rated Dec 10").
    pub fn dated(&self) -> Option<(i64, bool)> {
        self.date().map(|d| (d, self.loved_at == Some(d)))
    }
}

/// Default order: loved or rated, newest first; undated last (by id, newest first).
pub fn newest_first(entries: &mut [Entry]) {
    entries.sort_unstable_by(|a, b| match (a.date(), b.date()) {
        (Some(x), Some(y)) => y.cmp(&x).then(b.id.cmp(&a.id)),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => b.id.cmp(&a.id),
    });
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ChipCounts {
    pub all: u32,
    pub loved: u32,
    pub five: u32,
    pub four_up: u32,
    pub rated: u32,
    pub not_rated: u32,
}

pub fn counts<'a>(entries: impl Iterator<Item = &'a Entry> + Clone) -> ChipCounts {
    let n = |c: Chip| entries.clone().filter(|e| e.passes(c)).count() as u32;
    ChipCounts { all: n(Chip::All), loved: n(Chip::Loved), five: n(Chip::Five), four_up: n(Chip::FourUp), rated: n(Chip::Rated), not_rated: n(Chip::NotRated) }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LovedView {
    #[serde(flatten)]
    pub view: ViewInfo,
    /// every loved or rated track, whatever the chip and quality (the N of "n of N")
    pub all: u32,
    /// Show menu: tracks per chip, under the active quality
    pub counts: ChipCounts,
    /// Quality dropdown (R1): all, lossless, hi-res, lossy, under the active chip
    pub quality_counts: [u32; 4],
    /// (track id, loved-or-rated date, true when the date is the loved one) for the "Loved/rated" column, every loved or rated track whatever the chip;
    /// undated tracks are left out. Sent only when asked (`with_dates`): 28k pairs cost ~50 ms a query at 100k.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dates: Option<Vec<(i64, i64, bool)>>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FromTotals {
    pub tracks: u32,
    pub duration_sec: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum LovedItem {
    Track {
        #[serde(flatten)]
        row: Row,
        at: i64,
    },
    Album {
        #[serde(flatten)]
        album: AlbumRow,
        at: i64,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LovedArtist {
    #[serde(flatten)]
    pub artist: ArtistRow,
    /// loved tracks by this artist
    pub loved: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FavSummary {
    pub loved: u32,
    pub rated: u32,
    /// loved ∪ rated tracks (the Loved & rated tab count)
    pub all: u32,
    /// Play favorites totals for each From choice: loved · loved + 4★ and up · 5★ only
    pub from: [FromTotals; 3],
    /// header mosaic: up to 4 album ids (albums of the newest loved tracks)
    pub mosaic: Vec<i64>,
    pub top_rated: Vec<Row>,
    /// loved tracks and hearted albums, newest first
    pub recently_loved: Vec<LovedItem>,
    /// hearted artists and artists of loved tracks, by loved tracks
    pub loved_artists: Vec<LovedArtist>,
    /// all hearted artists and artists of loved tracks
    pub loved_artists_total: u32,
    /// the newest loved track or album
    pub last_loved_at: Option<i64>,
    /// 1.3 CR-28 "N this week" on Recently loved: tracks and albums loved in the last 7 days
    pub loved_week: u32,
}

const FROM_SQL: [&str; 3] = [
    "t.id IN (SELECT track_id FROM favorites)",
    "(t.id IN (SELECT track_id FROM favorites) OR t.rating >= 4)",
    "t.rating = 5",
];

impl Library {
    /// Every loved or rated track.
    pub fn loved_entries(&self) -> R<Vec<Entry>> {
        let c = self.reader();
        let v = c
            .prepare_cached(
                "SELECT t.id, f.added_at, t.rated_at, t.rating FROM tracks t LEFT JOIN favorites f ON f.track_id = t.id
                 WHERE f.track_id IS NOT NULL OR t.rating > 0",
            )?
            .query_map([], |r| Ok(Entry { id: r.get(0)?, loved_at: r.get(1)?, rated_at: r.get(2)?, rating: r.get::<_, i64>(3)? as u8 }))?
            .collect::<R<_>>()?;
        Ok(v)
    }

    /// Favorites › Loved & rated: the chip and the quality (0 = all, 1 lossless, 2 hi-res, 3 lossy), then the sort
    /// (`None` = loved or rated, newest first), then the text filter. Same rows / ids API as All Music.
    #[allow(clippy::too_many_arguments)]
    pub fn loved_query(&self, chip: Chip, quality: u8, sort: Option<SortSpec>, filter: &str, block_start: usize, n: usize, with_dates: bool) -> R<LovedView> {
        let t0 = std::time::Instant::now();
        let all = self.loved_entries()?;
        let idx = self.index.read().unwrap().clone();
        // each track with its quality class (0 = no class: it is only under All)
        let classed: Vec<(Entry, u8)> = all.iter().map(|e| (*e, idx.as_ref().and_then(|i| i.pos_of.get(&e.id).map(|p| i.quality[*p as usize])).unwrap_or(0))).collect();
        let in_class = |q: u8| quality == 0 || q == quality;
        let counts = counts(classed.iter().filter(|(_, q)| in_class(*q)).map(|(e, _)| e));
        let mut quality_counts = [0u32; 4];
        for (_, q) in classed.iter().filter(|(e, _)| e.passes(chip)) {
            quality_counts[0] += 1;
            if *q != 0 {
                quality_counts[*q as usize] += 1;
            }
        }
        let dates = with_dates.then(|| all.iter().filter_map(|e| e.dated().map(|(d, loved)| (e.id, d, loved))).collect());
        let mut scoped: Vec<Entry> = classed.into_iter().filter(|(e, q)| e.passes(chip) && in_class(*q)).map(|(e, _)| e).collect();
        let view = match sort {
            None => {
                newest_first(&mut scoped);
                let order: Vec<i64> = scoped.iter().map(|e| e.id).collect();
                self.query_ordered(&order, filter, block_start, n)?
            }
            Some(spec) => {
                let scope: HashSet<i64> = scoped.iter().map(|e| e.id).collect();
                let mut v = self.query_scoped(spec, filter, false, Some(&scope), block_start, n)?;
                v.total = scope.len();
                v
            }
        };
        let mut view = view;
        view.ms = t0.elapsed().as_secs_f64() * 1000.0; // the whole query, membership read included
        Ok(LovedView { view, all: all.len() as u32, counts, quality_counts, dates })
    }

    /// Play favorites › From: track ids, loved or rated newest first.
    pub fn favorites_play_ids(&self, from: PlayFrom) -> R<Vec<i64>> {
        let c = self.reader();
        let sql = format!(
            "SELECT t.id FROM tracks t LEFT JOIN favorites f ON f.track_id = t.id WHERE t.missing = 0 AND {}
             ORDER BY MAX(COALESCE(f.added_at, 0), COALESCE(t.rated_at, 0)) DESC, t.id DESC",
            FROM_SQL[from as usize]
        );
        let v = c.prepare_cached(&sql)?.query_map([], |r| r.get(0))?.collect::<R<_>>()?;
        Ok(v)
    }

    /// Favorites › Overview (G6 01–02).
    pub fn favorites_summary(&self, top_n: usize, recent_n: usize, artists_n: usize) -> R<FavSummary> {
        let (loved, rated, all, from, mosaic_src, top_ids, recent_keys, artist_counts, loved_week) = {
            let c = self.reader();
            let loved: u32 = c.query_row("SELECT COUNT(*) FROM favorites f JOIN tracks t ON t.id = f.track_id", [], |r| r.get(0))?;
            // rated, loved ∪ rated and the three From sets (FROM_SQL): all of them are loved or rated tracks, so one read of
            // those rows (not a scan of every track: five scans were ~100 ms at 100k)
            let mut rated = 0u32;
            let mut all = 0u32;
            let mut from: [FromTotals; 3] = Default::default();
            let mut st = c.prepare_cached(
                "SELECT f.track_id IS NOT NULL, t.rating, t.missing = 0, COALESCE(t.duration_ms, 0) FROM tracks t LEFT JOIN favorites f ON f.track_id = t.id
                 WHERE f.track_id IS NOT NULL OR t.rating > 0",
            )?;
            let mut rows = st.query([])?;
            while let Some(r) = rows.next()? {
                let (fv, rating, here, ms): (bool, i64, bool, i64) = (r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?);
                all += 1;
                rated += (rating > 0) as u32;
                for (i, inside) in [fv, fv || rating >= 4, rating == 5].into_iter().enumerate() {
                    if here && inside {
                        from[i].tracks += 1;
                        from[i].duration_sec += ms as f64 / 1000.0;
                    }
                }
            }
            drop(rows);
            drop(st);
            let mosaic_src: Vec<i64> = c
                .prepare_cached("SELECT t.album_id FROM favorites f JOIN tracks t ON t.id = f.track_id WHERE t.album_id IS NOT NULL ORDER BY f.added_at DESC LIMIT 200")?
                .query_map([], |r| r.get(0))?
                .collect::<R<_>>()?;
            // Top rated: stars, then your plays, then the newest rating
            let top_ids: Vec<i64> = c
                .prepare_cached(
                    "SELECT t.id FROM tracks t WHERE t.rating > 0 AND t.missing = 0
                     ORDER BY t.rating DESC, (SELECT COUNT(*) FROM play_events p WHERE p.track_id = t.id) DESC, COALESCE(t.rated_at, 0) DESC, t.id DESC LIMIT ?1",
                )?
                .query_map(params![top_n as i64], |r| r.get(0))?
                .collect::<R<_>>()?;
            // Recently loved: 0 track · 1 album; "N this week" counts both (favorites has no added_at index: one pass, ~ms)
            let week_from = crate::db::now_ms() - 7 * 86_400_000;
            let loved_week: u32 = c.query_row(
                "SELECT (SELECT COUNT(*) FROM favorites f JOIN tracks t ON t.id = f.track_id WHERE f.added_at >= ?1)
                      + (SELECT COUNT(*) FROM fav_albums f JOIN albums al ON al.gkey = f.gkey WHERE f.added_at >= ?1)",
                [week_from],
                |r| r.get(0),
            )?;
            let recent_keys: Vec<(u8, i64, i64)> = c
                .prepare_cached(
                    "SELECT k, id, at FROM (
                       SELECT 0 AS k, f.track_id AS id, f.added_at AS at FROM favorites f JOIN tracks t ON t.id = f.track_id
                       UNION ALL SELECT 1, al.id, f.added_at FROM fav_albums f JOIN albums al ON al.gkey = f.gkey)
                     ORDER BY at DESC LIMIT ?1",
                )?
                .query_map(params![recent_n as i64], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<R<_>>()?;
            // Loved artists: loved tracks per artist, plus hearted artists (0 loved tracks allowed)
            let mut artist_counts: HashMap<i64, (u32, i64)> = HashMap::new();
            for (id, n, last) in c
                .prepare_cached("SELECT ta.artist_id, COUNT(*), MAX(f.added_at) FROM favorites f JOIN track_artists ta ON ta.track_id = f.track_id GROUP BY ta.artist_id")?
                .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)? as u32, r.get::<_, i64>(2)?)))?
                .collect::<R<Vec<_>>>()?
            {
                artist_counts.insert(id, (n, last));
            }
            for (id, at) in c
                .prepare_cached("SELECT ar.id, f.added_at FROM fav_artists f JOIN artists ar ON ar.fold = f.fold")?
                .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))?
                .collect::<R<Vec<_>>>()?
            {
                let e = artist_counts.entry(id).or_insert((0, at));
                e.1 = e.1.max(at);
            }
            (loved, rated, all, from, mosaic_src, top_ids, recent_keys, artist_counts, loved_week)
        };
        let ai = self.album_index();
        let favs = self.favs.read().unwrap().clone();
        let album_row = |id: i64| ai.as_ref().and_then(|a| a.get(id, &favs));
        let mut mosaic: Vec<i64> = Vec::new();
        for a in mosaic_src {
            if !mosaic.contains(&a) {
                mosaic.push(a);
                if mosaic.len() == 4 {
                    break;
                }
            }
        }
        let rt: Vec<i64> = recent_keys.iter().filter(|k| k.0 == 0).map(|k| k.1).collect();
        let track_rows = self.rows_by_ids(&rt)?;
        let recently_loved = recent_keys
            .iter()
            .filter_map(|(k, id, at)| match k {
                0 => track_rows.iter().find(|r| r.id == *id).cloned().map(|row| LovedItem::Track { row, at: *at }),
                _ => album_row(*id).map(|album| LovedItem::Album { album, at: *at }),
            })
            .collect();
        let loved_artists_total = artist_counts.len() as u32;
        let last_loved_at = recent_keys.first().map(|k| k.2);
        let mut ranked: Vec<(i64, u32, i64)> = artist_counts.into_iter().map(|(id, (n, at))| (id, n, at)).collect();
        ranked.sort_unstable_by(|a, b| b.1.cmp(&a.1).then(b.2.cmp(&a.2)).then(a.0.cmp(&b.0)));
        ranked.truncate(artists_n);
        let ids: Vec<i64> = ranked.iter().map(|r| r.0).collect();
        let loved_artists = self
            .artist_rows(&ids)?
            .into_iter()
            .filter_map(|artist| ranked.iter().find(|r| r.0 == artist.id).map(|r| LovedArtist { loved: r.1, artist }))
            .collect();
        Ok(FavSummary { loved, rated, all, from, mosaic, top_rated: self.rows_by_ids(&top_ids)?, recently_loved, loved_artists, loved_artists_total, last_loved_at, loved_week })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{SortKey, SortSpec};

    fn e(id: i64, loved_at: Option<i64>, rated_at: Option<i64>, rating: u8) -> Entry {
        Entry { id, loved_at, rated_at, rating }
    }

    #[test]
    fn chips_and_newest_first() {
        let mut v = vec![e(1, Some(10), None, 0), e(2, None, None, 5), e(3, Some(5), Some(30), 4), e(4, None, Some(20), 3), e(5, None, None, 2)];
        let c = counts(v.iter());
        assert_eq!((c.all, c.loved, c.five, c.four_up, c.rated, c.not_rated), (5, 2, 1, 2, 4, 1));
        newest_first(&mut v);
        // dated by the later of loved / rated; undated (rated before v8) last, newest id first
        assert_eq!(v.iter().map(|e| e.id).collect::<Vec<_>>(), vec![3, 4, 1, 5, 2]);
        // CR-28 "loved yesterday" / "rated Dec 10": the later date says which
        assert_eq!(e(1, Some(10), None, 0).dated(), Some((10, true)));
        assert_eq!(e(3, Some(5), Some(30), 4).dated(), Some((30, false)));
        assert_eq!(e(6, Some(40), Some(30), 4).dated(), Some((40, true)));
        assert_eq!(e(2, None, None, 5).dated(), None);
    }

    /// Rating set / undo / album average and Loved & rated through the real database and index.
    #[test]
    fn rating_and_loved_query() {
        use crate::collections::FavKind;
        let dir = std::env::temp_dir().join(format!("xcmp-fav-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("library.db");
        let c = crate::db::open(&db).unwrap();
        c.execute("INSERT INTO sources(path, status) VALUES ('M:/', 'ok')", []).unwrap();
        c.execute_batch("INSERT INTO artists(id, name, fold) VALUES (1, 'A', 'a'); INSERT INTO albums(id, gkey, folder, title, artist_id) VALUES (10, 'g', 'f', 'Al', 1);").unwrap();
        for id in 1..=4 {
            c.execute(
                "INSERT INTO tracks(id, source_id, path, mtime, size, title, duration_ms, added_at, album_id, track_no) VALUES (?1, 1, ?2, 0, 1, 't', ?3, 0, 10, ?1)",
                // track 4 has no length (unreadable header): the From totals must still add up
                params![id, format!("M:/{id}.flac"), if id == 4 { None } else { Some(1000) }],
            )
            .unwrap();
            c.execute("INSERT INTO track_artists(track_id, artist_id, pos) VALUES (?1, 1, 0)", params![id]).unwrap();
        }
        // a rating from before v8: no date
        c.execute("UPDATE tracks SET rating = 2 WHERE id = 4", []).unwrap();
        drop(c);
        let lib = Library::open(&db).unwrap();
        lib.rebuild().unwrap();

        let prev = lib.rating_set(&[1, 2], 5).unwrap();
        assert_eq!(prev.iter().map(|p| p.rating).collect::<Vec<_>>(), vec![0, 0]);
        lib.fav_set(FavKind::Track, &[3], true).unwrap();
        let avg = |lib: &Library| lib.album_index().unwrap().get(10, &lib.favs.read().unwrap()).unwrap();
        assert_eq!((avg(&lib).rating_avg, avg(&lib).rated), (Some(4.0), 3)); // (5 + 5 + 2) / 3
        // the same rating again changes nothing; Undo restores the old values
        assert!(lib.rating_set(&[1], 5).unwrap()[0].rating == 5);
        let undo = lib.rating_set(&[2], 3).unwrap();
        lib.rating_restore(&undo).unwrap();
        assert_eq!(avg(&lib).rating_avg, Some(4.0));

        // default order: track 2 rated last (newest), then 1, then loved 3 (after both? loved later) — use dates
        let v = lib.loved_query(Chip::All, 0, None, "", 0, 50, true).unwrap();
        assert_eq!((v.counts.all, v.counts.loved, v.counts.five, v.counts.not_rated), (4, 1, 2, 1));
        // dates only when asked, for every loved or rated track whatever the chip; the undated pre-v8 rating has none
        assert_eq!(v.dates.as_ref().map(|d| d.len()), Some(3));
        assert!(lib.loved_query(Chip::Five, 0, None, "", 0, 50, false).unwrap().dates.is_none());
        let ids: Vec<i64> = v.view.rows.iter().map(|r| r.id).collect();
        assert_eq!(ids.len(), 4);
        assert_eq!(*ids.last().unwrap(), 4, "the undated pre-v8 rating sorts last");
        assert_eq!(v.view.rows.iter().find(|r| r.id == 1).unwrap().rating, 5);
        // chips and a column sort
        assert_eq!(lib.loved_query(Chip::Five, 0, None, "", 0, 50, false).unwrap().view.count, 2);
        let v = lib.loved_query(Chip::Rated, 0, Some(SortSpec { key: SortKey::Rating, dir: 1 }), "", 0, 50, false).unwrap();
        assert_eq!((v.view.rows.iter().map(|r| r.id).collect::<Vec<_>>(), v.view.total), (vec![4, 1, 2], 3));
        // Quality: 1 lossless, 2 hi-res, 3 lossy, 4 unknown (only under All); ratings 5 · 5 · none (loved) · 2
        {
            let c = crate::db::open(&db).unwrap();
            c.execute_batch(
                "UPDATE tracks SET codec = 'FLAC', bit_depth = 16, sample_rate = 44100 WHERE id = 1;
                 UPDATE tracks SET codec = 'FLAC', bit_depth = 24, sample_rate = 96000, title = 'moon' WHERE id = 2;
                 UPDATE tracks SET codec = 'MP3', sample_rate = 44100 WHERE id = 3;",
            )
            .unwrap();
            crate::repair::reindex_fts(&c, 2).unwrap(); // only the scanner fills the search table
        }
        lib.rebuild().unwrap();
        let by_title = Some(SortSpec { key: SortKey::Title, dir: 1 });
        for chip in [Chip::All, Chip::Loved, Chip::Five, Chip::FourUp, Chip::Rated, Chip::NotRated] {
            for quality in 0..=3u8 {
                for sort in [None, by_title] {
                    let v = lib.loved_query(chip, quality, sort, "", 0, 50, false).unwrap();
                    let c = &v.counts;
                    let shown = [c.all, c.loved, c.five, c.four_up, c.rated, c.not_rated][chip as usize];
                    // both menus count what choosing that entry lists; N never moves
                    assert_eq!((shown, v.quality_counts[quality as usize], v.all), (v.view.count as u32, v.view.count as u32, 4), "{chip:?} {quality}");
                }
            }
        }
        let v = lib.loved_query(Chip::Five, 2, None, "", 0, 50, false).unwrap();
        assert_eq!((v.view.rows.iter().map(|r| r.id).collect::<Vec<_>>(), v.quality_counts, v.counts.all, v.counts.rated), (vec![2], [2, 1, 1, 0], 1, 1));
        assert_eq!(lib.loved_query(Chip::All, 0, None, "", 0, 50, false).unwrap().quality_counts, [4, 1, 1, 1]);
        // with the text filter: it narrows the list, not the counts
        let v = lib.loved_query(Chip::Five, 2, None, "moon", 0, 50, false).unwrap();
        assert_eq!((v.view.count, v.quality_counts), (1, [2, 1, 1, 0]));
        let v = lib.loved_query(Chip::Five, 1, None, "moon", 0, 50, false).unwrap();
        assert_eq!((v.view.count, v.quality_counts), (0, [2, 1, 1, 0]));
        // From sets
        assert_eq!(lib.favorites_play_ids(PlayFrom::Five).unwrap().len(), 2);
        assert_eq!(lib.favorites_play_ids(PlayFrom::LovedFourUp).unwrap().len(), 3);
        let s = lib.favorites_summary(5, 8, 8).unwrap();
        assert_eq!((s.loved, s.rated, s.from[0].tracks, s.top_rated.len()), (1, 3, 1, 3));
        assert_eq!(s.loved_artists.first().map(|a| (a.artist.id, a.loved)), Some((1, 1)));
        // clearing a rating
        lib.rating_set(&[1, 2, 4], 0).unwrap();
        assert_eq!(lib.loved_query(Chip::All, 0, None, "", 0, 50, false).unwrap().counts.all, 1);
        assert_eq!(avg(&lib).rating_avg, None);

        // Home: no plays → first run, newest album known, Rediscover from never-played albums
        let h = lib.home(0).unwrap();
        assert_eq!((h.plays_total, h.newest_album, h.rediscover_never), (0, Some(10), true));
        assert!(h.rotation.is_empty() && h.resume.is_none());
        lib.home_rediscover_refresh(0).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
