//! Albums page (Stage 5B): an in-memory album index built next to the track index, sorted id lists per
//! sort key, filters (format, source), the A–Z / decade rail, and album detail.
//! Rows are fetched by position in a stored view (no OFFSET), like the track views.

use crate::library::{ranks, Library, Row, MISSING};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use std::rc::Rc;
use std::sync::{Arc, Mutex};
use std::time::Instant;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AlbumSort {
    Artist,
    Title,
    Year,
    Added,
    LastPlayed,
    Plays,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FormatFilter {
    All,
    Flac,
    /// any track above 48 kHz or above 16-bit
    HiRes,
    Lossy,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumRow {
    pub id: i64,
    /// album tag, or the folder name when the files have none
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist_id: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<i32>,
    pub tracks: u32,
    pub duration_sec: f64,
    pub compilation: bool,
    /// every track's source is offline (S-09)
    pub offline: bool,
    /// in Favorites (5D); set when the row is served
    pub favorite: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RailEntry {
    pub label: String,
    pub index: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumViewInfo {
    pub view_id: u64,
    pub count: usize,
    pub total: usize,
    pub ms: f64,
    /// "letters" | "decades" | "none"
    pub rail_kind: &'static str,
    pub rail: Vec<RailEntry>,
    pub rows_start: usize,
    pub rows: Vec<AlbumRow>,
    pub positions: [Option<usize>; 2],
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumTrack {
    #[serde(flatten)]
    pub row: Row,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub disc: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub track_no: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumDetail {
    #[serde(flatten)]
    pub album: AlbumRow,
    /// only when every track shares it
    #[serde(skip_serializing_if = "Option::is_none")]
    pub genre: Option<String>,
    /// quality badge: only when every playable track has the same known format (D-04)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
    /// formats differ between tracks: the tracklist shows them per row
    pub mixed_formats: bool,
    pub discs: u32,
    pub missing: u32,
    pub folder: String,
    pub tracks_list: Vec<AlbumTrack>,
}

pub struct AlbumIndex {
    ids: Vec<i64>,
    /// grouping key per album (favorites and pins refer to albums by it)
    gkey: Vec<String>,
    pos_of: HashMap<i64, u32>,
    rows: Vec<AlbumRow>,
    title_rank: Vec<u32>,
    artist_rank: Vec<u32>,
    year: Vec<u32>,
    added: Vec<u64>,
    last: Vec<u64>,
    plays: Vec<u32>,
    flac: Vec<bool>,
    hires: Vec<bool>,
    lossy: Vec<bool>,
    source: Vec<i64>,
    sorts: Mutex<HashMap<(AlbumSort, i8), Arc<Vec<u32>>>>,
}

const LOSSY: &str = "('MP3','AAC','Vorbis','Opus')";

impl AlbumIndex {
    pub fn build(c: &Connection) -> rusqlite::Result<AlbumIndex> {
        let sql = format!(
            "SELECT al.id, al.title, ar.id, ar.name, al.year, al.compilation, al.folder,
                    COUNT(t.id), SUM(COALESCE(t.duration_ms, 0)), MIN(t.added_at),
                    MAX(t.codec = 'FLAC'), MAX(COALESCE(t.sample_rate, 0) > 48000 OR COALESCE(t.bit_depth, 0) > 16),
                    MAX(t.codec IN {LOSSY}), MIN(t.source_id), MIN(s.status IN ('offline', 'not_found')),
                    pe.n, pe.last, al.gkey
             FROM albums al
             JOIN tracks t ON t.album_id = al.id
             JOIN sources s ON s.id = t.source_id
             LEFT JOIN artists ar ON ar.id = al.album_artist_id
             LEFT JOIN (SELECT t2.album_id AS aid, COUNT(*) AS n, MAX(p.played_at) AS last
                        FROM play_events p JOIN tracks t2 ON t2.id = p.track_id GROUP BY t2.album_id) pe ON pe.aid = al.id
             GROUP BY al.id
             ORDER BY al.id"
        );
        let mut q = c.prepare(&sql)?;
        let mut r = q.query([])?;
        let (mut ids, mut rows, mut gkey) = (Vec::new(), Vec::new(), Vec::new());
        let (mut titles, mut artists) = (Vec::new(), Vec::new());
        let (mut year, mut added, mut last, mut plays) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        let (mut flac, mut hires, mut lossy, mut source) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        while let Some(r) = r.next()? {
            let id: i64 = r.get(0)?;
            let folder: String = r.get(6)?;
            let title = r.get::<_, Option<String>>(1)?.unwrap_or_else(|| Path::new(&folder).file_name().map(|f| f.to_string_lossy().to_string()).unwrap_or(folder.clone()));
            let artist: Option<String> = r.get(3)?;
            let y: Option<i32> = r.get(4)?;
            titles.push(Some(Rc::<str>::from(title.as_str())));
            artists.push(artist.as_deref().map(Rc::<str>::from));
            year.push(y.map_or(MISSING, |v| v as u32));
            added.push(r.get::<_, Option<i64>>(9)?.unwrap_or(0) as u64);
            flac.push(r.get::<_, Option<bool>>(10)?.unwrap_or(false));
            hires.push(r.get::<_, Option<bool>>(11)?.unwrap_or(false));
            lossy.push(r.get::<_, Option<bool>>(12)?.unwrap_or(false));
            source.push(r.get::<_, i64>(13)?);
            plays.push(r.get::<_, Option<i64>>(15)?.unwrap_or(0) as u32);
            last.push(r.get::<_, Option<i64>>(16)?.unwrap_or(0) as u64);
            rows.push(AlbumRow {
                id,
                title,
                artist,
                artist_id: r.get(2)?,
                year: y,
                tracks: r.get::<_, i64>(7)? as u32,
                duration_sec: r.get::<_, Option<i64>>(8)?.unwrap_or(0) as f64 / 1000.0,
                compilation: r.get(5)?,
                offline: r.get::<_, Option<bool>>(14)?.unwrap_or(false),
                favorite: false,
            });
            gkey.push(r.get::<_, String>(17)?);
            ids.push(id);
        }
        let pos_of = ids.iter().enumerate().map(|(i, id)| (*id, i as u32)).collect();
        Ok(AlbumIndex {
            title_rank: ranks(&titles),
            artist_rank: ranks(&artists),
            ids,
            gkey,
            pos_of,
            rows,
            year,
            added,
            last,
            plays,
            flac,
            hires,
            lossy,
            source,
            sorts: Mutex::new(HashMap::new()),
        })
    }

    pub fn len(&self) -> usize {
        self.ids.len()
    }

    pub fn is_empty(&self) -> bool {
        self.ids.is_empty()
    }

    pub fn row(&self, id: i64) -> Option<&AlbumRow> {
        self.pos_of.get(&id).map(|p| &self.rows[*p as usize])
    }

    /// A row to serve, with its favorite flag from the live set.
    pub fn get(&self, id: i64, favs: &crate::collections::FavSets) -> Option<AlbumRow> {
        self.pos_of.get(&id).map(|p| self.at(*p as usize, favs))
    }

    pub(crate) fn at(&self, p: usize, favs: &crate::collections::FavSets) -> AlbumRow {
        let mut r = self.rows[p].clone();
        r.favorite = favs.albums.contains(&self.gkey[p]);
        r
    }

    pub(crate) fn gkey_of(&self, id: i64) -> Option<&str> {
        self.pos_of.get(&id).map(|p| self.gkey[*p as usize].as_str())
    }

    /// Sorted positions. Missing values last; ties: album artist → year → title → id.
    fn sorted(&self, key: AlbumSort, dir: i8) -> Arc<Vec<u32>> {
        let dir = if dir < 0 { -1 } else { 1 };
        if let Some(hit) = self.sorts.lock().unwrap().get(&(key, dir)) {
            return hit.clone();
        }
        let n = self.ids.len();
        // primary as u64 so dates fit; MISSING → u64::MAX
        let p: Vec<u64> = match key {
            AlbumSort::Artist => self.artist_rank.iter().map(|v| if *v == MISSING { u64::MAX } else { *v as u64 }).collect(),
            AlbumSort::Title => self.title_rank.iter().map(|v| *v as u64).collect(),
            AlbumSort::Year => self.year.iter().map(|v| if *v == MISSING { u64::MAX } else { *v as u64 }).collect(),
            AlbumSort::Added => self.added.clone(),
            AlbumSort::LastPlayed => self.last.iter().map(|v| if *v == 0 { u64::MAX } else { *v }).collect(),
            AlbumSort::Plays => self.plays.iter().map(|v| *v as u64).collect(),
        };
        let mut perm: Vec<u32> = (0..n as u32).collect();
        perm.sort_unstable_by(|&a, &b| {
            let (a, b) = (a as usize, b as usize);
            let (pa, pb) = (p[a], p[b]);
            let primary = match (pa == u64::MAX, pb == u64::MAX) {
                (true, false) => std::cmp::Ordering::Greater,
                (false, true) => std::cmp::Ordering::Less,
                _ => if dir < 0 { pb.cmp(&pa) } else { pa.cmp(&pb) },
            };
            primary
                .then(self.artist_rank[a].cmp(&self.artist_rank[b]))
                .then(self.year[a].cmp(&self.year[b]))
                .then(self.title_rank[a].cmp(&self.title_rank[b]))
                .then(self.ids[a].cmp(&self.ids[b]))
        });
        let perm = Arc::new(perm);
        self.sorts.lock().unwrap().insert((key, dir), perm.clone());
        perm
    }

    /// The rail follows the sort: letters for name sorts, decades for Year, none for counts and dates.
    fn rail(&self, key: AlbumSort, view: &[u32]) -> (&'static str, Vec<RailEntry>) {
        let kind = match key {
            AlbumSort::Artist | AlbumSort::Title => "letters",
            AlbumSort::Year => "decades",
            _ => return ("none", vec![]),
        };
        let mut out: Vec<RailEntry> = Vec::new();
        for (i, p) in view.iter().enumerate() {
            let row = &self.rows[*p as usize];
            let label = if kind == "decades" {
                match row.year {
                    Some(y) => format!("{}s", y / 10 * 10),
                    None => "…".into(),
                }
            } else {
                let name = if key == AlbumSort::Title { Some(row.title.as_str()) } else { row.artist.as_deref() };
                letter(name)
            };
            if out.last().is_none_or(|e| e.label != label) && !out.iter().any(|e| e.label == label) {
                out.push(RailEntry { label, index: i });
            }
        }
        (kind, out)
    }
}

/// Rail letter: A–Z for Latin letters (accents folded), "#" for digits and symbols, "…" for other scripts.
pub(crate) fn letter(name: Option<&str>) -> String {
    let Some(name) = name else { return "…".into() };
    let folded = crate::identity::fold(name);
    match folded.chars().find(|c| !c.is_whitespace()) {
        Some(c) if c.is_ascii_alphabetic() => c.to_ascii_uppercase().to_string(),
        Some(c) if c.is_ascii() => "#".into(),
        Some(_) => "…".into(),
        None => "#".into(),
    }
}

pub struct AlbumViews {
    next: u64,
    map: HashMap<u64, Arc<Vec<u32>>>,
    order: std::collections::VecDeque<u64>,
}

impl Default for AlbumViews {
    fn default() -> Self {
        AlbumViews { next: 1, map: HashMap::new(), order: Default::default() }
    }
}

impl Library {
    pub fn albums_query(&self, key: AlbumSort, dir: i8, format: FormatFilter, source: Option<i64>, block_start: usize, n: usize) -> AlbumViewInfo {
        self.albums_query_scoped(key, dir, format, source, false, block_start, n)
    }

    /// `favorites`: only albums in Favorites (Favorites → Albums).
    #[allow(clippy::too_many_arguments)]
    pub fn albums_query_scoped(&self, key: AlbumSort, dir: i8, format: FormatFilter, source: Option<i64>, favorites: bool, block_start: usize, n: usize) -> AlbumViewInfo {
        self.albums_query_locating(key, dir, format, source, favorites, block_start, n, [None; 2])
    }

    /// Locate saved album IDs in the same filtered and ordered snapshot as this page.
    #[allow(clippy::too_many_arguments)]
    pub fn albums_query_locating(&self, key: AlbumSort, dir: i8, format: FormatFilter, source: Option<i64>, favorites: bool, block_start: usize, n: usize, locate: [Option<i64>; 2]) -> AlbumViewInfo {
        let t0 = Instant::now();
        let Some(idx) = self.album_index() else {
            return AlbumViewInfo { view_id: 0, count: 0, total: 0, ms: 0.0, rail_kind: "none", rail: vec![], rows_start: 0, rows: vec![], positions: [None; 2] };
        };
        let perm = idx.sorted(key, dir);
        let favs = self.favs.read().unwrap();
        let keep = |p: usize| {
            (!favorites || favs.albums.contains(&idx.gkey[p])) &&
            (match format {
                FormatFilter::All => true,
                FormatFilter::Flac => idx.flac[p],
                FormatFilter::HiRes => idx.hires[p],
                FormatFilter::Lossy => idx.lossy[p],
            }) && source.is_none_or(|s| idx.source[p] == s)
        };
        let view: Arc<Vec<u32>> = if format == FormatFilter::All && source.is_none() && !favorites { perm } else { Arc::new(perm.iter().copied().filter(|p| keep(*p as usize)).collect()) };
        let (rail_kind, rail) = idx.rail(key, &view);
        let view_id = {
            let mut v = self.album_views.lock().unwrap();
            let id = v.next;
            v.next += 1;
            v.map.insert(id, view.clone());
            v.order.push_back(id);
            while v.order.len() > 4 {
                let old = v.order.pop_front().unwrap();
                v.map.remove(&old);
            }
            id
        };
        let rows_start = if block_start < view.len() { block_start } else { 0 };
        let rows = rows_at(&idx, &view, rows_start, n, &favs);
        let positions = locate.map(|id| {
            let slot = idx.pos_of.get(&id?)?;
            view.iter().position(|p| p == slot)
        });
        AlbumViewInfo { view_id, count: view.len(), total: idx.len(), ms: t0.elapsed().as_secs_f64() * 1000.0, rail_kind, rail, rows_start, rows, positions }
    }

    pub fn albums_rows(&self, view_id: u64, start: usize, n: usize) -> Vec<AlbumRow> {
        let Some(idx) = self.album_index() else { return vec![] };
        let Some(view) = self.album_views.lock().unwrap().map.get(&view_id).cloned() else { return vec![] };
        rows_at(&idx, &view, start, n, &self.favs.read().unwrap())
    }

    /// Album page / preview: header facts and the tracklist in album order (disc → track).
    pub fn album_detail(&self, id: i64) -> rusqlite::Result<Option<AlbumDetail>> {
        let Some(idx) = self.album_index() else { return Ok(None) };
        let Some(album) = idx.get(id, &self.favs.read().unwrap()) else { return Ok(None) };
        let (order, folder, genres, missing): (Vec<(i64, Option<i64>, Option<i64>)>, String, Vec<Option<String>>, u32) = {
            let c = self.reader();
            let folder: String = c.query_row("SELECT folder FROM albums WHERE id = ?1", params![id], |r| r.get(0))?;
            let mut st = c.prepare_cached(
                "SELECT t.id, t.disc, t.track_no, g.name, t.missing FROM tracks t LEFT JOIN genres g ON g.id = t.genre_id
                 WHERE t.album_id = ?1 ORDER BY COALESCE(t.disc, 1), t.track_no, t.path, t.id",
            )?;
            let mut order = Vec::new();
            let mut genres = Vec::new();
            let mut missing = 0;
            let mut q = st.query(params![id])?;
            while let Some(r) = q.next()? {
                order.push((r.get(0)?, r.get(1)?, r.get(2)?));
                genres.push(r.get(3)?);
                if r.get::<_, bool>(4)? {
                    missing += 1;
                }
            }
            (order, folder, genres, missing)
        };
        let ids: Vec<i64> = order.iter().map(|o| o.0).collect();
        let rows = self.rows_by_ids(&ids)?;
        let genre = genres.first().cloned().flatten().filter(|g| genres.iter().all(|x| x.as_deref() == Some(g.as_str())));
        let formats: std::collections::BTreeSet<String> = rows.iter().filter(|r| !r.unsupported).filter_map(|r| r.format.clone()).collect();
        let unknown = rows.iter().any(|r| !r.unsupported && r.format.is_none());
        let mixed_formats = formats.len() > 1;
        let format = if formats.len() == 1 && !unknown { formats.into_iter().next() } else { None };
        let discs = order.iter().filter_map(|o| o.1).max().unwrap_or(1).max(1) as u32;
        let tracks_list = rows.into_iter().zip(order).map(|(row, (_, disc, track_no))| AlbumTrack { row, disc, track_no }).collect();
        Ok(Some(AlbumDetail { album, genre, format, mixed_formats, discs, missing, folder, tracks_list }))
    }
}

fn rows_at(idx: &AlbumIndex, view: &[u32], start: usize, n: usize, favs: &crate::collections::FavSets) -> Vec<AlbumRow> {
    let end = (start + n).min(view.len());
    if start >= end {
        return vec![];
    }
    view[start..end].iter().map(|p| idx.at(*p as usize, favs)).collect()
}

#[cfg(test)]
mod tests {
    use super::letter;

    #[test]
    fn rail_letters() {
        assert_eq!(letter(Some("Ásgeir")), "A");
        assert_eq!(letter(Some("10cc")), "#");
        assert_eq!(letter(Some("ليل")), "…");
        assert_eq!(letter(None), "…");
    }
}
