//! Lyrics (Stage 5C; .lrc 1.4-C): the file's tags (ID3 USLT, Vorbis LYRICS, MP4 ©lyr) or an .lrc with the same name
//! next to it, read on demand when a track is current; the scanner is not involved. Timed lyrics win over plain ones;
//! on a tie the tags win. Text with LRC timestamps becomes timed lines (the panel
//! highlights the active line); anything else is plain text. The panel is told which it is (1.4 N15): lyrics, an
//! instrumental, none, or a file that could not be read.

use lofty::config::{ParseOptions, ParsingMode};
use lofty::file::TaggedFileExt;
use lofty::probe::Probe;
use lofty::tag::ItemKey;
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Lyrics {
    /// timed lines (ms, text) when the text carries LRC timestamps; empty otherwise
    pub lines: Vec<(u64, String)>,
    /// plain text (always present: the fallback)
    pub text: String,
    pub synced: bool,
}

/// What was found for a track (1.4 N15). As JSON: `{ kind: "lyrics", lines, text, synced }` or only the kind.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Found {
    Lyrics(Lyrics),
    /// the whole text is "Instrumental"
    Instrumental,
    /// the file opens and has no lyrics
    None,
    /// the file or its tags can't be read, or the .lrc that is there can't; nothing else has lyrics
    Error,
}

/// A file that is there but can't be read.
#[derive(Debug)]
struct Unreadable;

/// Largest text we show (a corrupt tag can hold anything).
const MAX_LEN: usize = 64 * 1024;

pub fn read(path: &Path) -> Found {
    let found = match embedded(path) {
        Ok(Some(tags)) if tags.synced => tags,
        tags => match (tags, sidecar(path)) {
            (Ok(Some(tags)), Ok(Some(lrc))) => if lrc.synced { lrc } else { tags },
            // one of them has lyrics: the other one's trouble does not matter
            (Ok(Some(l)), _) | (_, Ok(Some(l))) => l,
            (Err(_), _) | (_, Err(_)) => return Found::Error,
            (Ok(None), Ok(None)) => return Found::None,
        },
    };
    if is_instrumental(&found.text) { Found::Instrumental } else { Found::Lyrics(found) }
}

/// Only when the word is the whole text, with or without square brackets.
fn is_instrumental(text: &str) -> bool {
    text.trim_matches(|c: char| c.is_whitespace() || c == '[' || c == ']').eq_ignore_ascii_case("instrumental")
}

/// `Song.lrc` next to `Song.flac`. No such file is no lyrics, not an error.
fn sidecar(path: &Path) -> Result<Option<Lyrics>, Unreadable> {
    use std::io::Read;
    let file = match std::fs::File::open(path.with_extension("lrc")) {
        Ok(f) => f,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(Unreadable),
    };
    let mut bytes = Vec::new();
    file.take(4 * MAX_LEN as u64).read_to_end(&mut bytes).map_err(|_| Unreadable)?;
    Ok(with_words(parse(&cut(crate::m3u::decode(&bytes)))))
}

/// Nothing but times and tags is no lyrics.
fn with_words(l: Lyrics) -> Option<Lyrics> {
    (!l.text.trim().is_empty()).then_some(l)
}

/// At most MAX_LEN bytes, cut between characters.
fn cut(mut text: String) -> String {
    if text.len() > MAX_LEN {
        let mut end = MAX_LEN;
        while !text.is_char_boundary(end) {
            end -= 1;
        }
        text.truncate(end);
    }
    text
}

fn embedded(path: &Path) -> Result<Option<Lyrics>, Unreadable> {
    let attempt = |mode: ParsingMode| {
        let opts = ParseOptions::new().read_cover_art(false).read_properties(false).parsing_mode(mode);
        Probe::open(path).ok()?.options(opts).guess_file_type().ok()?.read().ok()
    };
    // a song with odd tags is in the library through the second try (tags.rs): not an error here either
    let tagged = attempt(ParsingMode::BestAttempt).or_else(|| attempt(ParsingMode::Relaxed)).ok_or(Unreadable)?;
    let mut text: Option<String> = None;
    for tag in tagged.tags() {
        // Vorbis LYRICS and MP4 ©lyr are ItemKey::Lyrics; ID3 USLT and Vorbis UNSYNCEDLYRICS only UnsyncLyrics
        let found = [ItemKey::Lyrics, ItemKey::UnsyncLyrics].into_iter().filter_map(|k| tag.get_string(k)).find(|t| !t.trim().is_empty());
        if let Some(t) = found {
            text = Some(t.to_string());
            break;
        }
    }
    Ok(text.and_then(|t| with_words(parse(&cut(t)))))
}

/// LRC: `[mm:ss.xx]text`, several stamps per line allowed, `[offset:±ms]` honoured, other `[tag:…]` lines dropped.
/// Synced when at least half of the non-empty lines carry a stamp.
pub fn parse(raw: &str) -> Lyrics {
    let mut offset: i64 = 0;
    let mut lines: Vec<(u64, String)> = Vec::new();
    let mut plain: Vec<String> = Vec::new();
    let (mut stamped, mut nonempty) = (0usize, 0usize);
    for line in raw.lines() {
        let mut rest = line.trim_end_matches('\r');
        let mut stamps = Vec::new();
        while let Some(stripped) = rest.strip_prefix('[') {
            let Some(close) = stripped.find(']') else { break };
            let inner = &stripped[..close];
            if let Some(ms) = stamp(inner) {
                stamps.push(ms);
            } else if let Some(v) = inner.strip_prefix("offset:") {
                offset = v.trim().parse().unwrap_or(0);
            } else if inner.contains(':') && stamps.is_empty() {
                // metadata tag such as [ar:…] or [ti:…]: not lyrics
                rest = "";
                break;
            } else {
                break;
            }
            rest = &stripped[close + 1..];
        }
        let words = &words_only(rest);
        if stamps.is_empty() && words.is_empty() && line.trim_start().starts_with('[') {
            continue;
        }
        if !words.is_empty() || !stamps.is_empty() {
            nonempty += 1;
        }
        if stamps.is_empty() {
            plain.push(words.to_string());
        } else {
            stamped += 1;
            plain.push(words.to_string());
            for s in stamps {
                lines.push((s, words.to_string()));
            }
        }
    }
    let synced = nonempty > 0 && stamped * 2 >= nonempty;
    // [offset:] applies to the whole file wherever it appears; positive moves lyrics earlier (LRC convention)
    for l in &mut lines {
        l.0 = (l.0 as i64 - offset).max(0) as u64;
    }
    lines.sort_by_key(|l| l.0);
    let text = plain.join("\n").trim_matches('\n').to_string();
    Lyrics { lines: if synced { lines } else { vec![] }, text, synced }
}

/// The text without word times (`<00:12.34>`, enhanced LRC): the panel follows lines, not words.
fn words_only(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find('<') {
        let (before, tag) = rest.split_at(i);
        out.push_str(before);
        match tag.find('>').filter(|e| stamp(&tag[1..*e]).is_some()) {
            Some(e) => rest = &tag[e + 1..],
            None => {
                out.push('<');
                rest = &tag[1..];
            }
        }
    }
    out.push_str(rest);
    out.trim().to_string()
}

/// `mm:ss`, `mm:ss.xx`, `mm:ss.xxx` → ms
fn stamp(s: &str) -> Option<u64> {
    let (m, rest) = s.split_once(':')?;
    let m: u64 = m.trim().parse().ok()?;
    let (sec, frac) = match rest.split_once(['.', ':']) {
        Some((a, b)) => (a, b),
        None => (rest, ""),
    };
    let sec: u64 = sec.trim().parse().ok()?;
    if sec >= 60 {
        return None;
    }
    let frac_ms = match frac.len() {
        0 => 0,
        1 => frac.parse::<u64>().ok()? * 100,
        2 => frac.parse::<u64>().ok()? * 10,
        _ => frac[..3].parse::<u64>().ok()?,
    };
    Some(m * 60_000 + sec * 1000 + frac_ms)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_text() {
        let l = parse("first line\nsecond line\n");
        assert!(!l.synced);
        assert!(l.lines.is_empty());
        assert_eq!(l.text, "first line\nsecond line");
    }

    #[test]
    fn lrc() {
        let l = parse("[ti:Song]\n[ar:Someone]\n[00:12.50]Hello\n[00:15.00][01:15.00]Chorus\n[offset:500]\n[00:20]Bye");
        assert!(l.synced);
        assert_eq!(l.lines[0], (12_000, "Hello".to_string()));
        assert_eq!(l.lines.iter().filter(|x| x.1 == "Chorus").count(), 2);
        assert_eq!(l.text, "Hello\nChorus\nBye");
    }

    #[test]
    fn word_times_are_dropped() {
        let l = parse("[00:01.00]<00:01.00>One <00:01.50>two\n[00:02.00]a < b <3");
        assert_eq!(l.text, "One two\na < b <3");
    }

    #[test]
    fn lrc_next_to_the_file() {
        let dir = std::env::temp_dir().join(format!("xcmp-lrc-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let song = dir.join("Song.v2.wav");
        let lrc = dir.join("Song.v2.lrc");
        wav(&song, None);
        assert_eq!(read(&song), Found::None, "no .lrc");
        std::fs::write(&lrc, "[ar:Ann]\n\n").unwrap();
        assert_eq!(read(&song), Found::None, "nothing but metadata");
        std::fs::write(&lrc, "\u{feff}[00:01.00]Hello").unwrap();
        assert_eq!(lines(read(&song)), [(1000, "Hello".to_string())]);
        std::fs::write(&lrc, "[Instrumental]\n").unwrap();
        assert_eq!(read(&song), Found::Instrumental);
        // the tags: plain ones give way to a timed .lrc only
        wav(&song, Some("Tag words"));
        assert_eq!(read(&song), Found::Lyrics(parse("Tag words")));
        std::fs::write(&lrc, "[00:01.00]Hello").unwrap();
        assert_eq!(lines(read(&song)).len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// N15: what can't be read is an error, unless there are lyrics anyway.
    #[test]
    fn files_that_cannot_be_read() {
        let dir = std::env::temp_dir().join(format!("xcmp-lrc-err-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let (song, lrc) = (dir.join("Song.wav"), dir.join("Song.lrc"));
        assert_eq!(read(&song), Found::Error, "no such file");
        std::fs::write(&song, b"x").unwrap();
        assert_eq!(read(&song), Found::Error, "no tags to parse");
        std::fs::write(&lrc, "[00:01.00]Hello").unwrap();
        assert_eq!(lines(read(&song)).len(), 1, "the .lrc has them");
        // an .lrc that is there but can't be opened as a file
        std::fs::remove_file(&lrc).unwrap();
        std::fs::create_dir(&lrc).unwrap();
        wav(&song, None);
        assert_eq!(read(&song), Found::Error);
        wav(&song, Some("Tag words"));
        assert_eq!(read(&song), Found::Lyrics(parse("Tag words")), "the tags have them");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn only_the_whole_word_is_instrumental() {
        for s in ["Instrumental", "[instrumental]", "  INSTRUMENTAL\n", "[ Instrumental ]", "[00:00.00]Instrumental"] {
            assert!(is_instrumental(&parse(s).text), "{s}");
        }
        for s in ["This is an instrumental break\nand I sing", "Instrumental version", "instrumental\ninstrumental", "", "[]"] {
            assert!(!is_instrumental(&parse(s).text), "{s}");
        }
    }

    /// What the panel gets.
    #[test]
    fn the_kind_is_in_the_json() {
        let json = |f: Found| serde_json::to_string(&f).unwrap();
        assert_eq!(json(Found::Lyrics(parse("[00:01.00]Hi"))), r#"{"kind":"lyrics","lines":[[1000,"Hi"]],"text":"Hi","synced":true}"#);
        assert_eq!((json(Found::Instrumental), json(Found::None), json(Found::Error)), (r#"{"kind":"instrumental"}"#.into(), r#"{"kind":"none"}"#.into(), r#"{"kind":"error"}"#.into()));
    }

    fn lines(f: Found) -> Vec<(u64, String)> {
        match f {
            Found::Lyrics(l) => l.lines,
            other => panic!("{other:?}"),
        }
    }

    /// A short silent WAV, with lyrics in an ID3 tag or without any tag.
    fn wav(path: &Path, lyrics: Option<&str>) {
        let chunk = |id: &[u8], body: &[u8]| [id, &(body.len() as u32).to_le_bytes(), body].concat();
        let fmt = [&1u16.to_le_bytes()[..], &1u16.to_le_bytes(), &8000u32.to_le_bytes(), &16000u32.to_le_bytes(), &2u16.to_le_bytes(), &16u16.to_le_bytes()].concat();
        let mut body = [&b"WAVE"[..], &chunk(b"fmt ", &fmt), &chunk(b"data", &[0; 64])].concat();
        if let Some(text) = lyrics {
            let uslt = [&[3u8][..], b"eng\0", text.as_bytes()].concat();
            let frame = [&b"USLT"[..], &(uslt.len() as u32).to_be_bytes(), &[0, 0], &uslt].concat();
            let mut tag = [&b"ID3\x04\0\0\0\0\0"[..], &[frame.len() as u8], &frame].concat();
            tag.resize(tag.len() + tag.len() % 2, 0);
            body.extend(chunk(b"ID3 ", &tag));
        }
        std::fs::write(path, chunk(b"RIFF", &body)).unwrap();
    }

    #[test]
    fn junk_does_not_panic() {
        for s in ["[", "[00:", "[99:99.99]x", "[:]", "]]][[[", "[00:01.5]", "\u{feff}[00:01]a"] {
            let _ = parse(s);
        }
    }
}
