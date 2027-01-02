//! Browse hub (CR-03): quality chip counts, Artists / Genres / Decades groups, album heads for Songs › Grouped,
//! and a track's genres for "Go to genre" (CR-12). Groups are aggregated in memory from the library index and
//! cached per (kind, quality) until the next rebuild.
use crate::library::{format_label, Index, Library, MISSING};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::collections::HashMap;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Instant;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum GroupKind {
    Artists,
    Genres,
    Decades,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum GroupSort {
    Name,
    Tracks,
    Albums,
    Artists,
    Length,
    Plays,
    LastPlayed,
}

/// One aggregated group. `key`: artist id (0 = Unknown artist), genre id (0 = No genre tag) or decade (-1 = unknown).
#[derive(Debug, Clone)]
pub struct GroupAgg {
    pub key: i64,
    pub tracks: u32,
    pub duration_ms: u64,
    pub plays: u64,
    /// seconds since 2000 (library index scale); MISSING = never
    pub last_played: u32,
    /// albums in strip order: artists newest first, genres and decades most played first
    pub albums: Vec<i64>,
    pub artists: u32,
}

/// Decade of a year (CR-03): unknown (-1) when there is none or it is later than next year.
pub fn decade_of(year: u32) -> i32 {
    if year == MISSING || year == 0 || year as i32 > next_year() {
        -1
    } else {
        (year as i32 / 10) * 10
    }
}

fn next_year() -> i32 {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    1970 + (secs / 31_556_952) as i32 + 1
}

/// Per-track inputs for [`aggregate`] (slices of the library index; separate for tests).
pub struct Tracks<'a> {
    pub album: &'a [i64],
    pub artist: &'a [i64],
    pub year: &'a [u32],
    pub album_year: &'a [u32],
    pub duration: &'a [u32],
    pub plays: &'a [u32],
    pub last: &'a [u32],
    pub quality: &'a [u8],
    pub genre_off: &'a [u32],
    pub genre_list: &'a [u32],
}

/// Group the tracks that pass the quality chip (0 = all) by artist, genre or decade.
/// Tracks count once per group; a track with several genres counts under each (names as tagged, no merging).
pub fn aggregate(t: &Tracks, kind: GroupKind, quality: u8) -> Vec<GroupAgg> {
    let mut slot: HashMap<i64, usize> = HashMap::new();
    let mut out: Vec<GroupAgg> = Vec::new();
    // (group, album, plays, artist) for album and artist counts and the strip
    let mut pairs: Vec<(u32, i64, u32, i64)> = Vec::with_capacity(t.album.len());
    let mut keys: Vec<i64> = Vec::with_capacity(4);
    for i in 0..t.album.len() {
        if quality != 0 && t.quality[i] != quality {
            continue;
        }
        keys.clear();
        match kind {
            GroupKind::Artists => keys.push(t.artist[i]),
            GroupKind::Decades => keys.push(decade_of(t.year[i]) as i64),
            GroupKind::Genres => {
                let gs = &t.genre_list[t.genre_off[i] as usize..t.genre_off[i + 1] as usize];
                if gs.is_empty() {
                    keys.push(0);
                } else {
                    keys.extend(gs.iter().map(|g| *g as i64));
                }
            }
        }
        for k in &keys {
            let g = *slot.entry(*k).or_insert_with(|| {
                out.push(GroupAgg { key: *k, tracks: 0, duration_ms: 0, plays: 0, last_played: MISSING, albums: vec![], artists: 0 });
                out.len() - 1
            });
            let a = &mut out[g];
            a.tracks += 1;
            a.duration_ms += t.duration[i] as u64;
            a.plays += t.plays[i] as u64;
            if t.last[i] != MISSING && (a.last_played == MISSING || t.last[i] > a.last_played) {
                a.last_played = t.last[i];
            }
            pairs.push((g as u32, t.album[i], t.plays[i], t.artist[i]));
        }
    }
    // albums per group with their plays, in strip order
    pairs.sort_unstable_by_key(|p| (p.0, p.1));
    let album_year: HashMap<i64, u32> = t.album.iter().zip(t.album_year).map(|(a, y)| (*a, *y)).collect();
    let mut i = 0;
    while i < pairs.len() {
        let g = pairs[i].0;
        let mut albums: Vec<(i64, u64)> = Vec::new();
        while i < pairs.len() && pairs[i].0 == g {
            let (al, plays) = (pairs[i].1, pairs[i].2 as u64);
            if al != 0 {
                match albums.last_mut() {
                    Some(last) if last.0 == al => last.1 += plays,
                    _ => albums.push((al, plays)),
                }
            }
            i += 1;
        }
        let year = |a: i64| album_year.get(&a).copied().filter(|y| *y != MISSING);
        albums.sort_by(|a, b| {
            let newest = year(b.0).cmp(&year(a.0)); // None sorts last
            match kind {
                GroupKind::Artists => newest.then(a.0.cmp(&b.0)),
                _ => b.1.cmp(&a.1).then(newest).then(a.0.cmp(&b.0)),
            }
        });
        out[g as usize].albums = albums.into_iter().map(|a| a.0).collect();
    }
    pairs.sort_unstable_by_key(|p| (p.0, p.3));
    pairs.dedup_by_key(|p| (p.0, p.3));
    for p in &pairs {
        out[p.0 as usize].artists += 1;
    }
    out
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupRow {
    pub key: i64,
    /// absent for Unknown artist, No genre tag and unknown decade
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    pub tracks: u32,
    pub duration_ms: u64,
    pub albums: u32,
    pub artists: u32,
    pub plays: u64,
    /// unix ms; absent = never
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_played: Option<i64>,
    /// first albums of the strip (6 for artists: 5 + "+N more" when over 6; 12 otherwise)
    pub strip: Vec<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupsView {
    pub rows: Vec<GroupRow>,
    /// tracks under the quality chip (genre shares are of this)
    pub tracks: u32,
    pub ms: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowseSummary {
    /// tracks per chip: all, lossless, hi-res, lossy
    pub chips: [u32; 4],
    /// under the active chip
    pub tracks: u32,
    pub duration_ms: u64,
    pub artists: u32,
    pub genres: u32,
    pub decades: u32,
    /// all plays in the library (Artists Table "before plays" state under 20)
    pub total_plays: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumHead {
    pub id: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist_id: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<i32>,
    pub tracks: i64,
    /// 1.4 N14: highest disc number, at least 1 (as `AlbumDetail`)
    pub discs: u32,
    pub duration_ms: i64,
    /// most common quality badge among its tracks; absent when unknown (D-04)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
}

/// Genre or decade page header (CR-10): the group's Browse row (all qualities), the library's track count for
/// the share, and the year span of its albums.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupPage {
    #[serde(flatten)]
    pub row: GroupRow,
    pub library_tracks: u32,
    /// Quality dropdown on Songs (R1): the group's tracks per class: all, lossless, hi-res, lossy
    pub quality_counts: [u32; 4],
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year_from: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year_to: Option<i32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GenreRef {
    pub id: i64,
    pub name: String,
}

/// 1.4 N16: a genre in the search results.
#[derive(Debug, Clone, Serialize)]
pub struct GenreHit {
    pub id: i64,
    pub name: String,
    pub tracks: u32,
    pub albums: u32,
    /// as `NamedHit::rank`
    pub rank: u8,
}

const EPOCH_2000: i64 = 946_684_800;

fn groups_of(idx: &Index, kind: GroupKind, quality: u8) -> Arc<Vec<GroupAgg>> {
    if let Some(hit) = idx.browse.lock().unwrap().get(&(kind, quality)) {
        return hit.clone();
    }
    let t = Tracks {
        album: &idx.album_of,
        artist: &idx.artist_of,
        year: &idx.year,
        album_year: &idx.alb_year,
        duration: &idx.duration,
        plays: &idx.plays,
        last: &idx.last_played,
        quality: &idx.quality,
        genre_off: &idx.genre_off,
        genre_list: &idx.genre_list,
    };
    let g = Arc::new(aggregate(&t, kind, quality));
    idx.browse.lock().unwrap().insert((kind, quality), g.clone());
    g
}

impl Library {
    pub fn browse_summary(&self, quality: u8) -> BrowseSummary {
        let Some(idx) = self.index.read().unwrap().clone() else {
            return BrowseSummary { chips: [0; 4], tracks: 0, duration_ms: 0, artists: 0, genres: 0, decades: 0, total_plays: 0 };
        };
        let mut chips = [idx.ids.len() as u32, 0, 0, 0];
        let (mut tracks, mut duration_ms) = (0u32, 0u64);
        for (i, q) in idx.quality.iter().enumerate() {
            if (1..=3).contains(q) {
                chips[*q as usize] += 1;
            }
            if quality == 0 || *q == quality {
                tracks += 1;
                duration_ms += idx.duration[i] as u64;
            }
        }
        BrowseSummary {
            chips,
            tracks,
            duration_ms,
            artists: groups_of(&idx, GroupKind::Artists, quality).len() as u32,
            genres: groups_of(&idx, GroupKind::Genres, quality).len() as u32,
            decades: groups_of(&idx, GroupKind::Decades, quality).len() as u32,
            total_plays: idx.plays.iter().map(|p| *p as u64).sum(),
        }
    }

    /// Groups of one tab, sorted. Unknown artist, No genre tag and unknown decade stay last in every sort.
    pub fn browse_groups(&self, kind: GroupKind, quality: u8, sort: GroupSort, dir: i8, filter: &str) -> rusqlite::Result<GroupsView> {
        let t0 = Instant::now();
        let Some(idx) = self.index.read().unwrap().clone() else { return Ok(GroupsView { rows: vec![], tracks: 0, ms: 0.0 }) };
        let groups = groups_of(&idx, kind, quality);
        let names: HashMap<i64, String> = match kind {
            GroupKind::Decades => groups.iter().filter(|g| g.key >= 0).map(|g| (g.key, format!("{}s", g.key))).collect(),
            GroupKind::Artists | GroupKind::Genres => {
                let table = if kind == GroupKind::Artists { "artists" } else { "genres" };
                let ids: Rc<Vec<rusqlite::types::Value>> = Rc::new(groups.iter().filter(|g| g.key > 0).map(|g| rusqlite::types::Value::Integer(g.key)).collect());
                let c = self.reader.lock().unwrap();
                let mut st = c.prepare_cached(&format!("SELECT id, name FROM {table} WHERE id IN rarray(?1)"))?;
                let m = st.query_map(params![ids], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?.collect::<rusqlite::Result<_>>()?;
                m
            }
        };
        let q = crate::identity::fold(filter.trim());
        let strip_n = if kind == GroupKind::Artists { 6 } else { 12 };
        let mut rows: Vec<GroupRow> = groups
            .iter()
            .filter(|g| q.is_empty() || names.get(&g.key).is_some_and(|n| crate::identity::fold(n).contains(&q)))
            .map(|g| GroupRow {
                key: g.key,
                name: if kind == GroupKind::Decades && g.key < 0 { None } else { names.get(&g.key).cloned() },
                tracks: g.tracks,
                duration_ms: g.duration_ms,
                albums: g.albums.len() as u32,
                artists: g.artists,
                plays: g.plays,
                last_played: (g.last_played != MISSING).then(|| (g.last_played as i64 + EPOCH_2000) * 1000),
                strip: g.albums.iter().take(strip_n).copied().collect(),
            })
            .collect();
        let coll = crate::library::collator();
        let by_name = |a: &GroupRow, b: &GroupRow| -> Ordering {
            match kind {
                GroupKind::Decades => a.key.cmp(&b.key),
                GroupKind::Artists => crate::classify::rail_cmp(a.name.as_deref(), b.name.as_deref(), |x, y| coll.compare(x, y)),
                // a nameless row sorts after the named ones (never "equal" to all: that is no total order)
                GroupKind::Genres => match (&a.name, &b.name) {
                    (Some(x), Some(y)) => coll.compare(x, y),
                    (Some(_), None) => Ordering::Less,
                    (None, Some(_)) => Ordering::Greater,
                    (None, None) => Ordering::Equal,
                },
            }
            .then(a.key.cmp(&b.key))
        };
        rows.sort_by(|a, b| {
            let unknown = |r: &GroupRow| if kind == GroupKind::Decades { r.key < 0 } else { r.key == 0 };
            let primary = match sort {
                GroupSort::Name => by_name(a, b),
                GroupSort::Tracks => a.tracks.cmp(&b.tracks),
                GroupSort::Albums => a.albums.cmp(&b.albums),
                GroupSort::Artists => a.artists.cmp(&b.artists),
                GroupSort::Length => a.duration_ms.cmp(&b.duration_ms),
                GroupSort::Plays => a.plays.cmp(&b.plays),
                GroupSort::LastPlayed => a.last_played.unwrap_or(i64::MIN).cmp(&b.last_played.unwrap_or(i64::MIN)),
            };
            unknown(a).cmp(&unknown(b)).then(if dir < 0 { primary.reverse() } else { primary }).then_with(|| by_name(a, b))
        });
        let tracks = if quality == 0 { idx.ids.len() as u32 } else { idx.quality.iter().filter(|q| **q == quality).count() as u32 };
        Ok(GroupsView { rows, tracks, ms: t0.elapsed().as_secs_f64() * 1000.0 })
    }

    /// Genres whose name matches, best match first, then the biggest. `rank` gets the folded name. Counts only the
    /// matching genres: `groups_of` would group the whole library on the first search after every scan.
    pub(crate) fn genre_hits(&self, idx: &Index, rank: impl Fn(&str) -> Option<u8>, n: usize) -> rusqlite::Result<Vec<GenreHit>> {
        let mut hits: Vec<GenreHit> = {
            let c = self.reader.lock().unwrap();
            let mut st = c.prepare_cached("SELECT id, name FROM genres")?;
            let mut r = st.query([])?;
            let mut m = Vec::new();
            while let Some(r) = r.next()? {
                let (id, name): (i64, String) = (r.get(0)?, r.get(1)?);
                if let Some(rank) = rank(&crate::identity::fold(&name)) {
                    m.push(GenreHit { id, name, tracks: 0, albums: 0, rank });
                }
            }
            m
        };
        if hits.is_empty() {
            return Ok(vec![]);
        }
        let size = idx.genre_list.iter().max().map_or(0, |g| *g as usize + 1);
        let mut tracks = vec![0u32; size];
        for g in &idx.genre_list {
            tracks[*g as usize] += 1;
        }
        hits.iter_mut().for_each(|h| h.tracks = tracks.get(h.id as usize).copied().unwrap_or(0));
        hits.retain(|h| h.tracks > 0);
        hits.sort_by(|a, b| a.rank.cmp(&b.rank).then(b.tracks.cmp(&a.tracks)).then(a.name.len().cmp(&b.name.len())).then(a.id.cmp(&b.id)));
        hits.truncate(n);
        // albums of the ones shown: genre id → its place in `hits`
        let mut place = vec![usize::MAX; size];
        hits.iter().enumerate().for_each(|(i, h)| place[h.id as usize] = i);
        let mut albums: Vec<Vec<i64>> = vec![Vec::new(); hits.len()];
        for (i, album) in idx.album_of.iter().enumerate().filter(|(_, a)| **a != 0) {
            for g in &idx.genre_list[idx.genre_off[i] as usize..idx.genre_off[i + 1] as usize] {
                if let Some(seen) = albums.get_mut(place[*g as usize])
                    && seen.last() != Some(album)
                {
                    seen.push(*album);
                }
            }
        }
        for (h, mut a) in hits.iter_mut().zip(albums) {
            a.sort_unstable();
            a.dedup();
            h.albums = a.len() as u32;
        }
        Ok(hits)
    }

    /// Album ids of a genre or decade (any quality), most played first; empty for other scopes.
    pub fn group_albums(&self, scope: crate::albums::AlbumScope) -> Vec<i64> {
        use crate::albums::AlbumScope;
        let (kind, key) = match scope {
            AlbumScope::Genre(g) => (GroupKind::Genres, g),
            AlbumScope::Decade(d) => (GroupKind::Decades, d as i64),
            _ => return vec![],
        };
        let Some(idx) = self.index.read().unwrap().clone() else { return vec![] };
        groups_of(&idx, kind, 0).iter().find(|g| g.key == key).map(|g| g.albums.clone()).unwrap_or_default()
    }

    /// Header of a genre (0 = No genre tag) or decade (-1 = Unknown year) page; None when the group is gone.
    pub fn browse_group(&self, kind: GroupKind, key: i64) -> rusqlite::Result<Option<GroupPage>> {
        let Some(idx) = self.index.read().unwrap().clone() else { return Ok(None) };
        let groups = groups_of(&idx, kind, 0);
        let Some(g) = groups.iter().find(|g| g.key == key) else { return Ok(None) };
        let name = match kind {
            GroupKind::Decades => (key >= 0).then(|| format!("{key}s")),
            GroupKind::Genres if key > 0 => {
                let c = self.reader.lock().unwrap();
                c.query_row("SELECT name FROM genres WHERE id = ?1", params![key], |r| r.get(0)).ok()
            }
            GroupKind::Artists if key > 0 => {
                let c = self.reader.lock().unwrap();
                c.query_row("SELECT name FROM artists WHERE id = ?1", params![key], |r| r.get(0)).ok()
            }
            _ => None,
        };
        let (mut from, mut to) = (None::<i32>, None::<i32>);
        if let Some(aidx) = self.album_index() {
            for y in g.albums.iter().filter_map(|a| aidx.row(*a)).filter_map(|r| r.year) {
                from = Some(from.map_or(y, |f| f.min(y)));
                to = Some(to.map_or(y, |t| t.max(y)));
            }
        }
        let narrow = match kind {
            GroupKind::Genres => Some(crate::library::Narrow { genre: Some(key), ..Default::default() }),
            GroupKind::Decades => Some(crate::library::Narrow { decade: Some(key as i32), ..Default::default() }),
            GroupKind::Artists => None, // no page asks for these
        };
        let mut quality_counts = [g.tracks, 0, 0, 0];
        if let Some(narrow) = narrow {
            for (p, q) in idx.quality.iter().enumerate() {
                if (1..=3).contains(q) && idx.passes(p, &narrow) {
                    quality_counts[*q as usize] += 1;
                }
            }
        }
        Ok(Some(GroupPage {
            row: GroupRow {
                key,
                name,
                tracks: g.tracks,
                duration_ms: g.duration_ms,
                albums: g.albums.len() as u32,
                artists: g.artists,
                plays: g.plays,
                last_played: (g.last_played != MISSING).then(|| (g.last_played as i64 + EPOCH_2000) * 1000),
                strip: vec![],
            },
            library_tracks: idx.ids.len() as u32,
            quality_counts,
            year_from: from,
            year_to: to,
        }))
    }

    /// Album header data (Songs › Grouped headers and group strips), in the order asked.
    pub fn album_heads(&self, ids: &[i64]) -> rusqlite::Result<Vec<AlbumHead>> {
        if ids.is_empty() {
            return Ok(vec![]);
        }
        let values: Rc<Vec<rusqlite::types::Value>> = Rc::new(ids.iter().map(|i| rusqlite::types::Value::Integer(*i)).collect());
        let c = self.reader.lock().unwrap();
        let mut st = c.prepare_cached(
            "SELECT al.id, al.title, ar.name, al.artist_id, al.year, COUNT(t.id), COALESCE(SUM(t.duration_ms), 0), COALESCE(MAX(t.disc), 1)
             FROM albums al LEFT JOIN artists ar ON ar.id = al.artist_id LEFT JOIN tracks t ON t.album_id = al.id
             WHERE al.id IN rarray(?1) GROUP BY al.id",
        )?;
        let mut heads: HashMap<i64, AlbumHead> = st
            .query_map(params![values.clone()], |r| {
                Ok(AlbumHead {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    artist: r.get(2)?,
                    artist_id: r.get(3)?,
                    year: r.get(4)?,
                    tracks: r.get(5)?,
                    duration_ms: r.get(6)?,
                    discs: r.get::<_, i64>(7)?.max(1) as u32,
                    format: None,
                })
            })?
            .map(|h| h.map(|h| (h.id, h)))
            .collect::<rusqlite::Result<_>>()?;
        // most common format among the album's tracks
        let mut st = c.prepare_cached(
            "SELECT album_id, codec, sample_rate, bit_depth, bitrate, COUNT(*) FROM tracks WHERE album_id IN rarray(?1)
             GROUP BY album_id, codec, sample_rate, bit_depth, bitrate",
        )?;
        let mut best: HashMap<i64, (i64, Option<String>)> = HashMap::new();
        let mut r = st.query(params![values])?;
        while let Some(r) = r.next()? {
            let (id, n): (i64, i64) = (r.get(0)?, r.get(5)?);
            if best.get(&id).is_none_or(|b| n > b.0) {
                best.insert(id, (n, format_label(r.get::<_, Option<String>>(1)?.as_deref(), r.get(2)?, r.get(3)?, r.get(4)?)));
            }
        }
        for (id, (_, f)) in best {
            if let Some(h) = heads.get_mut(&id) {
                h.format = f;
            }
        }
        Ok(ids.iter().filter_map(|id| heads.remove(id)).collect())
    }

    /// Track ids of a Browse group in library order, narrowed by the quality chip (Play all · Shuffle).
    pub fn browse_track_ids(&self, kind: GroupKind, key: i64, quality: u8) -> Vec<i64> {
        let Some(idx) = self.index.read().unwrap().clone() else { return vec![] };
        let narrow = crate::library::Narrow {
            quality,
            genre: (kind == GroupKind::Genres).then_some(key),
            decade: (kind == GroupKind::Decades).then_some(key as i32),
        };
        idx.library_order()
            .iter()
            .map(|p| *p as usize)
            .filter(|p| idx.passes(*p, &narrow) && (kind != GroupKind::Artists || idx.artist_of[*p] == key))
            .map(|p| idx.ids[p])
            .collect()
    }

    /// A track's genres as tagged, in tag order (Go to genre, CR-12).
    pub fn track_genres(&self, track_id: i64) -> rusqlite::Result<Vec<GenreRef>> {
        let c = self.reader.lock().unwrap();
        let mut st = c.prepare_cached("SELECT g.id, g.name FROM track_genres tg JOIN genres g ON g.id = tg.genre_id WHERE tg.track_id = ?1 ORDER BY tg.pos")?;
        let v = st.query_map(params![track_id], |r| Ok(GenreRef { id: r.get(0)?, name: r.get(1)? }))?.collect();
        v
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 6 tracks: album 10 (artist 1, 1999, FLAC, genres Rock+Pop), album 11 (artist 1, 2005, MP3, no genre),
    /// album 12 (artist 2, no year, hi-res, Jazz), one track with no album / artist / year.
    fn sample() -> (Vec<i64>, Vec<i64>, Vec<u32>, Vec<u32>, Vec<u32>, Vec<u32>, Vec<u32>, Vec<u8>, Vec<u32>, Vec<u32>) {
        let album = vec![10, 10, 11, 11, 12, 0];
        let artist = vec![1, 1, 1, 1, 2, 0];
        let year = vec![1999, 1999, 2005, 2005, MISSING, 3000];
        let album_year = vec![1999, 1999, 2005, 2005, MISSING, MISSING];
        let duration = vec![100, 100, 100, 100, 100, 100];
        let plays = vec![1, 0, 5, 5, 0, 0];
        let last = vec![50, MISSING, 70, 60, MISSING, MISSING];
        let quality = vec![1, 1, 3, 3, 2, 0];
        // genres: t0 [Rock=1, Pop=2], t1 [Rock], t4 [Jazz=3]
        let genre_off = vec![0, 2, 3, 3, 3, 4, 4];
        let genre_list = vec![1, 2, 1, 3];
        (album, artist, year, album_year, duration, plays, last, quality, genre_off, genre_list)
    }

    fn run(kind: GroupKind, quality: u8) -> Vec<GroupAgg> {
        let (album, artist, year, album_year, duration, plays, last, q, off, list) = sample();
        let t = Tracks { album: &album, artist: &artist, year: &year, album_year: &album_year, duration: &duration, plays: &plays, last: &last, quality: &q, genre_off: &off, genre_list: &list };
        let mut g = aggregate(&t, kind, quality);
        g.sort_by_key(|g| g.key);
        g
    }

    #[test]
    fn artists_group_by_album_artist_newest_first() {
        let g = run(GroupKind::Artists, 0);
        assert_eq!(g.iter().map(|g| (g.key, g.tracks)).collect::<Vec<_>>(), vec![(0, 1), (1, 4), (2, 1)]);
        assert_eq!(g[1].albums, vec![11, 10]); // newest first
        assert_eq!(g[1].plays, 11);
        assert_eq!(g[1].last_played, 70);
        assert_eq!(g[0].albums, Vec::<i64>::new()); // no album: no strip tile
        assert_eq!(g[2].last_played, MISSING);
    }

    #[test]
    fn genres_as_tagged_with_no_genre_bucket() {
        let g = run(GroupKind::Genres, 0);
        assert_eq!(g.iter().map(|g| (g.key, g.tracks, g.albums.len(), g.artists)).collect::<Vec<_>>(), vec![(0, 3, 1, 2), (1, 2, 1, 1), (2, 1, 1, 1), (3, 1, 1, 1)]);
    }

    #[test]
    fn decades_bucket_unknown_years() {
        assert_eq!(decade_of(1999), 1990);
        assert_eq!(decade_of(2005), 2000);
        assert_eq!(decade_of(MISSING), -1);
        assert_eq!(decade_of(3000), -1); // later than next year
        let g = run(GroupKind::Decades, 0);
        assert_eq!(g.iter().map(|g| (g.key, g.tracks)).collect::<Vec<_>>(), vec![(-1, 2), (1990, 2), (2000, 2)]);
    }

    #[test]
    fn quality_chip_narrows_tracks_first() {
        let g = run(GroupKind::Artists, 3); // lossy: album 11 only
        assert_eq!(g.iter().map(|g| (g.key, g.tracks, g.albums.clone())).collect::<Vec<_>>(), vec![(1, 2, vec![11])]);
        let g = run(GroupKind::Genres, 2); // hi-res: Jazz
        assert_eq!(g.iter().map(|g| (g.key, g.tracks)).collect::<Vec<_>>(), vec![(3, 1)]);
        assert!(run(GroupKind::Decades, 1).iter().all(|g| g.key == 1990));
    }

    #[test]
    fn strips_most_played_first_for_genres_and_decades() {
        let (album, artist, mut year, album_year, duration, mut plays, last, q, off, list) = sample();
        year[4] = 2005; // album 12 joins the 2000s
        plays[4] = 20; // and is played more than album 11 (10)
        let t = Tracks { album: &album, artist: &artist, year: &year, album_year: &album_year, duration: &duration, plays: &plays, last: &last, quality: &q, genre_off: &off, genre_list: &list };
        let g = aggregate(&t, GroupKind::Decades, 0);
        assert_eq!(g.iter().find(|g| g.key == 2000).unwrap().albums, vec![12, 11]);
    }

    /// 1.4 N16: genres in the search, ranked like the other names; one no track has is left out.
    #[test]
    fn search_finds_genres() {
        use crate::library::Library;
        let dir = std::env::temp_dir().join(format!("xcmp-genres-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("library.db");
        let c = crate::db::open(&db).unwrap();
        c.execute("INSERT INTO sources(path, status) VALUES ('M:/', 'ok')", []).unwrap();
        c.execute_batch(
            "INSERT INTO artists(id, name, fold) VALUES (1, 'Jazz Band', 'jazz band');
             INSERT INTO genres(id, name, fold) VALUES (1, 'Jazz', 'jazz'), (2, 'Acid Jazz', 'acid jazz'), (3, 'Électro', 'electro'), (4, 'طرب', 'طرب'), (5, 'Jazz Nobody', 'jazz nobody'), (6, 'Jazzy', 'jazzy');
             INSERT INTO albums(id, gkey, folder, title) VALUES (10, 'a', 'f', 'One'), (11, 'b', 'f', 'Two');",
        )
        .unwrap();
        for (id, album) in [(1, 10), (2, 10), (3, 11)] {
            c.execute("INSERT INTO tracks(id, source_id, path, title, album_id, mtime, size, added_at) VALUES (?1, 1, ?2, 'Song', ?3, 0, 0, 0)", params![id, format!("M:/{id}.x"), album]).unwrap();
            c.execute("INSERT INTO track_artists(track_id, artist_id, pos) VALUES (?1, 1, 0)", params![id]).unwrap();
        }
        c.execute_batch("INSERT INTO track_genres(track_id, genre_id, pos) VALUES (1, 1, 0), (1, 2, 1), (1, 6, 2), (2, 2, 0), (2, 6, 1), (3, 2, 0), (3, 3, 1), (3, 4, 2);").unwrap();
        // as a scan writes it: the full-text index keeps the vowel marks
        c.execute_batch("UPDATE tracks SET title = 'ليلة طَرب' WHERE id = 3; INSERT INTO tracks_fts(rowid, title) VALUES (3, 'ليلة طَرب');").unwrap();
        drop(c);
        let lib = Library::open(&db).unwrap();
        lib.rebuild().unwrap();
        let hits = |q: &str, n: usize| lib.search(q, n).unwrap().genres.into_iter().map(|g| (g.name, g.tracks, g.albums)).collect::<Vec<_>>();
        // names that start with it, the biggest first; then a word that does
        assert_eq!(hits("JAZZ", 5), vec![("Jazzy".into(), 2, 1), ("Jazz".into(), 1, 1), ("Acid Jazz".into(), 3, 2)]);
        assert_eq!(hits("jazz", 1).len(), 1);
        assert_eq!(hits("elec", 5), vec![("Électro".into(), 1, 1)]);
        assert_eq!(hits("طَرب", 5), vec![("طرب".into(), 1, 1)]);
        assert!(hits("zzz", 5).is_empty());
        for q in ["طرب", "طَرب"] {
            assert_eq!(lib.search(q, 5).unwrap().track_total, 1, "{q}");
        }
        // top result: a genre only when nothing else matches as well
        let top = |q: &str| lib.search(q, 5).unwrap().top.unwrap()["kind"].as_str().unwrap().to_string();
        assert_eq!((top("jazz"), top("electro")), ("artist".into(), "genre".into()));
        assert_eq!(lib.search("jazz", 5).unwrap().artist_total, 1);
        drop(lib);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Songs › Grouped through the real query path: album groups in album-artist order, starts returned with the
    /// view, and the quality chip / genre narrowing applied before grouping.
    #[test]
    fn songs_grouped_query() {
        use crate::library::{Library, SortKey, SortSpec};
        let dir = std::env::temp_dir().join(format!("xcmp-browse-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("library.db");
        let c = crate::db::open(&db).unwrap();
        c.execute("INSERT INTO sources(path, status) VALUES ('M:/', 'ok')", []).unwrap();
        c.execute_batch(
            "INSERT INTO artists(id, name, fold) VALUES (1, 'Beta', 'beta'), (2, 'Alpha', 'alpha');
             INSERT INTO genres(id, name, fold) VALUES (1, 'Rock', 'rock'), (2, 'Jazz', 'jazz');
             INSERT INTO albums(id, gkey, folder, title, artist_id, year) VALUES (10, 'b1', 'f', 'Zed', 1, 2001), (11, 'a1', 'f', 'Moon', 2, 1999), (12, 'a2', 'f', 'Apple', 2, 2010);",
        )
        .unwrap();
        // (id, album, track_no, codec, bits, rate)
        for (id, album, no, codec, bits, rate) in [(1, 10, 1, "FLAC", 16, 44100), (2, 10, 2, "FLAC", 24, 96000), (3, 11, 1, "MP3", 0, 44100), (4, 12, 2, "FLAC", 16, 44100), (5, 12, 1, "FLAC", 16, 44100)] {
            c.execute(
                "INSERT INTO tracks(id, source_id, path, mtime, size, title, duration_ms, added_at, album_id, track_no, codec, bit_depth, sample_rate)
                 VALUES (?1, 1, ?2, 0, 1, 't', 1000, 0, ?3, ?4, ?5, NULLIF(?6, 0), ?7)",
                params![id, format!("M:/{id}.x"), album, no, codec, bits, rate],
            )
            .unwrap();
        }
        c.execute_batch("INSERT INTO track_genres(track_id, genre_id, pos) VALUES (1, 1, 0), (1, 2, 1), (3, 2, 0);").unwrap();
        drop(c);
        let lib = Library::open(&db).unwrap();
        lib.rebuild().unwrap();
        let q = |key: SortKey, dir: i8, narrow: crate::library::Narrow| lib.query_browse(SortSpec { key, dir }, true, narrow, "", false, None, 0, 50).unwrap();
        let all = crate::library::Narrow::default();
        // Album artist: Alpha (Apple 2010, Moon 1999 by title) then Beta (Zed); tracks in disc / track order
        let v = q(SortKey::AlbumArtist, 1, all);
        assert_eq!(v.group_albums, vec![12, 11, 10]);
        assert_eq!(v.groups, vec![0, 2, 3]);
        assert_eq!(v.rows.iter().map(|r| r.id).collect::<Vec<_>>(), vec![5, 4, 3, 1, 2]);
        // Year, newest first
        assert_eq!(q(SortKey::Year, -1, all).group_albums, vec![12, 10, 11]);
        // Album title A–Z
        assert_eq!(q(SortKey::Album, 1, all).group_albums, vec![12, 11, 10]);
        // Hi-Res chip: only track 2 (24 bit / 96 kHz)
        let v = q(SortKey::AlbumArtist, 1, crate::library::Narrow { quality: 2, ..all });
        assert_eq!((v.count, v.group_albums.clone()), (1, vec![10]));
        // Lossless chip: album 10 keeps only its 16-bit track
        let v = q(SortKey::AlbumArtist, 1, crate::library::Narrow { quality: 1, ..all });
        assert_eq!((v.count, v.groups.clone(), v.group_albums.clone()), (3, vec![0, 2], vec![12, 10]));
        // Genre Jazz (tracks 1 and 3); no genre tag (2, 4, 5)
        assert_eq!(q(SortKey::AlbumArtist, 1, crate::library::Narrow { genre: Some(2), ..all }).count, 2);
        assert_eq!(q(SortKey::AlbumArtist, 1, crate::library::Narrow { genre: Some(0), ..all }).count, 3);
        // Group track ids for Shuffle: genre Jazz under the Lossy chip → track 3
        assert_eq!(lib.browse_track_ids(GroupKind::Genres, 2, 3), vec![3]);
        // Genre page (CR-10): Jazz holds albums 11 and 10, by artist (Alpha's Moon, then Beta's Zed)
        use crate::albums::{AlbumScope, AlbumSort, FormatFilter};
        let v = lib.albums_query_scoped(AlbumSort::Artist, 1, FormatFilter::All, None, AlbumScope::Genre(2), 0, 10);
        assert_eq!(v.rows.iter().map(|r| r.id).collect::<Vec<_>>(), vec![11, 10]);
        let p = lib.browse_group(GroupKind::Genres, 2).unwrap().unwrap();
        assert_eq!((p.row.name.as_deref(), p.row.tracks, p.row.albums, p.library_tracks, p.year_from, p.year_to), (Some("Jazz"), 2, 2, 5, Some(1999), Some(2001)));
        // Quality dropdown counts (R1): each is what its filter then lists, on Songs (tracks) and Albums (albums)
        for (kind, key, scope, tracks, albums) in [
            (GroupKind::Genres, 2, AlbumScope::Genre(2), [2, 1, 0, 1], [2, 1, 1, 1]), // album 10 is lossless and hi-res
            (GroupKind::Genres, 0, AlbumScope::Genre(0), [3, 2, 1, 0], [2, 2, 1, 0]),
            (GroupKind::Decades, -1, AlbumScope::Decade(-1), [5, 3, 1, 1], [3, 2, 1, 1]),
        ] {
            assert_eq!(lib.browse_group(kind, key).unwrap().unwrap().quality_counts, tracks);
            for (i, f) in [FormatFilter::All, FormatFilter::Lossless, FormatFilter::HiRes, FormatFilter::Lossy].into_iter().enumerate() {
                let narrow = match kind {
                    GroupKind::Genres => crate::library::Narrow { quality: i as u8, genre: Some(key), ..all },
                    _ => crate::library::Narrow { quality: i as u8, decade: Some(key as i32), ..all },
                };
                assert_eq!(q(SortKey::AlbumArtist, 1, narrow).count as u32, tracks[i]);
                let v = lib.albums_query_scoped(AlbumSort::Artist, 1, f, None, scope, 0, 10);
                assert_eq!((v.quality_counts, v.count as u32), (albums, albums[i]));
            }
        }
        // the whole library, and within one source
        assert_eq!(lib.albums_query(AlbumSort::Artist, 1, FormatFilter::Lossy, None, 0, 10).quality_counts, [3, 2, 1, 1]);
        assert_eq!(lib.albums_query(AlbumSort::Artist, 1, FormatFilter::All, Some(1), 0, 10).quality_counts, [3, 2, 1, 1]);
        assert_eq!(lib.albums_query(AlbumSort::Artist, 1, FormatFilter::All, Some(2), 0, 10).quality_counts, [0; 4]);
        // Decade page: no track has a year, so Unknown year holds every album; Year sort gives the years rail
        let v = lib.albums_query_scoped(AlbumSort::Year, 1, FormatFilter::All, None, AlbumScope::Decade(-1), 0, 10);
        assert_eq!(v.rail_kind, "years");
        assert_eq!(v.rail.iter().map(|r| r.label.as_str()).collect::<Vec<_>>(), vec!["1999", "2001", "2010"]);
        assert!(lib.browse_group(GroupKind::Decades, 1990).unwrap().is_none());
        // genre and decade pins (names of No genre tag and decades are the UI's)
        lib.pin_set("genre", 2, true).unwrap();
        lib.pin_set("decade", 1990, true).unwrap();
        lib.pin_set("genre", 0, true).unwrap();
        let pins: Vec<(String, i64, String)> = lib.pins().unwrap().into_iter().map(|p| (p.kind, p.id, p.name)).collect();
        assert_eq!(pins, vec![("genre".into(), 2, "Jazz".into()), ("decade".into(), 1990, String::new()), ("genre".into(), 0, String::new())]);
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod real_db {
    use super::*;
    /// XCMP_TEST_DB=<copy of a library.db>: every grouping and sort must sort without a panic.
    #[test]
    fn every_group_sort_on_a_real_library() {
        let Ok(p) = std::env::var("XCMP_TEST_DB") else { return };
        let lib = crate::library::Library::open(std::path::Path::new(&p)).unwrap();
        lib.rebuild().unwrap();
        for kind in [GroupKind::Artists, GroupKind::Genres, GroupKind::Decades] {
            for sort in [GroupSort::Name, GroupSort::Tracks, GroupSort::Albums, GroupSort::Artists, GroupSort::Length, GroupSort::Plays, GroupSort::LastPlayed] {
                for dir in [1, -1] {
                    for q in 0..4u8 {
                        eprintln!("{kind:?} {sort:?} {dir} q{q}");
                        lib.browse_groups(kind, q, sort, dir, "").unwrap();
                    }
                }
            }
        }
    }
}
