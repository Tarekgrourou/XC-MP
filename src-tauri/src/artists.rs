//! Artists (Stage 5C): an in-memory index of album artists (the directory and the sidebar tree list album
//! artists only), sorted views with an A–Z rail, and artist detail that also works for featured-only artists
//! (reached through search or "Go to artist"): own albums as the discography, then Top tracks / Tracks.

use crate::albums::{letter, AlbumRow, RailEntry};
use crate::library::{rail_ranks, Library, Row};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::rc::Rc;
use std::sync::{Arc, Mutex};
use std::time::Instant;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ArtistSort {
    Name,
    Plays,
    Recent,
    Added,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistRow {
    pub id: i64,
    pub name: String,
    pub albums: u32,
    pub tracks: u32,
    pub plays: u32,
    /// in Favorites (5D); set when the row is served
    pub favorite: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistViewInfo {
    pub view_id: u64,
    pub count: usize,
    pub total: usize,
    pub ms: f64,
    pub rail: Vec<RailEntry>,
    pub rows_start: usize,
    pub rows: Vec<ArtistRow>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistDetail {
    pub id: i64,
    pub name: String,
    /// albums with this artist as album artist (the discography), oldest first; may be empty
    pub albums: Vec<AlbumRow>,
    /// tracks credited to the artist (any position)
    pub tracks: u32,
    /// "top" (by plays) or "tracks" (no play history yet: first 10 in album order)
    pub list_kind: &'static str,
    pub list: Vec<Row>,
    pub favorite: bool,
}

pub struct ArtistIndex {
    ids: Vec<i64>,
    /// folded name per artist (favorites and pins refer to artists by it)
    fold: Vec<String>,
    rows: Vec<ArtistRow>,
    name_rank: Vec<u32>,
    last: Vec<u64>,
    added: Vec<u64>,
    sorts: Mutex<HashMap<(ArtistSort, i8), Arc<Vec<u32>>>>,
}

impl ArtistIndex {
    pub fn build(c: &Connection) -> rusqlite::Result<ArtistIndex> {
        // album artists, with the CR-04 fallback (albums.artist_id); counts: albums as album artist, credited tracks, plays of credited tracks
        let mut q = c.prepare(
            "SELECT ar.id, ar.name,
                    (SELECT COUNT(*) FROM albums al WHERE al.artist_id = ar.id),
                    (SELECT COUNT(*) FROM track_artists ta WHERE ta.artist_id = ar.id),
                    (SELECT MIN(t.added_at) FROM track_artists ta JOIN tracks t ON t.id = ta.track_id WHERE ta.artist_id = ar.id),
                    pe.n, pe.last, ar.fold
             FROM artists ar
             LEFT JOIN (SELECT ta.artist_id AS aid, COUNT(*) AS n, MAX(p.played_at) AS last
                        FROM play_events p JOIN track_artists ta ON ta.track_id = p.track_id GROUP BY ta.artist_id) pe ON pe.aid = ar.id
             WHERE EXISTS (SELECT 1 FROM albums al WHERE al.artist_id = ar.id)
             ORDER BY ar.id",
        )?;
        let (mut ids, mut rows, mut names, mut last, mut added, mut fold) = (Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new());
        let mut r = q.query([])?;
        while let Some(r) = r.next()? {
            let id: i64 = r.get(0)?;
            let name: String = r.get(1)?;
            names.push(Some(Rc::<str>::from(name.as_str())));
            added.push(r.get::<_, Option<i64>>(4)?.unwrap_or(0) as u64);
            last.push(r.get::<_, Option<i64>>(6)?.unwrap_or(0) as u64);
            rows.push(ArtistRow {
                id,
                name,
                albums: r.get::<_, i64>(2)? as u32,
                tracks: r.get::<_, i64>(3)? as u32,
                plays: r.get::<_, Option<i64>>(5)?.unwrap_or(0) as u32,
                favorite: false,
            });
            fold.push(r.get::<_, String>(7)?);
            ids.push(id);
        }
        Ok(ArtistIndex { name_rank: rail_ranks(&names), ids, fold, rows, last, added, sorts: Mutex::new(HashMap::new()) })
    }

    pub fn len(&self) -> usize {
        self.ids.len()
    }

    pub fn is_empty(&self) -> bool {
        self.ids.is_empty()
    }

    pub(crate) fn at(&self, p: usize, favs: &crate::collections::FavSets) -> ArtistRow {
        let mut r = self.rows[p].clone();
        r.favorite = favs.artists.contains(&self.fold[p]);
        r
    }

    /// Name ascending by default; counts and dates put "never" last; ties by name.
    fn sorted(&self, key: ArtistSort, dir: i8) -> Arc<Vec<u32>> {
        let dir = if dir < 0 { -1 } else { 1 };
        if let Some(hit) = self.sorts.lock().unwrap().get(&(key, dir)) {
            return hit.clone();
        }
        let p: Vec<u64> = match key {
            ArtistSort::Name => self.name_rank.iter().map(|v| *v as u64).collect(),
            ArtistSort::Plays => self.rows.iter().map(|r| if r.plays == 0 { u64::MAX } else { r.plays as u64 }).collect(),
            ArtistSort::Recent => self.last.iter().map(|v| if *v == 0 { u64::MAX } else { *v }).collect(),
            ArtistSort::Added => self.added.clone(),
        };
        let mut perm: Vec<u32> = (0..self.ids.len() as u32).collect();
        perm.sort_unstable_by(|&a, &b| {
            let (a, b) = (a as usize, b as usize);
            let primary = match (p[a] == u64::MAX, p[b] == u64::MAX) {
                (true, false) => std::cmp::Ordering::Greater,
                (false, true) => std::cmp::Ordering::Less,
                _ => if dir < 0 { p[b].cmp(&p[a]) } else { p[a].cmp(&p[b]) },
            };
            primary.then(self.name_rank[a].cmp(&self.name_rank[b])).then(self.ids[a].cmp(&self.ids[b]))
        });
        let perm = Arc::new(perm);
        self.sorts.lock().unwrap().insert((key, dir), perm.clone());
        perm
    }
}

#[derive(Default)]
pub struct ArtistViews {
    next: u64,
    /// artist ids: positions would mean other artists once the index is rebuilt
    map: HashMap<u64, Arc<Vec<i64>>>,
    order: std::collections::VecDeque<u64>,
}

impl Library {
    pub fn artists_query(&self, key: ArtistSort, dir: i8, filter: &str, block_start: usize, n: usize) -> ArtistViewInfo {
        self.artists_query_scoped(key, dir, filter, false, block_start, n)
    }

    /// `favorites`: only album artists in Favorites (featured-only favorites come from `favorite_artists`).
    pub fn artists_query_scoped(&self, key: ArtistSort, dir: i8, filter: &str, favorites: bool, block_start: usize, n: usize) -> ArtistViewInfo {
        let t0 = Instant::now();
        let Some(idx) = self.artist_index() else {
            return ArtistViewInfo { view_id: 0, count: 0, total: 0, ms: 0.0, rail: vec![], rows_start: 0, rows: vec![] };
        };
        let perm = idx.sorted(key, dir);
        let favs = self.favs.read().unwrap();
        let q = crate::identity::fold(filter.trim());
        let view: Arc<Vec<u32>> = if q.is_empty() && !favorites {
            perm
        } else {
            Arc::new(
                perm.iter()
                    .copied()
                    .filter(|p| (!favorites || favs.artists.contains(&idx.fold[*p as usize])) && (q.is_empty() || crate::identity::fold(&idx.rows[*p as usize].name).contains(&q)))
                    .collect(),
            )
        };
        // the rail follows the Name sort only
        let mut rail: Vec<RailEntry> = Vec::new();
        if key == ArtistSort::Name {
            for (i, p) in view.iter().enumerate() {
                let label = letter(Some(&idx.rows[*p as usize].name));
                if !rail.iter().any(|e| e.label == label) {
                    rail.push(RailEntry { label, index: i });
                }
            }
        }
        let view_id = {
            let mut v = self.artist_views.lock().unwrap();
            v.next += 1;
            let id = v.next;
            v.map.insert(id, Arc::new(view.iter().map(|p| idx.rows[*p as usize].id).collect()));
            v.order.push_back(id);
            while v.order.len() > 4 {
                let old = v.order.pop_front().unwrap();
                v.map.remove(&old);
            }
            id
        };
        let rows_start = if block_start < view.len() { block_start } else { 0 };
        let end = (rows_start + n).min(view.len());
        let rows = view[rows_start..end].iter().map(|p| idx.at(*p as usize, &favs)).collect();
        ArtistViewInfo { view_id, count: view.len(), total: idx.len(), ms: t0.elapsed().as_secs_f64() * 1000.0, rail, rows_start, rows }
    }

    /// One entry per place; None: that artist is gone since the view was made.
    pub fn artists_rows(&self, view_id: u64, start: usize, n: usize) -> Vec<Option<ArtistRow>> {
        let Some(idx) = self.artist_index() else { return vec![] };
        let Some(view) = self.artist_views.lock().unwrap().map.get(&view_id).cloned() else { return vec![] };
        let favs = self.favs.read().unwrap();
        view.iter().skip(start).take(n).map(|a| idx.ids.binary_search(a).ok().map(|p| idx.at(p, &favs))).collect()
    }

    /// Sidebar tree children: an artist's own albums, oldest first (albums without a year last).
    pub fn artist_albums(&self, id: i64) -> rusqlite::Result<Vec<AlbumRow>> {
        let ids: Vec<i64> = {
            let c = self.reader();
            let v = c.prepare_cached("SELECT id FROM albums WHERE artist_id = ?1")?.query_map(params![id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
            v
        };
        let Some(ai) = self.album_index() else { return Ok(vec![]) };
        let favs = self.favs.read().unwrap();
        let mut out: Vec<AlbumRow> = ids.iter().filter_map(|a| ai.get(*a, &favs)).collect();
        out.sort_by(|a, b| a.year.unwrap_or(i32::MAX).cmp(&b.year.unwrap_or(i32::MAX)).then(a.title.cmp(&b.title)));
        Ok(out)
    }

    /// Artist page. Works for any artist id (album artist or featured-only).
    pub fn artist_detail(&self, id: i64) -> rusqlite::Result<Option<ArtistDetail>> {
        let (name, fold, album_ids, top, ordered, tracks) = {
            let c = self.reader();
            let Some((name, fold)) = c.query_row("SELECT name, fold FROM artists WHERE id = ?1", params![id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))).ok() else {
                return Ok(None);
            };
            let album_ids: Vec<i64> = c
                .prepare_cached("SELECT id FROM albums WHERE artist_id = ?1")?
                .query_map(params![id], |r| r.get(0))?
                .collect::<rusqlite::Result<_>>()?;
            // top tracks: credited tracks by play count (played at least once)
            let top: Vec<i64> = c
                .prepare_cached(
                    "SELECT ta.track_id FROM track_artists ta JOIN play_events p ON p.track_id = ta.track_id
                     WHERE ta.artist_id = ?1 GROUP BY ta.track_id ORDER BY COUNT(*) DESC, MAX(p.played_at) DESC LIMIT 10",
                )?
                .query_map(params![id], |r| r.get(0))?
                .collect::<rusqlite::Result<_>>()?;
            // fallback: first 10 credited tracks in album order (year → album → disc → track)
            let ordered: Vec<i64> = c
                .prepare_cached(
                    "SELECT t.id FROM track_artists ta JOIN tracks t ON t.id = ta.track_id LEFT JOIN albums al ON al.id = t.album_id
                     WHERE ta.artist_id = ?1 GROUP BY t.id
                     ORDER BY COALESCE(al.year, 9999), al.title, COALESCE(t.disc, 1), t.track_no, t.path LIMIT 10",
                )?
                .query_map(params![id], |r| r.get(0))?
                .collect::<rusqlite::Result<_>>()?;
            let tracks: i64 = c.query_row("SELECT COUNT(DISTINCT track_id) FROM track_artists WHERE artist_id = ?1", params![id], |r| r.get(0))?;
            (name, fold, album_ids, top, ordered, tracks)
        };
        let mut albums: Vec<AlbumRow> = match self.album_index() {
            Some(ai) => {
                let favs = self.favs.read().unwrap();
                album_ids.iter().filter_map(|a| ai.get(*a, &favs)).collect()
            }
            None => vec![],
        };
        albums.sort_by(|a, b| a.year.unwrap_or(i32::MAX).cmp(&b.year.unwrap_or(i32::MAX)).then(a.title.cmp(&b.title)));
        let (list_kind, ids) = if top.is_empty() { ("tracks", ordered) } else { ("top", top) };
        let list = self.rows_by_ids(&ids)?;
        let favorite = self.favs.read().unwrap().artists.contains(&fold);
        Ok(Some(ArtistDetail { id, name, albums, tracks: tracks as u32, list_kind, list, favorite }))
    }
}
