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
use std::sync::{Arc, Condvar, Mutex, RwLock};
use std::time::Instant;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SortKey {
    Title,
    Artist,
    Album,
    Year,
    Duration,
    Format,
    Genre,
    Bitrate,
    SampleRate,
    Plays,
    Added,
    LastPlayed,
    Filename,
    Path,
    Size,
    /// 1.1 (CR-08): stars, high to low first when descending; unrated last in both directions
    Rating,
    /// "Library order": artist → album → disc → track (no sort column highlighted)
    Library,
    /// Browse › Songs grouped (CR-03): album artist → album → disc → track
    AlbumArtist,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
pub struct SortSpec {
    pub key: SortKey,
    pub dir: i8,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Row {
    /// 0 in a view window: that track is gone since the view was made (a gap keeps the rows below in place)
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
    // optional columns (View → Columns)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub genre: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bitrate: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sample_rate: Option<i64>,
    pub plays: i64,
    pub added_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_played: Option<i64>,
    pub path: String,
    pub size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub album_id: Option<i64>,
    /// first credited artist (Go to artist)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist_id: Option<i64>,
    /// 1.1 (CR-08): 0 = unrated
    pub rating: u8,
    /// 1.4 N14: as tagged; absent when the file has none
    #[serde(skip_serializing_if = "Option::is_none")]
    pub disc: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub track_no: Option<u32>,
}

impl Row {
    /// What the artwork service is asked for: the album, or the temporary id of a file outside the library.
    pub fn art_id(&self) -> Option<i64> {
        self.album_id.or((self.id < 0).then_some(self.id))
    }
}

/// A result group entry in the search palette.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NamedHit {
    pub id: i64,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sub: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<i32>,
    pub count: i64,
    /// 1.3-Q (E14 search): an artist's track count, for "Artist · n albums · n tracks"
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tracks: Option<i64>,
    /// 0 name starts with the query · 1 a word starts with it · 2 contains it · 3 matched another field
    pub rank: u8,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub query: String,
    pub ms: f64,
    pub top: Option<serde_json::Value>,
    pub artists: Vec<NamedHit>,
    pub albums: Vec<NamedHit>,
    pub tracks: Vec<Row>,
    pub track_ranks: Vec<u8>,
    pub track_total: usize,
    /// 1.4 CR-47: how many artists match, for "View all matching artists"
    pub artist_total: usize,
    /// 1.4 N16
    pub genres: Vec<crate::browse::GenreHit>,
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
    /// Grouped views (Browse › Songs): view index where each album group starts, and its album id (0 = no album)
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub groups: Vec<u32>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub group_albums: Vec<i64>,
}

/// Browse narrowing (CR-03): quality chip, genre, decade. Applied before the text filter.
#[derive(Debug, Clone, Copy, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Narrow {
    /// 0 all · 1 lossless · 2 hi-res · 3 lossy
    #[serde(default)]
    pub quality: u8,
    /// genre id; 0 = no genre tag
    pub genre: Option<i64>,
    /// first year of the decade; -1 = unknown year
    pub decade: Option<i32>,
}

pub(crate) const MISSING: u32 = u32::MAX;

pub(crate) struct Index {
    pub(crate) ids: Vec<i64>,
    pub(crate) pos_of: HashMap<i64, u32>,
    title_rank: Vec<u32>,
    artist_rank: Vec<u32>,
    album_rank: Vec<u32>,
    format_rank: Vec<u32>,
    pub(crate) year: Vec<u32>,
    pub(crate) duration: Vec<u32>,
    disc: Vec<u32>,
    track: Vec<u32>,
    /// source offline (S-09)
    offline: Vec<bool>,
    genre_rank: Vec<u32>,
    bitrate: Vec<u32>,
    sample_rate: Vec<u32>,
    pub(crate) plays: Vec<u32>,
    pub(crate) added: Vec<u32>,
    pub(crate) last_played: Vec<u32>,
    filename_rank: Vec<u32>,
    path_rank: Vec<u32>,
    size: Vec<u32>,
    title_fold: Vec<String>,
    /// palette: (album id, folded title, title, album artist, year, tracks)
    albums: Vec<(i64, String, String, Option<String>, Option<i32>, i64)>,
    /// palette: (artist id, folded name, name, albums, tracks)
    artists: Vec<(i64, String, String, i64, i64)>,
    /// "title \u{1} artist \u{1} album", folded. The separator keeps a token from matching across fields.
    all_fold: Vec<String>,
    sorts: Mutex<HashMap<(SortKey, i8, bool), Arc<Vec<u32>>>>,
    // ---- 1.1 Browse (CR-03) ----
    /// album id per track (0 = none)
    pub(crate) album_of: Vec<i64>,
    /// album artist id per track (CR-04 fallback; 0 = Unknown artist)
    pub(crate) artist_of: Vec<i64>,
    /// rail rank of the album artist name / album title; album year
    aa_rank: Vec<u32>,
    alb_rank: Vec<u32>,
    pub(crate) alb_year: Vec<u32>,
    /// 0 none · 1 lossless · 2 hi-res · 3 lossy
    pub(crate) quality: Vec<u8>,
    /// genres per track as tagged (CSR): ids in genre_list[genre_off[i]..genre_off[i + 1]]
    pub(crate) genre_off: Vec<u32>,
    pub(crate) genre_list: Vec<u32>,
    /// 1.1 rating (CR-08), 0 = unrated; changed in place by `rating_set`
    pub(crate) rating: Vec<std::sync::atomic::AtomicU8>,
    /// aggregated Browse groups per (kind, quality)
    pub(crate) browse: Mutex<HashMap<(crate::browse::GroupKind, u8), Arc<Vec<crate::browse::GroupAgg>>>>,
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

pub(crate) fn collator() -> icu_collator::CollatorBorrowed<'static> {
    let mut prefs = CollatorPreferences::default();
    prefs.numeric_ordering = Some(CollationNumericOrdering::True);
    let mut opts = CollatorOptions::default();
    opts.strength = Some(Strength::Primary);
    Collator::try_new(prefs, opts).expect("root collation data is compiled in")
}

/// Rank of each value in collation order (equal strings share a rank, None → MISSING).
pub(crate) fn ranks(values: &[Option<Rc<str>>]) -> Vec<u32> {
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

/// Like `ranks`, in letter-rail order (CR-11): A–Z (collator inside a letter), then `#` in Unicode order; no name last.
pub(crate) fn rail_ranks(values: &[Option<Rc<str>>]) -> Vec<u32> {
    let c = collator();
    let mut distinct: Vec<Rc<str>> = values.iter().flatten().cloned().collect();
    distinct.sort_unstable();
    distinct.dedup();
    let cmp = |a: &str, b: &str| crate::classify::rail_cmp(Some(a), Some(b), |x, y| c.compare(x, y));
    distinct.sort_by(|a, b| cmp(a, b));
    let mut rank: HashMap<Rc<str>, u32> = HashMap::with_capacity(distinct.len());
    let mut k = 0u32;
    for (i, s) in distinct.iter().enumerate() {
        if i > 0 && cmp(&distinct[i - 1], s) != std::cmp::Ordering::Equal {
            k += 1;
        }
        rank.insert(s.clone(), k);
    }
    values.iter().map(|v| v.as_ref().map_or(MISSING, |s| rank[s])).collect()
}

/// Words the trigram index can't answer: CJK (words under 3 characters), and Hebrew and Arabic, whose vowel marks
/// SQLite keeps in the index while `fold` drops them ("طرب" would miss "طَرب").
fn in_memory_only(s: &str) -> bool {
    s.chars().any(|c| matches!(c as u32, 0x0590..=0x08FF | 0x3040..=0x30FF | 0x3400..=0x9FFF | 0xAC00..=0xD7AF | 0xF900..=0xFAFF))
}

impl Index {
    fn build(c: &Connection) -> rusqlite::Result<Index> {
        let mut q = c.prepare(
            "SELECT t.id, COALESCE(t.title, t.path), t.title IS NULL, t.artist_text, al.title, t.year, t.duration_ms,
                    t.codec, t.sample_rate, t.bit_depth, t.bitrate, t.disc, t.track_no, s.status IN ('offline', 'not_found'),
                    g.name, t.added_at, pe.n, pe.last, t.path, t.size,
                    COALESCE(t.album_id, 0), COALESCE(al.artist_id, 0), aa.name, al.year, t.rating
             FROM tracks t LEFT JOIN albums al ON al.id = t.album_id JOIN sources s ON s.id = t.source_id
             LEFT JOIN artists aa ON aa.id = al.artist_id
             LEFT JOIN genres g ON g.id = t.genre_id
             LEFT JOIN (SELECT track_id, COUNT(*) AS n, MAX(played_at) AS last FROM play_events GROUP BY track_id) pe ON pe.track_id = t.id
             ORDER BY t.id",
        )?;
        let mut ids = Vec::new();
        let (mut titles, mut artists, mut albums, mut formats) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        let (mut year, mut duration, mut disc, mut track) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        let mut offline = Vec::new();
        let (mut genres, mut bitrate, mut sample_rate, mut plays, mut added, mut last_played) = (Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new());
        let (mut filenames, mut paths, mut size) = (Vec::new(), Vec::new(), Vec::new());
        let (mut album_of, mut artist_of, mut aa_names, mut alb_titles, mut alb_year, mut quality) = (Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new());
        let mut rating = Vec::new();
        // seconds since 2000-01-01 fit in u32 for 136 years: enough to order dates
        let secs = |ms: Option<i64>| ms.map_or(MISSING, |v| ((v / 1000) - 946_684_800).clamp(0, u32::MAX as i64 - 1) as u32);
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
            genres.push(r.get::<_, Option<String>>(14)?.map(Rc::<str>::from));
            added.push(secs(r.get::<_, Option<i64>>(15)?));
            plays.push(r.get::<_, Option<i64>>(16)?.unwrap_or(0) as u32);
            last_played.push(secs(r.get::<_, Option<i64>>(17)?));
            let path: String = r.get(18)?;
            filenames.push(Some(Rc::<str>::from(Path::new(&path).file_name().map(|f| f.to_string_lossy().to_string()).unwrap_or_default())));
            paths.push(Some(Rc::<str>::from(path)));
            size.push(r.get::<_, i64>(19)?.clamp(0, u32::MAX as i64 - 1) as u32);
            bitrate.push(r.get::<_, Option<i64>>(10)?.map_or(MISSING, |v| v as u32));
            sample_rate.push(r.get::<_, Option<i64>>(8)?.map_or(MISSING, |v| v as u32));
            let q = crate::classify::quality(
                r.get::<_, Option<String>>(7)?.as_deref(),
                r.get::<_, Option<i64>>(9)?.map(|v| v.clamp(0, 255) as u8),
                r.get::<_, Option<i64>>(8)?.map(|v| v.clamp(0, u32::MAX as i64) as u32),
            );
            quality.push(match q {
                Some(crate::classify::Quality::Lossless) => 1,
                Some(crate::classify::Quality::HiRes) => 2,
                Some(crate::classify::Quality::Lossy) => 3,
                None => 0,
            });
            album_of.push(r.get::<_, i64>(20)?);
            artist_of.push(r.get::<_, i64>(21)?);
            aa_names.push(r.get::<_, Option<String>>(22)?.map(Rc::<str>::from));
            alb_titles.push(albums.last().cloned().flatten());
            alb_year.push(r.get::<_, Option<i64>>(23)?.map_or(MISSING, |v| v as u32));
            rating.push(std::sync::atomic::AtomicU8::new(r.get::<_, i64>(24)?.clamp(0, 5) as u8));
        }
        // palette indexes (a few thousand albums and artists)
        let mut albums_ix = Vec::new();
        {
            let mut q = c.prepare(
                "SELECT al.id, al.title, ar.name, al.year, (SELECT COUNT(*) FROM tracks t WHERE t.album_id = al.id)
                 FROM albums al LEFT JOIN artists ar ON ar.id = al.album_artist_id WHERE al.title IS NOT NULL",
            )?;
            let mut r = q.query([])?;
            while let Some(r) = r.next()? {
                let title: String = r.get(1)?;
                albums_ix.push((r.get(0)?, fold(&title), title, r.get(2)?, r.get(3)?, r.get(4)?));
            }
        }
        let mut artists_ix = Vec::new();
        {
            let mut q = c.prepare(
                "SELECT ar.id, ar.name, COUNT(DISTINCT t.album_id), COUNT(DISTINCT ta.track_id)
                 FROM artists ar JOIN track_artists ta ON ta.artist_id = ar.id JOIN tracks t ON t.id = ta.track_id GROUP BY ar.id",
            )?;
            let mut r = q.query([])?;
            while let Some(r) = r.next()? {
                let name: String = r.get(1)?;
                artists_ix.push((r.get(0)?, fold(&name), name, r.get(2)?, r.get(3)?));
            }
        }
        let pos_of: HashMap<i64, u32> = ids.iter().enumerate().map(|(i, id)| (*id, i as u32)).collect();
        // genres as tagged (v6 track_genres), in tag order
        let (genre_off, genre_list) = {
            let mut per: Vec<Vec<u32>> = vec![Vec::new(); ids.len()];
            let mut q = c.prepare("SELECT track_id, genre_id FROM track_genres ORDER BY track_id, pos")?;
            let mut r = q.query([])?;
            while let Some(r) = r.next()? {
                if let Some(p) = pos_of.get(&r.get::<_, i64>(0)?) {
                    per[*p as usize].push(r.get::<_, i64>(1)? as u32);
                }
            }
            let mut off = Vec::with_capacity(ids.len() + 1);
            let mut list = Vec::new();
            off.push(0u32);
            for g in per {
                list.extend(g);
                off.push(list.len() as u32);
            }
            (off, list)
        };
        let f = |v: &Option<Rc<str>>| v.as_deref().map(fold).unwrap_or_default();
        let all_fold = (0..ids.len()).map(|i| format!("{}\u{1}{}\u{1}{}", f(&titles[i]), f(&artists[i]), f(&albums[i]))).collect();
        let title_fold = titles.iter().map(f).collect();
        Ok(Index {
            all_fold,
            title_fold,
            albums: albums_ix,
            artists: artists_ix,
            genre_rank: ranks(&genres),
            filename_rank: ranks(&filenames),
            path_rank: ranks(&paths),
            bitrate,
            sample_rate,
            plays,
            added,
            last_played,
            size,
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
            album_of,
            artist_of,
            aa_rank: rail_ranks(&aa_names),
            alb_rank: rail_ranks(&alb_titles),
            alb_year,
            quality,
            genre_off,
            genre_list,
            rating,
            browse: Mutex::new(HashMap::new()),
        })
    }

    /// Album-grouped order (Browse › Songs, CR-03): the album key (album artist, album or year) → album artist →
    /// album → album id → disc → track. Missing keys last; tracks with no album after every album.
    fn sorted_grouped(&self, spec: SortSpec) -> (Arc<Vec<u32>>, bool) {
        let dir = if spec.dir < 0 { -1 } else { 1 };
        if let Some(hit) = self.sorts.lock().unwrap().get(&(spec.key, dir, true)) {
            return (hit.clone(), true);
        }
        let p: &Vec<u32> = match spec.key {
            SortKey::Album => &self.alb_rank,
            SortKey::Year => &self.alb_year,
            _ => &self.aa_rank,
        };
        let mut perm: Vec<u32> = (0..self.ids.len() as u32).collect();
        perm.sort_unstable_by(|&a, &b| {
            let (a, b) = (a as usize, b as usize);
            let (na, nb) = (self.album_of[a] == 0, self.album_of[b] == 0);
            let (pa, pb) = (p[a], p[b]);
            na.cmp(&nb)
                .then(match (pa == MISSING, pb == MISSING) {
                    (true, false) => std::cmp::Ordering::Greater,
                    (false, true) => std::cmp::Ordering::Less,
                    _ => if dir < 0 { pb.cmp(&pa) } else { pa.cmp(&pb) },
                })
                .then(self.aa_rank[a].cmp(&self.aa_rank[b]))
                .then(self.alb_rank[a].cmp(&self.alb_rank[b]))
                .then(self.album_of[a].cmp(&self.album_of[b]))
                .then(self.disc[a].cmp(&self.disc[b]))
                .then(self.track[a].cmp(&self.track[b]))
                .then(self.ids[a].cmp(&self.ids[b]))
        });
        let perm = Arc::new(perm);
        self.sorts.lock().unwrap().insert((spec.key, dir, true), perm.clone());
        (perm, false)
    }

    /// Library order (artist → album → disc → track), cached like any sort.
    pub(crate) fn library_order(&self) -> Arc<Vec<u32>> {
        self.sorted(SortSpec { key: SortKey::Library, dir: 1 }).0
    }

    /// Does track `p` pass the Browse narrowing?
    pub(crate) fn passes(&self, p: usize, n: &Narrow) -> bool {
        (n.quality == 0 || self.quality[p] == n.quality)
            && n.genre.is_none_or(|g| {
                let gs = &self.genre_list[self.genre_off[p] as usize..self.genre_off[p + 1] as usize];
                if g == 0 { gs.is_empty() } else { gs.contains(&(g as u32)) }
            })
            && n.decade.is_none_or(|d| crate::browse::decade_of(self.year[p]) == d)
    }

    /// Forget the cached orders of a key whose values changed in place (Rating).
    /// Every rating as it is in the database now.
    fn reload_ratings(&self, c: &Connection) -> rusqlite::Result<()> {
        use std::sync::atomic::Ordering::Relaxed;
        self.rating.iter().for_each(|r| r.store(0, Relaxed));
        let mut st = c.prepare("SELECT id, rating FROM tracks WHERE rating > 0")?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            if let Some(p) = self.pos_of.get(&r.get::<_, i64>(0)?) {
                self.rating[*p as usize].store(r.get::<_, i64>(1)?.clamp(0, 5) as u8, Relaxed);
            }
        }
        Ok(())
    }

    pub(crate) fn drop_sorts(&self, key: SortKey) {
        self.sorts.lock().unwrap().retain(|k, _| k.0 != key);
    }

    pub(crate) fn sorted(&self, spec: SortSpec) -> (Arc<Vec<u32>>, bool) {
        if spec.key == SortKey::AlbumArtist {
            return self.sorted_grouped(spec);
        }
        let dir = if spec.dir < 0 { -1 } else { 1 };
        if let Some(hit) = self.sorts.lock().unwrap().get(&(spec.key, dir, false)) {
            return (hit.clone(), true);
        }
        let rating_key: Vec<u32>;
        let p: &Vec<u32> = match spec.key {
            SortKey::Rating => {
                rating_key = self.rating.iter().map(|r| match r.load(std::sync::atomic::Ordering::Relaxed) {
                    0 => MISSING,
                    v => v as u32,
                }).collect();
                &rating_key
            }
            SortKey::Title => &self.title_rank,
            SortKey::Artist | SortKey::Library | SortKey::AlbumArtist => &self.artist_rank,
            SortKey::Genre => &self.genre_rank,
            SortKey::Bitrate => &self.bitrate,
            SortKey::SampleRate => &self.sample_rate,
            SortKey::Plays => &self.plays,
            SortKey::Added => &self.added,
            SortKey::LastPlayed => &self.last_played,
            SortKey::Filename => &self.filename_rank,
            SortKey::Path => &self.path_rank,
            SortKey::Size => &self.size,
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
        self.sorts.lock().unwrap().insert((spec.key, dir, false), perm.clone());
        (perm, false)
    }
}

/// Open lists by view id, as track ids: positions would mean other tracks once the index is rebuilt.
struct Views {
    next: u64,
    map: HashMap<u64, Arc<Vec<i64>>>,
    order: VecDeque<u64>,
}

pub struct Library {
    db_path: PathBuf,
    pub(crate) reader: Mutex<Connection>,
    pub(crate) index: RwLock<Option<Arc<Index>>>,
    views: Mutex<Views>,
    albums: RwLock<Option<Arc<crate::albums::AlbumIndex>>>,
    pub(crate) album_views: Mutex<crate::albums::AlbumViews>,
    artists: RwLock<Option<Arc<crate::artists::ArtistIndex>>>,
    pub(crate) artist_views: Mutex<crate::artists::ArtistViews>,
    /// favorite album grouping keys and artist folded names (5D), kept in memory for row flags and filters
    pub(crate) favs: RwLock<crate::collections::FavSets>,
    /// writer for favorites, playlists and pins (opened on first use)
    pub(crate) writer: Mutex<Option<Connection>>,
    /// 1.3-Q smart rules: plays and last play per track, kept until a play lands or the index is rebuilt
    pub(crate) smart_plays: Mutex<Option<crate::smart::PlaysCache>>,
    rebuilds: Mutex<Rebuilds>,
    rebuilt: Condvar,
    /// held while a rating or a favorite is saved and shown in memory, and while a new index takes over: taken before
    /// `writer`, `favs` and `reader`
    pub(crate) user_data: Mutex<()>,
}

/// M9: one rebuild at a time; requests that come in meanwhile are answered by the next one together.
#[derive(Default)]
struct Rebuilds {
    /// requests so far
    asked: u64,
    /// every request up to this one has its index
    done: u64,
    running: bool,
    last: (f64, usize),
    #[cfg(test)]
    built: usize,
}

/// A rebuild that ends, also by a panic, lets the next one start.
struct Building<'a>(&'a Library, Option<(u64, (f64, usize))>);

impl Drop for Building<'_> {
    fn drop(&mut self) {
        let mut r = self.0.rebuilds.lock().unwrap();
        r.running = false;
        if let Some((upto, last)) = self.1 {
            (r.done, r.last) = (upto, last);
        }
        self.0.rebuilt.notify_all();
    }
}

impl Library {
    pub fn open(db_path: &Path) -> rusqlite::Result<Library> {
        // make sure the schema exists before opening read-only; drop playlists deleted in an earlier session
        let favs = {
            let c = db::open(db_path)?;
            crate::collections::purge_deleted(&c)?;
            crate::smart::name_stored_rules(&c)?;
            crate::collections::FavSets::load(&c)?
        };
        Ok(Library {
            favs: RwLock::new(favs),
            writer: Mutex::new(None),
            smart_plays: Mutex::new(None),
            rebuilds: Default::default(),
            rebuilt: Condvar::new(),
            user_data: Mutex::new(()),
            db_path: db_path.to_path_buf(),
            reader: Mutex::new(db::open_reader(db_path)?),
            index: RwLock::new(None),
            views: Mutex::new(Views { next: 1, map: HashMap::new(), order: VecDeque::new() }),
            albums: RwLock::new(None),
            album_views: Mutex::new(Default::default()),
            artists: RwLock::new(None),
            artist_views: Mutex::new(Default::default()),
        })
    }

    pub(crate) fn album_index(&self) -> Option<Arc<crate::albums::AlbumIndex>> {
        self.albums.read().unwrap().clone()
    }

    pub(crate) fn artist_index(&self) -> Option<Arc<crate::artists::ArtistIndex>> {
        self.artists.read().unwrap().clone()
    }

    pub(crate) fn reader(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.reader.lock().unwrap()
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    /// Tests: this thread's rebuild waits between reading the database and showing the result.
    #[cfg(test)]
    fn test_pause() {
        TEST_PAUSE.with(|p| std::thread::sleep(p.get()));
    }

    /// Rebuilds the in-memory index (after a scan); on return it has everything that was in the database when this was
    /// called. Returns the build time in ms and the track count.
    pub fn rebuild(&self) -> rusqlite::Result<(f64, usize)> {
        let upto = {
            let mut r = self.rebuilds.lock().unwrap();
            r.asked += 1;
            let mine = r.asked;
            while r.running && r.done < mine {
                r = self.rebuilt.wait(r).unwrap();
            }
            if r.done >= mine {
                return Ok(r.last);
            }
            r.running = true;
            r.asked
        };
        let mut b = Building(self, None);
        let out = self.build()?;
        b.1 = Some((upto, out));
        Ok(out)
    }

    fn build(&self) -> rusqlite::Result<(f64, usize)> {
        #[cfg(test)]
        {
            self.rebuilds.lock().unwrap().built += 1;
        }
        let t = Instant::now();
        let (idx, albums) = {
            let c = db::open_reader(&self.db_path)?;
            (Index::build(&c)?, crate::albums::AlbumIndex::build(&c)?)
        };
        let artists = {
            let c = db::open_reader(&self.db_path)?;
            crate::artists::ArtistIndex::build(&c)?
        };
        #[cfg(test)]
        Self::test_pause();
        let n = idx.ids.len();
        // ratings and favorites given since the database was read (1.4-B: and ones a scan moved to another key or album)
        let _user = self.user_data.lock().unwrap();
        let c = db::open_reader(&self.db_path)?;
        idx.reload_ratings(&c)?;
        let favs = crate::collections::FavSets::load(&c)?;
        *self.artists.write().unwrap() = Some(Arc::new(artists));
        *self.index.write().unwrap() = Some(Arc::new(idx));
        *self.albums.write().unwrap() = Some(Arc::new(albums));
        *self.favs.write().unwrap() = favs;
        Ok((t.elapsed().as_secs_f64() * 1000.0, n))
    }

    /// Length of these tracks together (ms), each as often as it is listed. Unknown lengths and ids add nothing.
    pub fn total_ms(&self, ids: &[i64]) -> u64 {
        let idx = self.index.read().unwrap().clone();
        if let Some(idx) = idx {
            return ids.iter().filter_map(|i| idx.pos_of.get(i)).map(|p| idx.duration[*p as usize] as u64).sum();
        }
        // start-up, the index is still being built
        let read = || -> rusqlite::Result<HashMap<i64, i64>> {
            let c = self.reader();
            let values = std::rc::Rc::new(ids.iter().map(|i| rusqlite::types::Value::from(*i)).collect::<Vec<_>>());
            let mut st = c.prepare_cached("SELECT id, COALESCE(duration_ms, 0) FROM tracks WHERE id IN rarray(?1)")?;
            st.query_map(params![values], |r| Ok((r.get(0)?, r.get(1)?)))?.collect()
        };
        let by_id = read().unwrap_or_default();
        ids.iter().filter_map(|i| by_id.get(i)).map(|ms| *ms as u64).sum()
    }

    /// Track count once the first index is built; None before (start-up).
    pub fn ready(&self) -> Option<usize> {
        self.index.read().unwrap().as_ref().map(|i| i.ids.len())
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
        // Tokens the trigram index can answer (3+ chars, see `in_memory_only`) narrow the candidates through FTS5;
        // the rest are checked in memory, on the candidates only.
        let (long, short): (Vec<&String>, Vec<&String>) = tokens.iter().partition(|t| t.chars().count() >= 3 && !in_memory_only(t));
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

    /// 1.3 CR-26: does each track match the filter text (every word in its title, artists or album, folded)? For
    /// small sets such as a playlist: plain `contains` on the in-memory index, no FTS. Unknown ids never match.
    pub fn text_matches(&self, ids: &[i64], text: &str) -> Vec<bool> {
        let tokens: Vec<String> = fold(text).split_whitespace().map(str::to_string).collect();
        if tokens.is_empty() {
            return vec![true; ids.len()];
        }
        let guard = self.index.read().unwrap();
        let Some(idx) = guard.as_ref() else { return vec![false; ids.len()] };
        ids.iter()
            .map(|id| idx.pos_of.get(id).is_some_and(|p| tokens.iter().all(|t| idx.all_fold[*p as usize].contains(t.as_str()))))
            .collect()
    }

    /// Rows for a view window as compact binary (little-endian), decoded in the UI; skips the JSON cost on the
    /// scroll path. Per row: u32 id · u32 duration_ms · u16 year (0 = none) · u8 flags · strings
    /// (u16 byte length + UTF-8): title, then artist / album / format when their flag is set.
    pub fn rows_bin(&self, view_id: u64, start: usize, n: usize) -> rusqlite::Result<Vec<u8>> {
        Ok(encode_rows(&self.rows(view_id, start, n)?))
    }
}

/// A disc or track number from the database: 0 and anything negative is no number.
fn number(n: Option<i64>) -> Option<u32> {
    n.and_then(|n| u32::try_from(n).ok()).filter(|n| *n > 0)
}

/// The compact row format (see `rows_bin`); also used for playlist rows (5D). Its decoder is `src/library/rows.ts`: change
/// both in one commit, with `scripts/tests/fixtures/rows.hex`, which the tests of both sides read.
pub fn encode_rows(rows: &[Row]) -> Vec<u8> {
    {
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
        for r in rows {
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
            // optional columns: u32 bitrate (0 none) · u32 sample rate (0 none) · u32 plays · f64 added ms ·
            // f64 last played ms (0 none) · f64 size · u8 has genre + genre · path
            b.extend_from_slice(&(r.bitrate.unwrap_or(0).max(0) as u32).to_le_bytes());
            b.extend_from_slice(&(r.sample_rate.unwrap_or(0).max(0) as u32).to_le_bytes());
            b.extend_from_slice(&(r.plays.max(0) as u32).to_le_bytes());
            b.extend_from_slice(&(r.added_at as f64).to_le_bytes());
            b.extend_from_slice(&(r.last_played.unwrap_or(0) as f64).to_le_bytes());
            b.extend_from_slice(&(r.size as f64).to_le_bytes());
            b.push(r.genre.is_some() as u8);
            if let Some(g) = &r.genre {
                put(&mut b, g);
            }
            put(&mut b, &r.path);
            b.extend_from_slice(&(r.album_id.unwrap_or(0).max(0) as u32).to_le_bytes());
            b.extend_from_slice(&(r.artist_id.unwrap_or(0).max(0) as u32).to_le_bytes());
            b.push(r.rating);
            // u16 disc · u16 track number (0 none; a number that does not fit is left out, never cut)
            for n in [r.disc, r.track_no] {
                b.extend_from_slice(&n.and_then(|n| u16::try_from(n).ok()).unwrap_or(0).to_le_bytes());
            }
        }
        b
    }
}

impl Library {

    pub fn query(&self, sort: SortSpec, filter: &str, hide_unavailable: bool, block_start: usize, n: usize) -> rusqlite::Result<ViewInfo> {
        self.query_scoped(sort, filter, hide_unavailable, None, block_start, n)
    }

    /// `scope`: only these track ids (Favorites → Tracks).
    pub fn query_scoped(&self, sort: SortSpec, filter: &str, hide_unavailable: bool, scope: Option<&std::collections::HashSet<i64>>, block_start: usize, n: usize) -> rusqlite::Result<ViewInfo> {
        self.query_browse(sort, false, Narrow::default(), filter, hide_unavailable, scope, block_start, n)
    }

    /// Browse › Songs (CR-03): `grouped` sorts by album (key Album artist, Album or Year) and returns the album
    /// group starts; `narrow` applies the quality chip, genre and decade before the text filter.
    #[allow(clippy::too_many_arguments)]
    pub fn query_browse(&self, sort: SortSpec, grouped: bool, narrow: Narrow, filter: &str, hide_unavailable: bool, scope: Option<&std::collections::HashSet<i64>>, block_start: usize, n: usize) -> rusqlite::Result<ViewInfo> {
        let t0 = Instant::now();
        let Some(idx) = self.index.read().unwrap().clone() else {
            return Ok(ViewInfo { view_id: 0, count: 0, total: 0, ms: 0.0, sort_ms: 0.0, filter_ms: 0.0, sort_cached: false, filter_path: "none", rows_start: 0, rows: vec![], groups: vec![], group_albums: vec![] });
        };
        let (mut perm, cached) = if grouped { idx.sorted_grouped(sort) } else { idx.sorted(sort) };
        if narrow.quality != 0 || narrow.genre.is_some() || narrow.decade.is_some() {
            perm = Arc::new(perm.iter().copied().filter(|p| idx.passes(*p as usize, &narrow)).collect());
        }
        if hide_unavailable && idx.offline.iter().any(|o| *o) {
            perm = Arc::new(perm.iter().copied().filter(|p| !idx.offline[*p as usize]).collect());
        }
        if let Some(scope) = scope {
            perm = Arc::new(perm.iter().copied().filter(|p| scope.contains(&idx.ids[*p as usize])).collect());
        }
        let t1 = Instant::now();
        let (view, path) = self.filter(&idx, &perm, filter)?;
        let t2 = Instant::now();
        let ids: Vec<i64> = view.iter().map(|p| idx.ids[*p as usize]).collect();
        let rows_start = if block_start < view.len() { block_start } else if view.is_empty() { 0 } else { (view.len() - 1) / n * n };
        let rows = self.rows_for(&ids, rows_start, n)?;
        let view_id = self.keep_view(ids);
        let (mut groups, mut group_albums) = (Vec::new(), Vec::new());
        if grouped {
            let mut last = i64::MIN;
            for (i, p) in view.iter().enumerate() {
                let a = idx.album_of[*p as usize];
                if a != last {
                    last = a;
                    groups.push(i as u32);
                    group_albums.push(a);
                }
            }
        }
        Ok(ViewInfo {
            groups,
            group_albums,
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

    /// Keeps a view for `rows` / `ids` (the last four).
    fn keep_view(&self, ids: Vec<i64>) -> u64 {
        let mut v = self.views.lock().unwrap();
        let id = v.next;
        v.next += 1;
        v.map.insert(id, Arc::new(ids));
        v.order.push_back(id);
        while v.order.len() > 4 {
            let old = v.order.pop_front().unwrap();
            v.map.remove(&old);
        }
        id
    }

    /// A view over these track ids in this order, then the text filter (Favorites › Loved & rated, whose
    /// default sort uses dates the index does not hold).
    pub fn query_ordered(&self, order: &[i64], filter: &str, block_start: usize, n: usize) -> rusqlite::Result<ViewInfo> {
        let t0 = Instant::now();
        let Some(idx) = self.index.read().unwrap().clone() else {
            return Ok(ViewInfo { view_id: 0, count: 0, total: 0, ms: 0.0, sort_ms: 0.0, filter_ms: 0.0, sort_cached: false, filter_path: "none", rows_start: 0, rows: vec![], groups: vec![], group_albums: vec![] });
        };
        let perm: Arc<Vec<u32>> = Arc::new(order.iter().filter_map(|id| idx.pos_of.get(id).copied()).collect());
        let t1 = Instant::now();
        let (view, path) = self.filter(&idx, &perm, filter)?;
        let t2 = Instant::now();
        let ids: Vec<i64> = view.iter().map(|p| idx.ids[*p as usize]).collect();
        let rows_start = if block_start < view.len() { block_start } else if view.is_empty() { 0 } else { (view.len() - 1) / n * n };
        let rows = self.rows_for(&ids, rows_start, n)?;
        let view_id = self.keep_view(ids);
        Ok(ViewInfo {
            groups: vec![],
            group_albums: vec![],
            view_id,
            count: view.len(),
            total: perm.len(),
            ms: t2.duration_since(t0).as_secs_f64() * 1000.0,
            sort_ms: t1.duration_since(t0).as_secs_f64() * 1000.0,
            filter_ms: t2.duration_since(t1).as_secs_f64() * 1000.0,
            sort_cached: false,
            filter_path: path,
            rows_start,
            rows,
        })
    }

    pub fn rows(&self, view_id: u64, start: usize, n: usize) -> rusqlite::Result<Vec<Row>> {
        let Some(view) = self.views.lock().unwrap().map.get(&view_id).cloned() else { return Ok(vec![]) };
        self.rows_for(&view, start, n)
    }

    pub fn ids(&self, view_id: u64, start: usize, end: usize) -> Vec<i64> {
        let Some(view) = self.views.lock().unwrap().map.get(&view_id).cloned() else { return vec![] };
        let end = end.min(view.len());
        view[start.min(end)..end].to_vec()
    }

    /// H1: where rows of one view are in another (a new sort): -1 = its track is not in it.
    pub fn follow(&self, from: u64, to: u64, at: &[i64]) -> Vec<i64> {
        let (from, to) = {
            let v = self.views.lock().unwrap();
            (v.map.get(&from).cloned(), v.map.get(&to).cloned())
        };
        let (Some(from), Some(to)) = (from, to) else { return vec![-1; at.len()] };
        let place = |i: &i64| {
            let id = usize::try_from(*i).ok().and_then(|i| from.get(i))?;
            to.iter().position(|x| x == id).map(|p| p as i64)
        };
        at.iter().map(|i| place(i).unwrap_or(-1)).collect()
    }

    /// One row per place in the window; a track that is gone gives a gap (`Row::id` 0), never a shifted list.
    fn rows_for(&self, view: &[i64], start: usize, n: usize) -> rusqlite::Result<Vec<Row>> {
        let end = (start + n).min(view.len());
        if start >= end {
            return Ok(vec![]);
        }
        let ids = &view[start..end];
        let rows = self.rows_by_ids(ids)?;
        if rows.len() == ids.len() {
            return Ok(rows);
        }
        let mut rows = rows.into_iter().peekable();
        Ok(ids.iter().map(|id| rows.next_if(|r| r.id == *id).unwrap_or_default()).collect())
    }

    /// Global search (palette): artists, albums and tracks, ranked name starts → word starts → contains.
    pub fn search(&self, query: &str, per_group: usize) -> rusqlite::Result<SearchResult> {
        let t0 = Instant::now();
        let q = fold(query.trim());
        let empty = SearchResult { query: query.to_string(), ms: 0.0, top: None, artists: vec![], albums: vec![], tracks: vec![], track_ranks: vec![], track_total: 0, artist_total: 0, genres: vec![] };
        let Some(idx) = self.index.read().unwrap().clone() else { return Ok(empty) };
        if q.is_empty() {
            return Ok(empty);
        }
        let rank = |name: &str| -> Option<u8> {
            if name.starts_with(&q) {
                Some(0)
            } else if name.split(|c: char| !c.is_alphanumeric()).any(|w| w.starts_with(&q)) {
                Some(1)
            } else if name.contains(&q) {
                Some(2)
            } else {
                None
            }
        };
        let mut artists: Vec<NamedHit> = idx
            .artists
            .iter()
            .filter_map(|(id, f, name, albums, tracks)| rank(f).map(|r| NamedHit { id: *id, name: name.clone(), sub: None, year: None, count: if *albums > 0 { *albums } else { *tracks }, tracks: (*albums > 0).then_some(*tracks), rank: r }))
            .collect();
        artists.sort_by(|a, b| a.rank.cmp(&b.rank).then(b.count.cmp(&a.count)).then(a.name.len().cmp(&b.name.len())));
        let artist_total = artists.len();
        artists.truncate(per_group);
        let genres = self.genre_hits(&idx, rank, per_group)?;
        let mut albums: Vec<NamedHit> = idx
            .albums
            .iter()
            .filter_map(|(id, f, title, aa, year, n)| rank(f).map(|r| NamedHit { id: *id, name: title.clone(), sub: aa.clone(), year: *year, count: *n, tracks: None, rank: r }))
            .collect();
        albums.sort_by(|a, b| a.rank.cmp(&b.rank).then(a.name.len().cmp(&b.name.len())));
        albums.truncate(per_group);
        // tracks: the same matching as the list filter, then ranked by how the title matches
        let (perm, _) = idx.sorted(SortSpec { key: SortKey::Library, dir: 1 });
        let (matched, _) = self.filter(&idx, &perm, query)?;
        let mut scored: Vec<(u8, u32)> = matched.iter().map(|p| (rank(&idx.title_fold[*p as usize]).unwrap_or(3), *p)).collect();
        scored.sort_by_key(|(r, _)| *r); // stable: library order within a rank
        let track_total = scored.len();
        scored.truncate(per_group);
        let ids: Vec<i64> = scored.iter().map(|(_, p)| idx.ids[*p as usize]).collect();
        let tracks = self.rows_by_ids(&ids)?;
        let track_ranks: Vec<u8> = scored.iter().map(|(r, _)| *r).collect();
        // top result: best rank across groups; artist before album before track before genre on a tie
        let top = [
            artists.first().map(|a| (a.rank, 0, serde_json::json!({ "kind": "artist", "item": a }))),
            albums.first().map(|a| (a.rank, 1, serde_json::json!({ "kind": "album", "item": a }))),
            tracks.first().map(|t| (track_ranks[0], 2, serde_json::json!({ "kind": "track", "item": t }))),
            genres.first().map(|g| (g.rank, 3, serde_json::json!({ "kind": "genre", "item": g }))),
        ]
        .into_iter()
        .flatten()
        .min_by_key(|(r, k, _)| (*r, *k))
        .map(|(_, _, v)| v);
        Ok(SearchResult { query: query.to_string(), ms: t0.elapsed().as_secs_f64() * 1000.0, top, artists, albums, tracks, track_ranks, track_total, artist_total, genres })
    }

    /// Track ids of an album in disc → track order (play / Play next from the palette).
    pub fn album_track_ids(&self, album_id: i64) -> rusqlite::Result<Vec<i64>> {
        let c = self.reader.lock().unwrap();
        let mut st = c.prepare_cached("SELECT id FROM tracks WHERE album_id = ?1 ORDER BY disc, track_no, id")?;
        let ids = st.query_map(params![album_id], |r| r.get(0))?.collect();
        ids
    }

    /// Track ids of an artist in library order.
    pub fn artist_track_ids(&self, artist_id: i64) -> rusqlite::Result<Vec<i64>> {
        let ids: std::collections::HashSet<i64> = {
            let c = self.reader.lock().unwrap();
            let mut st = c.prepare_cached("SELECT track_id FROM track_artists WHERE artist_id = ?1")?;
            let v: rusqlite::Result<std::collections::HashSet<i64>> = st.query_map(params![artist_id], |r| r.get(0))?.collect();
            v?
        };
        let Some(idx) = self.index.read().unwrap().clone() else { return Ok(vec![]) };
        let (perm, _) = idx.sorted(SortSpec { key: SortKey::Library, dir: 1 });
        Ok(perm.iter().map(|p| idx.ids[*p as usize]).filter(|id| ids.contains(id)).collect())
    }

    /// All track ids of a view, in view order (a play context snapshot).
    pub fn view_ids(&self, view_id: u64) -> Vec<i64> {
        self.views.lock().unwrap().map.get(&view_id).map(|v| v.to_vec()).unwrap_or_default()
    }

    /// H2: what an action needs to know about each of its tracks, one byte per id in the given order (decoded in
    /// track-state.ts): rating · loved 8 · missing 16 · unsupported 32 · offline 64 · in the library 128.
    pub fn track_states(&self, ids: &[i64]) -> rusqlite::Result<Vec<u8>> {
        let values: Rc<Vec<rusqlite::types::Value>> = Rc::new(ids.iter().map(|i| rusqlite::types::Value::Integer(*i)).collect());
        let c = self.reader.lock().unwrap();
        let mut st = c.prepare_cached(
            "SELECT t.id, 128 + t.rating + 8 * (f.track_id IS NOT NULL) + 16 * (t.missing <> 0) + 32 * (t.unsupported <> 0)
                    + 64 * (s.status IN ('offline', 'not_found'))
             FROM tracks t
             LEFT JOIN favorites f ON f.track_id = t.id
             JOIN sources s ON s.id = t.source_id
             WHERE t.id IN rarray(?1)",
        )?;
        let by_id = st.query_map(params![values], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)? as u8)))?.collect::<rusqlite::Result<HashMap<i64, u8>>>()?;
        Ok(ids.iter().map(|id| by_id.get(id).copied().unwrap_or(0)).collect())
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
                    t.missing, t.unsupported, f.track_id IS NOT NULL, s.status IN ('offline', 'not_found'),
                    g.name, t.added_at, t.size,
                    (SELECT COUNT(*) FROM play_events pe WHERE pe.track_id = t.id),
                    (SELECT MAX(played_at) FROM play_events pe WHERE pe.track_id = t.id), t.album_id,
                    (SELECT ta.artist_id FROM track_artists ta WHERE ta.track_id = t.id ORDER BY ta.pos LIMIT 1), t.rating,
                    t.disc, t.track_no
             FROM tracks t
             LEFT JOIN albums al ON al.id = t.album_id
             LEFT JOIN favorites f ON f.track_id = t.id
             LEFT JOIN genres g ON g.id = t.genre_id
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
                genre: r.get(15)?,
                bitrate: r.get::<_, Option<i64>>(10)?.filter(|b| *b > 0),
                sample_rate: r.get(8)?,
                added_at: r.get(16)?,
                size: r.get(17)?,
                plays: r.get(18)?,
                last_played: r.get(19)?,
                path: r.get(2)?,
                album_id: r.get(20)?,
                artist_id: r.get(21)?,
                rating: r.get::<_, i64>(22)?.clamp(0, 5) as u8,
                disc: number(r.get(23)?),
                track_no: number(r.get(24)?),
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

    /// N14: a row with both numbers, with neither, with a disc only, and one whose numbers don't fit. The same bytes are
    /// decoded in scripts/tests/rows.test.mjs.
    #[test]
    fn rows_encode_to_the_shared_bytes() {
        let full = Row {
            id: 7,
            title: "Été".into(),
            artist: Some("Ann".into()),
            album: Some("ألبوم".into()),
            year: Some(1999),
            duration_sec: 61.5,
            format: Some("FLAC 16/44.1".into()),
            favorite: true,
            genre: Some("Jazz".into()),
            bitrate: Some(900),
            sample_rate: Some(44100),
            plays: 3,
            added_at: 1_700_000_000_000,
            last_played: Some(1_700_000_100_000),
            path: "C:/m/1.flac".into(),
            size: 1234,
            album_id: Some(5),
            artist_id: Some(6),
            rating: 4,
            disc: Some(2),
            track_no: Some(11),
            ..Default::default()
        };
        let bare = |id, disc, track_no| Row { id, title: format!("t{id}"), path: format!("p{id}"), disc, track_no, ..Default::default() };
        let rows = [full, bare(8, None, None), bare(9, Some(1), None), bare(10, Some(70_000), Some(65_535))];
        let hex: String = encode_rows(&rows).iter().map(|b| format!("{b:02x}")).collect();
        let shared: String = include_str!("../../scripts/tests/fixtures/rows.hex").split_whitespace().collect();
        assert_eq!(hex, shared, "the row format changed: change src/library/rows.ts and rows.hex too");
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

#[cfg(test)]
thread_local!(static TEST_PAUSE: std::cell::Cell<std::time::Duration> = const { std::cell::Cell::new(std::time::Duration::ZERO) });

#[cfg(test)]
mod view_tests {
    use super::*;
    use crate::albums::{AlbumSort, FormatFilter};
    use crate::artists::ArtistSort;

    /// H1: the focused row and the Shift anchor of All Music stay on their tracks in the next view.
    #[test]
    fn rows_are_followed_into_the_next_view() {
        let dir = std::env::temp_dir().join(format!("xcmp-follow-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let c = db::open(&dir.join("library.db")).unwrap();
        c.execute("INSERT INTO sources(id, path, status) VALUES (1, 'C:/m', 'ok')", []).unwrap();
        for id in 10..15 {
            c.execute("INSERT INTO tracks(id, source_id, path, mtime, size, title, added_at) VALUES (?1, 1, 'C:/m/' || ?1, 0, 1, 't' || ?1, 0)", [id]).unwrap();
        }
        let lib = Library::open(&dir.join("library.db")).unwrap();
        lib.rebuild().unwrap();
        let view = |dir: i8| lib.query(SortSpec { key: SortKey::Title, dir }, "", false, 0, 200).unwrap().view_id;
        let (up, down) = (view(1), view(-1));
        assert_eq!(lib.follow(up, down, &[0, 3, -1, 99]), [4, 1, -1, -1]);
        c.execute("DELETE FROM tracks WHERE id = 10", []).unwrap();
        lib.rebuild().unwrap();
        assert_eq!(lib.follow(up, view(1), &[0, 1]), [-1, 0], "a track that is gone");
        assert_eq!(lib.follow(9999, up, &[0]), [-1], "a view that was dropped");
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn many(name: &str, n: i64) -> (PathBuf, Arc<Library>) {
        let dir = std::env::temp_dir().join(format!("xcmp-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut c = db::open(&dir.join("library.db")).unwrap();
        let tx = c.transaction().unwrap();
        tx.execute("INSERT INTO sources(id, path, status) VALUES (1, 'C:/m', 'ok')", []).unwrap();
        for id in 1..=n {
            tx.execute("INSERT INTO tracks(id, source_id, path, mtime, size, title, added_at) VALUES (?1, 1, 'C:/m/' || ?1, 0, 1, 't' || ?1, 0)", [id]).unwrap();
        }
        tx.commit().unwrap();
        let lib = Arc::new(Library::open(&dir.join("library.db")).unwrap());
        lib.rebuild().unwrap();
        (dir, lib)
    }

    /// N14: rows and album heads have the numbers from the tags.
    #[test]
    fn rows_have_disc_and_track_number() {
        let (dir, lib) = many("discs", 4);
        let c = db::open(&dir.join("library.db")).unwrap();
        c.execute_batch(
            "INSERT INTO albums(id, gkey, folder, title) VALUES (1, 'a', 'C:/m', 'Two'), (2, 'b', 'C:/n', 'Untagged');
             UPDATE tracks SET album_id = 1, disc = 1, track_no = 9 WHERE id = 1;
             UPDATE tracks SET album_id = 1, disc = 2 WHERE id = 2;
             UPDATE tracks SET album_id = 2 WHERE id = 3;
             UPDATE tracks SET disc = 0, track_no = -1 WHERE id = 4;",
        )
        .unwrap();
        lib.rebuild().unwrap();
        let rows = lib.rows_by_ids(&[1, 2, 3, 4]).unwrap();
        assert_eq!(rows.iter().map(|r| (r.disc, r.track_no)).collect::<Vec<_>>(), [(Some(1), Some(9)), (Some(2), None), (None, None), (None, None)]);
        assert_eq!(lib.album_heads(&[1, 2]).unwrap().iter().map(|h| h.discs).collect::<Vec<_>>(), [2, 1]);
        // the album page's rows: each number once in the JSON
        let page = lib.album_detail(1).unwrap().unwrap();
        assert_eq!(page.discs, 2);
        let json = serde_json::to_string(&page.tracks_list[0]).unwrap();
        assert_eq!((json.matches("\"disc\":1").count(), json.matches("\"trackNo\":9").count(), json.matches("\"disc\"").count()), (1, 1, 1));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// M9: whoever asks for a rebuild gets an index that has what was in the database when they asked, however many
    /// rebuilds are asked for at once; an older one never replaces a newer one.
    #[test]
    fn an_older_rebuild_never_wins() {
        let (dir, lib) = many("rebuilds", 20);
        let l2 = lib.clone();
        let older = std::thread::spawn(move || {
            TEST_PAUSE.with(|p| p.set(std::time::Duration::from_millis(500)));
            l2.rebuild().unwrap();
        });
        std::thread::sleep(std::time::Duration::from_millis(250));
        let c = db::open(&dir.join("library.db")).unwrap();
        c.execute("INSERT INTO tracks(id, source_id, path, mtime, size, title, added_at) VALUES (9999, 1, 'C:/m/new', 0, 1, 'n', 0)", []).unwrap();
        let there = || lib.index.read().unwrap().clone().unwrap().pos_of.contains_key(&9999);
        lib.rebuild().unwrap();
        assert!(there(), "what was in the database when it was asked for");
        older.join().unwrap();
        assert!(there(), "the older rebuild put its index over the newer one");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// M9: requests made while a rebuild runs share the next one.
    #[test]
    fn rebuilds_asked_for_meanwhile_become_one() {
        let (dir, lib) = many("rebuildmany", 20);
        let before = lib.rebuilds.lock().unwrap().built;
        let slow = |lib: &Arc<Library>| {
            let lib = lib.clone();
            std::thread::spawn(move || {
                TEST_PAUSE.with(|p| p.set(std::time::Duration::from_millis(300)));
                lib.rebuild().unwrap().1
            })
        };
        let first = slow(&lib);
        std::thread::sleep(std::time::Duration::from_millis(100));
        let rest: Vec<_> = (0..8).map(|_| slow(&lib)).collect();
        for t in std::iter::once(first).chain(rest) {
            assert_eq!(t.join().unwrap(), 20);
        }
        assert_eq!(lib.rebuilds.lock().unwrap().built - before, 2);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// M9: a rating given while the index is being rebuilt is in the new index.
    #[test]
    fn a_rating_during_a_rebuild_is_kept() {
        let (dir, lib) = many("rebuildrate", 3000);
        let done = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let (l2, d2) = (lib.clone(), done.clone());
        let t = std::thread::spawn(move || {
            while !d2.load(std::sync::atomic::Ordering::Relaxed) {
                l2.rebuild().unwrap();
            }
        });
        let mut lost = 0;
        for id in 1..=300 {
            lib.rating_set(&[id], 5).unwrap();
        }
        done.store(true, std::sync::atomic::Ordering::Relaxed);
        t.join().unwrap();
        let idx = lib.index.read().unwrap().clone().unwrap();
        for id in 1..=300i64 {
            lost += (idx.rating[idx.pos_of[&id] as usize].load(std::sync::atomic::Ordering::Relaxed) != 5) as i32;
        }
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(lost, 0, "ratings missing from the index");
    }

    /// H2: rating, favorite and availability of any track, loaded in a list or not.
    #[test]
    fn states_of_tracks() {
        let dir = std::env::temp_dir().join(format!("xcmp-states-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let c = db::open(&dir.join("library.db")).unwrap();
        c.execute_batch(
            "INSERT INTO sources(id, path, status) VALUES (1, 'C:/m', 'ok'), (2, 'D:/m', 'offline');
             INSERT INTO tracks(id, source_id, path, mtime, size, title, added_at, rating, missing, unsupported) VALUES
               (1, 1, 'a', 0, 1, 'a', 0, 5, 0, 0), (2, 1, 'b', 0, 1, 'b', 0, 0, 1, 1), (3, 2, 'c', 0, 1, 'c', 0, 0, 0, 0);
             INSERT INTO favorites(track_id, added_at) VALUES (1, 0);",
        )
        .unwrap();
        let lib = Library::open(&dir.join("library.db")).unwrap();
        assert_eq!(lib.track_states(&[3, 1, 99, 2, 1]).unwrap(), [128 + 64, 128 + 5 + 8, 0, 128 + 16 + 32, 128 + 5 + 8]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// H7: an open list keeps showing its own tracks, albums and artists after the index is rebuilt: added ones don't
    /// shift it, removed ones leave a gap in their place.
    #[test]
    fn an_open_view_outlives_a_rebuild() {
        let dir = std::env::temp_dir().join(format!("xcmp-views-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let c = db::open(&dir.join("library.db")).unwrap();
        let add = |id: i64| {
            c.execute("INSERT INTO artists(id, name, fold) VALUES (?1, ?2, ?2)", params![id, format!("a{id:02}")]).unwrap();
            c.execute("INSERT INTO albums(id, gkey, folder, title, album_artist_id, artist_id) VALUES (?1, ?2, 'f', ?2, ?1, ?1)", params![id, format!("a{id:02}")]).unwrap();
            c.execute("INSERT INTO tracks(id, source_id, path, mtime, size, title, album_id, added_at) VALUES (?1, 1, 'C:/m/' || ?1, 0, 1, ?2, ?1, 0)", params![id, format!("t{id:02}")]).unwrap();
            c.execute("INSERT INTO track_artists VALUES (?1, ?1, 0)", [id]).unwrap();
        };
        c.execute("INSERT INTO sources(id, path, status) VALUES (1, 'C:/m', 'ok')", []).unwrap();
        (10..20).for_each(add);
        let lib = Library::open(&dir.join("library.db")).unwrap();
        lib.rebuild().unwrap();
        let v = lib.query(SortSpec { key: SortKey::Title, dir: 1 }, "", false, 0, 200).unwrap().view_id;
        let al = lib.albums_query(AlbumSort::Title, 1, FormatFilter::All, None, 0, 60).view_id;
        let ar = lib.artists_query(ArtistSort::Name, 1, "", 0, 60).view_id;
        let ids = |v: serde_json::Value| -> Vec<i64> { v.as_array().unwrap().iter().map(|r| r["id"].as_i64().unwrap_or(0)).collect() };
        let shown = || {
            [
                ids(serde_json::to_value(lib.rows(v, 0, 200).unwrap()).unwrap()),
                ids(serde_json::to_value(lib.albums_rows(al, 0, 60)).unwrap()),
                ids(serde_json::to_value(lib.artists_rows(ar, 0, 60)).unwrap()),
            ]
        };
        let before: Vec<i64> = (10..20).collect();
        assert_eq!(shown(), [before.clone(), before.clone(), before.clone()]);

        add(5); // sorts before all of them
        lib.rebuild().unwrap();
        assert_eq!(shown(), [before.clone(), before.clone(), before.clone()]);
        assert_eq!((lib.ids(v, 0, 10), lib.view_ids(v)), (before.clone(), before.clone()));
        assert_eq!(lib.albums_selection(al, Some(vec![0, 9])), (vec![10, 19], vec![10, 19]));

        c.execute_batch("DELETE FROM track_artists WHERE track_id > 5 AND track_id <> 15; DELETE FROM tracks WHERE id > 5 AND id <> 15; DELETE FROM albums WHERE id > 5 AND id <> 15; DELETE FROM artists WHERE id > 5 AND id <> 15;").unwrap();
        lib.rebuild().unwrap();
        let gaps = vec![0, 0, 0, 0, 0, 15, 0, 0, 0, 0];
        assert_eq!(shown(), [gaps.clone(), gaps.clone(), gaps]);
        assert_eq!(lib.albums_selection(al, None), (vec![15], vec![15]));
        drop((c, lib));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
