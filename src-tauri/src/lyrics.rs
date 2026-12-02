//! Lyrics (Stage 5C): embedded lyrics only (ID3 USLT, Vorbis LYRICS, MP4 ©lyr), read on demand
//! when a track is current; the scanner is not involved. Text with LRC timestamps becomes timed lines (the panel
//! highlights the active line); anything else is plain text. Missing, empty or unreadable → None.

use lofty::config::ParseOptions;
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

/// Largest text we show (a corrupt tag can hold anything).
const MAX_LEN: usize = 64 * 1024;

pub fn read(path: &Path) -> Option<Lyrics> {
    let opts = ParseOptions::new().read_cover_art(false).read_properties(false);
    let tagged = Probe::open(path).ok()?.options(opts).guess_file_type().ok()?.read().ok()?;
    let mut text: Option<String> = None;
    for tag in tagged.tags() {
        // lofty maps ID3 USLT, Vorbis LYRICS and MP4 ©lyr to ItemKey::Lyrics
        let found = tag.get_string(ItemKey::Lyrics).map(str::to_string);
        if let Some(t) = found.filter(|t| !t.trim().is_empty()) {
            text = Some(t);
            break;
        }
    }
    let mut text = text?;
    if text.len() > MAX_LEN {
        let mut end = MAX_LEN;
        while !text.is_char_boundary(end) {
            end -= 1;
        }
        text.truncate(end);
    }
    Some(parse(&text))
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
        let words = rest.trim();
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
    fn junk_does_not_panic() {
        for s in ["[", "[00:", "[99:99.99]x", "[:]", "]]][[[", "[00:01.5]", "\u{feff}[00:01]a"] {
            let _ = parse(s);
        }
    }
}
