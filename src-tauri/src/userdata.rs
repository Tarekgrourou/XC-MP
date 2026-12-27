//! 1.4-A: export and restore what only the app database holds: favorites (tracks, albums, artists), ratings,
//! playlists, smart playlists, pins and play history. The library itself (files, tags, covers) is not in the file;
//! a scan rebuilds it.
//!
//! A track is written once, in `tracks`, with its path and its tags (artist, album, title, length); everything
//! else points at it by position. A restore finds each track by path first, then by those tags, so the file still
//! applies after a full rescan, a moved library or on another machine. Restore only adds: it never deletes and
//! never overwrites a rating or favorite you already have.
//!
//! 1.4-B: loved and pinned albums also list their tracks. An album's key holds its folder when it has no album artist,
//! so in a moved library or on another computer the album is found by its tracks instead.

use crate::db;
use crate::identity::fold;
use crate::library::Library;
use crate::smart::{self, Rule};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

type R<T> = rusqlite::Result<T>;

pub const FORMAT: &str = "xcmp-userdata";
pub const VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrackRef {
    pub path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub artist: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub album: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration_ms: Option<i64>,
}

/// A track (index into `tracks`) and a time (unix ms).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct At {
    pub t: usize,
    pub at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Rated {
    pub t: usize,
    pub stars: u8,
    #[serde(default)]
    pub at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct KeyAt {
    pub key: String,
    pub at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Playlist {
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    #[serde(default)]
    pub played_at: Option<i64>,
    pub items: Vec<At>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Smart {
    pub name: String,
    pub match_any: bool,
    /// the rule set as stored (JSON array of `smart::Rule`)
    pub rules: serde_json::Value,
    pub sort_key: String,
    pub sort_dir: i64,
    pub created_at: i64,
    pub updated_at: i64,
    #[serde(default)]
    pub played_at: Option<i64>,
}

/// The tracks (positions in `tracks`) of a loved or pinned album.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AlbumTracks {
    pub key: String,
    pub tracks: Vec<usize>,
}

/// `ref`: an album grouping key, artist or genre fold, decade; for playlists the playlist's position in this file.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Pin {
    pub kind: String,
    #[serde(rename = "ref")]
    pub rf: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Export {
    pub format: String,
    pub version: u32,
    pub exported_at: i64,
    pub app: String,
    pub tracks: Vec<TrackRef>,
    pub favorites: Vec<At>,
    pub ratings: Vec<Rated>,
    pub fav_albums: Vec<KeyAt>,
    pub fav_artists: Vec<KeyAt>,
    /// since 1.4-B; files written before have none
    #[serde(default)]
    pub albums: Vec<AlbumTracks>,
    pub playlists: Vec<Playlist>,
    pub smart_playlists: Vec<Smart>,
    pub pins: Vec<Pin>,
    pub plays: Vec<At>,
}

/// What an export holds, for the Settings toast.
#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ExportSummary {
    pub favorites: usize,
    pub ratings: usize,
    pub playlists: usize,
    pub plays: usize,
}

/// Collects the export (one read transaction, so the parts agree).
pub fn collect(c: &Connection, app: &str) -> R<Export> {
    let tx = c.unchecked_transaction()?;
    let mut refs: Vec<TrackRef> = Vec::new();
    let mut at_of: HashMap<i64, usize> = HashMap::new();
    let mut get = tx.prepare_cached(
        "SELECT t.path, t.title, t.artist_text, al.title, t.duration_ms FROM tracks t LEFT JOIN albums al ON al.id = t.album_id WHERE t.id = ?1",
    )?;
    let mut track = |id: i64| -> R<Option<usize>> {
        if let Some(i) = at_of.get(&id) {
            return Ok(Some(*i));
        }
        let Some(r) = get
            .query_row(params![id], |r| Ok(TrackRef { path: r.get(0)?, title: r.get(1)?, artist: r.get(2)?, album: r.get(3)?, duration_ms: r.get(4)? }))
            .optional()?
        else {
            return Ok(None);
        };
        refs.push(r);
        at_of.insert(id, refs.len() - 1);
        Ok(Some(refs.len() - 1))
    };

    let pairs = |sql: &str| -> R<Vec<(i64, i64)>> { tx.prepare(sql)?.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect() };
    let mut favorites = Vec::new();
    for (id, at) in pairs("SELECT track_id, added_at FROM favorites ORDER BY added_at, track_id")? {
        if let Some(t) = track(id)? {
            favorites.push(At { t, at });
        }
    }
    let mut ratings = Vec::new();
    let rated: Vec<(i64, i64, Option<i64>)> =
        tx.prepare("SELECT id, rating, rated_at FROM tracks WHERE rating > 0 ORDER BY id")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<R<_>>()?;
    for (id, stars, at) in rated {
        if let Some(t) = track(id)? {
            ratings.push(Rated { t, stars: stars.clamp(0, 5) as u8, at });
        }
    }
    let keys = |sql: &str| -> R<Vec<KeyAt>> { tx.prepare(sql)?.query_map([], |r| Ok(KeyAt { key: r.get(0)?, at: r.get(1)? }))?.collect() };
    let fav_albums = keys("SELECT gkey, added_at FROM fav_albums ORDER BY added_at, gkey")?;
    let fav_artists = keys("SELECT fold, added_at FROM fav_artists ORDER BY added_at, fold")?;

    let lists: Vec<(i64, Playlist)> = tx
        .prepare("SELECT id, name, description, created_at, updated_at, played_at FROM playlists WHERE deleted_at IS NULL ORDER BY id")?
        .query_map([], |r| {
            Ok((r.get(0)?, Playlist { name: r.get(1)?, description: r.get(2)?, created_at: r.get(3)?, updated_at: r.get(4)?, played_at: r.get(5)?, items: Vec::new() }))
        })?
        .collect::<R<_>>()?;
    let mut playlists = Vec::with_capacity(lists.len());
    let mut list_pos: HashMap<i64, usize> = HashMap::new();
    for (id, mut p) in lists {
        let items: Vec<(i64, i64)> = tx.prepare_cached("SELECT track_id, added_at FROM playlist_items WHERE playlist_id = ?1 ORDER BY pos")?.query_map(params![id], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<R<_>>()?;
        for (tid, at) in items {
            if let Some(t) = track(tid)? {
                p.items.push(At { t, at });
            }
        }
        list_pos.insert(id, playlists.len());
        playlists.push(p);
    }
    let smarts: Vec<(i64, Smart, String)> = tx
        .prepare("SELECT id, name, match_any, rules, sort_key, sort_dir, created_at, updated_at, played_at FROM smart_playlists WHERE deleted_at IS NULL ORDER BY id")?
        .query_map([], |r| {
            let rules: String = r.get(3)?;
            Ok((
                r.get(0)?,
                Smart { name: r.get(1)?, match_any: r.get::<_, i64>(2)? != 0, rules: serde_json::Value::Null, sort_key: r.get(4)?, sort_dir: r.get(5)?, created_at: r.get(6)?, updated_at: r.get(7)?, played_at: r.get(8)? },
                rules,
            ))
        })?
        .collect::<R<_>>()?;
    let mut smart_pos: HashMap<i64, usize> = HashMap::new();
    let mut smart_playlists = Vec::with_capacity(smarts.len());
    for (id, mut s, rules) in smarts {
        s.rules = match serde_json::from_str::<Vec<Rule>>(&rules) {
            Ok(mut r) => {
                smart::add_names(&tx, &mut r)?; // ids mean nothing in another library
                serde_json::to_value(r).unwrap_or_default()
            }
            Err(_) => serde_json::from_str(&rules).unwrap_or(serde_json::Value::Array(Vec::new())),
        };
        smart_pos.insert(id, smart_playlists.len());
        smart_playlists.push(s);
    }
    let mut pins = Vec::new();
    let raw: Vec<(String, String)> = tx.prepare("SELECT kind, ref FROM pins ORDER BY pos")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<R<_>>()?;
    for (kind, rf) in raw {
        let rf = match kind.as_str() {
            "playlist" => rf.parse::<i64>().ok().and_then(|id| list_pos.get(&id)).map(|p| p.to_string()),
            "smart" => rf.parse::<i64>().ok().and_then(|id| smart_pos.get(&id)).map(|p| p.to_string()),
            _ => Some(rf),
        };
        if let Some(rf) = rf {
            pins.push(Pin { kind, rf });
        }
    }
    let mut albums = Vec::new();
    let held: Vec<String> = tx
        .prepare("SELECT gkey FROM albums WHERE gkey IN (SELECT gkey FROM fav_albums) OR gkey IN (SELECT ref FROM pins WHERE kind = 'album') ORDER BY gkey")?
        .query_map([], |r| r.get(0))?
        .collect::<R<_>>()?;
    for key in held {
        let ids: Vec<i64> = tx
            .prepare_cached("SELECT t.id FROM tracks t JOIN albums al ON al.id = t.album_id WHERE al.gkey = ?1 ORDER BY t.disc, t.track_no, t.id")?
            .query_map([&key], |r| r.get(0))?
            .collect::<R<_>>()?;
        let mut tracks = Vec::with_capacity(ids.len());
        for id in ids {
            tracks.extend(track(id)?);
        }
        albums.push(AlbumTracks { key, tracks });
    }
    // plays of tracks still in the library; plays of files removed for good have no file to point at
    let mut plays = Vec::new();
    for (id, at) in pairs("SELECT track_id, played_at FROM play_events WHERE track_id IN (SELECT id FROM tracks) ORDER BY played_at, track_id")? {
        if let Some(t) = track(id)? {
            plays.push(At { t, at });
        }
    }
    drop(get);
    Ok(Export {
        format: FORMAT.into(),
        version: VERSION,
        exported_at: db::now_ms(),
        app: app.into(),
        tracks: refs,
        favorites,
        ratings,
        fav_albums,
        fav_artists,
        albums,
        playlists,
        smart_playlists,
        pins,
        plays,
    })
}

impl Export {
    pub fn summary(&self) -> ExportSummary {
        ExportSummary { favorites: self.favorites.len() + self.fav_albums.len() + self.fav_artists.len(), ratings: self.ratings.len(), playlists: self.playlists.len() + self.smart_playlists.len(), plays: self.plays.len() }
    }
}

impl Library {
    /// Writes the export to `path` (a temporary file first, so a failed write never leaves half a file).
    pub fn userdata_export(&self, path: &std::path::Path, app: &str) -> Result<ExportSummary, String> {
        let c = db::open_reader(self.db_path()).map_err(|e| e.to_string())?;
        let ex = collect(&c, app).map_err(|e| e.to_string())?;
        save(path, &ex, std::fs::File::create, |f| f.sync_all()).map_err(|e| e.to_string())?;
        Ok(ex.summary())
    }
}

/// Writes `ex` next to `path`, makes sure it reached the disk, then takes the place of the old file. On any error the old
/// file stays and the part file goes. `open` / `sync` are the file's own; a test passes a writer that fails.
fn save<W: std::io::Write>(path: &std::path::Path, ex: &Export, open: impl FnOnce(std::path::PathBuf) -> std::io::Result<W>, sync: impl FnOnce(W) -> std::io::Result<()>) -> std::io::Result<()> {
    let part = path.with_extension("json.part");
    let write = |w: W| -> std::io::Result<()> {
        let mut b = std::io::BufWriter::new(w);
        serde_json::to_writer(&mut b, ex)?;
        // the last buffer is written here: dropping the writer would hide its error
        sync(b.into_inner().map_err(|e| e.into_error())?)
    };
    let done = open(part.clone()).and_then(write).and_then(|()| std::fs::rename(&part, path));
    if done.is_err() {
        let _ = std::fs::remove_file(&part);
    }
    done
}

/// The matching key of a track's tags: folded artist, album, title. Length is compared separately (± 1 s).
pub fn tag_key(artist: Option<&str>, album: Option<&str>, title: Option<&str>) -> Option<String> {
    let title = title.map(fold).filter(|t| !t.trim().is_empty())?;
    Some(format!("{}\u{1f}{}\u{1f}{}", artist.map(fold).unwrap_or_default(), album.map(fold).unwrap_or_default(), title))
}

// ---------------------------------------------------------------- restore

/// Counts for the confirm dialog (preview) and the result toast (after restore).
#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RestoreReport {
    /// tracks in the file, and how many were found in this library (by path, or by tags when the path changed)
    pub tracks: usize,
    pub matched: usize,
    pub by_tags: usize,
    pub favorites: usize,
    pub ratings: usize,
    pub playlists: usize,
    /// playlists and smart playlists left alone because one of the same name is already here
    pub playlists_kept: usize,
    /// genre and artist rules of the added smart playlists that hold only an id (files from before names were kept):
    /// they match nothing until picked again
    pub rules_lost: usize,
    pub pins: usize,
    pub plays: usize,
}

pub fn parse(path: &std::path::Path) -> Result<Export, String> {
    let f = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let ex: Export = serde_json::from_reader(std::io::BufReader::new(f)).map_err(|_| "not-an-export".to_string())?;
    if ex.format != FORMAT {
        return Err("not-an-export".into());
    }
    if ex.version > VERSION {
        return Err("newer-version".into());
    }
    Ok(ex)
}

/// Each exported track's id in this library, or None. Path first; then a unique track with the same tags and a
/// length within 1 s. Two lookalikes (same tags and length) match neither: a wrong match would be worse than none.
pub fn match_tracks(c: &Connection, refs: &[TrackRef]) -> R<(Vec<Option<i64>>, usize)> {
    let mut by_path: HashMap<String, i64> = HashMap::new();
    let mut by_tags: HashMap<String, Vec<(i64, Option<i64>)>> = HashMap::new();
    let mut q = c.prepare("SELECT t.id, t.path, t.title, t.artist_text, al.title, t.duration_ms FROM tracks t LEFT JOIN albums al ON al.id = t.album_id")?;
    let rows = q.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?, r.get::<_, Option<String>>(3)?, r.get::<_, Option<String>>(4)?, r.get::<_, Option<i64>>(5)?)))?;
    for row in rows {
        let (id, path, title, artist, album, dur) = row?;
        by_path.insert(crate::repair::norm(&path), id);
        if let Some(k) = tag_key(artist.as_deref(), album.as_deref(), title.as_deref()) {
            by_tags.entry(k).or_default().push((id, dur));
        }
    }
    let mut tagged = 0;
    let out = refs
        .iter()
        .map(|r| {
            if let Some(id) = by_path.get(&crate::repair::norm(&r.path)) {
                return Some(*id);
            }
            let k = tag_key(r.artist.as_deref(), r.album.as_deref(), r.title.as_deref())?;
            let near: Vec<i64> = by_tags.get(&k)?.iter().filter(|(_, d)| match (d, r.duration_ms) { (Some(a), Some(b)) => (a - b).abs() <= 1000, (None, None) => true, _ => false }).map(|(id, _)| *id).collect();
            (near.len() == 1).then(|| {
                tagged += 1;
                near[0]
            })
        })
        .collect();
    Ok((out, tagged))
}

/// The key an exported album has in this library: its own, else the album that holds more than half of its tracks
/// found here. None: the album is not in this library.
fn album_here(tx: &Connection, ex: &Export, ids: &[Option<i64>], key: &str) -> R<Option<String>> {
    if tx.prepare_cached("SELECT EXISTS(SELECT 1 FROM albums WHERE gkey = ?1)")?.query_row([key], |r| r.get(0))? {
        return Ok(Some(key.to_string()));
    }
    let Some(al) = ex.albums.iter().find(|a| a.key == key) else { return Ok(None) };
    let mut votes: HashMap<Option<String>, usize> = HashMap::new();
    let mut q = tx.prepare_cached("SELECT al.gkey FROM tracks t LEFT JOIN albums al ON al.id = t.album_id WHERE t.id = ?1")?;
    for id in al.tracks.iter().filter_map(|t| ids.get(*t).copied().flatten()) {
        *votes.entry(q.query_row([id], |r| r.get(0))?).or_default() += 1;
    }
    Ok(crate::carry::majority(&votes).cloned().flatten())
}

/// Which playlist here each one in the file is, by name (None: not here, so it is added). Each playlist here stands for
/// one in the file at most: two of the same name in the file are two playlists. The same creation date goes first (an
/// earlier restore keeps it), then the oldest. `sql` lists id, name and created_at, oldest first.
fn same_name<'a>(tx: &Connection, sql: &str, file: impl Iterator<Item = (&'a str, i64)>) -> R<Vec<Option<i64>>> {
    let mut here: Vec<(i64, String, i64)> = tx.prepare(sql)?.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<R<_>>()?;
    let file: Vec<(&str, i64)> = file.collect();
    let mut found = vec![None; file.len()];
    for dated in [true, false] {
        for (slot, (name, at)) in found.iter_mut().zip(&file).filter(|(slot, _)| slot.is_none()) {
            if let Some(i) = here.iter().position(|h| h.1 == *name && (!dated || h.2 == *at)) {
                *slot = Some(here.remove(i).0);
            }
        }
    }
    Ok(found)
}

/// Adds the export to `tx`. `dry`: count only (the transaction is rolled back by the caller).
pub fn apply(tx: &Connection, ex: &Export, ids: &[Option<i64>]) -> R<RestoreReport> {
    let id = |t: usize| ids.get(t).copied().flatten();
    let mut rep = RestoreReport { tracks: ex.tracks.len(), matched: ids.iter().filter(|i| i.is_some()).count(), ..Default::default() };
    {
        let mut ins = tx.prepare_cached("INSERT OR IGNORE INTO favorites(track_id, added_at) VALUES (?1, ?2)")?;
        for f in &ex.favorites {
            if let Some(t) = id(f.t) {
                rep.favorites += ins.execute(params![t, f.at])?;
            }
        }
        // an album or artist that is not in this library is left out, like a track that is not
        let mut ins = tx.prepare_cached("INSERT OR IGNORE INTO fav_albums(gkey, added_at) VALUES (?1, ?2)")?;
        for k in &ex.fav_albums {
            if let Some(key) = album_here(tx, ex, ids, &k.key)? {
                rep.favorites += ins.execute(params![key, k.at])?;
            }
        }
        let mut ins = tx.prepare_cached("INSERT OR IGNORE INTO fav_artists(fold, added_at) SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM artists WHERE fold = ?1)")?;
        for k in &ex.fav_artists {
            rep.favorites += ins.execute(params![k.key, k.at])?;
        }
        // a rating you already set here wins
        let mut up = tx.prepare_cached("UPDATE tracks SET rating = ?2, rated_at = ?3 WHERE id = ?1 AND rating = 0")?;
        for r in &ex.ratings {
            if let (Some(t), 1..=5) = (id(r.t), r.stars) {
                rep.ratings += up.execute(params![t, r.stars, r.at])?;
            }
        }
    }
    // playlists: one of the same name already here is kept as it is
    let mut list_ids: Vec<Option<i64>> = Vec::with_capacity(ex.playlists.len());
    let here = same_name(tx, "SELECT id, name, created_at FROM playlists WHERE deleted_at IS NULL ORDER BY id", ex.playlists.iter().map(|p| (p.name.as_str(), p.created_at)))?;
    for (p, have) in ex.playlists.iter().zip(here) {
        if let Some(have) = have {
            rep.playlists_kept += 1;
            list_ids.push(Some(have));
            continue;
        }
        tx.execute(
            "INSERT INTO playlists(name, description, created_at, updated_at, played_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![p.name, p.description, p.created_at, p.updated_at, p.played_at],
        )?;
        let pid = tx.last_insert_rowid();
        let mut ins = tx.prepare_cached("INSERT INTO playlist_items(playlist_id, pos, track_id, added_at) VALUES (?1, ?2, ?3, ?4)")?;
        let mut pos = 0i64;
        for it in &p.items {
            if let Some(t) = id(it.t) {
                ins.execute(params![pid, pos, t, it.at])?;
                pos += 1;
            }
        }
        rep.playlists += 1;
        list_ids.push(Some(pid));
    }
    let mut smart_ids: Vec<Option<i64>> = Vec::with_capacity(ex.smart_playlists.len());
    let here = same_name(tx, "SELECT id, name, created_at FROM smart_playlists WHERE deleted_at IS NULL ORDER BY id", ex.smart_playlists.iter().map(|s| (s.name.as_str(), s.created_at)))?;
    for (s, have) in ex.smart_playlists.iter().zip(here) {
        if let Some(have) = have {
            rep.playlists_kept += 1;
            smart_ids.push(Some(have));
            continue;
        }
        let rules = match serde_json::from_value::<Vec<Rule>>(s.rules.clone()) {
            Ok(mut rules) => {
                for r in rules.iter_mut().filter(|r| matches!(r.field, smart::Field::Genre | smart::Field::Artist) && r.name.is_none()) {
                    r.value = None; // another library's id
                    rep.rules_lost += 1;
                }
                // the ids of this library, where the names are in it
                for (r, here) in rules.clone().iter().zip(rules.iter_mut()) {
                    here.value = smart::resolve(tx, std::slice::from_ref(r))?[0].value.or(r.value);
                }
                smart::to_json(&rules)
            }
            Err(_) => s.rules.to_string(),
        };
        tx.execute(
            "INSERT INTO smart_playlists(name, match_any, rules, sort_key, sort_dir, created_at, updated_at, played_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![s.name, s.match_any as i64, rules, s.sort_key, s.sort_dir, s.created_at, s.updated_at, s.played_at],
        )?;
        rep.playlists += 1;
        smart_ids.push(Some(tx.last_insert_rowid()));
    }
    {
        let mut ins = tx.prepare_cached("INSERT OR IGNORE INTO pins(kind, ref, pos) VALUES (?1, ?2, (SELECT COALESCE(MAX(pos), -1) + 1 FROM pins))")?;
        for p in &ex.pins {
            let rf = match p.kind.as_str() {
                "playlist" => p.rf.parse::<usize>().ok().and_then(|i| list_ids.get(i).copied().flatten()).map(|id| id.to_string()),
                "smart" => p.rf.parse::<usize>().ok().and_then(|i| smart_ids.get(i).copied().flatten()).map(|id| id.to_string()),
                "album" => album_here(tx, ex, ids, &p.rf)?,
                "artist" => tx.query_row("SELECT fold FROM artists WHERE fold = ?1", [&p.rf], |r| r.get(0)).optional()?,
                _ => Some(p.rf.clone()),
            };
            if let Some(rf) = rf {
                rep.pins += ins.execute(params![p.kind, rf])?;
            }
        }
        // a play already here (same track, same moment) is not counted twice
        let mut ins = tx.prepare_cached("INSERT INTO play_events(track_id, played_at) SELECT ?1, ?2 WHERE NOT EXISTS (SELECT 1 FROM play_events WHERE track_id = ?1 AND played_at = ?2)")?;
        for p in &ex.plays {
            if let Some(t) = id(p.t) {
                rep.plays += ins.execute(params![t, p.at])?;
            }
        }
    }
    Ok(rep)
}

impl Library {
    /// What a restore of `path` would add, without writing (the confirm dialog's counts).
    pub fn userdata_preview(&self, path: &std::path::Path) -> Result<RestoreReport, String> {
        let ex = parse(path)?;
        let mut c = db::open(self.db_path()).map_err(|e| e.to_string())?;
        let tx = c.transaction().map_err(|e| e.to_string())?;
        let (ids, tagged) = match_tracks(&tx, &ex.tracks).map_err(|e| e.to_string())?;
        let mut rep = apply(&tx, &ex, &ids).map_err(|e| e.to_string())?;
        rep.by_tags = tagged;
        tx.rollback().map_err(|e| e.to_string())?;
        Ok(rep)
    }

    /// Adds the export at `path` to this library, then refreshes what the app keeps in memory.
    pub fn userdata_restore(&self, path: &std::path::Path) -> Result<RestoreReport, String> {
        let ex = parse(path)?;
        let (rep, tagged) = self
            .write(|tx| {
                let (ids, tagged) = match_tracks(tx, &ex.tracks)?;
                Ok((apply(tx, &ex, &ids)?, tagged))
            })
            .map_err(|e| e.to_string())?;
        self.rebuild().map_err(|e| e.to_string())?;
        *self.smart_plays.lock().unwrap() = None;
        Ok(RestoreReport { by_tags: tagged, ..rep })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lib(dir: &std::path::Path, paths: &[(&str, &str, i64)]) -> Connection {
        let _ = std::fs::remove_dir_all(dir);
        std::fs::create_dir_all(dir).unwrap();
        let c = db::open(&dir.join("library.db")).unwrap();
        c.execute("INSERT INTO sources(id, path, status) VALUES (1, 'D:\\Music', 'ok')", []).unwrap();
        c.execute("INSERT INTO albums(id, gkey, title, folder) VALUES (1, 'k-arrival', 'Arrival', 'D:\\Music\\ABBA')", []).unwrap();
        for (i, (path, title, dur)) in paths.iter().enumerate() {
            c.execute(
                "INSERT INTO tracks(id, source_id, path, mtime, size, title, artist_text, album_id, duration_ms, added_at) VALUES (?1, 1, ?2, 0, 1, ?3, 'ABBA', 1, ?4, 0)",
                params![i as i64 + 1, path, title, dur],
            )
            .unwrap();
        }
        c
    }

    /// Export from one library; restore into a rescanned one where the files moved (match by tags) and two
    /// lookalikes exist (no match); a second restore adds nothing.
    #[test]
    fn round_trip_by_path_and_tags() {
        let base = std::env::temp_dir().join(format!("xcmp-ud-{}", std::process::id()));
        let a = lib(&base.join("a"), &[("D:\\Music\\ABBA\\01.flac", "When I Kissed the Teacher", 181_000), ("D:\\Music\\ABBA\\02.flac", "Dancing Queen", 231_000), ("D:\\Music\\ABBA\\03.flac", "My Love, My Life", 232_000)]);
        a.execute_batch(
            "INSERT INTO favorites VALUES (1, 100), (2, 200);
             UPDATE tracks SET rating = 4, rated_at = 300 WHERE id = 2;
             INSERT INTO fav_albums VALUES ('k-arrival', 400);
             INSERT INTO playlists(id, name, created_at, updated_at) VALUES (7, 'Road', 1, 2);
             INSERT INTO playlist_items(playlist_id, pos, track_id, added_at) VALUES (7, 0, 3, 5), (7, 1, 1, 6);
             INSERT INTO smart_playlists(id, name, match_any, rules, created_at, updated_at) VALUES (4, 'Loved', 0, '[{\"field\":\"loved\"}]', 1, 2);
             INSERT INTO pins(kind, ref, pos) VALUES ('playlist', '7', 0), ('smart', '4', 1), ('album', 'k-arrival', 2);
             INSERT INTO play_events VALUES (2, 1000), (2, 2000), (3, 3000);",
        )
        .unwrap();
        let ex = collect(&a, "test").unwrap();
        assert_eq!((ex.tracks.len(), ex.favorites.len(), ex.ratings.len(), ex.plays.len(), ex.pins.len()), (3, 2, 1, 3, 3));
        let json = serde_json::to_string(&ex).unwrap();
        let ex: Export = serde_json::from_str(&json).unwrap();

        // b: 01 moved (same tags, length 0.4 s off), 02 at the same path, 03 has a lookalike twin (no match)
        let mut b = lib(
            &base.join("b"),
            &[("E:\\New\\01 Teacher.flac", "When I Kissed the Teacher", 181_400), ("D:\\Music\\ABBA\\02.flac", "Dancing Queen", 231_000), ("E:\\New\\03.flac", "My Love, My Life", 232_000), ("E:\\Dup\\03.flac", "My Love, My Life", 232_300)],
        );
        b.execute("INSERT INTO playlists(name, created_at, updated_at) VALUES ('Road', 9, 9)", []).unwrap();
        let tx = b.transaction().unwrap();
        let (ids, tagged) = match_tracks(&tx, &ex.tracks).unwrap();
        assert_eq!(ids, vec![Some(1), Some(2), None]);
        assert_eq!(tagged, 1);
        let rep = apply(&tx, &ex, &ids).unwrap();
        assert_eq!((rep.matched, rep.favorites, rep.ratings, rep.plays), (2, 3, 1, 2), "{rep:?}");
        assert_eq!((rep.playlists, rep.playlists_kept, rep.pins), (1, 1, 3), "Road kept, Loved added: {rep:?}");
        tx.commit().unwrap();
        let rating: i64 = b.query_row("SELECT rating FROM tracks WHERE id = 2", [], |r| r.get(0)).unwrap();
        assert_eq!(rating, 4);
        // again: nothing new
        let tx = b.transaction().unwrap();
        let rep = apply(&tx, &ex, &ids).unwrap();
        assert_eq!((rep.favorites, rep.ratings, rep.plays, rep.playlists, rep.pins), (0, 0, 0, 0, 0), "{rep:?}");
        drop(tx);
        drop((a, b));
        let _ = std::fs::remove_dir_all(&base);
    }

    /// 1.3.1: two playlists of the same name in the file are two playlists. All come back with their own content and
    /// pin, a second restore adds nothing, and one that is already here is not added again.
    #[test]
    fn playlists_of_the_same_name_all_come_back() {
        let base = std::env::temp_dir().join(format!("xcmp-ud-names-{}", std::process::id()));
        let files = [("D:\\M\\1.flac", "One", 100_000), ("D:\\M\\2.flac", "Two", 200_000)];
        let a = lib(&base.join("a"), &files);
        a.execute_batch(
            "INSERT INTO playlists(id, name, created_at, updated_at) VALUES (1, 'Mix', 10, 10), (2, 'Mix', 20, 20);
             INSERT INTO playlist_items(playlist_id, pos, track_id, added_at) VALUES (1, 0, 1, 5), (2, 0, 2, 5);
             INSERT INTO smart_playlists(id, name, match_any, rules, created_at, updated_at) VALUES (1, 'Smart playlist', 0, '[{\"field\":\"loved\"}]', 10, 10), (2, 'Smart playlist', 1, '[{\"field\":\"loved\"}]', 20, 20);
             INSERT INTO pins(kind, ref, pos) VALUES ('playlist', '2', 0), ('smart', '2', 1);",
        )
        .unwrap();
        let ex = collect(&a, "test").unwrap();
        let ids = [Some(1), Some(2)];
        let lists = |c: &Connection| -> Vec<(i64, i64)> {
            c.prepare("SELECT p.created_at, i.track_id FROM playlists p JOIN playlist_items i ON i.playlist_id = p.id ORDER BY p.created_at").unwrap().query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().collect::<R<_>>().unwrap()
        };
        let smarts = |c: &Connection| -> Vec<(i64, i64)> {
            c.prepare("SELECT created_at, match_any FROM smart_playlists ORDER BY created_at").unwrap().query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().collect::<R<_>>().unwrap()
        };
        // an empty library: both of each, and the pins are on the second ones
        let b = lib(&base.join("b"), &files);
        let rep = apply(&b, &ex, &ids).unwrap();
        assert_eq!((rep.playlists, rep.playlists_kept, rep.pins), (4, 0, 2), "{rep:?}");
        assert_eq!((lists(&b), smarts(&b)), (vec![(10, 1), (20, 2)], vec![(10, 0), (20, 1)]));
        let pinned: (i64, i64) = b
            .query_row("SELECT (SELECT created_at FROM playlists WHERE id = (SELECT ref FROM pins WHERE kind = 'playlist')), (SELECT created_at FROM smart_playlists WHERE id = (SELECT ref FROM pins WHERE kind = 'smart'))", [], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap();
        assert_eq!(pinned, (20, 20));
        // again: nothing new
        let rep = apply(&b, &ex, &ids).unwrap();
        assert_eq!((rep.playlists, rep.playlists_kept, rep.pins), (0, 4, 0), "{rep:?}");
        // the first ones deleted here: they come back, the second ones are not doubled
        b.execute_batch("DELETE FROM playlist_items WHERE playlist_id = (SELECT id FROM playlists WHERE created_at = 10); DELETE FROM playlists WHERE created_at = 10; DELETE FROM smart_playlists WHERE created_at = 10;").unwrap();
        let rep = apply(&b, &ex, &ids).unwrap();
        assert_eq!((rep.playlists, rep.playlists_kept), (2, 2), "{rep:?}");
        assert_eq!((lists(&b), smarts(&b)), (vec![(10, 1), (20, 2)], vec![(10, 0), (20, 1)]));
        drop((a, b));
        let _ = std::fs::remove_dir_all(&base);
    }

    /// 1.4-B: the album's key holds its folder (no album artist). In a library at another path the heart and pin are
    /// found by the album's tracks; an album or artist that is not there is neither added nor counted. A file from
    /// before 1.4-B (no `albums`) still restores.
    #[test]
    fn albums_are_found_by_their_tracks() {
        let base = std::env::temp_dir().join(format!("xcmp-ud-al-{}", std::process::id()));
        let a = lib(&base.join("a"), &[("D:\\Music\\ABBA\\01.flac", "One", 181_000), ("D:\\Music\\ABBA\\02.flac", "Two", 231_000)]);
        a.execute_batch(
            "UPDATE albums SET gkey = 'fa:d:\\music\\abba|arrival|';
             INSERT INTO albums(id, gkey, title, folder) VALUES (2, 'aa:x|gone|', 'Gone', 'D:\\Music\\X');
             INSERT INTO tracks(id, source_id, path, mtime, size, title, album_id, duration_ms, added_at) VALUES (9, 1, 'D:\\Music\\X\\1.flac', 0, 1, 'Nine', 2, 1000, 0);
             INSERT INTO artists(name, fold) VALUES ('X', 'x');
             INSERT INTO fav_albums SELECT gkey, id FROM albums;
             INSERT INTO fav_artists VALUES ('x', 3);
             INSERT INTO pins SELECT 'album', gkey, id FROM albums;
             INSERT INTO pins VALUES ('artist', 'x', 5);",
        )
        .unwrap();
        let ex = collect(&a, "test").unwrap();
        assert_eq!(ex.albums.iter().map(|a| a.tracks.len()).collect::<Vec<_>>(), vec![1, 2]);
        let mut b = lib(&base.join("b"), &[("E:\\M\\ABBA\\01.flac", "One", 181_000), ("E:\\M\\ABBA\\02.flac", "Two", 231_000)]);
        b.execute("UPDATE albums SET gkey = 'fa:e:\\m\\abba|arrival|'", []).unwrap();
        let tx = b.transaction().unwrap();
        let (ids, _) = match_tracks(&tx, &ex.tracks).unwrap();
        let rep = apply(&tx, &ex, &ids).unwrap();
        assert_eq!((rep.favorites, rep.pins), (1, 1), "{rep:?}");
        let n: i64 = tx.query_row("SELECT COUNT(*) FROM fav_albums f JOIN albums al ON al.gkey = f.gkey JOIN pins p ON p.ref = f.gkey", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1);
        let rep = apply(&tx, &ex, &ids).unwrap();
        assert_eq!((rep.favorites, rep.pins), (0, 0), "again: nothing new");
        drop(tx);
        let mut old = serde_json::to_value(&ex).unwrap();
        old.as_object_mut().unwrap().remove("albums");
        let old: Export = serde_json::from_value(old).unwrap();
        let tx = b.transaction().unwrap();
        let rep = apply(&tx, &old, &ids).unwrap();
        assert_eq!((rep.favorites, rep.pins), (0, 0), "an older file cannot find it, and says so");
        drop(tx);
        drop((a, b));
        let _ = std::fs::remove_dir_all(&base);
    }

    /// H5: a disk that fills up at the last write: the error comes back, the old backup is untouched, no part file stays.
    #[test]
    fn a_failed_export_keeps_the_old_file() {
        struct Full(std::fs::File);
        impl std::io::Write for Full {
            fn write(&mut self, _: &[u8]) -> std::io::Result<usize> {
                Err(std::io::Error::other("disk full"))
            }
            fn flush(&mut self) -> std::io::Result<()> {
                std::io::Write::flush(&mut self.0)
            }
        }
        let dir = std::env::temp_dir().join(format!("xcmp-ud-save-{}", std::process::id()));
        let c = lib(&dir, &[("D:\\Music\\1.flac", "One", 1000)]);
        let ex = collect(&c, "test").unwrap();
        let out = dir.join("backup.json");
        std::fs::write(&out, "old").unwrap();
        assert!(save(&out, &ex, |p| std::fs::File::create(p).map(Full), |_| Ok(())).is_err(), "a failed last write is an error");
        assert_eq!(std::fs::read_to_string(&out).unwrap(), "old");
        assert!(!dir.join("backup.json.part").exists());
        assert!(save(&out, &ex, std::fs::File::create, |_| Err(std::io::Error::other("sync"))).is_err());
        assert_eq!(std::fs::read_to_string(&out).unwrap(), "old");
        assert!(!dir.join("backup.json.part").exists());
        save(&out, &ex, std::fs::File::create, |f| f.sync_all()).unwrap();
        assert_eq!(parse(&out).unwrap(), ex);
        drop(c);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// 100k timing: XCMP_BENCH_DB=<a copy> cargo test --release --lib userdata_timing -- --ignored --nocapture
    #[test]
    #[ignore]
    fn userdata_timing() {
        let Ok(db) = std::env::var("XCMP_BENCH_DB") else { return };
        let lib = Library::open(std::path::Path::new(&db)).unwrap();
        lib.rebuild().unwrap();
        let out = std::env::temp_dir().join("xcmp-ud-timing.json");
        let t = std::time::Instant::now();
        let sum = lib.userdata_export(&out, "timing").unwrap();
        let export_ms = t.elapsed().as_secs_f64() * 1000.0;
        let size = std::fs::metadata(&out).unwrap().len();
        let t = std::time::Instant::now();
        let pre = lib.userdata_preview(&out).unwrap();
        let preview_ms = t.elapsed().as_secs_f64() * 1000.0;
        let t = std::time::Instant::now();
        let rep = lib.userdata_restore(&out).unwrap();
        let restore_ms = t.elapsed().as_secs_f64() * 1000.0;
        println!("export {export_ms:.0} ms, {:.1} MB, {sum:?}", size as f64 / 1e6);
        println!("preview {preview_ms:.0} ms, {pre:?}");
        println!("restore (same library, nothing new) {restore_ms:.0} ms, {rep:?}");
        assert_eq!(rep.matched, rep.tracks);
        assert_eq!((rep.favorites, rep.ratings, rep.plays), (0, 0, 0));
        let _ = std::fs::remove_file(&out);
    }
}
