//! M3U / M3U8 playlists (1.4-C): export a playlist or smart playlist, import a file as a playlist, and the reading
//! that Open with (`open.rs`) shares.
//!
//! Export writes UTF-8 with paths relative to the list where both are on the same drive, so list and music can move
//! together. Import finds each entry by path, then by the end of its path; it never adds files to the library, and two
//! tracks that fit equally well match neither (a wrong track is worse than a missing one).

use crate::db;
use crate::library::Library;
use crate::repair::norm;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};

type R<T> = rusqlite::Result<T>;

/// Text of a playlist or lyrics file: UTF-8 or UTF-16 by its mark, valid UTF-8, else the Windows code page
/// (older players), else Windows-1252.
pub fn decode(bytes: &[u8]) -> String {
    if let Some(b) = bytes.strip_prefix(b"\xEF\xBB\xBF") {
        return String::from_utf8_lossy(b).into_owned();
    }
    let wide = |b: &[u8], f: fn([u8; 2]) -> u16| String::from_utf16_lossy(&b.chunks_exact(2).map(|c| f([c[0], c[1]])).collect::<Vec<_>>());
    if let Some(b) = bytes.strip_prefix(b"\xFF\xFE") {
        return wide(b, u16::from_le_bytes);
    }
    if let Some(b) = bytes.strip_prefix(b"\xFE\xFF") {
        return wide(b, u16::from_be_bytes);
    }
    match std::str::from_utf8(bytes) {
        Ok(s) => s.to_string(),
        Err(_) => code_page(bytes, 0).or_else(|| code_page(bytes, 1252)).unwrap_or_else(|| String::from_utf8_lossy(bytes).into_owned()),
    }
}

/// `cp` 0 = the system's own code page (CP_ACP). None when a byte has no meaning in it.
#[cfg(windows)]
fn code_page(bytes: &[u8], cp: u32) -> Option<String> {
    use windows_sys::Win32::Globalization::{MultiByteToWideChar, MB_ERR_INVALID_CHARS};
    let len = i32::try_from(bytes.len()).ok()?;
    // SAFETY: both calls get the real lengths of live buffers; the first only asks for the size
    unsafe {
        let n = MultiByteToWideChar(cp, MB_ERR_INVALID_CHARS, bytes.as_ptr(), len, std::ptr::null_mut(), 0);
        if n <= 0 {
            return None;
        }
        let mut out = vec![0u16; n as usize];
        let n = MultiByteToWideChar(cp, MB_ERR_INVALID_CHARS, bytes.as_ptr(), len, out.as_mut_ptr(), n);
        (n > 0).then(|| String::from_utf16_lossy(&out[..n as usize]))
    }
}
#[cfg(not(windows))]
fn code_page(_: &[u8], _: u32) -> Option<String> {
    None
}

#[derive(Debug, Clone, PartialEq)]
pub struct Entry {
    /// None: not a file (a web stream)
    pub path: Option<PathBuf>,
    /// seconds from #EXTINF, when it gives one
    pub secs: Option<i64>,
}

/// The entries of an M3U text, relative paths against `base` (the list's folder), in order.
pub fn entries(text: &str, base: &Path) -> Vec<Entry> {
    let mut out = Vec::new();
    let mut secs = None;
    for line in text.lines().map(str::trim).filter(|l| !l.is_empty()) {
        if let Some(info) = line.strip_prefix("#EXTINF:") {
            // "123,Artist - Title"; some players put attributes after the number
            let n: String = info.trim_start().chars().take_while(char::is_ascii_digit).collect();
            secs = n.parse().ok().filter(|s| *s > 0);
        } else if !line.starts_with('#') {
            out.push(Entry { path: entry_path(line, base), secs: secs.take() });
        }
    }
    out
}

fn entry_path(line: &str, base: &Path) -> Option<PathBuf> {
    let file = match line.get(..7) {
        Some(s) if s.eq_ignore_ascii_case("file://") => {
            let rest = percent(&line[7..]);
            // file:///C:/x, file://localhost/C:/x, file://server/share/x
            let rest = rest.strip_prefix("localhost").filter(|r| r.starts_with('/')).unwrap_or(&rest);
            match rest.strip_prefix('/') {
                Some(local) => local.to_string(),
                None => format!("//{rest}"),
            }
        }
        _ if line.contains("://") => return None,
        _ => line.to_string(),
    };
    Some(tidy(&base.join(file.replace('/', "\\"))))
}

/// `%C3%A9` → `é`; a `%` that is not an escape stays.
fn percent(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let hex = |x: u8| (x as char).to_digit(16);
        match (b[i], b.get(i + 1).copied().and_then(hex), b.get(i + 2).copied().and_then(hex)) {
            (b'%', Some(h), Some(l)) => {
                out.push((h * 16 + l) as u8);
                i += 3;
            }
            (x, ..) => {
                out.push(x);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Resolves `.` and `..` by name only (the file may be gone).
fn tidy(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            c => out.push(c),
        }
    }
    out
}

/// `file` as written in a list saved in `dir`: relative on the same drive, else absolute.
fn written(file: &Path, dir: &Path) -> String {
    let (f, d): (Vec<_>, Vec<_>) = (file.components().collect(), dir.components().collect());
    let eq = |a: &Component, b: &Component| norm(&a.as_os_str().to_string_lossy()) == norm(&b.as_os_str().to_string_lossy());
    if !matches!((f.first(), d.first()), (Some(a), Some(b)) if eq(a, b)) {
        return file.to_string_lossy().into_owned();
    }
    let same = f.iter().zip(&d).take_while(|(a, b)| eq(a, b)).count();
    let mut parts = vec!["..".to_string(); d.len() - same];
    parts.extend(f[same..].iter().map(|c| c.as_os_str().to_string_lossy().into_owned()));
    let rel = parts.join("/");
    // a name that starts with # would read as a comment, one that starts with a space would lose it
    if rel.starts_with(['#', ' ']) {
        format!("./{rel}")
    } else {
        rel
    }
}

/// Playable files of an M3U for Open with: entries that are not audio files here are skipped.
pub fn files(list: &Path) -> Vec<PathBuf> {
    let Ok(bytes) = std::fs::read(list) else { return vec![] };
    entries(&decode(&bytes), list.parent().unwrap_or(Path::new("."))).into_iter().filter_map(|e| e.path).filter(|p| p.is_file() && crate::tags::is_audio_ext(p)).collect()
}

/// Each entry's track in this library. See `pick` for the ones whose path changed.
fn match_entries(c: &Connection, list: &[Entry]) -> R<Vec<Option<i64>>> {
    let want: Vec<Option<String>> = list.iter().map(|e| e.path.as_ref().map(|p| norm(&p.to_string_lossy()))).collect();
    let name = |p: &str| p.rsplit('\\').next().unwrap_or(p).to_string();
    let mut by_path: HashMap<&str, Option<i64>> = want.iter().flatten().map(|p| (p.as_str(), None)).collect();
    let mut by_name: HashMap<String, Vec<Track>> = want.iter().flatten().map(|p| (name(p), Vec::new())).collect();
    let mut q = c.prepare("SELECT id, path, duration_ms FROM tracks")?;
    let mut rows = q.query([])?;
    while let Some(r) = rows.next()? {
        let (id, path) = (r.get(0)?, norm(&r.get::<_, String>(1)?));
        if let Some(hit) = by_path.get_mut(path.as_str()) {
            *hit = Some(id);
        }
        if let Some(v) = by_name.get_mut(&name(&path)) {
            v.push(Track { id, path, ms: r.get(2)? });
        }
    }
    Ok(list
        .iter()
        .zip(&want)
        .map(|(e, p)| {
            let p = p.as_ref()?;
            by_path[p.as_str()].or_else(|| pick(p, e.secs, &by_name[&name(p)]))
        })
        .collect())
}

struct Track {
    id: i64,
    path: String,
    ms: Option<i64>,
}

/// The track that shares the longest end of the path, if only one does. Names such as `CD1\01.flac` are everywhere, so
/// a short match needs more: folder + name needs the length to agree or the name to be the only one in the library; the
/// name alone needs both. A length that disagrees (± 2 s) rules a track out.
fn pick(path: &str, secs: Option<i64>, named: &[Track]) -> Option<i64> {
    let depth = |t: &Track| path.rsplit('\\').zip(t.path.rsplit('\\')).take_while(|(a, b)| a == b).count();
    let agrees = |t: &Track| match (secs, t.ms) {
        (Some(s), Some(ms)) => Some((s * 1000 - ms).abs() <= 2000),
        _ => None,
    };
    let fit: Vec<(&Track, usize)> = named.iter().filter(|t| agrees(t) != Some(false)).map(|t| (t, depth(t))).collect();
    let best = fit.iter().map(|x| x.1).max()?;
    let mut top = fit.iter().filter(|x| x.1 == best);
    let (t, _) = top.next()?;
    if top.next().is_some() {
        return None;
    }
    let (long, only) = (agrees(t) == Some(true), named.len() == 1);
    let sure = match best {
        0 => false,
        1 => long && only,
        2 => long || only,
        _ => true,
    };
    sure.then_some(t.id)
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Imported {
    /// None: nothing in the file is in this library, so no playlist was made
    pub id: Option<i64>,
    pub name: String,
    pub total: usize,
    pub matched: usize,
}

impl Library {
    /// Writes `ids` as an M3U8 (a temporary file first, so a failed write never leaves half a list). Returns the count.
    pub fn m3u_export(&self, ids: &[i64], path: &Path) -> Result<usize, String> {
        let c = db::open_reader(self.db_path()).map_err(|e| e.to_string())?;
        let mut q = c.prepare("SELECT path, title, artist_text, duration_ms FROM tracks WHERE id = ?1").map_err(|e| e.to_string())?;
        let dir = path.parent().unwrap_or(Path::new("."));
        let mut text = String::from("#EXTM3U\r\n");
        let mut n = 0;
        for id in ids {
            let row = q.query_row([id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?, r.get::<_, Option<String>>(2)?, r.get::<_, Option<i64>>(3)?)));
            let Some((file, title, artist, ms)) = row.optional().map_err(|e| e.to_string())? else { continue };
            let file = PathBuf::from(file);
            let title = title.filter(|t| !t.trim().is_empty()).unwrap_or_else(|| file.file_stem().unwrap_or_default().to_string_lossy().into_owned());
            let label = match artist.filter(|a| !a.trim().is_empty()) {
                Some(a) => format!("{a} - {title}"),
                None => title,
            };
            let secs = ms.map_or(-1, |ms| (ms + 500) / 1000);
            text += &format!("#EXTINF:{secs},{}\r\n{}\r\n", label.replace(['\r', '\n'], " "), written(&file, dir));
            n += 1;
        }
        let mut part = path.as_os_str().to_owned();
        part.push(".part");
        std::fs::write(&part, text).and_then(|_| std::fs::rename(&part, path)).map_err(|e| {
            let _ = std::fs::remove_file(&part);
            e.to_string()
        })?;
        Ok(n)
    }

    /// Makes a playlist, named after the file, of the entries that are in this library.
    pub fn m3u_import(&self, path: &Path) -> Result<Imported, String> {
        let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
        let list = entries(&decode(&bytes), path.parent().unwrap_or(Path::new(".")));
        let c = db::open_reader(self.db_path()).map_err(|e| e.to_string())?;
        let ids: Vec<i64> = match_entries(&c, &list).map_err(|e| e.to_string())?.into_iter().flatten().collect();
        let stem = path.file_stem().unwrap_or_default().to_string_lossy().trim().to_string();
        let mut rep = Imported { id: None, name: stem, total: list.len(), matched: ids.len() };
        if !ids.is_empty() {
            rep.name = free_name(&c, &rep.name).map_err(|e| e.to_string())?;
            rep.id = Some(self.playlist_create(&rep.name, &ids).map_err(|e| e.to_string())?);
        }
        Ok(rep)
    }
}

/// `name`, or `name 2`, `name 3`… when a playlist already has it.
fn free_name(c: &Connection, name: &str) -> R<String> {
    let mut q = c.prepare("SELECT EXISTS(SELECT 1 FROM playlists WHERE name = ?1 AND deleted_at IS NULL)")?;
    let mut out = name.to_string();
    let mut n = 2;
    while q.query_row(params![out], |r| r.get(0))? {
        out = format!("{name} {n}");
        n += 1;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_encodings() {
        assert_eq!(decode("\u{feff}é".as_bytes()), "é");
        assert_eq!(decode("ملف".as_bytes()), "ملف");
        assert_eq!(decode(b"\xFF\xFEa\x00\xE9\x00"), "aé");
        assert_eq!(decode(b"\xFE\xFF\x00a\x00\xE9"), "aé");
        // not valid UTF-8: Windows-1252
        assert_eq!(code_page(b"Beyonc\xE9 \x96 Caf\xE9", 1252).as_deref(), Some("Beyoncé – Café"));
        assert!(!decode(b"Beyonc\xE9.mp3").contains('\u{fffd}'));
    }

    #[test]
    fn reads_entries() {
        let base = Path::new("D:\\Lists");
        let got = entries(
            "#EXTM3U\r\n#EXTINF:123,A - B\r\n../Music/a.flac\n\n#EXTINF:-1 tvg=\"x\",R\nhttp://radio/x\n.\\b.mp3\n\\Root\\c.mp3\nfile:///E:/Caf%C3%A9/100%.mp3\nfile://nas/Music/d.mp3\n./#1.flac\n",
            base,
        );
        let p = |s: &str| Some(PathBuf::from(s));
        assert_eq!(
            got,
            vec![
                Entry { path: p("D:\\Music\\a.flac"), secs: Some(123) },
                Entry { path: None, secs: None },
                Entry { path: p("D:\\Lists\\b.mp3"), secs: None },
                Entry { path: p("D:\\Root\\c.mp3"), secs: None },
                Entry { path: p("E:\\Café\\100%.mp3"), secs: None },
                Entry { path: p("\\\\nas\\Music\\d.mp3"), secs: None },
                Entry { path: p("D:\\Lists\\#1.flac"), secs: None },
            ]
        );
    }

    #[test]
    fn writes_relative_paths() {
        let w = |f: &str, d: &str| written(Path::new(f), Path::new(d));
        assert_eq!(w("D:\\Music\\A\\1.flac", "d:\\music"), "A/1.flac");
        assert_eq!(w("D:\\Music\\A\\1.flac", "D:\\Lists\\Mine"), "../../Music/A/1.flac");
        assert_eq!(w("E:\\A\\1.flac", "D:\\Lists"), "E:\\A\\1.flac");
        assert_eq!(w("D:\\M\\#1.flac", "D:\\M"), "./#1.flac");
        // what is written reads back as the same file
        for (f, d) in [("D:\\Music\\A\\1.flac", "D:\\Lists\\Mine"), ("D:\\M\\#1.flac", "D:\\M"), ("\\\\nas\\m\\a.mp3", "D:\\M"), ("D:\\M\\ x.mp3", "D:\\M")] {
            assert_eq!(entries(&w(f, d), Path::new(d))[0].path.as_deref(), Some(Path::new(f)), "{f}");
        }
    }

    #[test]
    fn picks_only_sure_matches() {
        let t = |id, path: &str, s: i64| Track { id, path: path.into(), ms: Some(s * 1000) };
        let p = |path: &str, secs, v: &[Track]| pick(path, secs, v);
        // moved library: the longest shared end wins over a shorter one
        let v = [t(1, "e:\\new\\ann\\sea\\01.flac", 100), t(2, "e:\\new\\bob\\sea\\01.flac", 100)];
        assert_eq!(p("d:\\old\\ann\\sea\\01.flac", None, &v), Some(1));
        // two fit equally well
        assert_eq!(p("d:\\old\\cat\\sea\\01.flac", None, &v), None);
        // CD1\01.flac of some other album: only the length can tell
        let v = [t(1, "e:\\x\\cd1\\01.flac", 100), t(2, "e:\\y\\cd2\\01.flac", 200)];
        assert_eq!(p("d:\\z\\cd1\\01.flac", None, &v), None);
        assert_eq!(p("d:\\z\\cd1\\01.flac", Some(101), &v), Some(1));
        assert_eq!(p("d:\\z\\cd1\\01.flac", Some(150), &v), None);
        // the name alone: the only one, and the length agrees
        let v = [t(1, "e:\\flat\\song.mp3", 100)];
        assert_eq!(p("d:\\old\\song.mp3", Some(100), &v), Some(1));
        assert_eq!(p("d:\\old\\song.mp3", None, &v), None);
        assert_eq!(p("d:\\flat\\song.mp3", None, &v), Some(1));
        assert_eq!(p("d:\\flat\\song.mp3", Some(300), &v), None);
    }

    /// Timing: 10,000 entries against 100,000 generated tracks, by path and from another place.
    /// cargo test --release --lib m3u_timing -- --ignored --nocapture
    #[test]
    #[ignore]
    fn m3u_timing() {
        let dir = std::env::temp_dir().join(format!("xcmp-m3u-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("library.db");
        let c = db::open(&db).unwrap();
        c.execute_batch(
            "INSERT INTO sources(id, path, status) VALUES (1, 'D:\\Music', 'ok');
             WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 99999)
             INSERT INTO tracks(id, source_id, path, mtime, size, title, artist_text, duration_ms, added_at)
             SELECT i + 1, 1, printf('D:\\Music\\Artist %d\\Album %d\\%02d Track.flac', i / 100, i / 10, i % 10 + 1), 0, 1, 'Title ' || i, 'Artist ' || (i / 100), 180000 + i % 1000 * 100, 0 FROM n;",
        )
        .unwrap();
        drop(c);
        let lib = Library::open(&db).unwrap();
        let ids: Vec<i64> = (0..10_000).map(|i| i * 7 % 100_000 + 1).collect();
        let ms = |t: std::time::Instant| t.elapsed().as_secs_f64() * 1000.0;
        // the list next to nothing: relative paths resolve to D:\Music, then to a place that does not exist
        let list = Path::new("D:\\Lists\\x.m3u8");
        let out = dir.join("list.m3u8");
        let t = std::time::Instant::now();
        assert_eq!(lib.m3u_export(&ids, &out).unwrap(), 10_000);
        println!("export 10,000: {:.0} ms", ms(t));
        let text = std::fs::read_to_string(&out).unwrap();
        let c = db::open_reader(&db).unwrap();
        for (what, text) in [("by path", text.clone()), ("another path", text.replace("D:\\Music", "E:\\Old").replace("Music/", "Old/"))] {
            let t = std::time::Instant::now();
            let got = match_entries(&c, &entries(&text, list.parent().unwrap())).unwrap();
            println!("match 10,000 {what}: {:.0} ms, {} found", ms(t), got.iter().flatten().count());
            assert!(got.iter().zip(&ids).all(|(g, w)| *g == Some(*w)), "{what}");
        }
        let t = std::time::Instant::now();
        let r = lib.m3u_import(&out).unwrap();
        println!("import: {:.0} ms, {r:?}", ms(t));
        assert_eq!(r.matched, 10_000);
        drop((c, lib));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
