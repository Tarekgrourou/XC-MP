//! 1.3 CR-27 (N1) smart playlists: a name, rules and a sort, never a stored track list. Results are worked out each
//! time they are shown, against the in-memory index (`library::Index`), so no SQL is ever built from a rule. Three
//! small indexed reads fill in what the index doesn't keep current: loved tracks, an artist's credits, and play
//! counts / last plays (the index's play columns are only as new as its last rebuild).

use crate::db::now_ms;
use crate::identity::fold;
use crate::library::{Index, Library, SortKey, SortSpec, MISSING};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::sync::atomic::Ordering;
use std::sync::Arc;

type R<T> = rusqlite::Result<T>;
const DAY_MS: i64 = 86_400_000;
/// the index keeps dates as seconds since 2000-01-01 (UTC)
const EPOCH_2000: i64 = 946_684_800;

/// The UI's last time-zone offset (Date.getTimezoneOffset), for calls that don't carry one (Play from the sidebar).
static TZ_MIN: std::sync::atomic::AtomicI32 = std::sync::atomic::AtomicI32::new(0);
pub fn set_tz(tz_min: i32) {
    TZ_MIN.store(tz_min, Ordering::Relaxed);
}
pub fn tz() -> i32 {
    TZ_MIN.load(Ordering::Relaxed)
}

/// One condition. `value` / `value2` are numbers whose meaning depends on the field (see `Field`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Rule {
    pub field: Field,
    pub op: Op,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value2: Option<i64>,
    /// genre / artist rules: the name behind the id. Ids change with a restore and can be used again after a cleanup, so
    /// the name decides: an id that no longer has it is looked up again (`resolve`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

impl Rule {
    fn named(&self) -> bool {
        matches!(self.field, Field::Genre | Field::Artist)
    }
}

fn name_of(c: &Connection, field: Field, id: i64) -> R<Option<String>> {
    let sql = if field == Field::Genre { "SELECT name FROM genres WHERE id = ?1" } else { "SELECT name FROM artists WHERE id = ?1" };
    c.prepare_cached(sql)?.query_row([id], |r| r.get(0)).optional()
}

/// The rules with each genre / artist id as it is in this library now; None: not in it, the rule matches nothing.
/// Genres are kept as tagged ("rock" and "Rock" are two): the same spelling first, then the same folded name.
pub(crate) fn resolve(c: &Connection, rules: &[Rule]) -> R<Vec<Rule>> {
    let mut out = rules.to_vec();
    for r in out.iter_mut().filter(|r| r.named()) {
        let Some(name) = r.name.as_deref() else { continue }; // not stored yet (the rule editor's live count)
        let key = fold(name);
        let here = match r.value {
            Some(id) => name_of(c, r.field, id)?.is_some_and(|n| fold(&n) == key),
            None => false,
        };
        if !here {
            let sql = if r.field == Field::Genre { "SELECT id FROM genres WHERE fold = ?1 ORDER BY name = ?2 DESC, id LIMIT 1" } else { "SELECT id FROM artists WHERE fold = ?1 AND ?2 IS NOT NULL" };
            r.value = c.prepare_cached(sql)?.query_row(params![key, name], |r| r.get(0)).optional()?;
        }
    }
    Ok(out)
}

/// Puts the name beside each genre / artist id that has none. An id that is not in this library is dropped: it could
/// come to mean something else. Returns whether anything changed.
pub(crate) fn add_names(c: &Connection, rules: &mut [Rule]) -> R<bool> {
    let mut changed = false;
    for r in rules.iter_mut().filter(|r| r.named() && r.name.is_none()) {
        if let Some(id) = r.value {
            r.name = name_of(c, r.field, id)?;
            if r.name.is_none() {
                r.value = None;
            }
            changed = true;
        }
    }
    Ok(changed)
}

/// Stored rules from before names were kept get theirs, before any cleanup can take the genre or artist away.
pub(crate) fn name_stored_rules(c: &Connection) -> R<()> {
    let all: Vec<(i64, String)> = c.prepare("SELECT id, rules FROM smart_playlists")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<R<_>>()?;
    for (id, json) in all {
        let Ok(mut rules) = serde_json::from_str::<Vec<Rule>>(&json) else { continue };
        if add_names(c, &mut rules)? {
            c.execute("UPDATE smart_playlists SET rules = ?2 WHERE id = ?1", params![id, to_json(&rules)])?;
        }
    }
    Ok(())
}

pub(crate) fn to_json(rules: &[Rule]) -> String {
    serde_json::to_string(rules).unwrap_or_else(|_| "[]".into())
}

/// v1 fields (Tek, 20 Dec). Values: genre / artist = id; year = a year (decade: its first year); days, stars,
/// plays and minutes = counts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Field {
    /// is · isNot (any of the track's genre tags)
    Genre,
    /// hiRes · lossless · lossy (the Browse quality classes)
    Format,
    /// within (value days) · thisYear
    Added,
    /// is · between (value..=value2) · decade
    Year,
    /// atLeast (value stars) · unrated
    Rating,
    /// yes · no
    Loved,
    /// never · atLeast · atMost (value plays)
    Plays,
    /// within · notWithin (value days; never played counts as not within)
    LastPlayed,
    /// is (any credited artist, or the album artist)
    Artist,
    /// longer · shorter (value minutes)
    Length,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Op {
    Is,
    IsNot,
    HiRes,
    Lossless,
    Lossy,
    Within,
    ThisYear,
    Between,
    Decade,
    AtLeast,
    AtMost,
    Unrated,
    Yes,
    No,
    Never,
    NotWithin,
    Longer,
    Shorter,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartInfo {
    pub id: i64,
    pub name: String,
    pub match_any: bool,
    pub rules: Vec<Rule>,
    /// a name per rule for its chip (genre, artist); None for the others
    pub labels: Vec<Option<String>>,
    pub sort: SortSpec,
    pub tracks: u32,
    pub duration_sec: f64,
    /// the first 4 different albums in results order
    pub mosaic: Vec<i64>,
    pub created_at: i64,
    pub updated_at: i64,
    pub played_at: Option<i64>,
    /// false in the names-only list (1.3-Q): tracks, length and mosaic are not counted yet
    pub counted: bool,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartCount {
    pub tracks: u32,
    pub duration_sec: f64,
}

/// What the rules need beyond the index, read once per evaluation.
/// Plays and last play per track for the play rules. Rebuilt when a play is added (the newest rowid moves) or the
/// index is rebuilt (scans and repairs can move plays to another track id). One GROUP BY over every play costs
/// ~50 ms at 300k plays; the cache makes the second smart playlist, and every recount after, free.
pub struct PlaysCache {
    key: (i64, usize),
    plays: Arc<HashMap<i64, (u32, i64)>>,
}

struct Extra {
    loved: HashSet<i64>,
    /// track id → (plays, last play ms)
    plays: Arc<HashMap<i64, (u32, i64)>>,
    /// per Artist rule (by rule position): tracks crediting that artist
    credits: HashMap<usize, HashSet<i64>>,
}

impl Library {
    fn extra(&self, idx: &Arc<Index>, rules: &[Rule]) -> R<Extra> {
        let c = self.reader();
        let uses = |f: Field| rules.iter().any(|r| r.field == f);
        let loved = if uses(Field::Loved) { c.prepare_cached("SELECT track_id FROM favorites")?.query_map([], |r| r.get(0))?.collect::<R<_>>()? } else { HashSet::new() };
        let plays = if uses(Field::Plays) || uses(Field::LastPlayed) {
            let key = (c.query_row("SELECT IFNULL(MAX(rowid), 0) FROM play_events", [], |r| r.get::<_, i64>(0))?, Arc::as_ptr(idx) as usize);
            let mut cache = self.smart_plays.lock().unwrap();
            match cache.as_ref() {
                Some(p) if p.key == key => p.plays.clone(),
                _ => {
                    let plays: Arc<HashMap<i64, (u32, i64)>> = Arc::new(
                        c.prepare_cached("SELECT track_id, COUNT(*), MAX(played_at) FROM play_events GROUP BY track_id")?
                            .query_map([], |r| Ok((r.get::<_, i64>(0)?, (r.get::<_, i64>(1)? as u32, r.get::<_, i64>(2)?))))?
                            .collect::<R<_>>()?,
                    );
                    *cache = Some(PlaysCache { key, plays: plays.clone() });
                    plays
                }
            }
        } else {
            Arc::new(HashMap::new())
        };
        let mut credits = HashMap::new();
        for (k, r) in rules.iter().enumerate() {
            if r.field == Field::Artist {
                let set: HashSet<i64> = c.prepare_cached("SELECT track_id FROM track_artists WHERE artist_id = ?1")?.query_map(params![r.value.unwrap_or(0)], |r| r.get(0))?.collect::<R<_>>()?;
                credits.insert(k, set);
            }
        }
        Ok(Extra { loved, plays, credits })
    }

    /// Index positions of the tracks that match, in index order. No rules: nothing matches.
    fn matching(&self, idx: &Arc<Index>, match_any: bool, rules: &[Rule], tz_min: i32) -> R<Vec<u32>> {
        if rules.is_empty() {
            return Ok(vec![]);
        }
        let rules = &resolve(&self.reader(), rules)?[..];
        let ex = self.extra(idx, rules)?;
        let now = now_ms();
        let year_start = crate::lists::year_start(now, tz_min);
        let secs2000 = |ms: i64| (ms / 1000 - EPOCH_2000).max(0) as u32;
        let test = |k: usize, r: &Rule, i: usize| -> bool {
            let id = idx.ids[i];
            if r.named() && r.value.is_none() {
                return false; // not in this library: nothing matches, "is not" included
            }
            let v = r.value.unwrap_or(0);
            match (r.field, r.op) {
                (Field::Genre, op) => {
                    let has = idx.genre_list[idx.genre_off[i] as usize..idx.genre_off[i + 1] as usize].contains(&(v as u32));
                    if op == Op::IsNot { !has } else { has }
                }
                (Field::Format, Op::HiRes) => idx.quality[i] == 2,
                (Field::Format, Op::Lossless) => matches!(idx.quality[i], 1 | 2), // Hi-Res is lossless too (M18)
                (Field::Format, Op::Lossy) => idx.quality[i] == 3,
                (Field::Added, Op::ThisYear) => idx.added[i] != MISSING && idx.added[i] >= secs2000(year_start),
                (Field::Added, _) => idx.added[i] != MISSING && idx.added[i] >= secs2000(now - v * DAY_MS),
                (Field::Year, op) => {
                    let y = idx.year[i];
                    if y == MISSING {
                        return false;
                    }
                    let y = y as i64;
                    match op {
                        Op::Between => {
                            let (a, b) = (v.min(r.value2.unwrap_or(v)), v.max(r.value2.unwrap_or(v)));
                            (a..=b).contains(&y)
                        }
                        Op::Decade => (v..v + 10).contains(&y),
                        _ => y == v,
                    }
                }
                (Field::Rating, Op::Unrated) => idx.rating[i].load(Ordering::Relaxed) == 0,
                (Field::Rating, _) => idx.rating[i].load(Ordering::Relaxed) as i64 >= v.max(1),
                (Field::Loved, op) => ex.loved.contains(&id) == (op != Op::No),
                (Field::Plays, op) => {
                    let n = ex.plays.get(&id).map_or(0, |p| p.0) as i64;
                    match op {
                        Op::Never => n == 0,
                        Op::AtMost => n <= v,
                        _ => n >= v,
                    }
                }
                (Field::LastPlayed, op) => {
                    let recent = ex.plays.get(&id).is_some_and(|p| p.1 >= now - v * DAY_MS);
                    if op == Op::NotWithin { !recent } else { recent }
                }
                (Field::Artist, _) => idx.artist_of[i] == v || ex.credits.get(&k).is_some_and(|s| s.contains(&id)),
                (Field::Length, op) => {
                    let ms = idx.duration[i] as i64;
                    if ms == 0 {
                        return false;
                    }
                    if op == Op::Shorter { ms < v * 60_000 } else { ms > v * 60_000 }
                }
                _ => false,
            }
        };
        Ok((0..idx.ids.len())
            .filter(|&i| if match_any { rules.iter().enumerate().any(|(k, r)| test(k, r, i)) } else { rules.iter().enumerate().all(|(k, r)| test(k, r, i)) })
            .map(|i| i as u32)
            .collect())
    }

    /// The results as track ids, in `sort` order.
    pub fn smart_ids_for(&self, match_any: bool, rules: &[Rule], sort: SortSpec, tz_min: i32) -> R<Vec<i64>> {
        let Some(idx) = self.index.read().unwrap().clone() else { return Ok(vec![]) };
        let hit = self.matching(&idx, match_any, rules, tz_min)?;
        let mut on = vec![false; idx.ids.len()];
        for p in &hit {
            on[*p as usize] = true;
        }
        let (perm, _) = idx.sorted(sort);
        Ok(perm.iter().filter(|p| on[**p as usize]).map(|p| idx.ids[*p as usize]).collect())
    }

    /// Live count in the rule editor.
    pub fn smart_count(&self, match_any: bool, rules: &[Rule], tz_min: i32) -> R<SmartCount> {
        let Some(idx) = self.index.read().unwrap().clone() else { return Ok(SmartCount { tracks: 0, duration_sec: 0.0 }) };
        let hit = self.matching(&idx, match_any, rules, tz_min)?;
        let ms: u64 = hit.iter().map(|p| idx.duration[*p as usize] as u64).sum();
        Ok(SmartCount { tracks: hit.len() as u32, duration_sec: ms as f64 / 1000.0 })
    }

    fn smart_row(&self, id: i64) -> R<Option<(String, bool, Vec<Rule>, SortSpec, i64, i64, Option<i64>)>> {
        let c = self.reader();
        c.query_row(
            "SELECT name, match_any, rules, sort_key, sort_dir, created_at, updated_at, played_at FROM smart_playlists WHERE id = ?1 AND deleted_at IS NULL",
            params![id],
            |r| {
                let rules: String = r.get(2)?;
                let key: String = r.get(3)?;
                let key: SortKey = serde_json::from_value(serde_json::Value::String(key)).unwrap_or(SortKey::Added);
                Ok((r.get(0)?, r.get(1)?, serde_json::from_str(&rules).unwrap_or_default(), SortSpec { key, dir: r.get::<_, i64>(4)?.signum() as i8 }, r.get(5)?, r.get(6)?, r.get(7)?))
            },
        )
        .optional()
    }

    /// Chip names for genre and artist rules (a deleted genre or artist: None, the chip says so).
    fn labels(&self, rules: &[Rule]) -> R<Vec<Option<String>>> {
        let c = self.reader();
        resolve(&c, rules)?.iter().map(|r| if r.named() { name_of(&c, r.field, r.value.unwrap_or(0)) } else { Ok(None) }).collect()
    }

    pub fn smart_detail(&self, id: i64, tz_min: i32) -> R<Option<SmartInfo>> {
        let Some((name, match_any, rules, sort, created_at, updated_at, played_at)) = self.smart_row(id)? else { return Ok(None) };
        let ids = self.smart_ids_for(match_any, &rules, sort, tz_min)?;
        let Some(idx) = self.index.read().unwrap().clone() else { return Ok(None) };
        let mut ms = 0u64;
        let mut mosaic = Vec::new();
        for t in &ids {
            if let Some(p) = idx.pos_of.get(t) {
                ms += idx.duration[*p as usize] as u64;
                let a = idx.album_of[*p as usize];
                if a != 0 && mosaic.len() < 4 && !mosaic.contains(&a) {
                    mosaic.push(a);
                }
            }
        }
        let labels = self.labels(&rules)?;
        Ok(Some(SmartInfo { id, name, match_any, rules, labels, sort, tracks: ids.len() as u32, duration_sec: ms as f64 / 1000.0, mosaic, created_at, updated_at, played_at, counted: true }))
    }

    /// 1.3-Q: names and dates only, no rule is run (the Playlists page and sidebar draw their rows from this first).
    pub fn smart_names(&self) -> R<Vec<SmartInfo>> {
        let ids: Vec<i64> = self.reader().prepare_cached("SELECT id FROM smart_playlists WHERE deleted_at IS NULL")?.query_map([], |r| r.get(0))?.collect::<R<_>>()?;
        let mut out = Vec::with_capacity(ids.len());
        for id in ids {
            if let Some((name, match_any, rules, sort, created_at, updated_at, played_at)) = self.smart_row(id)? {
                let labels = vec![None; rules.len()];
                out.push(SmartInfo { id, name, match_any, rules, labels, sort, tracks: 0, duration_sec: 0.0, mosaic: vec![], created_at, updated_at, played_at, counted: false });
            }
        }
        out.sort_by_cached_key(|p| (crate::identity::fold(&p.name), p.id));
        Ok(out)
    }

    /// Sidebar and Playlists page, by name.
    pub fn smart_list(&self, tz_min: i32) -> R<Vec<SmartInfo>> {
        let ids: Vec<i64> = self.reader().prepare_cached("SELECT id FROM smart_playlists WHERE deleted_at IS NULL")?.query_map([], |r| r.get(0))?.collect::<R<_>>()?;
        let mut out: Vec<SmartInfo> = ids.iter().filter_map(|id| self.smart_detail(*id, tz_min).transpose()).collect::<R<_>>()?;
        out.sort_by_cached_key(|p| (crate::identity::fold(&p.name), p.id));
        Ok(out)
    }

    pub fn smart_ids(&self, id: i64, tz_min: i32) -> R<Vec<i64>> {
        let Some((_, match_any, rules, sort, ..)) = self.smart_row(id)? else { return Ok(vec![]) };
        self.smart_ids_for(match_any, &rules, sort, tz_min)
    }

    pub fn smart_create(&self, name: &str, match_any: bool, rules: &[Rule], sort: SortSpec) -> R<i64> {
        let mut rules = rules.to_vec();
        let key = serde_json::to_value(sort.key).ok().and_then(|v| v.as_str().map(str::to_string)).unwrap_or_else(|| "added".into());
        self.write(|tx| {
            add_names(tx, &mut rules)?;
            tx.execute(
                "INSERT INTO smart_playlists(name, match_any, rules, sort_key, sort_dir, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
                params![name.trim(), match_any, to_json(&rules), key, sort.dir as i64, now_ms()],
            )?;
            Ok(tx.last_insert_rowid())
        })
    }

    /// Name, match and rules from the editor; the sort keeps its own command (the Results Sort menu).
    pub fn smart_update(&self, id: i64, name: &str, match_any: bool, rules: &[Rule]) -> R<()> {
        let mut rules = rules.to_vec();
        self.write(|tx| {
            add_names(tx, &mut rules)?;
            tx.execute("UPDATE smart_playlists SET name = ?2, match_any = ?3, rules = ?4, updated_at = ?5 WHERE id = ?1", params![id, name.trim(), match_any, to_json(&rules), now_ms()])?;
            Ok(())
        })
    }

    pub fn smart_rename(&self, id: i64, name: &str) -> R<()> {
        self.write(|tx| {
            tx.execute("UPDATE smart_playlists SET name = ?2, updated_at = ?3 WHERE id = ?1", params![id, name.trim(), now_ms()])?;
            Ok(())
        })
    }

    pub fn smart_sort(&self, id: i64, sort: SortSpec) -> R<()> {
        let key = serde_json::to_value(sort.key).ok().and_then(|v| v.as_str().map(str::to_string)).unwrap_or_else(|| "added".into());
        self.write(|tx| {
            tx.execute("UPDATE smart_playlists SET sort_key = ?2, sort_dir = ?3 WHERE id = ?1", params![id, key, sort.dir as i64])?;
            Ok(())
        })
    }

    /// Delete with Undo, like playlists: hidden until undone, removed for good at the next start.
    pub fn smart_delete(&self, id: i64, deleted: bool) -> R<()> {
        self.write(|tx| {
            tx.execute("UPDATE smart_playlists SET deleted_at = ?2 WHERE id = ?1", params![id, deleted.then(now_ms)])?;
            Ok(())
        })
    }

    pub fn smart_played(&self, id: i64) -> R<()> {
        self.write(|tx| {
            tx.execute("UPDATE smart_playlists SET played_at = ?2 WHERE id = ?1", params![id, now_ms()])?;
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 6 tracks: genre Drone on 1–3, Hi-Res 1–2, years 1971 / 1975 / 1980 / 1999 / none / 2001, ratings, a love,
    /// plays (track 2 twice, one of them long ago), a credited artist.
    fn lib() -> (Library, std::path::PathBuf) {
        static N: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
        let dir = std::env::temp_dir().join(format!("xcmp-smart-{}-{}-{}", std::process::id(), now_ms(), N.fetch_add(1, Ordering::Relaxed)));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("library.db");
        let c: Connection = crate::db::open(&path).unwrap();
        let now = now_ms();
        c.execute_batch(
            "INSERT INTO sources(id, path, status) VALUES (1, 'C:/m', 'ok');
             INSERT INTO artists(id, name, fold) VALUES (1, 'Ann', 'ann'), (2, 'Bob', 'bob');
             INSERT INTO genres(id, name, fold) VALUES (1, 'Drone', 'drone'), (2, 'Pop', 'pop');
             INSERT INTO albums(id, gkey, folder, title, artist_id) VALUES (1, 'a', 'C:/m/a', 'A', 1), (2, 'b', 'C:/m/b', 'B', 2);",
        )
        .unwrap();
        let rows: [(i64, &str, i64, Option<i64>, i64, i64, i64, i64); 6] = [
            // id, codec, bit depth, year, duration ms, rating, album, added days ago
            (1, "FLAC", 24, Some(1971), 600_000, 5, 1, 0),
            (2, "FLAC", 24, Some(1975), 120_000, 4, 1, 3),
            (3, "FLAC", 16, Some(1980), 300_000, 0, 1, 40),
            (4, "MP3", 0, Some(1999), 200_000, 0, 2, 400),
            (5, "MP3", 0, None, 200_000, 2, 2, 1),
            (6, "FLAC", 16, Some(2001), 250_000, 0, 2, 2),
        ];
        for (id, codec, bits, year, dur, rating, album, ago) in rows {
            c.execute(
                "INSERT INTO tracks(id, source_id, path, mtime, size, title, artist_text, album_id, year, duration_ms, codec, sample_rate, bit_depth, missing, unsupported, added_at, rating)
                 VALUES (?1, 1, 'C:/m/' || ?1 || '.x', 0, 1, 't' || ?1, 'x', ?7, ?4, ?5, ?2, CASE WHEN ?3 = 24 THEN 96000 ELSE 44100 END, NULLIF(?3, 0), 0, 0, ?8, ?6)",
                params![id, codec, bits, year, dur, rating, album, now - ago * DAY_MS],
            )
            .unwrap();
            c.execute("INSERT INTO track_artists(track_id, artist_id, pos) VALUES (?1, ?2, 0)", params![id, if album == 1 { 1 } else { 2 }]).unwrap();
        }
        c.execute_batch(
            "INSERT INTO track_genres(track_id, genre_id, pos) VALUES (1, 1, 0), (2, 1, 0), (3, 1, 0), (3, 2, 1), (4, 2, 0);
             INSERT INTO track_artists(track_id, artist_id, pos) VALUES (6, 1, 1);
             INSERT INTO favorites(track_id, added_at) VALUES (3, 1);",
        )
        .unwrap();
        c.execute("INSERT INTO play_events(track_id, played_at) VALUES (2, ?1), (2, ?2), (4, ?2)", params![now - 60_000, now - 90 * DAY_MS]).unwrap();
        drop(c);
        let lib = Library::open(&path).unwrap();
        lib.rebuild().unwrap();
        (lib, dir)
    }

    fn rule(field: Field, op: Op, value: Option<i64>) -> Rule {
        Rule { field, op, value, value2: None, name: None }
    }

    fn ids(lib: &Library, any: bool, rules: &[Rule]) -> Vec<i64> {
        let mut v = lib.smart_ids_for(any, rules, SortSpec { key: SortKey::Title, dir: 1 }, 0).unwrap();
        v.sort();
        v
    }

    #[test]
    fn each_field_matches() {
        let (lib, dir) = lib();
        assert_eq!(ids(&lib, false, &[rule(Field::Genre, Op::Is, Some(1))]), [1, 2, 3]);
        assert_eq!(ids(&lib, false, &[rule(Field::Genre, Op::IsNot, Some(2))]), [1, 2, 5, 6]);
        assert_eq!(ids(&lib, false, &[rule(Field::Format, Op::HiRes, None)]), [1, 2]);
        assert_eq!(ids(&lib, false, &[rule(Field::Format, Op::Lossless, None)]), [1, 2, 3, 6], "Hi-Res is lossless too (M18)");
        assert_eq!(ids(&lib, false, &[rule(Field::Format, Op::Lossy, None)]), [4, 5]);
        assert_eq!(ids(&lib, false, &[rule(Field::Added, Op::Within, Some(7))]), [1, 2, 5, 6]);
        assert_eq!(ids(&lib, false, &[Rule { field: Field::Year, op: Op::Between, value: Some(1999), value2: Some(1975), name: None }]), [2, 3, 4]);
        assert_eq!(ids(&lib, false, &[rule(Field::Year, Op::Decade, Some(1970))]), [1, 2]);
        assert_eq!(ids(&lib, false, &[rule(Field::Year, Op::Is, Some(2001))]), [6]);
        assert_eq!(ids(&lib, false, &[rule(Field::Rating, Op::AtLeast, Some(4))]), [1, 2]);
        assert_eq!(ids(&lib, false, &[rule(Field::Rating, Op::Unrated, None)]), [3, 4, 6]);
        assert_eq!(ids(&lib, false, &[rule(Field::Loved, Op::Yes, None)]), [3]);
        assert_eq!(ids(&lib, false, &[rule(Field::Plays, Op::Never, None)]), [1, 3, 5, 6]);
        assert_eq!(ids(&lib, false, &[rule(Field::Plays, Op::AtLeast, Some(2))]), [2]);
        assert_eq!(ids(&lib, false, &[rule(Field::LastPlayed, Op::Within, Some(30))]), [2]);
        assert_eq!(ids(&lib, false, &[rule(Field::LastPlayed, Op::NotWithin, Some(30))]), [1, 3, 4, 5, 6]);
        assert_eq!(ids(&lib, false, &[rule(Field::Artist, Op::Is, Some(1))]), [1, 2, 3, 6], "album artist or a credit");
        assert_eq!(ids(&lib, false, &[rule(Field::Length, Op::Longer, Some(5))]), [1]);
        assert_eq!(ids(&lib, false, &[rule(Field::Length, Op::Shorter, Some(4))]), [2, 4, 5]);
        // all vs any; no rules match nothing
        let two = [rule(Field::Genre, Op::Is, Some(1)), rule(Field::Format, Op::Lossy, None)];
        assert_eq!(ids(&lib, false, &two), Vec::<i64>::new());
        assert_eq!(ids(&lib, true, &two), [1, 2, 3, 4, 5]);
        assert!(ids(&lib, false, &[]).is_empty());
        // 1.3-Q: the plays cache follows a new play (track 1 had none)
        let c = crate::db::open(&dir.join("library.db")).unwrap();
        c.execute("INSERT INTO play_events(track_id, played_at) VALUES (1, ?1)", params![now_ms()]).unwrap();
        drop(c);
        assert_eq!(ids(&lib, false, &[rule(Field::Plays, Op::Never, None)]), [3, 5, 6], "a new play moves track 1 out of Never played");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn stored_playlist_round_trip() {
        let (lib, dir) = lib();
        let rules = vec![rule(Field::Genre, Op::Is, Some(1)), rule(Field::Artist, Op::Is, Some(1))];
        let id = lib.smart_create(" Drone ", false, &rules, SortSpec { key: SortKey::Year, dir: -1 }).unwrap();
        let d = lib.smart_detail(id, 0).unwrap().unwrap();
        assert_eq!((d.name.as_str(), d.tracks, d.labels.clone()), ("Drone", 3, vec![Some("Drone".to_string()), Some("Ann".to_string())]));
        assert_eq!(lib.smart_ids(id, 0).unwrap(), [3, 2, 1], "newest year first");
        assert_eq!(d.mosaic, [1]);
        assert_eq!(d.duration_sec, 1020.0);
        lib.smart_sort(id, SortSpec { key: SortKey::Duration, dir: 1 }).unwrap();
        assert_eq!(lib.smart_ids(id, 0).unwrap(), [2, 3, 1]);
        lib.smart_update(id, "Ann drone", true, &rules[1..]).unwrap();
        assert_eq!(lib.smart_detail(id, 0).unwrap().unwrap().tracks, 4);
        assert_eq!(lib.smart_count(false, &rules, 0).unwrap().tracks, 3);
        lib.smart_delete(id, true).unwrap();
        assert!(lib.smart_detail(id, 0).unwrap().is_none() && lib.smart_list(0).unwrap().is_empty());
        lib.smart_delete(id, false).unwrap();
        assert_eq!(lib.smart_list(0).unwrap().len(), 1);
        lib.pin_set("smart", id, true).unwrap();
        assert_eq!(lib.pins().unwrap().iter().map(|p| (p.kind.as_str(), p.id)).collect::<Vec<_>>(), [("smart", id)]);
        let _ = std::fs::remove_dir_all(dir);
    }

    fn parse(json: &str) -> Vec<Rule> {
        serde_json::from_str(json).unwrap()
    }
    const ADDED: SortSpec = SortSpec { key: SortKey::Title, dir: 1 };
    fn sorted(mut v: Vec<i64>) -> Vec<i64> {
        v.sort();
        v
    }

    /// H4: a genre that is gone matches nothing (also for "is not"), even when its id now belongs to another genre;
    /// when it comes back under another id, the rule finds it again.
    #[test]
    fn a_rule_follows_the_name_not_the_id() {
        let (lib, dir) = lib();
        let is = lib.smart_create("is", false, &parse(r#"[{"field":"genre","op":"is","value":1}]"#), ADDED).unwrap();
        let not = lib.smart_create("not", false, &parse(r#"[{"field":"genre","op":"isNot","value":1}]"#), ADDED).unwrap();
        let any = lib.smart_create("any", true, &parse(r#"[{"field":"genre","op":"isNot","value":1},{"field":"loved","op":"yes"}]"#), ADDED).unwrap();
        assert_eq!(sorted(lib.smart_ids(not, 0).unwrap()), [4, 5, 6]);
        let c = crate::db::open(&dir.join("library.db")).unwrap();
        c.execute_batch("DELETE FROM track_genres WHERE genre_id = 1; DELETE FROM genres WHERE id = 1; INSERT INTO genres(id, name, fold) VALUES (1, 'Jazz', 'jazz'); INSERT INTO track_genres VALUES (5, 1, 0);").unwrap();
        lib.rebuild().unwrap();
        assert!(lib.smart_ids(is, 0).unwrap().is_empty(), "the id is Jazz now");
        assert!(lib.smart_ids(not, 0).unwrap().is_empty(), "unknown: is not matches nothing either");
        assert_eq!(lib.smart_ids(any, 0).unwrap(), [3], "the other condition still counts");
        assert_eq!(lib.smart_detail(is, 0).unwrap().unwrap().labels, [None]);
        c.execute_batch("INSERT INTO genres(id, name, fold) VALUES (9, 'drone', 'drone'); INSERT INTO track_genres VALUES (6, 9, 0);").unwrap();
        lib.rebuild().unwrap();
        assert_eq!(lib.smart_ids(is, 0).unwrap(), [6]);
        let _ = std::fs::remove_dir_all(dir);
    }

    /// H4: rules stored before names were kept get them when the library opens; one whose id is gone lets go of it.
    #[test]
    fn older_rules_get_their_names() {
        let (lib, dir) = lib();
        drop(lib);
        let path = dir.join("library.db");
        let c = crate::db::open(&path).unwrap();
        c.execute(
            "INSERT INTO smart_playlists(id, name, rules, created_at, updated_at) VALUES (1, 'x', ?1, 0, 0)",
            [r#"[{"field":"genre","op":"is","value":2},{"field":"artist","op":"is","value":1},{"field":"genre","op":"is","value":77},{"field":"year","op":"is","value":1999}]"#],
        )
        .unwrap();
        let _lib = Library::open(&path).unwrap();
        let rules: serde_json::Value = c.query_row("SELECT rules FROM smart_playlists", [], |r| r.get::<_, String>(0)).map(|s| serde_json::from_str(&s).unwrap()).unwrap();
        assert_eq!((rules[0]["name"].as_str(), rules[1]["name"].as_str()), (Some("Pop"), Some("Ann")));
        assert!(rules[2]["value"].is_null() && rules[3]["name"].is_null() && rules[3]["value"] == 1999, "{rules}");
        let _ = std::fs::remove_dir_all(dir);
    }

    /// H4: restore into a library with other ids: the rules find their genre and artist by name. A file from before
    /// names holds only ids: its playlist is kept, those rules match nothing and are counted.
    #[test]
    fn restored_rules_find_their_names() {
        let (a, dir_a) = lib();
        a.smart_create("drone", false, &parse(r#"[{"field":"genre","op":"is","value":1}]"#), ADDED).unwrap();
        a.smart_create("ann", false, &parse(r#"[{"field":"artist","op":"is","value":1}]"#), ADDED).unwrap();
        let file = dir_a.join("out.json");
        a.userdata_export(&file, "test").unwrap();
        let other = || {
            let (b, dir) = lib();
            let c = crate::db::open(&dir.join("library.db")).unwrap();
            c.execute_batch(
                "UPDATE genres SET name = 'x' WHERE id = 1; UPDATE genres SET name = 'Drone', fold = 'drone' WHERE id = 2; UPDATE genres SET name = 'Pop', fold = 'pop' WHERE id = 1;
                 UPDATE artists SET fold = 'x' WHERE id = 1; UPDATE artists SET name = 'Ann', fold = 'ann' WHERE id = 2; UPDATE artists SET name = 'Bob', fold = 'bob' WHERE id = 1;",
            )
            .unwrap();
            b.rebuild().unwrap();
            (b, dir)
        };
        let of = |l: &Library, name: &str| sorted(l.smart_ids(l.smart_list(0).unwrap().iter().find(|p| p.name == name).unwrap().id, 0).unwrap());
        let (b, dir_b) = other();
        let rep = serde_json::to_value(b.userdata_restore(&file).unwrap()).unwrap();
        assert_eq!((of(&b, "drone"), of(&b, "ann")), (vec![3, 4], vec![4, 5, 6]));
        assert_eq!(rep["rulesLost"], 0);

        let mut old: serde_json::Value = serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
        for p in old["smartPlaylists"].as_array_mut().unwrap() {
            for r in p["rules"].as_array_mut().unwrap() {
                r.as_object_mut().unwrap().remove("name");
            }
        }
        std::fs::write(&file, old.to_string()).unwrap();
        let (b, dir_c) = other();
        let pre = serde_json::to_value(b.userdata_preview(&file).unwrap()).unwrap();
        assert_eq!((&pre["playlists"], &pre["rulesLost"]), (&2.into(), &2.into()));
        b.userdata_restore(&file).unwrap();
        assert_eq!((of(&b, "drone"), of(&b, "ann")), (vec![], vec![]));
        drop(b);
        let b = Library::open(&dir_c.join("library.db")).unwrap();
        b.rebuild().unwrap();
        assert!(of(&b, "drone").is_empty(), "the next start does not guess either");
        for d in [dir_a, dir_b, dir_c] {
            let _ = std::fs::remove_dir_all(d);
        }
    }

    /// 100k: `XCMP_BENCH_DB=<copy> cargo test --release --lib smart_timing -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn smart_timing() {
        let Ok(db) = std::env::var("XCMP_BENCH_DB") else { return };
        let lib = Library::open(std::path::Path::new(&db)).unwrap();
        lib.rebuild().unwrap();
        let genre: i64 = lib.reader().query_row("SELECT genre_id FROM track_genres GROUP BY genre_id ORDER BY COUNT(*) DESC LIMIT 1", [], |r| r.get(0)).unwrap();
        let artist: i64 = lib.reader().query_row("SELECT artist_id FROM track_artists GROUP BY artist_id ORDER BY COUNT(*) DESC LIMIT 1", [], |r| r.get(0)).unwrap();
        let sets: Vec<(&str, bool, Vec<Rule>)> = vec![
            ("genre + hi-res + added this year", false, vec![rule(Field::Genre, Op::Is, Some(genre)), rule(Field::Format, Op::HiRes, None), rule(Field::Added, Op::ThisYear, None)]),
            ("lossless (most of the library)", false, vec![rule(Field::Format, Op::Lossless, None)]),
            ("never played, longer than 4 min", false, vec![rule(Field::Plays, Op::Never, None), rule(Field::Length, Op::Longer, Some(4))]),
            ("any: loved, 4★+, played in 30 days", true, vec![rule(Field::Loved, Op::Yes, None), rule(Field::Rating, Op::AtLeast, Some(4)), rule(Field::LastPlayed, Op::Within, Some(30))]),
            ("artist + decade", false, vec![rule(Field::Artist, Op::Is, Some(artist)), rule(Field::Year, Op::Decade, Some(1990))]),
        ];
        for (label, any, rules) in &sets {
            for key in [SortKey::Added, SortKey::Title] {
                let mut ms = Vec::new();
                let mut n = 0;
                for _ in 0..5 {
                    let t = std::time::Instant::now();
                    n = lib.smart_ids_for(*any, rules, SortSpec { key, dir: -1 }, 0).unwrap().len();
                    ms.push(t.elapsed().as_secs_f64() * 1e3);
                }
                ms.sort_by(|a, b| a.partial_cmp(b).unwrap());
                println!("{label} · sort {key:?}: median {:.2} ms, max {:.2} ms ({n} tracks)", ms[2], ms[4]);
            }
        }
        // 1.3-Q All playlists: the five rule sets above, stored, plus three more (eight smart playlists)
        let extra: Vec<(&str, bool, Vec<Rule>)> = vec![
            ("rated", false, vec![rule(Field::Rating, Op::AtLeast, Some(1))]),
            ("lossy, short", false, vec![rule(Field::Format, Op::Lossy, None), rule(Field::Length, Op::Shorter, Some(3))]),
            ("added in 30 days", false, vec![rule(Field::Added, Op::Within, Some(30))]),
        ];
        for (label, any, rules) in sets.iter().chain(extra.iter()) {
            lib.smart_create(label, *any, rules, SortSpec { key: SortKey::Added, dir: -1 }).unwrap();
        }
        for (label, f) in [("smart_names (8)", &(|| lib.smart_names().unwrap().len()) as &dyn Fn() -> usize), ("smart_list (8, counted)", &|| lib.smart_list(0).unwrap().len())] {
            let mut ms = Vec::new();
            let mut n = 0;
            for _ in 0..5 {
                let t = std::time::Instant::now();
                n = f();
                ms.push(t.elapsed().as_secs_f64() * 1e3);
            }
            ms.sort_by(|a, b| a.partial_cmp(b).unwrap());
            println!("{label}: median {:.2} ms, max {:.2} ms ({n})", ms[2], ms[4]);
        }
    }
}
