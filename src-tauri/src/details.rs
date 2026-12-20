//! CR-09 detail pages: the facts the Album, Artist and Playlist pages show beside their lists (info column and
//! cards), the artist's split discography and all-tracks order, and playlist sorts other than Custom order.
//! Only what the library has: a field with no value is left out (no ReplayGain: not stored).
use crate::albums::AlbumRow;
use crate::classify::QUALITY_SQL;
use crate::library::Library;
use rusqlite::{params, params_from_iter, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

type R<T> = rusqlite::Result<T>;

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistRef {
    pub id: i64,
    pub name: String,
}

/// Album page: info column meta, footer, Details / Your listening / In your playlists cards.
#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AlbumExtra {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub comment: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub release_type: Option<String>,
    /// shared by every track, else absent
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bit_depth: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sample_rate: Option<i64>,
    pub size: i64,
    pub added: i64,
    pub plays: i64,
    /// 1-based place among albums by plays (only when played)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rank: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_played: Option<i64>,
    pub played_tracks: u32,
    pub rated: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rating_avg: Option<f64>,
    pub playlists: Vec<PlaylistRef>,
    /// other albums by the album artist, then albums the artist appears on (More by)
    pub more: Vec<AlbumRow>,
    /// 1.3 (N2): other versions of this release (same album artist, same title without edition suffixes), oldest first
    pub versions: Vec<AlbumVersion>,
    /// 1.3 (N3): files with at least one tag or file problem ("Files 3 !")
    pub problems_count: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumVersion {
    #[serde(flatten)]
    pub album: AlbumRow,
    /// the stripped edition suffix as written ("Deluxe Edition"); absent → the UI shows format · year
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// the album's folder names a vinyl rip
    pub vinyl: bool,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FormatCount {
    pub format: String,
    pub albums: u32,
}

/// Artist page: split discography, header meta, In your library / Your listening cards.
#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ArtistExtra {
    /// newest first
    pub albums: Vec<AlbumRow>,
    pub eps: Vec<AlbumRow>,
    pub appears: Vec<AlbumRow>,
    pub tracks: u32,
    pub duration_sec: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year_from: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year_to: Option<i32>,
    pub genres: Vec<String>,
    pub plays: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rank: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_played: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub most_played: Option<AlbumRow>,
    pub favorites: u32,
    pub formats: Vec<FormatCount>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub first_added: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder: Option<String>,
    /// top 10 credited tracks by plays (the page shows 5, "Show 10" the rest) (empty with no play history)
    pub top: Vec<crate::library::Row>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ArtistCount {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<i64>,
    pub name: String,
    pub tracks: u32,
}

/// Playlist page cards: Top artists, Quality mix.
#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistExtra {
    pub top_artists: Vec<ArtistCount>,
    pub hires: u32,
    pub lossless: u32,
    pub lossy: u32,
    /// no quality class (other or unknown formats)
    pub other: u32,
    /// 1.3 N9 (CR-26 Stats): the most played track in the playlist; none before its first play
    #[serde(skip_serializing_if = "Option::is_none")]
    pub most_played: Option<MostPlayed>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MostPlayed {
    #[serde(flatten)]
    pub row: crate::library::Row,
    pub plays: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TrackSort {
    Album,
    Title,
    Artist,
    AlbumTitle,
    Added,
    Plays,
    Time,
}

/// ORDER BY keys; the direction applies to the first key, ties keep a stable order.
fn order_by(s: TrackSort, added: &str, dir: i8) -> String {
    let keys: Vec<String> = match s {
        TrackSort::Album => vec!["COALESCE(al.year, 9999)".into(), "al.title COLLATE NOCASE".into(), "COALESCE(t.disc, 1)".into(), "t.track_no".into(), "t.path".into()],
        TrackSort::Title => vec!["t.title COLLATE NOCASE".into(), "t.path".into()],
        TrackSort::Artist => vec!["t.artist_text COLLATE NOCASE".into(), "al.title COLLATE NOCASE".into(), "COALESCE(t.disc, 1)".into(), "t.track_no".into()],
        TrackSort::AlbumTitle => vec!["al.title COLLATE NOCASE".into(), "COALESCE(t.disc, 1)".into(), "t.track_no".into(), "t.path".into()],
        TrackSort::Added => vec![added.into(), "t.path".into()],
        TrackSort::Plays => vec!["(SELECT COUNT(*) FROM play_events p WHERE p.track_id = t.id)".into(), "t.title COLLATE NOCASE".into()],
        TrackSort::Time => vec!["t.duration_ms".into(), "t.title COLLATE NOCASE".into()],
    };
    let mut keys = keys;
    if dir < 0 {
        keys[0].push_str(" DESC");
    }
    keys.join(", ")
}

/// Release-type tag → section. EP and single go together; no tag (or anything else) → Albums. Compilations
/// and live albums are albums too (CR-09 names only three sections).
pub fn release_section(tag: Option<&str>) -> u8 {
    let Some(t) = tag else { return 0 };
    let t = t.to_ascii_lowercase();
    if t.split(|c: char| !c.is_ascii_alphanumeric()).any(|w| w == "ep" || w == "single") {
        1
    } else {
        0
    }
}

/// The most common release type among an album's tracks (ties → the first seen).
fn album_release_types(c: &Connection, ids: &[i64]) -> R<HashMap<i64, String>> {
    let mut out = HashMap::new();
    if ids.is_empty() {
        return Ok(out);
    }
    let marks = vec!["?"; ids.len()].join(",");
    let mut st = c.prepare(&format!(
        "SELECT album_id, release_type, COUNT(*) n FROM tracks WHERE album_id IN ({marks}) AND release_type IS NOT NULL AND release_type <> ''
         GROUP BY album_id, release_type ORDER BY album_id, n DESC"
    ))?;
    let mut q = st.query(params_from_iter(ids.iter()))?;
    while let Some(r) = q.next()? {
        out.entry(r.get(0)?).or_insert(r.get(1)?);
    }
    Ok(out)
}

/// Longest common folder of a list of paths ("D:\Music\Artist" for its album folders).
fn common_folder(paths: &[String]) -> Option<String> {
    let first = paths.first()?;
    let sep = |c: char| c == '\\' || c == '/';
    let mut parts: Vec<&str> = first.split(sep).collect();
    for p in &paths[1..] {
        let other: Vec<&str> = p.split(sep).collect();
        let same = parts.iter().zip(&other).take_while(|(a, b)| a.eq_ignore_ascii_case(b)).count();
        parts.truncate(same);
    }
    let s = parts.join(if first.contains('\\') { "\\" } else { "/" });
    (!s.is_empty() && parts.len() > 1).then_some(s)
}

impl Library {
    pub fn album_extra(&self, id: i64) -> R<Option<AlbumExtra>> {
        let Some(idx) = self.album_index() else { return Ok(None) };
        let favs = self.favs.read().unwrap();
        let Some(album) = idx.get(id, &favs) else { return Ok(None) };
        let c = self.reader();
        let mut e = AlbumExtra::default();
        // shared tag values: the first non-empty one when all tracks that have one agree
        let shared = |col: &str| -> R<Option<String>> {
            let v: Vec<String> = c
                .prepare(&format!("SELECT DISTINCT {col} FROM tracks WHERE album_id = ?1 AND {col} IS NOT NULL AND {col} <> ''"))?
                .query_map(params![id], |r| r.get(0))?
                .collect::<R<_>>()?;
            Ok(if v.len() == 1 { v.into_iter().next() } else { None })
        };
        e.label = shared("label")?;
        e.comment = shared("comment")?;
        e.release_type = shared("release_type")?;
        let nums = |col: &str| -> R<Option<i64>> {
            let v: Vec<Option<i64>> = c.prepare(&format!("SELECT DISTINCT {col} FROM tracks WHERE album_id = ?1"))?.query_map(params![id], |r| r.get(0))?.collect::<R<_>>()?;
            Ok(if v.len() == 1 { v[0] } else { None })
        };
        e.bit_depth = nums("bit_depth")?;
        e.sample_rate = nums("sample_rate")?;
        let (size, added, rated, avg): (i64, i64, u32, Option<f64>) = c.query_row(
            "SELECT COALESCE(SUM(size), 0), COALESCE(MIN(added_at), 0), SUM(rating > 0), AVG(NULLIF(rating, 0)) FROM tracks WHERE album_id = ?1",
            params![id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, Option<u32>>(2)?.unwrap_or(0), r.get(3)?)),
        )?;
        (e.size, e.added, e.rated, e.rating_avg) = (size, added, rated, avg);
        let (plays, last, played): (i64, Option<i64>, u32) = c.query_row(
            "SELECT COUNT(*), MAX(p.played_at), COUNT(DISTINCT p.track_id) FROM play_events p JOIN tracks t ON t.id = p.track_id WHERE t.album_id = ?1",
            params![id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        (e.plays, e.last_played, e.played_tracks) = (plays, last, played);
        if album.plays > 0 {
            e.rank = Some(1 + idx.rows.iter().filter(|a| a.plays > album.plays).count() as u32);
        }
        e.playlists = c
            .prepare_cached(
                "SELECT DISTINCT p.id, p.name FROM playlist_items i JOIN playlists p ON p.id = i.playlist_id JOIN tracks t ON t.id = i.track_id
                 WHERE t.album_id = ?1 AND p.deleted_at IS NULL ORDER BY p.name COLLATE NOCASE",
            )?
            .query_map(params![id], |r| Ok(PlaylistRef { id: r.get(0)?, name: r.get(1)? }))?
            .collect::<R<_>>()?;
        // More by: the album artist's other albums (newest first), then albums they appear on
        if let Some(artist) = album.artist_id {
            let own: Vec<i64> = c.prepare_cached("SELECT id FROM albums WHERE artist_id = ?1 AND id <> ?2")?.query_map(params![artist, id], |r| r.get(0))?.collect::<R<_>>()?;
            let appears: Vec<i64> = c
                .prepare_cached(
                    "SELECT DISTINCT t.album_id FROM track_artists ta JOIN tracks t ON t.id = ta.track_id JOIN albums al ON al.id = t.album_id
                     WHERE ta.artist_id = ?1 AND (al.artist_id IS NULL OR al.artist_id <> ?1) AND al.id <> ?2",
                )?
                .query_map(params![artist, id], |r| r.get(0))?
                .collect::<R<_>>()?;
            let mut own: Vec<AlbumRow> = own.iter().filter_map(|a| idx.get(*a, &favs)).collect();
            own.sort_by(|a, b| b.year.unwrap_or(0).cmp(&a.year.unwrap_or(0)).then(a.title.cmp(&b.title)));
            let mut more = own;
            more.extend(appears.iter().filter_map(|a| idx.get(*a, &favs)));
            more.truncate(12);
            e.more = more;
        }
        // Other versions: the album artist's albums whose title folds to the same key (compilations have none)
        if let (Some(artist), false) = (album.artist_id, album.compilation) {
            let key = crate::versions::version_key(&album.title).key;
            let mut st = c.prepare_cached("SELECT id, folder FROM albums WHERE artist_id = ?1 AND id <> ?2 AND compilation = 0")?;
            let cands: Vec<(i64, String)> = st.query_map(params![artist, id], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<R<_>>()?;
            for (vid, folder) in cands {
                let Some(row) = idx.get(vid, &favs) else { continue };
                let v = crate::versions::version_key(&row.title);
                if v.key == key {
                    e.versions.push(AlbumVersion { album: row, label: v.label, vinyl: crate::versions::folder_is_vinyl(&folder) });
                }
            }
            e.versions.sort_by(|a, b| a.album.year.unwrap_or(9999).cmp(&b.album.year.unwrap_or(9999)).then(a.album.title.cmp(&b.album.title)));
        }
        e.problems_count = crate::versions::album_files(&c, id)?.iter().filter(|f| !f.problems.is_empty()).count() as u32;
        Ok(Some(e))
    }

    /// 1.3 (N3): Album › Files rows.
    pub fn album_files(&self, id: i64) -> R<Vec<crate::versions::AlbumFile>> {
        crate::versions::album_files(&self.reader(), id)
    }

    pub fn artist_extra(&self, id: i64) -> R<Option<ArtistExtra>> {
        let Some(idx) = self.album_index() else { return Ok(None) };
        let favs = self.favs.read().unwrap();
        let c = self.reader();
        if c.query_row("SELECT 1 FROM artists WHERE id = ?1", params![id], |_| Ok(())).is_err() {
            return Ok(None);
        }
        let mut e = ArtistExtra::default();
        let own: Vec<(i64, String)> = c.prepare_cached("SELECT id, folder FROM albums WHERE artist_id = ?1")?.query_map(params![id], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<R<_>>()?;
        let appears: Vec<i64> = c
            .prepare_cached(
                "SELECT DISTINCT t.album_id FROM track_artists ta JOIN tracks t ON t.id = ta.track_id JOIN albums al ON al.id = t.album_id
                 WHERE ta.artist_id = ?1 AND (al.artist_id IS NULL OR al.artist_id <> ?1)",
            )?
            .query_map(params![id], |r| r.get(0))?
            .collect::<R<_>>()?;
        let own_ids: Vec<i64> = own.iter().map(|o| o.0).collect();
        let types = album_release_types(&c, &own_ids)?;
        let newest = |v: &mut Vec<AlbumRow>| v.sort_by(|a, b| b.year.unwrap_or(0).cmp(&a.year.unwrap_or(0)).then(a.title.cmp(&b.title)));
        for a in own_ids.iter().filter_map(|a| idx.get(*a, &favs)) {
            if release_section(types.get(&a.id).map(String::as_str)) == 1 {
                e.eps.push(a);
            } else {
                e.albums.push(a);
            }
        }
        e.appears = appears.iter().filter_map(|a| idx.get(*a, &favs)).collect();
        newest(&mut e.albums);
        newest(&mut e.eps);
        newest(&mut e.appears);
        // credited tracks
        let (tracks, dur, yfrom, yto, first): (u32, i64, Option<i32>, Option<i32>, Option<i64>) = c.query_row(
            "SELECT COUNT(*), COALESCE(SUM(t.duration_ms), 0), MIN(t.year), MAX(t.year), MIN(t.added_at)
             FROM tracks t WHERE t.id IN (SELECT track_id FROM track_artists WHERE artist_id = ?1)",
            params![id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )?;
        (e.tracks, e.duration_sec, e.year_from, e.year_to, e.first_added) = (tracks, dur as f64 / 1000.0, yfrom, yto, first);
        e.genres = c
            .prepare_cached(
                "SELECT g.name FROM track_genres tg JOIN genres g ON g.id = tg.genre_id
                 WHERE tg.track_id IN (SELECT track_id FROM track_artists WHERE artist_id = ?1)
                 GROUP BY g.id ORDER BY COUNT(*) DESC, g.name LIMIT 3",
            )?
            .query_map(params![id], |r| r.get(0))?
            .collect::<R<_>>()?;
        let (plays, last): (i64, Option<i64>) = c.query_row(
            "SELECT COUNT(*), MAX(played_at) FROM play_events WHERE track_id IN (SELECT track_id FROM track_artists WHERE artist_id = ?1)",
            params![id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        (e.plays, e.last_played) = (plays, last);
        if plays > 0 {
            let ahead: u32 = c.query_row(
                "SELECT COUNT(*) FROM (SELECT ta.artist_id FROM play_events p JOIN track_artists ta ON ta.track_id = p.track_id
                 GROUP BY ta.artist_id HAVING COUNT(*) > ?1)",
                params![plays],
                |r| r.get(0),
            )?;
            e.rank = Some(ahead + 1);
            e.most_played = e.albums.iter().chain(&e.eps).filter(|a| a.plays > 0).max_by_key(|a| a.plays).cloned();
        }
        e.favorites = c.query_row(
            "SELECT COUNT(*) FROM favorites WHERE track_id IN (SELECT track_id FROM track_artists WHERE artist_id = ?1)",
            params![id],
            |r| r.get(0),
        )?;
        let mut formats: Vec<FormatCount> = Vec::new();
        for a in e.albums.iter().chain(&e.eps) {
            if let Some(f) = &a.format {
                match formats.iter_mut().find(|x| &x.format == f) {
                    Some(x) => x.albums += 1,
                    None => formats.push(FormatCount { format: f.clone(), albums: 1 }),
                }
            }
        }
        formats.sort_by(|a, b| b.albums.cmp(&a.albums).then(a.format.cmp(&b.format)));
        e.formats = formats;
        let folders: Vec<String> = own.into_iter().map(|o| o.1).collect();
        e.folder = if folders.len() == 1 { folders.into_iter().next() } else { common_folder(&folders) };
        let top: Vec<i64> = c
            .prepare_cached(
                "SELECT ta.track_id FROM track_artists ta JOIN play_events p ON p.track_id = ta.track_id
                 WHERE ta.artist_id = ?1 GROUP BY ta.track_id ORDER BY COUNT(*) DESC, MAX(p.played_at) DESC LIMIT 10",
            )?
            .query_map(params![id], |r| r.get(0))?
            .collect::<R<_>>()?;
        drop(c);
        e.top = self.rows_by_ids(&top)?;
        Ok(Some(e))
    }

    /// All credited tracks of an artist in the chosen order (the page fetches rows by id in blocks).
    pub fn artist_tracks_sorted(&self, id: i64, sort: TrackSort, dir: i8) -> R<Vec<i64>> {
        let order = order_by(sort, "t.added_at", dir);
        let c = self.reader();
        let v = c
            .prepare(&format!(
                "SELECT t.id FROM tracks t LEFT JOIN albums al ON al.id = t.album_id
                 WHERE t.id IN (SELECT track_id FROM track_artists WHERE artist_id = ?1) ORDER BY {order}"
            ))?
            .query_map(params![id], |r| r.get(0))?
            .collect::<R<_>>()?;
        Ok(v)
    }

    pub fn tracks_rows_bin(&self, ids: &[i64]) -> R<Vec<u8>> {
        let rows = self.rows_by_ids(ids)?;
        Ok(crate::library::encode_rows(&rows))
    }

    /// Rows at given playlist positions (a sorted view's block), in that order. `added_at` is when the track was
    /// added to the playlist (the page's Added column).
    pub fn playlist_rows_at(&self, id: i64, positions: &[u32]) -> R<Vec<u8>> {
        let items: HashMap<u32, (i64, i64)> = {
            let c = self.reader();
            let marks = vec!["?"; positions.len()].join(",");
            let mut st = c.prepare(&format!("SELECT pos, track_id, added_at FROM playlist_items WHERE playlist_id = {id} AND pos IN ({marks})"))?;
            let v = st.query_map(params_from_iter(positions.iter()), |r| Ok((r.get::<_, u32>(0)?, (r.get(1)?, r.get(2)?))))?.collect::<R<_>>()?;
            v
        };
        let ids: Vec<i64> = positions.iter().filter_map(|p| items.get(p).map(|i| i.0)).collect();
        let by_id: HashMap<i64, crate::library::Row> = self.rows_by_ids(&ids)?.into_iter().map(|r| (r.id, r)).collect();
        let rows: Vec<crate::library::Row> = positions
            .iter()
            .filter_map(|p| {
                let (tid, added) = items.get(p)?;
                let mut r = by_id.get(tid)?.clone();
                r.added_at = *added;
                Some(r)
            })
            .collect();
        Ok(crate::library::encode_rows(&rows))
    }

    pub fn playlist_extra(&self, id: i64) -> R<PlaylistExtra> {
        let c = self.reader();
        let mut e = PlaylistExtra::default();
        let mut st = c.prepare_cached(&format!(
            "SELECT {QUALITY_SQL}, COUNT(*) FROM playlist_items i JOIN tracks t ON t.id = i.track_id WHERE i.playlist_id = ?1 GROUP BY 1"
        ))?;
        let mut q = st.query(params![id])?;
        while let Some(r) = q.next()? {
            let n: u32 = r.get(1)?;
            match r.get::<_, Option<String>>(0)?.as_deref() {
                Some("hires") => e.hires = n,
                Some("lossless") => e.lossless = n,
                Some("lossy") => e.lossy = n,
                _ => e.other += n,
            }
        }
        drop(q);
        e.top_artists = c
            .prepare_cached(
                "SELECT ta.artist_id, a.name, COUNT(*) n FROM playlist_items i JOIN track_artists ta ON ta.track_id = i.track_id AND ta.pos = 0
                 JOIN artists a ON a.id = ta.artist_id WHERE i.playlist_id = ?1 GROUP BY ta.artist_id ORDER BY n DESC, a.name COLLATE NOCASE LIMIT 5",
            )?
            .query_map(params![id], |r| Ok(ArtistCount { id: r.get(0)?, name: r.get(1)?, tracks: r.get(2)? }))?
            .collect::<R<_>>()?;
        // N9 Most played here: the playlist's track with the most plays (a track listed twice counts once)
        let top: Option<(i64, u32)> = c
            .query_row(
                "SELECT p.track_id, COUNT(*) n FROM play_events p WHERE p.track_id IN (SELECT track_id FROM playlist_items WHERE playlist_id = ?1)
                 GROUP BY p.track_id ORDER BY n DESC, MAX(p.played_at) DESC LIMIT 1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        drop(st);
        drop(c);
        if let Some((tid, plays)) = top {
            e.most_played = self.rows_by_ids(&[tid])?.into_iter().next().map(|row| MostPlayed { row, plays });
        }
        Ok(e)
    }

    /// Playlist positions in a sort (`None` = Playlist order; `Added` = added to the playlist), keeping only the
    /// tracks whose title, artists or album hold every word of `filter` (1.3 CR-26; empty = all).
    pub fn playlist_order(&self, id: i64, sort: Option<TrackSort>, dir: i8, filter: &str) -> R<Vec<u32>> {
        let order = sort.map_or_else(|| "i.pos".to_string(), |s| order_by(s, "i.added_at", dir));
        let v: Vec<(u32, i64)> = {
            let c = self.reader();
            let v = c
                .prepare(&format!(
                    "SELECT i.pos, i.track_id FROM playlist_items i JOIN tracks t ON t.id = i.track_id LEFT JOIN albums al ON al.id = t.album_id
                     WHERE i.playlist_id = ?1 ORDER BY {order}, i.pos"
                ))?
                .query_map(params![id], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<R<_>>()?;
            v
        };
        if filter.trim().is_empty() {
            return Ok(v.into_iter().map(|x| x.0).collect());
        }
        let ids: Vec<i64> = v.iter().map(|x| x.1).collect();
        let keep = self.text_matches(&ids, filter);
        Ok(v.into_iter().zip(keep).filter(|(_, k)| *k).map(|(x, _)| x.0).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 1.3-P timing on a library copy (never the live one) holding a big playlist:
    /// `XCMP_BENCH_DB=<copy> cargo test --release --lib playlist_page_timing -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn playlist_page_timing() {
        let Ok(db) = std::env::var("XCMP_BENCH_DB") else { return };
        let lib = Library::open(std::path::Path::new(&db)).unwrap();
        lib.rebuild().unwrap();
        let (id, n): (i64, i64) = lib
            .reader()
            .query_row("SELECT playlist_id, COUNT(*) n FROM playlist_items GROUP BY playlist_id ORDER BY n DESC LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap();
        let time = |label: &str, f: &dyn Fn() -> usize| {
            let mut ms = Vec::new();
            let mut out = 0;
            for _ in 0..5 {
                let t = std::time::Instant::now();
                out = f();
                ms.push(t.elapsed().as_secs_f64() * 1e3);
            }
            ms.sort_by(|a, b| a.partial_cmp(b).unwrap());
            println!("{label}: median {:.2} ms, max {:.2} ms ({out})", ms[2], ms[4]);
        };
        println!("playlist {id}, {n} items");
        time("playlist_extra", &|| lib.playlist_extra(id).unwrap().most_played.map_or(0, |m| m.plays as usize));
        time("order, Playlist order", &|| lib.playlist_order(id, None, 1, "").unwrap().len());
        time("order, Title, filter 'the'", &|| lib.playlist_order(id, Some(TrackSort::Title), 1, "the").unwrap().len());
        time("order, Plays, filter 'a b'", &|| lib.playlist_order(id, Some(TrackSort::Plays), -1, "a b").unwrap().len());
    }

    #[test]
    fn release_sections() {
        assert_eq!(release_section(None), 0);
        assert_eq!(release_section(Some("Album")), 0);
        assert_eq!(release_section(Some("compilation")), 0);
        assert_eq!(release_section(Some("EP")), 1);
        assert_eq!(release_section(Some("single")), 1);
        assert_eq!(release_section(Some("album; ep")), 1);
        assert_eq!(release_section(Some("Deep")), 0, "a word containing 'ep' is not an EP");
    }

    #[test]
    fn common_folders() {
        let v = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(common_folder(&v(&["D:\\Music\\Bon Iver\\i,i", "D:\\Music\\Bon Iver\\22"])).as_deref(), Some("D:\\Music\\Bon Iver"));
        assert_eq!(common_folder(&v(&["D:\\A\\x", "E:\\B\\y"])), None);
    }

    /// CR-09 on a fixture: discography split by release type, appears-on, album rank and listening, playlist
    /// quality mix and top artists, sorted playlist order and its Added date.
    #[test]
    fn detail_facts() {
        let dir = std::env::temp_dir().join(format!("xcmp-details-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("library.db");
        let c = crate::db::open(&db).unwrap();
        c.execute_batch(
            "INSERT INTO sources(id, path, status) VALUES (1, 'M:/', 'ok');
             INSERT INTO artists(id, name, fold) VALUES (1, 'Bon', 'bon'), (2, 'Guest', 'guest');
             INSERT INTO albums(id, gkey, folder, title, artist_id, year) VALUES
               (10, 'a', 'M:/Bon/LP', 'LP', 1, 2007), (11, 'b', 'M:/Bon/EP', 'Blood Bank', 1, 2009), (12, 'c', 'M:/VA', 'Comp', 2, 2009);",
        )
        .unwrap();
        // (id, album, release type, codec, bits, rate, label, artist)
        for (id, album, rt, codec, bits, rate, label, artist) in [
            (1, 10, None, "FLAC", 16, 44100, Some("Jag"), 1),
            (2, 10, None, "FLAC", 16, 44100, Some("Jag"), 1),
            (3, 11, Some("EP"), "FLAC", 24, 96000, None, 1),
            (4, 12, Some("compilation"), "MP3", 0, 44100, None, 1),
            (5, 12, Some("compilation"), "MP3", 0, 44100, None, 2),
        ] {
            c.execute(
                "INSERT INTO tracks(id, source_id, path, mtime, size, title, duration_ms, added_at, album_id, track_no, codec, bit_depth, sample_rate, release_type, label)
                 VALUES (?1, 1, ?2, 0, 100, ?3, 60000, ?1, ?4, ?1, ?5, NULLIF(?6, 0), ?7, ?8, ?9)",
                params![id, format!("M:/{id}.x"), format!("t{id}"), album, codec, bits, rate, rt, label],
            )
            .unwrap();
            c.execute("INSERT INTO track_artists(track_id, artist_id, pos) VALUES (?1, ?2, 0)", params![id, artist]).unwrap();
        }
        c.execute_batch(
            "INSERT INTO play_events(track_id, played_at) VALUES (1, 10), (1, 20), (2, 30), (5, 40);
             INSERT INTO playlists(id, name, created_at, updated_at) VALUES (7, 'Mix', 0, 0);
             INSERT INTO playlist_items(playlist_id, pos, track_id, added_at) VALUES (7, 0, 3, 500), (7, 1, 1, 100), (7, 2, 5, 300);",
        )
        .unwrap();
        drop(c);
        let lib = Library::open(&db).unwrap();
        lib.rebuild().unwrap();

        let a = lib.artist_extra(1).unwrap().unwrap();
        assert_eq!(a.albums.iter().map(|x| x.id).collect::<Vec<_>>(), vec![10], "no tag → Albums");
        assert_eq!(a.eps.iter().map(|x| x.id).collect::<Vec<_>>(), vec![11]);
        assert_eq!(a.appears.iter().map(|x| x.id).collect::<Vec<_>>(), vec![12], "credited on another artist's album");
        assert_eq!((a.tracks, a.plays, a.rank), (4, 3, Some(1)));
        assert_eq!(a.folder.as_deref(), Some("M:/Bon"));
        assert_eq!(a.top.iter().map(|r| r.id).collect::<Vec<_>>(), vec![1, 2]);
        assert_eq!(a.most_played.as_ref().map(|x| x.id), Some(10));

        let e = lib.album_extra(10).unwrap().unwrap();
        assert_eq!((e.label.as_deref(), e.bit_depth, e.sample_rate, e.size), (Some("Jag"), Some(16), Some(44100), 200));
        assert_eq!((e.plays, e.played_tracks, e.rank, e.last_played), (3, 2, Some(1), Some(30)));
        assert_eq!(e.playlists.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), vec!["Mix"]);
        assert_eq!(e.more.iter().map(|x| x.id).collect::<Vec<_>>(), vec![11, 12], "own albums, then appears on");
        assert_eq!(lib.album_extra(12).unwrap().unwrap().rank, Some(2));

        let p = lib.playlist_extra(7).unwrap();
        assert_eq!((p.hires, p.lossless, p.lossy, p.other), (1, 1, 1, 0));
        assert_eq!(p.top_artists.first().map(|x| (x.name.as_str(), x.tracks)), Some(("Bon", 2)));
        assert_eq!(lib.playlist_order(7, Some(TrackSort::Added), 1, "").unwrap(), vec![1, 2, 0]);
        assert_eq!(lib.playlist_order(7, Some(TrackSort::Title), -1, "").unwrap(), vec![2, 0, 1]);
        // 1.3 CR-26: Playlist order, the filter (title words, folded; no match = empty), N9 most played here
        assert_eq!(lib.playlist_order(7, None, 1, "").unwrap(), vec![0, 1, 2]);
        assert_eq!(lib.playlist_order(7, None, 1, "T5").unwrap(), vec![2]);
        assert_eq!(lib.playlist_order(7, Some(TrackSort::Title), -1, "t").unwrap(), vec![2, 0, 1]);
        assert!(lib.playlist_order(7, None, 1, "nothing here").unwrap().is_empty());
        let mp = lib.playlist_extra(7).unwrap().most_played.unwrap();
        assert_eq!((mp.row.id, mp.plays), (1, 2), "track 1 has two plays, track 5 one");
        assert_eq!(lib.artist_tracks_sorted(1, TrackSort::Album, 1).unwrap(), vec![1, 2, 3, 4]);
        assert_eq!(lib.artist_tracks_sorted(1, TrackSort::Album, -1).unwrap()[..2], [3, 4], "newest year first, then title");
    }

    /// 1.3 N2 + N3 timing on a real library copy (never the live one): `XCMP_BENCH_DB=<copy> cargo test --release
    /// --lib album_page_timing -- --ignored --nocapture`. Worst cases: every album of the artist with the most albums,
    /// and the album with the most tracks.
    #[test]
    #[ignore]
    fn album_page_timing() {
        let Ok(db) = std::env::var("XCMP_BENCH_DB") else { return };
        let lib = Library::open(std::path::Path::new(&db)).unwrap();
        lib.rebuild().unwrap();
        let (artist, ids, big): (i64, Vec<i64>, i64) = {
            let c = lib.reader();
            let artist: i64 = c.query_row("SELECT artist_id FROM albums WHERE artist_id IS NOT NULL AND compilation = 0 GROUP BY artist_id ORDER BY COUNT(*) DESC LIMIT 1", [], |r| r.get(0)).unwrap();
            let ids = c.prepare("SELECT id FROM albums WHERE artist_id = ?1").unwrap().query_map([artist], |r| r.get(0)).unwrap().collect::<R<_>>().unwrap();
            let big: i64 = c.query_row("SELECT album_id FROM tracks WHERE album_id IS NOT NULL GROUP BY album_id ORDER BY COUNT(*) DESC LIMIT 1", [], |r| r.get(0)).unwrap();
            (artist, ids, big)
        };
        let mut worst = (0f64, 0i64, 0usize);
        let mut total = 0f64;
        for id in &ids {
            let t = std::time::Instant::now();
            let e = lib.album_extra(*id).unwrap().unwrap();
            let ms = t.elapsed().as_secs_f64() * 1e3;
            total += ms;
            if ms > worst.0 {
                worst = (ms, *id, e.versions.len());
            }
        }
        let t = std::time::Instant::now();
        let f = lib.album_files(big).unwrap();
        let files_ms = t.elapsed().as_secs_f64() * 1e3;
        let t = std::time::Instant::now();
        let e = lib.album_extra(big).unwrap().unwrap();
        let big_ms = t.elapsed().as_secs_f64() * 1e3;
        println!(
            "artist {artist}: {} albums, album_extra mean {:.2} ms, max {:.2} ms (album {}, {} versions); biggest album {big}: {} files, album_files {files_ms:.2} ms, album_extra {big_ms:.2} ms ({} problems)",
            ids.len(), total / ids.len() as f64, worst.0, worst.1, worst.2, f.len(), e.problems_count
        );
    }

    /// 1.3 N2 + N3 on a fixture: versions by the same artist only, labels and the vinyl folder; file problems.
    #[test]
    fn versions_and_files() {
        let dir = std::env::temp_dir().join(format!("xcmp-versions-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("library.db");
        let c = crate::db::open(&db).unwrap();
        c.execute_batch(
            "INSERT INTO sources(id, path, status) VALUES (1, 'M:/', 'ok'), (2, 'N:/', 'offline');
             INSERT INTO artists(id, name, fold) VALUES (1, 'Fleetwood', 'fleetwood'), (2, 'Other', 'other');
             INSERT INTO genres(id, name, fold) VALUES (1, 'Rock', 'rock');
             INSERT INTO albums(id, gkey, folder, title, artist_id, album_artist_id, year) VALUES
               (20, 'a', 'M:/F/Rumours', 'Rumours', 1, 1, 1977),
               (21, 'b', 'M:/F/Rumours (2004)', 'Rumours (Deluxe Edition)', 1, 1, 2004),
               (22, 'c', 'M:/F/Rumours [Vinyl]', 'Rumours', 1, 1, 1977),
               (23, 'd', 'M:/O/Rumours', 'Rumours', 2, 2, 1990),
               (24, 'e', 'M:/F/Tusk', 'Tusk', 1, NULL, 1979);
             INSERT INTO album_art(album_id, kind) VALUES (20, 'embedded'), (24, 'none');",
        )
        .unwrap();
        // (id, album, track_no, year, genre, unsupported, missing, source)
        for (id, album, no, year, genre, uns, miss, src) in [
            (1, 20, Some(1), Some(1977), true, 0, 0, 1),
            (2, 20, None, None, false, 1, 0, 1),
            (3, 21, Some(1), Some(2004), true, 0, 0, 1),
            (4, 22, Some(1), Some(1977), true, 0, 0, 2),
            (5, 23, Some(1), Some(1990), true, 0, 1, 1),
            (6, 24, Some(1), Some(1979), true, 0, 0, 1),
        ] {
            c.execute(
                "INSERT INTO tracks(id, source_id, path, mtime, size, title, duration_ms, added_at, album_id, track_no, year, codec, unsupported, missing)
                 VALUES (?1, ?8, ?2, 0, 100, ?3, 60000, ?1, ?4, ?5, ?6, 'FLAC', ?7, ?9)",
                params![id, format!("M:/{id}.flac"), format!("t{id}"), album, no, year, uns, src, miss],
            )
            .unwrap();
            if genre {
                c.execute("INSERT INTO track_genres(track_id, genre_id, pos) VALUES (?1, 1, 0)", params![id]).unwrap();
            }
        }
        drop(c);
        let lib = Library::open(&db).unwrap();
        lib.rebuild().unwrap();

        let e = lib.album_extra(20).unwrap().unwrap();
        let v: Vec<(i64, Option<&str>, bool)> = e.versions.iter().map(|v| (v.album.id, v.label.as_deref(), v.vinyl)).collect();
        assert_eq!(v, vec![(22, None, true), (21, Some("Deluxe Edition"), false)], "same artist only, oldest first");
        assert_eq!(e.problems_count, 1);
        assert!(lib.album_extra(24).unwrap().unwrap().versions.is_empty());

        use crate::versions::Problem::*;
        let f = lib.album_files(20).unwrap();
        assert_eq!(f.iter().map(|x| (x.track_id, x.problems.clone())).collect::<Vec<_>>(), vec![(1, vec![]), (2, vec![NoGenre, NoTrackNo, NoYear, Unsupported])]);
        assert_eq!(lib.album_files(22).unwrap()[0].problems, vec![Missing], "offline source");
        assert_eq!(lib.album_files(23).unwrap()[0].problems, vec![Missing], "missing file");
        assert_eq!(lib.album_files(24).unwrap()[0].problems, vec![NoAlbumArtist, MissingArtwork]);
    }
}
