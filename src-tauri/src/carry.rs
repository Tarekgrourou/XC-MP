//! 1.4-B (R-02b): album and artist favorites and pins follow a retag.
//!
//! They are stored under a key made from the tags (album grouping key, folded artist name), so a retag used to leave
//! them pointing at nothing. While files are read again, `Carry` notes which album and artist each track left and
//! joined; once a scan has cleaned up, an album or artist that is gone hands its favorite and pin to the one that took
//! more than half of the tracks it lost. Still there, or no clear successor (an even split, one artist split in two):
//! nothing moves.
//!
//! An album whose key does not depend on the text tags (MusicBrainz id), or whose text changed only in case or
//! accents, keeps its row: `refresh_albums` brings the row's title, artist and year up to date.

use crate::identity::fold;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashMap;

type R<T> = rusqlite::Result<T>;

/// What a track belonged to before it was read again.
#[derive(Debug, Default, Clone, PartialEq)]
pub(crate) struct Before {
    album: Option<String>,
    album_artist: Option<String>,
    artists: Vec<String>,
}

/// An album's own text as its files say it: title, album artist id, year, compilation.
pub(crate) type AlbumText = (Option<String>, Option<i64>, Option<i32>, bool);

type Votes = HashMap<String, HashMap<Option<String>, usize>>;

#[derive(Debug, Default)]
pub(crate) struct Carry {
    albums: Votes,
    artists: Votes,
    text: HashMap<String, HashMap<AlbumText, usize>>,
}

fn vote(v: &mut Votes, from: &str, to: Option<&str>) {
    *v.entry(from.to_string()).or_default().entry(to.map(str::to_string)).or_default() += 1;
}

/// The one choice with more than half of the votes.
pub(crate) fn majority<K>(votes: &HashMap<K, usize>) -> Option<&K> {
    let total: usize = votes.values().sum();
    votes.iter().find(|(_, n)| **n * 2 > total).map(|(k, _)| k)
}

/// Which artists of `old` became which of `new`, in tag order. Names on both sides did not change. When the numbers
/// differ (one artist split in two, a guest dropped) there is no telling: those left with no successor.
fn renamed<'a>(old: &'a [String], new: &'a [String]) -> Vec<(&'a str, Option<&'a str>)> {
    let lost: Vec<&str> = old.iter().filter(|a| !new.contains(a)).map(String::as_str).collect();
    let gained: Vec<&str> = new.iter().filter(|a| !old.contains(a)).map(String::as_str).collect();
    let pair = lost.len() == gained.len();
    lost.into_iter().enumerate().map(|(i, a)| (a, if pair { Some(gained[i]) } else { None })).collect()
}

impl Carry {
    pub(crate) fn before(c: &Connection, track: i64) -> R<Before> {
        let row = c
            .prepare_cached(
                "SELECT al.gkey, aa.fold,
                        (SELECT json_group_array(f) FROM (SELECT ar.fold AS f FROM track_artists ta JOIN artists ar ON ar.id = ta.artist_id WHERE ta.track_id = t.id ORDER BY ta.pos))
                 FROM tracks t LEFT JOIN albums al ON al.id = t.album_id LEFT JOIN artists aa ON aa.id = al.album_artist_id WHERE t.id = ?1",
            )?
            .query_row([track], |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, String>(2)?)))
            .optional()?;
        Ok(row.map_or_else(Before::default, |(album, album_artist, artists)| Before { album, album_artist, artists: serde_json::from_str(&artists).unwrap_or_default() }))
    }

    /// One track read again: `was` before, now in `album` (key) with these tags.
    pub(crate) fn track(&mut self, was: &Before, album: Option<&str>, album_artist: Option<&str>, artists: &[String]) {
        if let Some(old) = was.album.as_deref().filter(|o| Some(*o) != album) {
            vote(&mut self.albums, old, album);
        }
        let mut now: Vec<String> = Vec::with_capacity(artists.len());
        for a in artists.iter().map(|a| fold(a)) {
            if !now.contains(&a) {
                now.push(a);
            }
        }
        let own = renamed(&was.artists, &now);
        for (a, to) in &own {
            vote(&mut self.artists, a, *to);
        }
        // the album artist, unless the track's own artists already say what became of them
        if let Some(old) = was.album_artist.as_deref().filter(|o| !own.iter().any(|(a, _)| a == o)) {
            let new = album_artist.map(fold);
            if new.as_deref() != Some(old) {
                // "A / B" → "A" on a track by A and B is one of them picked, not a new name for both
                let picked = was.artists.len() > 1 && new.as_ref().is_some_and(|n| was.artists.contains(n));
                vote(&mut self.artists, old, new.as_deref().filter(|_| !picked));
            }
        }
    }

    /// The album text a file read again carries, for an album that already has a row.
    pub(crate) fn album_text(&mut self, key: &str, text: AlbumText) {
        *self.text.entry(key.to_string()).or_default().entry(text).or_default() += 1;
    }

    /// Album rows whose files now say something else. Only when more than half of the album's tracks were read and
    /// agree, so one odd file never renames an album. Before `repair::cleanup`: it frees an artist no row names.
    pub(crate) fn refresh_albums(&mut self, c: &Connection) -> R<usize> {
        let mut changed = 0;
        for (key, votes) in std::mem::take(&mut self.text) {
            let Some(((title, artist, year, comp), n)) = votes.iter().max_by_key(|(_, n)| **n) else { continue };
            let id: Option<i64> = c
                .prepare_cached("SELECT id FROM albums WHERE gkey = ?1 AND (title IS NOT ?2 OR album_artist_id IS NOT ?3 OR year IS NOT ?4 OR compilation <> ?5)")?
                .query_row(params![key, title, artist, year, comp], |r| r.get(0))
                .optional()?;
            let Some(id) = id else { continue };
            let tracks: i64 = c.prepare_cached("SELECT COUNT(*) FROM tracks WHERE album_id = ?1")?.query_row([id], |r| r.get(0))?;
            if *n as i64 * 2 > tracks {
                changed += c.execute("UPDATE albums SET title = ?2, album_artist_id = ?3, year = ?4, compilation = ?5 WHERE id = ?1", params![id, title, artist, year, comp])?;
            }
        }
        Ok(changed)
    }

    /// Moves favorites (with their date) and pins (in their place) off albums and artists that are gone. After
    /// `repair::cleanup`. Returns how many albums and artists were followed.
    pub(crate) fn settle(&mut self, c: &Connection) -> R<usize> {
        let mut n = 0;
        for (votes, table, col, fav, kind) in [(std::mem::take(&mut self.albums), "albums", "gkey", "fav_albums", "album"), (std::mem::take(&mut self.artists), "artists", "fold", "fav_artists", "artist")] {
            for (old, to) in votes {
                let held: bool = c
                    .prepare_cached(&format!("SELECT EXISTS(SELECT 1 FROM {fav} WHERE {col} = ?1) OR EXISTS(SELECT 1 FROM pins WHERE kind = ?2 AND ref = ?1)"))?
                    .query_row(params![old, kind], |r| r.get(0))?;
                if !held {
                    continue;
                }
                let Some(Some(new)) = majority(&to) else { continue };
                let mut there = c.prepare_cached(&format!("SELECT EXISTS(SELECT 1 FROM {table} WHERE {col} = ?1)"))?;
                if there.query_row([&old], |r| r.get(0))? || !there.query_row([new], |r| r.get::<_, bool>(0))? {
                    continue;
                }
                // one that is loved or pinned already keeps its own
                c.execute(&format!("UPDATE OR IGNORE {fav} SET {col} = ?2 WHERE {col} = ?1"), params![old, new])?;
                c.execute(&format!("DELETE FROM {fav} WHERE {col} = ?1"), [&old])?;
                c.execute("UPDATE OR IGNORE pins SET ref = ?2 WHERE kind = ?3 AND ref = ?1", params![old, new, kind])?;
                c.execute("DELETE FROM pins WHERE kind = ?2 AND ref = ?1", params![old, kind])?;
                log::info!("{kind} favorite / pin followed a retag");
                n += 1;
            }
        }
        Ok(n)
    }
}

#[cfg(test)]
mod tests {
    use crate::scan::{add_source, scan_source, ScanStats};
    use lofty::config::WriteOptions;
    use lofty::tag::{Accessor, ItemKey, Tag, TagExt, TagType};
    use rusqlite::Connection;
    use std::path::{Path, PathBuf};
    use std::sync::atomic::AtomicBool;

    /// artist, album artist, album, year, MusicBrainz release group id
    #[derive(Clone, Copy)]
    struct Tags<'a>(&'a [&'a str], &'a str, &'a str, &'a str, &'a str);

    fn write(path: &Path, n: u32, t: Tags) {
        let data = 16_000 * (n + 1); // n + 1 seconds, 8 kHz 16-bit mono
        let mut b = Vec::new();
        b.extend_from_slice(b"RIFF");
        b.extend_from_slice(&(36 + data).to_le_bytes());
        b.extend_from_slice(b"WAVEfmt ");
        b.extend_from_slice(&16u32.to_le_bytes());
        b.extend_from_slice(&[1, 0, 1, 0]);
        b.extend_from_slice(&8000u32.to_le_bytes());
        b.extend_from_slice(&16000u32.to_le_bytes());
        b.extend_from_slice(&[2, 0, 16, 0]);
        b.extend_from_slice(b"data");
        b.extend_from_slice(&data.to_le_bytes());
        b.resize(b.len() + data as usize, 0);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, b).unwrap();
        let mut tag = Tag::new(TagType::Id3v2);
        tag.set_title(format!("Track {n}"));
        for a in t.0 {
            tag.push(lofty::tag::TagItem::new(ItemKey::TrackArtist, lofty::tag::ItemValue::Text(a.to_string())));
        }
        for (k, v) in [(ItemKey::AlbumArtist, t.1), (ItemKey::AlbumTitle, t.2), (ItemKey::RecordingDate, t.3), (ItemKey::MusicBrainzReleaseGroupId, t.4)] {
            if !v.is_empty() {
                tag.insert_text(k, v.into());
            }
        }
        tag.save_to_path(path, WriteOptions::default()).unwrap();
    }

    struct T {
        dir: PathBuf,
        c: Connection,
        src: i64,
        /// bumps the file times, so two writes in one test are never the same mtime and size
        tick: u64,
    }

    impl T {
        fn new(name: &str) -> T {
            let dir = std::env::temp_dir().join(format!("xcmp-carry-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(dir.join("lib")).unwrap();
            let c = crate::db::open(&dir.join("library.db")).unwrap();
            let src = add_source(&c, &dir.join("lib").to_string_lossy()).unwrap();
            T { dir, c, src, tick: 0 }
        }
        /// Writes tracks `ns` of `folder` with these tags.
        fn put(&mut self, folder: &str, ns: std::ops::RangeInclusive<u32>, t: Tags) {
            self.tick += 1;
            for n in ns {
                let p = self.dir.join("lib").join(folder).join(format!("{n}.wav"));
                write(&p, n, t);
                let f = std::fs::File::options().write(true).open(&p).unwrap();
                f.set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_secs(1_700_000_000 + self.tick * 100)).unwrap();
            }
        }
        fn scan(&mut self) -> ScanStats {
            let root = self.dir.join("lib");
            scan_source(&mut self.c, self.src, &root, false, &AtomicBool::new(false), &|_| {}).unwrap()
        }
        fn love(&self, album: &str, at: i64) {
            let n = self.c.execute("INSERT INTO fav_albums SELECT gkey, ?2 FROM albums WHERE title = ?1", rusqlite::params![album, at]).unwrap();
            assert_eq!(n, 1);
            self.c.execute("INSERT INTO pins SELECT 'album', gkey, ?2 FROM albums WHERE title = ?1", rusqlite::params![album, at]).unwrap();
        }
        fn love_artist(&self, fold: &str) {
            self.c.execute("INSERT INTO fav_artists VALUES (?1, 7)", [fold]).unwrap();
            self.c.execute("INSERT INTO pins VALUES ('artist', ?1, 7)", [fold]).unwrap();
        }
        fn rows(&self, sql: &str) -> Vec<(String, i64)> {
            self.c.prepare(sql).unwrap().query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().map(|r| r.unwrap()).collect()
        }
        /// (title, date) of the loved albums still in the library; the pins must say the same.
        fn loved(&self) -> Vec<(String, i64)> {
            let f = self.rows("SELECT al.title, f.added_at FROM fav_albums f JOIN albums al ON al.gkey = f.gkey ORDER BY 2");
            assert_eq!(f, self.rows("SELECT al.title, p.pos FROM pins p JOIN albums al ON al.gkey = p.ref WHERE p.kind = 'album' ORDER BY 2"), "pins follow like favorites");
            f
        }
        fn loved_artists(&self) -> Vec<(String, i64)> {
            let f = self.rows("SELECT ar.fold, f.added_at FROM fav_artists f JOIN artists ar ON ar.fold = f.fold");
            assert_eq!(f, self.rows("SELECT ar.fold, p.pos FROM pins p JOIN artists ar ON ar.fold = p.ref WHERE p.kind = 'artist'"));
            f
        }
    }

    impl Drop for T {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }

    fn one(s: &str, n: i64) -> Vec<(String, i64)> {
        vec![(s.to_string(), n)]
    }

    const ANN: &[&str] = &["Ann"];

    #[test]
    fn album_heart_follows_title_year_artist_and_picard_id() {
        let mut t = T::new("follow");
        t.put("A", 1..=3, Tags(ANN, "Ann", "Sea", "1999", ""));
        t.scan();
        t.love("Sea", 42);
        for (tags, title) in [
            (Tags(ANN, "Ann", "The Sea", "1999", ""), "The Sea"),
            (Tags(ANN, "Ann", "The Sea", "2001", ""), "The Sea"),
            (Tags(ANN, "Ann Lee", "The Sea", "2001", ""), "The Sea"),
            (Tags(ANN, "Ann Lee", "The Sea", "2001", "11111111-2222-3333-4444-555555555555"), "The Sea"),
        ] {
            t.put("A", 1..=3, tags);
            let st = t.scan();
            assert_eq!((st.updated, st.carried), (3, 1), "{st:?}");
            assert_eq!(t.loved(), one(title, 42));
        }
        let left: i64 = t.c.query_row("SELECT (SELECT COUNT(*) FROM fav_albums) + (SELECT COUNT(*) FROM pins)", [], |r| r.get(0)).unwrap();
        assert_eq!(left, 2, "nothing left behind under an old key");
        assert_eq!(t.scan().carried, 0);
    }

    #[test]
    fn half_finished_retag_waits_then_follows() {
        let mut t = T::new("half");
        t.put("A", 1..=4, Tags(ANN, "Ann", "Sea", "", ""));
        t.scan();
        t.love("Sea", 5);
        t.put("A", 1..=3, Tags(ANN, "Ann", "Ocean", "", ""));
        assert_eq!(t.scan().carried, 0);
        assert_eq!(t.loved(), one("Sea", 5), "the old album still has a track");
        t.put("A", 4..=4, Tags(ANN, "Ann", "Ocean", "", ""));
        assert_eq!(t.scan().carried, 1);
        assert_eq!(t.loved(), one("Ocean", 5));
    }

    #[test]
    fn split_goes_to_the_larger_part_even_split_to_none() {
        let mut t = T::new("split");
        t.put("A", 1..=5, Tags(ANN, "Ann", "Sea", "", ""));
        t.put("B", 6..=9, Tags(ANN, "Ann", "Sky", "", ""));
        t.scan();
        t.love("Sea", 1);
        t.love("Sky", 2);
        t.put("A", 1..=3, Tags(ANN, "Ann", "Sea I", "", ""));
        t.put("A", 4..=5, Tags(ANN, "Ann", "Sea II", "", ""));
        t.put("B", 6..=7, Tags(ANN, "Ann", "Sky I", "", ""));
        t.put("B", 8..=9, Tags(ANN, "Ann", "Sky II", "", ""));
        t.scan();
        assert_eq!(t.loved(), one("Sea I", 1));
    }

    #[test]
    fn merge_into_a_loved_album_keeps_one_heart() {
        let mut t = T::new("merge");
        t.put("A", 1..=2, Tags(ANN, "Ann", "Sea", "", ""));
        t.put("B", 3..=4, Tags(ANN, "Ann", "Sea CD2", "", ""));
        t.scan();
        t.love("Sea", 1);
        t.love("Sea CD2", 2);
        t.put("B", 3..=4, Tags(ANN, "Ann", "Sea", "", ""));
        assert_eq!(t.scan().carried, 1);
        assert_eq!(t.loved(), one("Sea", 1));
    }

    /// No album artist: the key holds the folder, so moving the files changes it (their tracks are kept by 1.4-A).
    #[test]
    fn moved_folder_keeps_the_album_heart() {
        let mut t = T::new("moved");
        t.put("A", 1..=3, Tags(ANN, "", "Sea", "", ""));
        t.scan();
        t.love("Sea", 9);
        std::fs::create_dir_all(t.dir.join("lib").join("Z")).unwrap();
        std::fs::rename(t.dir.join("lib").join("A"), t.dir.join("lib").join("Z").join("A")).unwrap();
        let st = t.scan();
        assert_eq!((st.moved, st.added, st.carried), (3, 0, 1), "{st:?}");
        assert_eq!(t.loved(), one("Sea", 9));
    }

    #[test]
    fn artist_rename_follows_split_does_not() {
        let mut t = T::new("artist");
        t.put("A", 1..=2, Tags(&["Beatles"], "Beatles", "Help", "", ""));
        t.put("B", 3..=4, Tags(&["Cat & Dog"], "Cat & Dog", "Pets", "", ""));
        t.put("C", 5..=6, Tags(&["Eel", "Fox"], "Eel / Fox", "Wild", "", ""));
        t.put("D", 7..=8, Tags(&["Who"], "Who, The", "Tommy", "", ""));
        t.scan();
        for a in ["beatles", "cat & dog", "eel / fox"] {
            t.love_artist(a);
        }
        t.put("A", 1..=2, Tags(&["The Beatles"], "The Beatles", "Help", "", ""));
        t.put("B", 3..=4, Tags(&["Cat", "Dog"], "Cat", "Pets", "", ""));
        t.put("C", 5..=6, Tags(&["Eel", "Fox"], "Eel", "Wild", "", ""));
        t.scan();
        assert_eq!(t.loved_artists(), one("the beatles", 7));
        // the album artist alone, corrected to the name its tracks already have
        t.c.execute_batch("DELETE FROM fav_artists; DELETE FROM pins;").unwrap();
        t.love_artist("who, the");
        t.put("D", 7..=8, Tags(&["Who"], "Who", "Tommy", "", ""));
        t.scan();
        assert_eq!(t.loved_artists(), one("who", 7));
    }

    /// With a MusicBrainz id the album keeps its key: its row takes the new text, so the old artist is really gone.
    #[test]
    fn picard_album_takes_new_text_and_the_artist_heart_follows() {
        const MB: &str = "11111111-2222-3333-4444-555555555555";
        let mut t = T::new("mb");
        t.put("A", 1..=4, Tags(&["Beatles"], "Beatles", "Hlep", "1964", MB));
        t.scan();
        t.love("Hlep", 3);
        t.love_artist("beatles");
        // one odd file does not rename the album
        t.put("A", 1..=1, Tags(&["Beatles"], "Beatles", "Help", "1965", MB));
        t.scan();
        assert_eq!(t.loved(), one("Hlep", 3));
        t.put("A", 1..=4, Tags(&["The Beatles"], "The Beatles", "Help", "1965", MB));
        t.scan();
        assert_eq!(t.loved(), one("Help", 3));
        assert_eq!(t.loved_artists(), one("the beatles", 7));
        assert_eq!(t.rows("SELECT ar.name, al.year FROM albums al JOIN artists ar ON ar.id = al.artist_id"), one("The Beatles", 1965));
    }
}
