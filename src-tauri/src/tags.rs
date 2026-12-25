//! Tag reading with lofty. Defensive: a bad file never panics the scan (catch_unwind per file),
//! undecodable text is replaced rather than rejected, malformed years become None.

use lofty::config::{ParseOptions, ParsingMode};
use lofty::file::{AudioFile, FileType, TaggedFileExt};
use lofty::probe::Probe;
use lofty::tag::ItemKey;
use std::path::Path;

/// Extensions treated as audio. DSD (dsf / dff) and Opus are audio but not in v1 (no decoder; RISKS R-06):
/// they become "unsupported" rows (S-07) with the format from the extension.
pub const AUDIO_EXT: &[&str] = &[
    "flac", "mp3", "m4a", "mp4", "aac", "alac", "ogg", "oga", "opus", "wav", "wave", "aif", "aiff", "aifc", "wv", "ape",
    "dsf", "dff",
];
const NOT_IN_V1: &[&str] = &["dsf", "dff", "opus"];

pub fn is_audio_ext(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| AUDIO_EXT.iter().any(|a| a.eq_ignore_ascii_case(e)))
        .unwrap_or(false)
}

#[derive(Debug, Default, Clone)]
pub struct Parsed {
    pub title: Option<String>,
    pub artists: Vec<String>,
    pub album: Option<String>,
    pub album_artist: Option<String>,
    pub compilation: bool,
    pub mb_release_group: Option<String>,
    pub disc: Option<u32>,
    pub track_no: Option<u32>,
    pub year: Option<i32>,
    /// first genre (1.0 column); `genres` holds every genre exactly as tagged, in tag order
    pub genre: Option<String>,
    pub genres: Vec<String>,
    /// 1.1: release type (MusicBrainz album type / RELEASETYPE), label (or publisher), comment; as tagged
    pub release_type: Option<String>,
    pub label: Option<String>,
    pub comment: Option<String>,
    pub duration_ms: Option<u64>,
    pub codec: Option<String>,
    pub sample_rate: Option<u32>,
    pub bit_depth: Option<u8>,
    pub bitrate: Option<u32>,
    pub channels: Option<u8>,
}

/// More than stereo is not in v1 (no downmix): such a file is known, but can't play (M5).
pub const MAX_CHANNELS: u8 = 2;

impl Parsed {
    pub fn too_many_channels(&self) -> bool {
        self.channels.is_some_and(|n| n > MAX_CHANNELS)
    }
}

/// The channel count alone (audio properties, no tags). None when the file can't be read.
pub fn channels(path: &Path) -> Option<u8> {
    std::panic::catch_unwind(|| {
        let opts = ParseOptions::new().read_cover_art(false).read_tags(false).parsing_mode(ParsingMode::Relaxed);
        let probe = Probe::open(path).ok()?.options(opts).guess_file_type().ok()?;
        probe.read().ok()?.properties().channels()
    })
    .ok()
    .flatten()
}

#[derive(Debug)]
pub enum ReadResult {
    Ok(Parsed),
    /// Known audio extension, but not readable / not supported. `codec` comes from the extension (S-07 badge).
    Unsupported { codec: Option<String>, reason: String },
}

fn clean(s: &str) -> Option<String> {
    let t = s.trim_matches(|c: char| c == '\0' || c.is_whitespace());
    if t.is_empty() { None } else { Some(t.to_string()) }
}

/// Multi-value artist splitting.
/// - ID3v2.4 null separators and `;` always split.
/// - `/` splits only with whitespace on both sides ("AC/DC / Iron Maiden" → ["AC/DC", "Iron Maiden"]),
///   so names with an internal slash survive ID3v2.3's single-string convention.
pub fn split_artists(values: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for v in values {
        for part in v.split(['\0', ';']) {
            let chars: Vec<char> = part.chars().collect();
            let mut cur = String::new();
            for (i, &c) in chars.iter().enumerate() {
                let spaced = c == '/'
                    && i > 0
                    && chars[i - 1].is_whitespace()
                    && chars.get(i + 1).is_some_and(|n| n.is_whitespace());
                if spaced {
                    if let Some(x) = clean(&cur) { out.push(x) }
                    cur.clear();
                } else {
                    cur.push(c);
                }
            }
            if let Some(x) = clean(&cur) { out.push(x) }
        }
    }
    let mut seen = std::collections::HashSet::new();
    out.retain(|a| seen.insert(a.to_lowercase()));
    out
}

/// Year from a date tag. Accepts "YYYY" and full dates "YYYY-MM-DD[...]". Anything else (e.g. "2023-04", "19xx") → None.
/// Multi-value genres, kept exactly as tagged (CR-03: no merging, no case folding).
/// Splits ID3v2.4 null separators and `;` only: `/` and `,` are common inside genre names (R&B/Soul).
/// Exact duplicates are dropped; order is tag order.
pub fn split_genres(values: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for v in values {
        for part in v.split(['\0', ';']) {
            if let Some(g) = clean(part) {
                if !out.contains(&g) {
                    out.push(g);
                }
            }
        }
    }
    out
}

pub fn parse_year(s: &str) -> Option<i32> {
    let s = s.trim().trim_matches('\0');
    let b = s.as_bytes();
    let digits = |r: std::ops::Range<usize>| b.get(r.clone()).is_some_and(|x| x.iter().all(u8::is_ascii_digit));
    let ok = (b.len() == 4 && digits(0..4))
        || (b.len() >= 10 && digits(0..4) && b[4] == b'-' && digits(5..7) && b[7] == b'-' && digits(8..10)
            && (b.len() == 10 || b[10] == b'T' || b[10] == b' '));
    if !ok {
        return None;
    }
    let y: i32 = s[0..4].parse().ok()?;
    (1000..=2999).contains(&y).then_some(y)
}

/// "3", "3/12", "03" → 3. Zero or garbage → None.
pub fn parse_num(s: &str) -> Option<u32> {
    let head: String = s.trim().chars().take_while(|c| c.is_ascii_digit()).collect();
    head.parse().ok().filter(|n| *n > 0)
}

fn codec_for(ft: &FileType, bit_depth: Option<u8>) -> Option<String> {
    Some(
        match ft {
            FileType::Flac => "FLAC",
            FileType::Mpeg => "MP3",
            FileType::Mp4 => if bit_depth.is_some() { "ALAC" } else { "AAC" },
            FileType::Aac => "AAC",
            FileType::Opus => "Opus",
            FileType::Vorbis => "Vorbis",
            FileType::Wav => "WAV",
            FileType::Aiff => "AIFF",
            FileType::WavPack => "WavPack",
            FileType::Ape => "APE",
            _ => return None,
        }
        .to_string(),
    )
}

fn ext_codec(path: &Path) -> Option<String> {
    let e = path.extension()?.to_str()?.to_ascii_lowercase();
    Some(match e.as_str() {
        "dsf" | "dff" => "DSD".into(),
        "opus" => "Opus".into(),
        "m4a" | "mp4" => "M4A".into(),
        other => other.to_ascii_uppercase(),
    })
}

/// Fallback year from a raw ID3v2 TYER / TDRC (v2.2: TYE) frame. lofty only upgrades TYER → TDRC when it holds a
/// plain 4-digit year; a full date in TYER ("1971-05-03", common from some taggers) would otherwise be lost.
fn id3v2_raw_year(path: &Path) -> Option<i32> {
    use std::io::Read;
    let mut f = std::fs::File::open(path).ok()?;
    let mut h = [0u8; 10];
    f.read_exact(&mut h).ok()?;
    if &h[0..3] != b"ID3" {
        return None;
    }
    let ver = h[3];
    let syncsafe = |b: &[u8]| ((b[0] as usize) << 21) | ((b[1] as usize) << 14) | ((b[2] as usize) << 7) | b[3] as usize;
    let size = syncsafe(&h[6..10]).min(4 << 20);
    let mut body = vec![0u8; size];
    f.read_exact(&mut body).ok()?;
    let (id_len, head_len) = if ver == 2 { (3, 6) } else { (4, 10) };
    let mut o = if ver >= 3 && h[5] & 0x40 != 0 && body.len() >= 4 {
        // extended header
        if ver == 4 { syncsafe(&body[0..4]) } else { 4 + u32::from_be_bytes(body[0..4].try_into().ok()?) as usize }
    } else {
        0
    };
    while o + head_len <= body.len() && body[o] != 0 {
        let id = &body[o..o + id_len];
        let n = match ver {
            2 => ((body[o + 3] as usize) << 16) | ((body[o + 4] as usize) << 8) | body[o + 5] as usize,
            4 => syncsafe(&body[o + 4..o + 8]),
            _ => u32::from_be_bytes(body[o + 4..o + 8].try_into().ok()?) as usize,
        };
        let data = body.get(o + head_len..o + head_len + n)?;
        if matches!(id, b"TYER" | b"TDRC" | b"TYE") && !data.is_empty() {
            let text = match data[0] {
                1 | 2 => String::from_utf16_lossy(&data[1..].chunks_exact(2).map(|c| if data[0] == 2 { u16::from_be_bytes([c[0], c[1]]) } else { u16::from_le_bytes([c[0], c[1]]) }).filter(|u| *u != 0xFEFF).collect::<Vec<_>>()),
                3 => String::from_utf8_lossy(&data[1..]).to_string(),
                _ => data[1..].iter().map(|b| *b as char).collect(),
            };
            if let Some(y) = parse_year(&text) {
                return Some(y);
            }
        }
        o += head_len + n;
    }
    None
}

fn read_inner(path: &Path) -> ReadResult {
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if NOT_IN_V1.contains(&ext.as_str()) {
        return ReadResult::Unsupported { codec: ext_codec(path), reason: "format not supported in v1".into() };
    }
    // BestAttempt keeps undecodable text (replaced characters). Some malformed fields still fail the whole file
    // in that mode, e.g. an ID3 TYER / TDRC of "abcd"; Relaxed drops such fields instead, so it is the fallback.
    // Last resort: tags that can't be decoded at all → properties only (the track stays playable; title = file name).
    let attempt = |mode: ParsingMode, read_tags: bool| -> Result<lofty::file::TaggedFile, String> {
        let opts = ParseOptions::new().read_cover_art(false).read_tags(read_tags).parsing_mode(mode);
        let probe = Probe::open(path).map_err(|e| e.to_string())?.options(opts).guess_file_type().map_err(|e| e.to_string())?;
        probe.read().map_err(|e| e.to_string())
    };
    let tagged = match attempt(ParsingMode::BestAttempt, true)
        .or_else(|_| attempt(ParsingMode::Relaxed, true))
        .or_else(|_| attempt(ParsingMode::Relaxed, false))
    {
        Ok(t) => t,
        Err(reason) => return ReadResult::Unsupported { codec: ext_codec(path), reason },
    };
    let props = tagged.properties();
    let mut p = Parsed {
        duration_ms: Some(props.duration().as_millis() as u64).filter(|d| *d > 0),
        sample_rate: props.sample_rate(),
        bit_depth: props.bit_depth(),
        bitrate: props.audio_bitrate(),
        channels: props.channels(),
        ..Default::default()
    };
    p.codec = codec_for(&tagged.file_type(), p.bit_depth);
    if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
        let s = |k: ItemKey| tag.get_string(k).and_then(clean);
        p.title = s(ItemKey::TrackTitle);
        p.album = s(ItemKey::AlbumTitle);
        p.album_artist = s(ItemKey::AlbumArtist);
        p.mb_release_group = s(ItemKey::MusicBrainzReleaseGroupId).map(|x| x.to_lowercase());
        p.compilation = s(ItemKey::FlagCompilation).is_some_and(|v| v == "1" || v.eq_ignore_ascii_case("true"));
        p.genres = split_genres(tag.get_strings(ItemKey::Genre).map(str::to_string));
        p.genre = p.genres.first().cloned();
        p.release_type = s(ItemKey::MusicBrainzReleaseType);
        p.label = s(ItemKey::Label).or_else(|| s(ItemKey::Publisher));
        p.comment = s(ItemKey::Comment).or_else(|| s(ItemKey::Description));
        p.track_no = s(ItemKey::TrackNumber).as_deref().and_then(parse_num);
        p.disc = s(ItemKey::DiscNumber).as_deref().and_then(parse_num);
        p.year = s(ItemKey::RecordingDate).or_else(|| s(ItemKey::Year)).as_deref().and_then(parse_year);
        if p.year.is_none() && matches!(tagged.file_type(), FileType::Mpeg | FileType::Aiff | FileType::Wav) {
            p.year = id3v2_raw_year(path);
        }
        // Prefer an explicit multi-artist field (Vorbis ARTISTS), else every ARTIST / TPE1 value.
        let multi: Vec<String> = tag.get_strings(ItemKey::TrackArtists).map(str::to_string).collect();
        let values: Vec<String> = if multi.is_empty() {
            tag.get_strings(ItemKey::TrackArtist).map(str::to_string).collect()
        } else {
            multi
        };
        p.artists = split_artists(values);
    }
    ReadResult::Ok(p)
}

/// Reads one file. Never panics: a panic inside lofty is caught and reported as unsupported.
pub fn read(path: &Path) -> ReadResult {
    match std::panic::catch_unwind(|| read_inner(path)) {
        Ok(r) => r,
        Err(_) => ReadResult::Unsupported { codec: ext_codec(path), reason: "tag reader panicked".into() },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_artists() {
        let v = |xs: &[&str]| xs.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(split_artists(v(&["AC/DC / Iron Maiden"])), v(&["AC/DC", "Iron Maiden"]));
        assert_eq!(split_artists(v(&["AC/DC"])), v(&["AC/DC"]));
        assert_eq!(split_artists(v(&["A; B;C"])), v(&["A", "B", "C"]));
        assert_eq!(split_artists(v(&["A\0AC/DC\0B"])), v(&["A", "AC/DC", "B"]));
        assert_eq!(split_artists(v(&["A", "B", "a"])), v(&["A", "B"]));
        assert_eq!(split_artists(v(&["  ", ""])), Vec::<String>::new());
    }

    #[test]
    fn splits_genres_as_tagged() {
        let v = |xs: &[&str]| xs.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(split_genres(v(&["Rock\0Pop"])), v(&["Rock", "Pop"]));
        assert_eq!(split_genres(v(&["R&B/Soul; Jazz"])), v(&["R&B/Soul", "Jazz"]));
        assert_eq!(split_genres(v(&["rock", "Rock", "rock"])), v(&["rock", "Rock"]));
        assert_eq!(split_genres(v(&[" ", ""])), Vec::<String>::new());
    }

    #[test]
    fn parses_years() {
        assert_eq!(parse_year("2019"), Some(2019));
        assert_eq!(parse_year("2019-05-03"), Some(2019));
        assert_eq!(parse_year("2019-05-03T10:00"), Some(2019));
        for bad in ["2023-04", "abcd", "19xx", "0", "99999", "20O1", ""] {
            assert_eq!(parse_year(bad), None, "{bad}");
        }
    }

    #[test]
    fn not_in_v1_formats_are_unsupported_with_their_name() {
        for (file, name) in [("a.opus", "Opus"), ("b.dsf", "DSD")] {
            match read(Path::new(file)) {
                ReadResult::Unsupported { codec, .. } => assert_eq!(codec.as_deref(), Some(name)),
                other => panic!("{file}: {other:?}"),
            }
        }
    }

    #[test]
    fn parses_numbers() {
        assert_eq!(parse_num("3/12"), Some(3));
        assert_eq!(parse_num("03"), Some(3));
        assert_eq!(parse_num("0"), None);
        assert_eq!(parse_num("x"), None);
    }
}
