//! Albums page (Stage 5B): an in-memory album index built next to the track index, sorted id lists per
//! sort key, filters (format, source), the A–Z / decade rail, and album detail.
//! Rows are fetched by position in a stored view (no OFFSET), like the track views.

use crate::library::{rail_ranks, Library, Row, MISSING};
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
    /// Quality (CR-03, CR-05): an album is in a class when any of its tracks is. "flac" is the 1.0 prefs value.
    #[serde(alias = "flac")]
    Lossless,
    HiRes,
    Lossy,
}

/// Which albums a view holds: every album, Favorites → Albums, or a genre / decade page (CR-10). Genre and
/// decade membership is the Browse groups' (an album is under every genre or decade any of its tracks carries);
/// 0 = No genre tag, -1 = Unknown year.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "camelCase", tag = "kind", content = "key")]
pub enum AlbumScope {
    #[default]
    All,
    Favorites,
    Genre(i64),
    Decade(i32),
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
    /// List view (CR-05): format as plain text when every track shares it (D-04), the genre when every track
    /// shares it, the source of the first track, first added (unix ms) and counted plays
    #[serde(skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
    /// 1.3-Q (E14 alist): the shared format is hi-res, so the List fills its badge in ink
    pub hi_res: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub genre: Option<String>,
    pub source_id: i64,
    pub added: i64,
    pub plays: u32,
    /// 1.1 (CR-08) display-only average of rated tracks, one decimal; absent when none is rated
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rating_avg: Option<f32>,
    pub rated: u32,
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
    /// Quality dropdown (R1): albums of this scope and source per class, whatever the active one: all, lossless,
    /// hi-res, lossy. An album is in every class it has a track of, so the classes can add up to more than all.
    pub quality_counts: [u32; 4],
    pub ms: f64,
    /// "letters" | "decades" | "years" (Year sort on a decade page) | "none"
    pub rail_kind: &'static str,
    pub rail: Vec<RailEntry>,
    pub rows_start: usize,
    pub rows: Vec<AlbumRow>,
    /// where the albums asked for in `locate` are in this view, in that order
    pub positions: Vec<Option<usize>>,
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
    /// that genre's id (link to its page, CR-10)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub genre_id: Option<i64>,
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
    pub(crate) pos_of: HashMap<i64, u32>,
    pub(crate) rows: Vec<AlbumRow>,
    pub(crate) title_rank: Vec<u32>,
    pub(crate) artist_rank: Vec<u32>,
    pub(crate) year: Vec<u32>,
    added: Vec<u64>,
    last: Vec<u64>,
    plays: Vec<u32>,
    lossless: Vec<bool>,
    hires: Vec<bool>,
    lossy: Vec<bool>,
    source: Vec<i64>,
    sorts: Mutex<HashMap<(AlbumSort, i8), Arc<Vec<u32>>>>,
}

impl AlbumIndex {
    pub fn build(c: &Connection) -> rusqlite::Result<AlbumIndex> {
        let q = crate::classify::QUALITY_SQL;
        let sql = format!(
            "SELECT al.id, al.title, ar.id, ar.name, al.year, al.compilation, al.folder,
                    COUNT(t.id), SUM(COALESCE(t.duration_ms, 0)), MIN(t.added_at),
                    MAX(({q}) = 'lossless'), MAX(({q}) = 'hires'),
                    MAX(({q}) = 'lossy'), MIN(t.source_id), MIN(s.status IN ('offline', 'not_found')),
                    pe.n, pe.last, al.gkey,
                    COUNT(t.codec) = COUNT(t.id) AND COUNT(DISTINCT t.codec) = 1, MIN(t.codec),
                    MIN(t.sample_rate) IS MAX(t.sample_rate) AND COUNT(t.sample_rate) IN (0, COUNT(t.id)), MIN(t.sample_rate),
                    MIN(t.bit_depth) IS MAX(t.bit_depth) AND COUNT(t.bit_depth) IN (0, COUNT(t.id)), MIN(t.bit_depth),
                    MIN(t.bitrate) IS MAX(t.bitrate) AND COUNT(t.bitrate) IN (0, COUNT(t.id)), MIN(t.bitrate),
                    CASE WHEN COUNT(t.genre_id) = COUNT(t.id) AND COUNT(DISTINCT t.genre_id) = 1 THEN MIN(g.name) END
             FROM albums al
             JOIN tracks t ON t.album_id = al.id
             JOIN sources s ON s.id = t.source_id
             LEFT JOIN genres g ON g.id = t.genre_id
             LEFT JOIN artists ar ON ar.id = al.artist_id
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
        let (mut lossless, mut hires, mut lossy, mut source) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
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
            lossless.push(r.get::<_, Option<bool>>(10)?.unwrap_or(false));
            hires.push(r.get::<_, Option<bool>>(11)?.unwrap_or(false));
            lossy.push(r.get::<_, Option<bool>>(12)?.unwrap_or(false));
            source.push(r.get::<_, i64>(13)?);
            plays.push(r.get::<_, Option<i64>>(15)?.unwrap_or(0) as u32);
            last.push(r.get::<_, Option<i64>>(16)?.unwrap_or(0) as u64);
            // album format: the shared codec, with rate / depth / bitrate only when every track shares them
            let format = if r.get::<_, Option<bool>>(18)?.unwrap_or(false) {
                let same = |i: usize| -> rusqlite::Result<Option<i64>> { Ok(if r.get::<_, Option<bool>>(i)?.unwrap_or(false) { r.get(i + 1)? } else { None }) };
                let codec: Option<String> = r.get(19)?;
                let (sr, bd, br) = (same(20)?, same(22)?, same(24)?);
                let lossless_codec = matches!(codec.as_deref(), Some("FLAC" | "ALAC" | "WAV" | "AIFF" | "WavPack" | "APE"));
                match (lossless_codec, sr, bd) {
                    // lossless without one shared rate and depth: no label rather than a misleading one
                    (true, None, _) | (true, _, None) => codec.clone(),
                    _ => crate::library::format_label(codec.as_deref(), sr, bd, br),
                }
            } else {
                None
            };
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
                hi_res: false,
                format,
                genre: r.get(26)?,
                source_id: r.get(13)?,
                added: r.get::<_, Option<i64>>(9)?.unwrap_or(0),
                plays: r.get::<_, Option<i64>>(15)?.unwrap_or(0) as u32,
                rating_avg: None,
                rated: 0,
            });
            gkey.push(r.get::<_, String>(17)?);
            ids.push(id);
        }
        let pos_of = ids.iter().enumerate().map(|(i, id)| (*id, i as u32)).collect();
        Ok(AlbumIndex {
            // CR-11: name sorts follow the letter rail (# after Z, Unknown last)
            title_rank: rail_ranks(&titles),
            artist_rank: rail_ranks(&artists),
            ids,
            gkey,
            pos_of,
            rows,
            year,
            added,
            last,
            plays,
            lossless,
            hires,
            lossy,
            source,
            sorts: Mutex::new(HashMap::new()),
        })
    }

    pub fn len(&self) -> usize {
        self.ids.len()
    }

    pub fn ids(&self) -> &[i64] {
        &self.ids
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
        // fill only when the badge names one shared resolution ("FLAC 24/96"): then one hi-res track means all are;
        // a bare "FLAC" can mix 16/44.1 and 24/96 tracks
        r.hi_res = self.hires[p] && r.format.as_deref().is_some_and(|f| f.contains('/'));
        if let Some((sum, n)) = favs.album_ratings.get(&r.id).filter(|x| x.1 > 0) {
            r.rating_avg = Some((*sum as f32 / *n as f32 * 10.0).round() / 10.0);
            r.rated = *n;
        }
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
    fn rail(&self, key: AlbumSort, view: &[u32], years: bool) -> (&'static str, Vec<RailEntry>) {
        let kind = match key {
            AlbumSort::Artist | AlbumSort::Title => "letters",
            AlbumSort::Year if years => "years",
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
            } else if kind == "years" {
                row.year.map_or_else(|| "…".into(), |y| y.to_string())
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

/// Rail letter (CR-11): A–Z with accents folded, "#" for everything else, "?" for no name (Unknown artist).
pub(crate) fn letter(name: Option<&str>) -> String {
    crate::classify::rail_label(name)
}

pub struct AlbumViews {
    next: u64,
    /// album ids: positions would mean other albums once the index is rebuilt
    map: HashMap<u64, Arc<Vec<i64>>>,
    order: std::collections::VecDeque<u64>,
}

impl Default for AlbumViews {
    fn default() -> Self {
        AlbumViews { next: 1, map: HashMap::new(), order: Default::default() }
    }
}

impl Library {
    pub fn albums_query(&self, key: AlbumSort, dir: i8, format: FormatFilter, source: Option<i64>, block_start: usize, n: usize) -> AlbumViewInfo {
        self.albums_query_scoped(key, dir, format, source, AlbumScope::All, block_start, n)
    }

    /// `scope`: every album, Favorites → Albums, or a genre / decade page.
    #[allow(clippy::too_many_arguments)]
    pub fn albums_query_scoped(&self, key: AlbumSort, dir: i8, format: FormatFilter, source: Option<i64>, scope: AlbumScope, block_start: usize, n: usize) -> AlbumViewInfo {
        self.albums_query_locating(key, dir, format, source, scope, block_start, n, &[])
    }

    /// Locate saved album IDs in the same filtered and ordered snapshot as this page.
    #[allow(clippy::too_many_arguments)]
    pub fn albums_query_locating(&self, key: AlbumSort, dir: i8, format: FormatFilter, source: Option<i64>, scope: AlbumScope, block_start: usize, n: usize, locate: &[Option<i64>]) -> AlbumViewInfo {
        let t0 = Instant::now();
        let Some(idx) = self.album_index() else {
            return AlbumViewInfo { view_id: 0, count: 0, total: 0, quality_counts: [0; 4], ms: 0.0, rail_kind: "none", rail: vec![], rows_start: 0, rows: vec![], positions: vec![] };
        };
        let perm = idx.sorted(key, dir);
        let favs = self.favs.read().unwrap();
        let favorites = scope == AlbumScope::Favorites;
        // genre / decade page: the group's albums (positions in the album index)
        let member: Option<Vec<bool>> = match scope {
            AlbumScope::Genre(_) | AlbumScope::Decade(_) => {
                let mut m = vec![false; idx.len()];
                for a in self.group_albums(scope) {
                    if let Some(p) = idx.pos_of.get(&a) {
                        m[*p as usize] = true;
                    }
                }
                Some(m)
            }
            _ => None,
        };
        let in_scope = |p: usize| (!favorites || favs.albums.contains(&idx.gkey[p])) && member.as_ref().is_none_or(|m| m[p]) && source.is_none_or(|s| idx.source[p] == s);
        let in_class = |p: usize| match format {
            FormatFilter::All => true,
            FormatFilter::Lossless => idx.lossless[p],
            FormatFilter::HiRes => idx.hires[p],
            FormatFilter::Lossy => idx.lossy[p],
        };
        let mut quality_counts = [0u32; 4];
        for p in (0..idx.len()).filter(|p| in_scope(*p)) {
            for (n, hit) in quality_counts.iter_mut().zip([true, idx.lossless[p], idx.hires[p], idx.lossy[p]]) {
                *n += hit as u32;
            }
        }
        let view: Arc<Vec<u32>> = if format == FormatFilter::All && source.is_none() && scope == AlbumScope::All { perm } else { Arc::new(perm.iter().copied().filter(|p| in_class(*p as usize) && in_scope(*p as usize)).collect()) };
        let (rail_kind, rail) = idx.rail(key, &view, matches!(scope, AlbumScope::Decade(_)));
        let view_id = {
            let mut v = self.album_views.lock().unwrap();
            let id = v.next;
            v.next += 1;
            v.map.insert(id, Arc::new(view.iter().map(|p| idx.ids[*p as usize]).collect()));
            v.order.push_back(id);
            while v.order.len() > 4 {
                let old = v.order.pop_front().unwrap();
                v.map.remove(&old);
            }
            id
        };
        let rows_start = if block_start < view.len() { block_start } else { 0 };
        let rows = rows_at(&idx, &view, rows_start, n, &favs);
        let positions = locate
            .iter()
            .map(|id| {
                let slot = idx.pos_of.get(&(*id)?)?;
                view.iter().position(|p| p == slot)
            })
            .collect();
        AlbumViewInfo { view_id, count: view.len(), total: idx.len(), quality_counts, ms: t0.elapsed().as_secs_f64() * 1000.0, rail_kind, rail, rows_start, rows, positions }
    }

    /// Album ids and their track ids for a selection in an album view (grid / list Select all, Ctrl / Shift
    /// clicks): `positions` in the view, or every album when None. Albums in view order, tracks in album order.
    pub fn albums_selection(&self, view_id: u64, positions: Option<Vec<u32>>) -> (Vec<i64>, Vec<i64>) {
        let Some(aidx) = self.album_index() else { return (vec![], vec![]) };
        let Some(view) = self.album_views.lock().unwrap().map.get(&view_id).cloned() else { return (vec![], vec![]) };
        let album_ids: Vec<i64> = match positions {
            Some(mut ps) => {
                ps.sort_unstable();
                ps.dedup();
                ps.iter().filter_map(|i| view.get(*i as usize)).copied().filter(|a| aidx.pos_of.contains_key(a)).collect()
            }
            None => view.iter().copied().filter(|a| aidx.pos_of.contains_key(a)).collect(),
        };
        let Some(idx) = self.index.read().unwrap().clone() else { return (album_ids, vec![]) };
        let slot: HashMap<i64, usize> = album_ids.iter().enumerate().map(|(i, a)| (*a, i)).collect();
        let mut per: Vec<Vec<i64>> = vec![Vec::new(); album_ids.len()];
        // library order keeps disc → track inside an album
        for p in idx.library_order().iter() {
            if let Some(i) = slot.get(&idx.album_of[*p as usize]) {
                per[*i].push(idx.ids[*p as usize]);
            }
        }
        (album_ids, per.concat())
    }

    /// One entry per place; None: that album is gone since the view was made.
    pub fn albums_rows(&self, view_id: u64, start: usize, n: usize) -> Vec<Option<AlbumRow>> {
        let Some(idx) = self.album_index() else { return vec![] };
        let Some(view) = self.album_views.lock().unwrap().map.get(&view_id).cloned() else { return vec![] };
        let favs = self.favs.read().unwrap();
        view.iter().skip(start).take(n).map(|a| idx.pos_of.get(a).map(|p| idx.at(*p as usize, &favs))).collect()
    }

    /// Album page / preview: header facts and the tracklist in album order (disc → track).
    pub fn album_detail(&self, id: i64) -> rusqlite::Result<Option<AlbumDetail>> {
        let Some(idx) = self.album_index() else { return Ok(None) };
        let Some(album) = idx.get(id, &self.favs.read().unwrap()) else { return Ok(None) };
        let (order, folder, genres, missing): (Vec<(i64, Option<i64>, Option<i64>)>, String, Vec<(Option<i64>, Option<String>)>, u32) = {
            let c = self.reader();
            let folder: String = c.query_row("SELECT folder FROM albums WHERE id = ?1", params![id], |r| r.get(0))?;
            let mut st = c.prepare_cached(
                "SELECT t.id, t.disc, t.track_no, g.name, t.missing, g.id FROM tracks t LEFT JOIN genres g ON g.id = t.genre_id
                 WHERE t.album_id = ?1 ORDER BY COALESCE(t.disc, 1), t.track_no, t.path, t.id",
            )?;
            let mut order = Vec::new();
            let mut genres = Vec::new();
            let mut missing = 0;
            let mut q = st.query(params![id])?;
            while let Some(r) = q.next()? {
                order.push((r.get(0)?, r.get(1)?, r.get(2)?));
                genres.push((r.get(5)?, r.get(3)?));
                if r.get::<_, bool>(4)? {
                    missing += 1;
                }
            }
            (order, folder, genres, missing)
        };
        let ids: Vec<i64> = order.iter().map(|o| o.0).collect();
        let rows = self.rows_by_ids(&ids)?;
        let shared = genres.first().cloned().filter(|g| g.0.is_some() && genres.iter().all(|x| x.0 == g.0));
        let (genre_id, genre) = shared.map_or((None, None), |g| (g.0, g.1));
        let formats: std::collections::BTreeSet<String> = rows.iter().filter(|r| !r.unsupported).filter_map(|r| r.format.clone()).collect();
        let unknown = rows.iter().any(|r| !r.unsupported && r.format.is_none());
        let mixed_formats = formats.len() > 1;
        let format = if formats.len() == 1 && !unknown { formats.into_iter().next() } else { None };
        let discs = order.iter().filter_map(|o| o.1).max().unwrap_or(1).max(1) as u32;
        let tracks_list = rows.into_iter().zip(order).map(|(row, (_, disc, track_no))| AlbumTrack { row, disc, track_no }).collect();
        Ok(Some(AlbumDetail { album, genre, genre_id, format, mixed_formats, discs, missing, folder, tracks_list }))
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
    use super::*;

    /// CR-05: Quality uses the CR-03 classes (an album is in a class when any track is); List columns.
    #[test]
    fn quality_classes_and_list_fields() {
        let dir = std::env::temp_dir().join(format!("xcmp-albums-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let c = crate::db::open(&dir.join("library.db")).unwrap();
        c.execute_batch(
            "INSERT INTO sources(id, path, status) VALUES (1, 'M:/', 'ok');
             INSERT INTO genres(id, name, fold) VALUES (1, 'Rock', 'rock'), (2, 'Jazz', 'jazz');
             INSERT INTO albums(id, gkey, folder, title, year) VALUES (1, 'a', 'f', 'ALAC CD', 2000), (2, 'b', 'f', 'Mixed', 2001), (3, 'c', 'f', 'MP3s', 2002), (4, 'd', 'f', 'Odd', 2003);",
        )
        .unwrap();
        // (id, album, codec, bits, rate, bitrate, genre)
        for (id, album, codec, bits, rate, br, genre) in [
            (1, 1, Some("ALAC"), 16, 44100, 0, 1),
            (2, 1, Some("ALAC"), 16, 44100, 0, 1),
            (3, 2, Some("FLAC"), 24, 96000, 0, 1),
            (4, 2, Some("MP3"), 0, 44100, 320, 2),
            (5, 3, Some("MP3"), 0, 44100, 320, 0),
            (6, 3, Some("MP3"), 0, 44100, 256, 0),
            (7, 4, Some("WavPack"), 16, 44100, 0, 0),
            (8, 4, None, 0, 0, 0, 0),
        ] {
            c.execute(
                "INSERT INTO tracks(id, source_id, path, mtime, size, title, duration_ms, added_at, album_id, codec, bit_depth, sample_rate, bitrate, genre_id)
                 VALUES (?1, 1, ?2, 0, 1, 't', 1000, 5, ?3, ?4, NULLIF(?5, 0), NULLIF(?6, 0), NULLIF(?7, 0), NULLIF(?8, 0))",
                params![id, format!("M:/{id}"), album, codec, bits, rate, br, genre],
            )
            .unwrap();
        }
        let idx = AlbumIndex::build(&c).unwrap();
        let at = |id: i64| idx.pos_of[&id] as usize;
        // ALAC counts as Lossless (1.0 matched FLAC only); WavPack / unknown get no class
        assert!(idx.lossless[at(1)] && !idx.hires[at(1)]);
        assert!(idx.hires[at(2)] && idx.lossy[at(2)] && !idx.lossless[at(2)]);
        assert!(idx.lossy[at(3)]);
        assert!(!idx.lossless[at(4)] && !idx.hires[at(4)] && !idx.lossy[at(4)]);
        // format as plain text only when shared; genre only when every track has the same one
        let row = |id: i64| idx.row(id).unwrap();
        assert_eq!(row(1).format.as_deref(), Some("ALAC 16/44.1"));
        assert_eq!(row(1).genre.as_deref(), Some("Rock"));
        assert_eq!(row(2).format, None);
        assert_eq!(row(2).genre, None);
        assert_eq!(row(3).format.as_deref(), Some("MP3"));
        assert_eq!(row(4).format, None);
        assert_eq!((row(1).source_id, row(1).added, row(1).plays), (1, 5, 0));
        // the 1.0 prefs value still parses
        assert_eq!(serde_json::from_str::<FormatFilter>("\"flac\"").unwrap(), FormatFilter::Lossless);
    }

    #[test]
    fn rail_letters() {
        assert_eq!(letter(Some("Ásgeir")), "A");
        assert_eq!(letter(Some("10cc")), "#");
        assert_eq!(letter(Some("ليل")), "#");
        assert_eq!(letter(None), "?");
    }
}
