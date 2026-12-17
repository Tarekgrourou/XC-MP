//! 1.3 (CR-24 · N2, N3): album versions and the Album › Files section.
//!
//! Versions: two albums are versions of one release when their (fallback) album artist is the same and their
//! titles match after `version_key` strips bracketed or dashed edition suffixes (Deluxe, Remastered, Live, Vinyl,
//! 24-bit…) and folds case and accents. Computed at query time from the album artist's albums (indexed by
//! `albums.artist_id`); no stored key.
//!
//! Files: per-track file facts and tag problems. Pure reads: nothing here writes to a file.
use crate::identity::fold;
use serde::Serialize;

/// Words (folded) that make a bracketed or dashed suffix an edition label rather than part of the title.
const WORDS: &[&str] = &[
    "deluxe", "remaster", "remastered", "remasters", "expanded", "anniversary", "bonus", "live", "mono", "stereo", "vinyl",
    "edition", "reissue", "24bit",
    // Arabic: نسخة edition/version, مرممة / مرممه restored, مباشر / حية live, حفلة concert, ديلوكس deluxe
    "نسخة", "نسخه", "مرممة", "مرممه", "مباشر", "حية", "حفلة", "ديلوكس",
];

fn tokens(s: &str) -> Vec<String> {
    fold(s).split(|c: char| !c.is_alphanumeric()).filter(|t| !t.is_empty()).map(str::to_string).collect()
}

/// A suffix that names an edition ("Deluxe Edition", "2011 Remaster", "24-bit/96kHz", "Live at Wembley").
pub fn is_edition_text(s: &str) -> bool {
    let t = tokens(s);
    t.iter().any(|w| WORDS.contains(&w.as_str())) || t.windows(2).any(|w| w[0] == "24" && w[1] == "bit")
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VersionKey {
    /// folded title without edition suffixes
    pub key: String,
    /// the stripped suffixes as written, outermost last ("Deluxe Edition · Remastered")
    pub label: Option<String>,
}

pub fn version_key(title: &str) -> VersionKey {
    let mut rest = title.trim().to_string();
    let mut labels: Vec<String> = Vec::new();
    loop {
        let t = rest.trim_end();
        // bracketed suffix: (…) […] {…}
        if let Some(close) = t.chars().last().filter(|c| matches!(c, ')' | ']' | '}')) {
            let open = match close {
                ')' => '(',
                ']' => '[',
                _ => '{',
            };
            if let Some(i) = t.rfind(open) {
                let inner = &t[i + open.len_utf8()..t.len() - close.len_utf8()];
                if !t[..i].trim().is_empty() && is_edition_text(inner) {
                    labels.push(inner.trim().to_string());
                    rest = t[..i].to_string();
                    continue;
                }
            }
        }
        // dashed suffix: "Title - 2011 Remaster" (spaced hyphen, en or em dash)
        if let Some((i, n)) = [" - ", " – ", " — "].iter().filter_map(|s| t.rfind(s).map(|i| (i, s.len()))).max_by_key(|x| x.0) {
            let tail = &t[i + n..];
            if !t[..i].trim().is_empty() && is_edition_text(tail) {
                labels.push(tail.trim().to_string());
                rest = t[..i].to_string();
                continue;
            }
        }
        break;
    }
    labels.reverse();
    let key = fold(rest.trim()).split_whitespace().collect::<Vec<_>>().join(" ");
    let key = key.trim_end_matches(|c: char| matches!(c, ':' | ',' | '-' | '–' | '—' | '.' | ' ')).to_string();
    VersionKey { key, label: (!labels.is_empty()).then(|| labels.join(" · ")) }
}

/// The album's own folder names a vinyl rip ("…[Vinyl]", "LP (Vinyl Rip)").
pub fn folder_is_vinyl(folder: &str) -> bool {
    let last = folder.trim_end_matches(['\\', '/']).rsplit(['\\', '/']).next().unwrap_or("");
    tokens(last).iter().any(|w| w == "vinyl")
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Problem {
    NoGenre,
    NoTrackNo,
    NoYear,
    NoAlbumArtist,
    MissingArtwork,
    Unsupported,
    Missing,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumFile {
    pub track_id: i64,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub codec: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sample_rate: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bit_depth: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bitrate: Option<i64>,
    pub size: i64,
    pub problems: Vec<Problem>,
}

/// One row per track of the album, disc and track order. Album-level problems (no album artist, artwork
/// looked for and none found) apply to every file. A missing file or an offline source is `Missing`.
pub fn album_files(c: &rusqlite::Connection, album: i64) -> rusqlite::Result<Vec<AlbumFile>> {
    let (no_aa, no_art): (bool, bool) = c.query_row(
        "SELECT al.album_artist_id IS NULL, EXISTS(SELECT 1 FROM album_art a WHERE a.album_id = al.id AND a.kind = 'none') FROM albums al WHERE al.id = ?1",
        [album],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let mut st = c.prepare_cached(
        "SELECT t.id, t.path, t.codec, t.sample_rate, t.bit_depth, t.bitrate, t.size,
                NOT EXISTS(SELECT 1 FROM track_genres g WHERE g.track_id = t.id), t.track_no IS NULL, t.year IS NULL,
                t.unsupported, t.missing OR s.status = 'offline'
         FROM tracks t JOIN sources s ON s.id = t.source_id WHERE t.album_id = ?1
         ORDER BY COALESCE(t.disc, 1), t.track_no IS NULL, t.track_no, t.path",
    )?;
    let rows = st.query_map([album], |r| {
        let mut problems = Vec::new();
        for (i, p) in [(7, Problem::NoGenre), (8, Problem::NoTrackNo), (9, Problem::NoYear)] {
            if r.get::<_, bool>(i)? {
                problems.push(p);
            }
        }
        if no_aa {
            problems.push(Problem::NoAlbumArtist);
        }
        if no_art {
            problems.push(Problem::MissingArtwork);
        }
        if r.get::<_, bool>(10)? {
            problems.push(Problem::Unsupported);
        }
        if r.get::<_, bool>(11)? {
            problems.push(Problem::Missing);
        }
        Ok(AlbumFile {
            track_id: r.get(0)?,
            path: r.get(1)?,
            codec: r.get(2)?,
            sample_rate: r.get(3)?,
            bit_depth: r.get(4)?,
            bitrate: r.get(5)?,
            size: r.get(6)?,
            problems,
        })
    })?;
    rows.collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn k(t: &str) -> (String, Option<String>) {
        let v = version_key(t);
        (v.key, v.label)
    }

    #[test]
    fn version_keys_real_titles() {
        let same = |a: &str, b: &str| assert_eq!(version_key(a).key, version_key(b).key, "{a} ~ {b}");
        let differ = |a: &str, b: &str| assert_ne!(version_key(a).key, version_key(b).key, "{a} ≁ {b}");
        same("Rumours", "Rumours (Deluxe Edition)");
        same("Abbey Road", "Abbey Road (Remastered)");
        same("The Dark Side of the Moon", "The Dark Side Of The Moon - 2011 Remaster");
        same("Nevermind", "Nevermind (20th Anniversary Deluxe Edition)");
        same("OK Computer", "OK Computer [Vinyl]");
        same("Kind of Blue", "Kind Of Blue (Legacy Edition) [24-bit]");
        same("Pet Sounds", "Pet Sounds (Mono)");
        same("Pet Sounds", "Pet Sounds – Stereo");
        same("Purple Rain", "Purple Rain (Deluxe) [Expanded Edition]");
        same("Blue Train", "Blue Train {Bonus Tracks}");
        same("Unplugged", "Unplugged (Live)");
        same("Björk - Homogenic", "bjork - homogenic (remastered)");
        same("Café del Mar", "Cafe Del Mar (Reissue)");
        same("Back in Black", "Back in Black — Remastered 2003");
        same("Revolver", "Revolver (24bit/96kHz)");
        same("الأطلال", "الأطلال (نسخة مرممة)");
        same("أنت عمري", "أنتَ عُمري - حفلة");
        same("رسالة من تحت الماء", "رسالة من تحت الماء (مباشر)");
        // the edition words only count in a suffix; other brackets and dashes are part of the title
        differ("Live Through This", "Through This");
        differ("Alive", "Alive II");
        differ("Hello (Part 1)", "Hello (Part 2)");
        differ("Led Zeppelin II", "Led Zeppelin III");
        same("Mono", "Mono (Deluxe)"); // a whole title made of an edition word stays the title
        assert_eq!(k("(Deluxe)").0, "(deluxe)");
    }

    #[test]
    fn version_labels() {
        assert_eq!(k("Rumours (Deluxe Edition)").1.as_deref(), Some("Deluxe Edition"));
        assert_eq!(k("The Wall - 2011 Remaster").1.as_deref(), Some("2011 Remaster"));
        assert_eq!(k("Purple Rain (Deluxe) [Expanded Edition]").1.as_deref(), Some("Deluxe · Expanded Edition"));
        assert_eq!(k("الأطلال (نسخة مرممة)").1.as_deref(), Some("نسخة مرممة"));
        assert_eq!(k("Rumours").1, None);
        assert_eq!(k("Hello (Part 1)"), ("hello (part 1)".into(), None));
    }

    #[test]
    fn vinyl_folders() {
        assert!(folder_is_vinyl("D:\\Music\\Radiohead\\OK Computer [Vinyl]"));
        assert!(folder_is_vinyl("D:/Music/X/LP (vinyl rip)/"));
        assert!(!folder_is_vinyl("D:\\Vinyl\\Radiohead\\OK Computer"), "only the album's own folder counts");
    }
}
