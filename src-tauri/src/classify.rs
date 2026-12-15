//! 1.1 shared classification rules, kept in Rust so every list, rail and filter agrees.
//! - Letter rail (CR-11): A–Z with accents folded, everything else under `#` after Z, Unknown last under `?`.
//! - Quality class (CR-03): Lossless / Hi-Res / Lossy; an unknown format has no class (D-04: no badge, no chip).
use crate::identity::fold;
use std::cmp::Ordering;

/// Rail group of a name: 0–25 = A–Z, 26 = `#`, 27 = `?` (no name: Unknown artist, no title).
pub fn rail_group(name: Option<&str>) -> u8 {
    let Some(name) = name else { return 27 };
    // fold() removes accents (Ó → o); ø, æ, ß are letters of their own and are not A–Z
    match fold(name).chars().find(|c| !c.is_whitespace()) {
        Some(c) if c.is_ascii_lowercase() => c as u8 - b'a',
        Some(_) => 26,
        None => 27,
    }
}

/// Rail label for a group: "A"…"Z", "#", "?".
pub fn rail_label_of(group: u8) -> String {
    match group {
        0..=25 => ((b'A' + group) as char).to_string(),
        26 => "#".into(),
        _ => "?".into(),
    }
}

pub fn rail_label(name: Option<&str>) -> String {
    rail_label_of(rail_group(name))
}

/// Rail order: by group (A…Z, #, ?); inside a letter by `within` (the locale collator); inside `#` in Unicode
/// order of the folded name (CR-11).
pub fn rail_cmp(a: Option<&str>, b: Option<&str>, within: impl Fn(&str, &str) -> Ordering) -> Ordering {
    let (ga, gb) = (rail_group(a), rail_group(b));
    ga.cmp(&gb).then_with(|| match (a, b) {
        (Some(a), Some(b)) if ga == 26 => fold(a).cmp(&fold(b)).then_with(|| a.cmp(b)),
        (Some(a), Some(b)) => within(a, b),
        // group 27 holds both None and blank names: a blank name first, so the order stays total
        (Some(_), None) => Ordering::Less,
        (None, Some(_)) => Ordering::Greater,
        (None, None) => Ordering::Equal,
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Quality {
    Lossless,
    HiRes,
    Lossy,
}

/// CR-03: Lossless = FLAC, ALAC, WAV, AIFF at ≤ 16 bit and ≤ 48 kHz; Hi-Res = those above 16 bit or above 48 kHz;
/// Lossy = MP3, AAC, Vorbis, Opus. Anything else (unknown, or a format the rule doesn't name) has no class.
/// A lossless file whose bit depth or rate the tags don't give counts by what is known.
pub fn quality(codec: Option<&str>, bit_depth: Option<u8>, sample_rate: Option<u32>) -> Option<Quality> {
    match codec? {
        "FLAC" | "ALAC" | "WAV" | "AIFF" => {
            let hi = bit_depth.is_some_and(|b| b > 16) || sample_rate.is_some_and(|r| r > 48_000);
            Some(if hi { Quality::HiRes } else { Quality::Lossless })
        }
        "MP3" | "AAC" | "Vorbis" | "Opus" => Some(Quality::Lossy),
        _ => None,
    }
}

/// The same rule as SQL over `tracks` (alias `t`): 'lossless' | 'hires' | 'lossy' | NULL. Kept next to `quality`
/// so the two can't drift (tested together below).
pub const QUALITY_SQL: &str = "CASE
  WHEN t.codec IN ('FLAC','ALAC','WAV','AIFF') THEN
    CASE WHEN COALESCE(t.bit_depth, 0) > 16 OR COALESCE(t.sample_rate, 0) > 48000 THEN 'hires' ELSE 'lossless' END
  WHEN t.codec IN ('MP3','AAC','Vorbis','Opus') THEN 'lossy'
END";

#[cfg(test)]
mod tests {
    use super::*;

    fn sorted(names: &[Option<&str>]) -> Vec<String> {
        let mut v = names.to_vec();
        v.sort_by(|a, b| rail_cmp(*a, *b, |x, y| fold(x).cmp(&fold(y))));
        v.iter().map(|n| n.unwrap_or("<unknown>").to_string()).collect()
    }

    #[test]
    fn rail_groups_and_labels() {
        assert_eq!(rail_label(Some("Ólafur Arnalds")), "O");
        assert_eq!(rail_label(Some("élan")), "E");
        assert_eq!(rail_label(Some("  abba")), "A");
        assert_eq!(rail_label(Some("Zola")), "Z");
        assert_eq!(rail_label(Some("10cc")), "#");
        assert_eq!(rail_label(Some("!!!")), "#");
        assert_eq!(rail_label(Some("Øystein")), "#"); // ø is its own letter, not an accented o
        assert_eq!(rail_label(Some("فيروز")), "#"); // no separate Arabic group
        assert_eq!(rail_label(Some("坂本龍一")), "#");
        assert_eq!(rail_label(Some("Борис")), "#");
        assert_eq!(rail_label(None), "?");
        assert_eq!(rail_label(Some("   ")), "?");
    }

    #[test]
    fn rail_sort_puts_hash_after_z_and_unknown_last() {
        let got = sorted(&[None, Some("фыва"), Some("Zola"), Some("10cc"), Some("Ólafur"), Some("abba"), Some("فيروز"), Some("2Pac"), Some("Oasis")]);
        assert_eq!(got, ["abba", "Oasis", "Ólafur", "Zola", "10cc", "2Pac", "фыва", "فيروز", "<unknown>"]);
    }

    #[test]
    fn hash_group_is_unicode_order() {
        // digits < Latin-1 symbols < Cyrillic < Arabic < CJK by code point
        let got = sorted(&[Some("坂本"), Some("فيروز"), Some("Борис"), Some("#1 Hits"), Some("99")]);
        assert_eq!(got, ["#1 Hits", "99", "Борис", "فيروز", "坂本"]);
    }

    #[test]
    fn quality_classes() {
        use Quality::*;
        assert_eq!(quality(Some("FLAC"), Some(16), Some(44_100)), Some(Lossless));
        assert_eq!(quality(Some("FLAC"), Some(16), Some(48_000)), Some(Lossless));
        assert_eq!(quality(Some("FLAC"), Some(24), Some(44_100)), Some(HiRes));
        assert_eq!(quality(Some("FLAC"), Some(16), Some(96_000)), Some(HiRes));
        assert_eq!(quality(Some("ALAC"), Some(24), Some(48_000)), Some(HiRes));
        assert_eq!(quality(Some("WAV"), None, Some(44_100)), Some(Lossless));
        assert_eq!(quality(Some("AIFF"), Some(16), None), Some(Lossless));
        for lossy in ["MP3", "AAC", "Vorbis", "Opus"] {
            assert_eq!(quality(Some(lossy), None, Some(96_000)), Some(Lossy), "{lossy}");
        }
        // unknown or unnamed formats: no class (no chip, no badge)
        for none in ["WavPack", "APE", "DSD", "M4A", ""] {
            assert_eq!(quality(Some(none), Some(24), Some(96_000)), None, "{none}");
        }
        assert_eq!(quality(None, Some(16), Some(44_100)), None);
    }

    #[test]
    fn quality_sql_matches_rust() {
        let c = rusqlite::Connection::open_in_memory().unwrap();
        c.execute_batch("CREATE TABLE tracks(codec TEXT, bit_depth INTEGER, sample_rate INTEGER)").unwrap();
        let codecs = [None, Some("FLAC"), Some("ALAC"), Some("WAV"), Some("AIFF"), Some("MP3"), Some("AAC"), Some("Vorbis"), Some("Opus"), Some("WavPack")];
        let bits = [None, Some(16u8), Some(24)];
        let rates = [None, Some(44_100u32), Some(48_000), Some(96_000)];
        for co in codecs {
            for b in bits {
                for r in rates {
                    let sql: Option<String> = c
                        .query_row(&format!("SELECT {QUALITY_SQL} FROM (SELECT ?1 AS codec, ?2 AS bit_depth, ?3 AS sample_rate) t"), rusqlite::params![co, b, r], |x| x.get(0))
                        .unwrap();
                    let rust = quality(co, b, r).map(|q| match q {
                        Quality::Lossless => "lossless",
                        Quality::HiRes => "hires",
                        Quality::Lossy => "lossy",
                    });
                    assert_eq!(sql.as_deref(), rust, "{co:?} {b:?} {r:?}");
                }
            }
        }
    }
}
