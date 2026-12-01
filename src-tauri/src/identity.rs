//! Album identity cascade (docs/research R4) and text folding.
//!
//! 1. MusicBrainz release group id
//! 2. album artist + album + year
//! 3. compilation flag or album artist "Various Artists" → album + year
//! 4. no album tag → the folder
//!
//! Gap in R4: album tag present but no album artist and no compilation flag. Grouped by folder + album + year,
//! so a compilation tagged without TCMP stays one album instead of splitting per track artist.

use icu_normalizer::DecomposingNormalizerBorrowed;

/// Lowercase, accents removed (NFD, combining marks dropped). Same idea as the UI filter's fold.
pub fn fold(s: &str) -> String {
    let nfd = DecomposingNormalizerBorrowed::new_nfd().normalize(s);
    nfd.chars()
        .filter(|c| !is_mark(*c))
        .flat_map(char::to_lowercase)
        .collect()
}

fn is_mark(c: char) -> bool {
    matches!(c as u32,
        0x0300..=0x036F | 0x1AB0..=0x1AFF | 0x1DC0..=0x1DFF | 0x20D0..=0x20FF | 0xFE20..=0xFE2F
        | 0x064B..=0x065F | 0x0670 | 0x06D6..=0x06ED)
}

pub struct AlbumIdentity {
    pub key: String,
    pub title: Option<String>,
    pub album_artist: Option<String>,
    pub compilation: bool,
}

pub fn album_identity(
    mb_release_group: Option<&str>,
    album: Option<&str>,
    album_artist: Option<&str>,
    compilation_flag: bool,
    year: Option<i32>,
    folder: &str,
) -> AlbumIdentity {
    let y = year.map(|y| y.to_string()).unwrap_or_default();
    let various = album_artist.is_some_and(|a| fold(a) == "various artists");
    let compilation = compilation_flag || various;
    let key = if let Some(mb) = mb_release_group.filter(|m| !m.is_empty()) {
        format!("mb:{}", mb.to_lowercase())
    } else if let Some(al) = album {
        if compilation {
            format!("va:{}|{y}", fold(al))
        } else if let Some(aa) = album_artist {
            format!("aa:{}|{}|{y}", fold(aa), fold(al))
        } else {
            format!("fa:{}|{}|{y}", fold(folder), fold(al))
        }
    } else {
        format!("dir:{}", fold(folder))
    };
    AlbumIdentity { key, title: album.map(str::to_string), album_artist: album_artist.map(str::to_string), compilation }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folds() {
        assert_eq!(fold("Éloïse"), "eloise");
        assert_eq!(fold("Søren"), "søren"); // ø is a letter, not a mark
        assert_eq!(fold("AC/DC"), "ac/dc");
    }

    #[test]
    fn cascade() {
        let k = |mb, al, aa, c, y, f| album_identity(mb, al, aa, c, y, f).key;
        // MusicBrainz id wins over differing album strings
        assert_eq!(k(Some("ABC"), Some("Album"), Some("X"), false, Some(2000), "/a"), k(Some("abc"), Some("ALBUM"), Some("Y"), false, None, "/b"));
        // same-named albums by different album artists stay apart
        assert_ne!(k(None, Some("Greatest Hits"), Some("A"), false, Some(2000), "/a"), k(None, Some("Greatest Hits"), Some("B"), false, Some(2000), "/b"));
        // compilation flag and "Various Artists" group the same way
        assert_eq!(k(None, Some("Mix"), None, true, Some(2001), "/a"), k(None, Some("Mix"), Some("Various Artists"), false, Some(2001), "/b"));
        // no album tag → folder
        assert_eq!(k(None, None, Some("A"), false, None, "/x/y"), "dir:/x/y");
    }
}
