//! Library views for the UI: same contract as the Stage 2 worker (query → count + first rows, rows, ids).
//! - Sort: collation ranks (ICU4X) held in memory, sorted id lists cached per column.
//! - Filter: FTS5 trigram for tokens of 3+ characters; folded in-memory scan for shorter tokens and CJK.
//! - Rows: one `WHERE t.id IN rarray(?)` (primary-key lookups, no OFFSET).

use crate::db;
use crate::identity::fold;
use icu_collator::options::{CollatorOptions, Strength};
use icu_collator::preferences::CollationNumericOrdering;
use icu_collator::{Collator, CollatorPreferences};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::{Arc, Mutex, RwLock};
use std::time::Instant;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SortKey {
    Title,
    Artist,
    Album,
    Year,
    Duration,
    Format,
}

#[derive(Debug, Clone, Copy, Deserialize)]
pub struct SortSpec {
    pub key: SortKey,
    pub dir: i8,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Row {
    pub id: i64,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub album: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<i32>,
    pub duration_sec: f64,
    /// Quality badge text; absent when unknown (D-04). For unsupported files: the format from the extension.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
    pub favorite: bool,
    pub missing: bool,
    pub unsupported: bool,
    pub offline: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewInfo {
    pub view_id: u64,
    pub count: usize,
    pub total: usize,
    pub ms: f64,
    pub sort_ms: f64,
    pub filter_ms: f64,
    pub sort_cached: bool,
    /// "fts" | "fts+memory" | "memory" | "none"
    pub filter_path: &'static str,
    pub rows_start: usize,
    pub rows: Vec<Row>,
}

const MISSING: u32 = u32::MAX;

struct Index {
    ids: Vec<i64>,
    pos_of: HashMap<i64, u32>,
    title_rank: Vec<u32>,
    artist_rank: Vec<u32>,
    album_rank: Vec<u32>,
    format_rank: Vec<u32>,
    year: Vec<u32>,
    duration: Vec<u32>,
    disc: Vec<u32>,
    track: Vec<u32>,
    /// source offline (S-09)
    offline: Vec<bool>,
    /// "title \u{1} artist \u{1} album", folded. The separator keeps a token from matching across fields.
    all_fold: Vec<String>,
    sorts: Mutex<HashMap<(SortKey, i8), Arc<Vec<u32>>>>,
}

pub fn format_label(codec: Option<&str>, sample_rate: Option<i64>, bit_depth: Option<i64>, bitrate: Option<i64>) -> Option<String> {
    let codec = codec?;
    let lossless = matches!(codec, "FLAC" | "ALAC" | "WAV" | "AIFF" | "WavPack" | "APE");
    if lossless {
        if let (Some(b), Some(sr)) = (bit_depth, sample_rate) {
            let khz = sr as f64 / 1000.0;
            let khz = if (khz - khz.round()).abs() < 1e-9 { format!("{}", khz as i64) } else { format!("{khz:.1}") };
            return Some(format!("{codec} {b}/{khz}"));
        }
    } else if let Some(br) = bitrate.filter(|b| *b > 0) {
        return Some(format!("{codec} {br}"));
    }
    Some(codec.to_string())
}

fn collator() -> icu_collator::CollatorBorrowed<'static> {
    let mut prefs = CollatorPreferences::default();
    prefs.numeric_ordering = Some(CollationNumericOrdering::True);
    let mut opts = CollatorOptions::default();
    opts.strength = Some(Strength::Primary);
    Collator::try_new(prefs, opts).expect("root collation data is compiled in")
}

/// Rank of each value in collation order (equal strings share a rank, None → MISSING).
fn ranks(values: &[Option<Rc<str>>]) -> Vec<u32> {
    let c = collator();
    let mut distinct: Vec<Rc<str>> = values.iter().flatten().cloned().collect();
    distinct.sort_unstable();
    distinct.dedup();
    distinct.sort_by(|a, b| c.compare(a, b));
    let mut rank: HashMap<Rc<str>, u32> = HashMap::with_capacity(distinct.len());
    let mut k = 0u32;
    for (i, s) in distinct.iter().enumerate() {
        if i > 0 && c.compare(&distinct[i - 1], s) != std::cmp::Ordering::Equal {
            k += 1;
        }
        rank.insert(s.clone(), k);
    }
    values.iter().map(|v| v.as_ref().map_or(MISSING, |s| rank[s])).collect()
}

fn is_cjk(s: &str) -> bool {
    s.chars().any(|c| matches!(c as u32, 0x3040..=0x30FF | 0x3400..=0x9FFF | 0xAC00..=0xD7AF | 0xF900..=0xFAFF))
}

impl Index {
    fn build(c: &Connection) -> rusqlite::Result<Index> {
        let mut q = c.prepare(
            "SELECT t.id, COALESCE(t.title, t.path), t.title IS NULL, t.artist_text, al.title, t.year, t.duration_ms,
                    t.codec, t.sample_rate, t.bit_depth, t.bitrate, t.disc, t.track_no, s.status = 'offline'
             FROM tracks t LEFT JOIN albums al ON al.id = t.album_id JOIN sources s ON s.id = t.source_id ORDER BY t.id",
        )?;
        let mut ids = Vec::new();
        let (mut titles, mut artists, mut albums, mut formats) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        let (mut year, mut duration, mut disc, mut track) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        let mut offline = Vec::new();
        let mut rows = q.query([])?;
        while let Some(r) = rows.next()? {
            ids.push(r.get::<_, i64>(0)?);
            let mut title: String = r.get(1)?;
            if r.get::<_, bool>(2)? {
                // no title tag: display the file name
                title = Path::new(&title).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or(title);
            }
            titles.push(Some(Rc::<str>::from(title)));
            artists.push(r.get::<_, Option<String>>(3)?.map(Rc::<str>::from));
            albums.push(r.get::<_, Option<String>>(4)?.map(Rc::<str>::from));
            year.push(r.get::<_, Option<i64>>(5)?.map_or(MISSING, |v| v as u32));
            duration.push(r.get::<_, Option<i64>>(6)?.map_or(0, |v| v as u32));
            formats.push(format_label(r.get::<_, Option<String>>(7)?.as_deref(), r.get(8)?, r.get(9)?, r.get(10)?).map(Rc::<str>::from));
            disc.push(r.get::<_, Option<i64>>(11)?.map_or(0, |v| v as u32));
            track.push(r.get::<_, Option<i64>>(12)?.map_or(0, |v| v as u32));
            offline.push(r.get::<_, bool>(13)?);
        }
        let pos_of = ids.iter().enumerate().map(|(i, id)| (*id, i as u32)).collect();
        let f = |v: &Option<Rc<str>>| v.as_deref().map(fold).unwrap_or_default();
        let all_fold = (0..ids.len()).map(|i| format!("{}\u{1}{}\u{1}{}", f(&titles[i]), f(&artists[i]), f(&albums[i]))).collect();
        Ok(Index {
            all_fold,
            title_rank: ranks(&titles),
            artist_rank: ranks(&artists),
            album_rank: ranks(&albums),
            format_rank: ranks(&formats),
            ids,
            pos_of,
            year,
            duration,
            disc,
            track,
            offline,
            sorts: Mutex::new(HashMap::new()),
        })
    }

    fn sorted(&self, spec: SortSpec) -> (Arc<Vec<u32>>, bool) {
        let dir = if spec.dir < 0 { -1 } else { 1 };
        if let Some(hit) = self.sorts.lock().unwrap().get(&(spec.key, dir)) {
            return (hit.clone(), true);
        }
        let p: &Vec<u32> = match spec.key {
            SortKey::Title => &self.title_rank,
            SortKey::Artist => &self.artist_rank,
            SortKey::Album => &self.album_rank,
            SortKey::Year => &self.year,
            SortKey::Duration => &self.duration,
            SortKey::Format => &self.format_rank,
        };
        let mut perm: Vec<u32> = (0..self.ids.len() as u32).collect();
        // Missing values last in both directions; stable tie-breaks: artist → album → disc → track → id.
        perm.sort_unstable_by(|&a, &b| {
            let (pa, pb) = (p[a as usize], p[b as usize]);
            let primary = match (pa == MISSING, pb == MISSING) {
                (true, false) => std::cmp::Ordering::Greater,
                (false, true) => std::cmp::Ordering::Less,
                _ => if dir < 0 { pb.cmp(&pa) } else { pa.cmp(&pb) },
            };
            let (a, b) = (a as usize, b as usize);
            primary
                .then(self.artist_rank[a].cmp(&self.artist_rank[b]))
                .then(self.album_rank[a].cmp(&self.album_rank[b]))
                .then(self.disc[a].cmp(&self.disc[b]))
                .then(self.track[a].cmp(&self.track[b]))
                .then(self.ids[a].cmp(&self.ids[b]))
        });
        let perm = Arc::new(perm);
        self.sorts.lock().unwrap().insert((spec.key, dir), perm.clone());
        (perm, false)
    }
}

struct Views {
    next: u64,
    map: HashMap<u64, Arc<Vec<u32>>>,
    order: VecDeque<u64>,
}

pub struct Library {
    db_path: PathBuf,
    reader: Mutex<Connection>,
    index: RwLock<Option<Arc<Index>>>,
    views: Mutex<Views>,
}

impl Library {
    pub fn open(db_path: &Path) -> rusqlite::Result<Library> {
        // make sure the schema exists before opening read-only
        drop(db::open(db_path)?);
        Ok(Library {
            db_path: db_path.to_path_buf(),
            reader: Mutex::new(db::open_reader(db_path)?),
            index: RwLock::new(None),
            views: Mutex::new(Views { next: 1, map: HashMap::new(), order: VecDeque::new() }),
        })
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    /// Rebuilds the in-memory index (after a scan). Returns the build time in ms and the track count.
    pub fn rebuild(&self) -> rusqlite::Result<(f64, usize)> {
        let t = Instant::now();
        let idx = {
            let c = db::open_reader(&self.db_path)?;
            Index::build(&c)?
        };
        let n = idx.ids.len();
        *self.index.write().unwrap() = Some(Arc::new(idx));
        Ok((t.elapsed().as_secs_f64() * 1000.0, n))
    }

    pub fn total(&self) -> usize {
        self.index.read().unwrap().as_ref().map_or(0, |i| i.ids.len())
    }

    fn filter(&self, idx: &Index, perm: &Arc<Vec<u32>>, text: &str) -> rusqlite::Result<(Arc<Vec<u32>>, &'static str)> {
        use rayon::prelude::*;
        let tokens: Vec<String> = fold(text).split_whitespace().map(str::to_string).collect();
        if tokens.is_empty() {
            return Ok((perm.clone(), "none"));
        }
        // Tokens the trigram index can answer (3+ chars, not CJK) narrow the candidates through FTS5;
        // the rest (1–2 chars, CJK) are checked in memory, on the candidates only.
        let (long, short): (Vec<&String>, Vec<&String>) = tokens.iter().partition(|t| t.chars().count() >= 3 && !is_cjk(t));
        let candidates: Option<Vec<bool>> = if long.is_empty() {
            None
        } else {
            let q = long.iter().map(|t| format!("\"{}\"", t.replace('"', "\"\""))).collect::<Vec<_>>().join(" AND ");
            let c = self.reader.lock().unwrap();
            let mut st = c.prepare_cached("SELECT rowid FROM tracks_fts WHERE tracks_fts MATCH ?1")?;
            let mut hit = vec![false; idx.ids.len()];
            for id in st.query_map(params![q], |r| r.get::<_, i64>(0))? {
                if let Some(p) = idx.pos_of.get(&id?) {
                    hit[*p as usize] = true;
                }
            }
            Some(hit)
        };
        let path = match (&candidates, short.is_empty()) {
            (Some(_), true) => "fts",
            (Some(_), false) => "fts+memory",
            (None, _) => "memory",
        };
        let keep = |p: u32| {
            let p = p as usize;
            candidates.as_ref().is_none_or(|h| h[p]) && short.iter().all(|t| idx.all_fold[p].contains(t.as_str()))
        };
        let out: Vec<u32> = if candidates.is_some() && short.is_empty() {
            perm.iter().copied().filter(|p| keep(*p)).collect()
        } else {
            perm.par_iter().copied().filter(|p| keep(*p)).collect()
        };
        Ok((Arc::new(out), path))
    }

    /// Rows for a view window as compact binary (little-endian), decoded in the UI; skips the JSON cost on the
    /// scroll path. Per row: u32 id · u32 duration_ms · u16 year (0 = none) · u8 flags · strings
    /// (u16 byte length + UTF-8): title, then artist / album / format when their flag is set.
    pub fn rows_bin(&self, view_id: u64, start: usize, n: usize) -> rusqlite::Result<Vec<u8>> {
        let rows = self.rows(view_id, start, n)?;
        let mut b = Vec::with_capacity(rows.len() * 96 + 4);
        b.extend_from_slice(&(rows.len() as u32).to_le_bytes());
        fn put(b: &mut Vec<u8>, s: &str) {
            let mut end = s.len().min(u16::MAX as usize);
            while !s.is_char_boundary(end) {
                end -= 1;
            }
            b.extend_from_slice(&(end as u16).to_le_bytes());
            b.extend_from_slice(&s.as_bytes()[..end]);
        }
        for r in &rows {
            b.extend_from_slice(&(r.id as u32).to_le_bytes());
            b.extend_from_slice(&((r.duration_sec * 1000.0).round() as u32).to_le_bytes());
            b.extend_from_slice(&(r.year.unwrap_or(0).clamp(0, u16::MAX as i32) as u16).to_le_bytes());
            let flags = (r.favorite as u8)
                | (r.missing as u8) << 1
                | (r.unsupported as u8) << 2
                | (r.offline as u8) << 3
                | (r.artist.is_some() as u8) << 4
                | (r.album.is_some() as u8) << 5
                | (r.format.is_some() as u8) << 6;
            b.push(flags);
            put(&mut b, &r.title);
            for s in [&r.artist, &r.album, &r.format].into_iter().flatten() {
                put(&mut b, s);
            }
        }
        Ok(b)
    }

    pub fn query(&self, sort: SortSpec, filter: &str, hide_unavailable: bool, block_start: usize, n: usize) -> rusqlite::Result<ViewInfo> {
        let t0 = Instant::now();
        let Some(idx) = self.index.read().unwrap().clone() else {
            return Ok(ViewInfo { view_id: 0, count: 0, total: 0, ms: 0.0, sort_ms: 0.0, filter_ms: 0.0, sort_cached: false, filter_path: "none", rows_start: 0, rows: vec![] });
        };
        let (mut perm, cached) = idx.sorted(sort);
        if hide_unavailable && idx.offline.iter().any(|o| *o) {
            perm = Arc::new(perm.iter().copied().filter(|p| !idx.offline[*p as usize]).collect());
        }
        let t1 = Instant::now();
        let (view, path) = self.filter(&idx, &perm, filter)?;
        let t2 = Instant::now();
        let view_id = {
            let mut v = self.views.lock().unwrap();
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
        let rows_start = if block_start < view.len() { block_start } else if view.is_empty() { 0 } else { (view.len() - 1) / n * n };
        let rows = self.rows_for(&idx, &view, rows_start, n)?;
        Ok(ViewInfo {
            view_id,
            count: view.len(),
            total: idx.ids.len(),
            ms: t2.duration_since(t0).as_secs_f64() * 1000.0,
            sort_ms: t1.duration_since(t0).as_secs_f64() * 1000.0,
            filter_ms: t2.duration_since(t1).as_secs_f64() * 1000.0,
            sort_cached: cached,
            filter_path: path,
            rows_start,
            rows,
        })
    }

    pub fn rows(&self, view_id: u64, start: usize, n: usize) -> rusqlite::Result<Vec<Row>> {
        let Some(idx) = self.index.read().unwrap().clone() else { return Ok(vec![]) };
        let Some(view) = self.views.lock().unwrap().map.get(&view_id).cloned() else { return Ok(vec![]) };
        self.rows_for(&idx, &view, start, n)
    }

    pub fn ids(&self, view_id: u64, start: usize, end: usize) -> Vec<i64> {
        let Some(idx) = self.index.read().unwrap().clone() else { return vec![] };
        let Some(view) = self.views.lock().unwrap().map.get(&view_id).cloned() else { return vec![] };
        let end = end.min(view.len());
        view[start.min(end)..end].iter().map(|p| idx.ids[*p as usize]).collect()
    }

    fn rows_for(&self, idx: &Index, view: &[u32], start: usize, n: usize) -> rusqlite::Result<Vec<Row>> {
        let end = (start + n).min(view.len());
        if start >= end {
            return Ok(vec![]);
        }
        let ids: Vec<i64> = view[start..end].iter().map(|p| idx.ids[*p as usize]).collect();
        self.rows_by_ids(&ids)
    }

    /// All track ids of a view, in view order (a play context snapshot).
    pub fn view_ids(&self, view_id: u64) -> Vec<i64> {
        let Some(idx) = self.index.read().unwrap().clone() else { return vec![] };
        let Some(view) = self.views.lock().unwrap().map.get(&view_id).cloned() else { return vec![] };
        view.iter().map(|p| idx.ids[*p as usize]).collect()
    }

    /// Rows for track ids, in the given order (queue panel, now playing).
    pub fn rows_by_ids(&self, ids: &[i64]) -> rusqlite::Result<Vec<Row>> {
        if ids.is_empty() {
            return Ok(vec![]);
        }
        let values: Rc<Vec<rusqlite::types::Value>> = Rc::new(ids.iter().map(|i| rusqlite::types::Value::Integer(*i)).collect());
        let c = self.reader.lock().unwrap();
        let mut st = c.prepare_cached(
            "SELECT t.id, t.title, t.path, t.artist_text, al.title, t.year, t.duration_ms, t.codec, t.sample_rate, t.bit_depth, t.bitrate,
                    t.missing, t.unsupported, f.track_id IS NOT NULL, s.status = 'offline'
             FROM tracks t
             LEFT JOIN albums al ON al.id = t.album_id
             LEFT JOIN favorites f ON f.track_id = t.id
             JOIN sources s ON s.id = t.source_id
             WHERE t.id IN rarray(?1)",
        )?;
        let mut by_id: HashMap<i64, Row> = HashMap::with_capacity(ids.len());
        let mut q = st.query(params![values])?;
        while let Some(r) = q.next()? {
            let unsupported: bool = r.get(12)?;
            let codec: Option<String> = r.get(7)?;
            let title = r.get::<_, Option<String>>(1)?.unwrap_or_else(|| {
                let p: String = r.get(2).unwrap_or_default();
                Path::new(&p).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or(p)
            });
            let row = Row {
                id: r.get(0)?,
                title,
                artist: r.get(3)?,
                album: r.get(4)?,
                year: r.get(5)?,
                duration_sec: r.get::<_, Option<i64>>(6)?.map_or(0.0, |ms| ms as f64 / 1000.0),
                format: if unsupported { codec } else { format_label(codec.as_deref(), r.get(8)?, r.get(9)?, r.get(10)?) },
                missing: r.get(11)?,
                unsupported,
                favorite: r.get(13)?,
                offline: r.get(14)?,
            };
            by_id.insert(row.id, row);
        }
        // get + clone: the same track can appear twice in a queue
        Ok(ids.iter().filter_map(|id| by_id.get(id).cloned()).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn format_labels() {
        assert_eq!(format_label(Some("FLAC"), Some(44100), Some(16), None).as_deref(), Some("FLAC 16/44.1"));
        assert_eq!(format_label(Some("FLAC"), Some(96000), Some(24), None).as_deref(), Some("FLAC 24/96"));
        assert_eq!(format_label(Some("MP3"), Some(44100), None, Some(320)).as_deref(), Some("MP3 320"));
        assert_eq!(format_label(None, Some(44100), Some(16), None), None);
    }

    #[test]
    fn collation_ranks() {
        let v: Vec<Option<Rc<str>>> = ["b", "Á", "a", "a10", "a2"].iter().map(|s| Some(Rc::from(*s))).chain([None]).collect();
        let r = ranks(&v);
        assert_eq!(r[1], r[2]); // "Á" == "a" at primary strength
        assert!(r[4] < r[3]); // numeric: a2 < a10
        assert_eq!(r[5], MISSING);
    }
}
