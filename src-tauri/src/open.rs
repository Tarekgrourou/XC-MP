// Open with (1.1 Stage G, CR-15): a file opened from Windows plays and the rest of its folder queues after it; an
// M3U / M3U8 plays its listed files in order. Files outside the library become temporary queue entries (player.rs).
// The installer registers the types as "Open with" choices only (nsis/hooks.nsh), never as defaults. A second
// launch hands its arguments to the running app (single-instance plugin) and brings it forward.
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const PLAYLIST_EXT: &[&str] = &["m3u", "m3u8"];

fn has_ext(p: &Path, list: &[&str]) -> bool {
    p.extension().and_then(|e| e.to_str()).is_some_and(|e| list.iter().any(|x| x.eq_ignore_ascii_case(e)))
}

/// The files among the process arguments (the exe and flags such as `--minimized` are skipped).
pub fn files_in(args: &[String]) -> Vec<PathBuf> {
    args.iter().skip(1).filter(|a| !a.starts_with("--")).map(PathBuf::from).filter(|p| p.is_file()).collect()
}

/// Audio files of a folder, by name (case-insensitive).
fn folder(dir: &Path) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = std::fs::read_dir(dir)
        .map(|rd| rd.filter_map(|e| e.ok()).map(|e| e.path()).filter(|p| p.is_file() && crate::tags::is_audio_ext(p)).collect())
        .unwrap_or_default();
    v.sort_by_cached_key(|p| p.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default());
    v
}

/// The entries of an M3U / M3U8, relative paths against the list's folder; entries that are not files are skipped.
pub fn playlist(path: &Path) -> Vec<PathBuf> {
    let Ok(bytes) = std::fs::read(path) else { return vec![] };
    let text = String::from_utf8_lossy(&bytes);
    let base = path.parent().unwrap_or(Path::new("."));
    text.lines()
        .map(|l| l.trim().trim_start_matches('\u{feff}'))
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .map(|l| {
            let l = l.strip_prefix("file:///").map(|r| r.replace("%20", " ")).unwrap_or_else(|| l.to_string());
            let p = PathBuf::from(&l);
            if p.is_absolute() { p } else { base.join(p) }
        })
        .filter(|p| p.is_file() && crate::tags::is_audio_ext(p))
        .collect()
}

/// What to play for the opened files: (paths, start index, queue name).
pub fn plan(files: &[PathBuf]) -> Option<(Vec<PathBuf>, usize, String)> {
    let name = |p: &Path| p.file_stem().or_else(|| p.file_name()).map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    match files {
        [] => None,
        [one] if has_ext(one, PLAYLIST_EXT) => {
            let list = playlist(one);
            (!list.is_empty()).then(|| (list, 0, name(one)))
        }
        [one] if crate::tags::is_audio_ext(one) => {
            let dir = one.parent()?;
            let mut list = folder(dir);
            let start = match list.iter().position(|p| p == one) {
                Some(i) => i,
                None => {
                    list.insert(0, one.clone());
                    0
                }
            };
            Some((list, start, dir.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| name(one))))
        }
        many => {
            let list: Vec<PathBuf> = many.iter().filter(|p| crate::tags::is_audio_ext(p)).cloned().collect();
            let first = list.first()?.clone();
            Some((list, 0, first.parent().map(name).unwrap_or_default()))
        }
    }
}

/// Play what Windows opened (off the main thread: reading tags takes a moment), then bring the window forward.
pub fn open(app: &AppHandle, args: Vec<String>) {
    let files = files_in(&args);
    if files.is_empty() {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let Some((paths, start, name)) = plan(&files) else { return };
        if let Some(st) = app.try_state::<crate::AppState>() {
            st.player.play_paths(&paths, start, name);
        }
        let a2 = app.clone();
        let _ = app.run_on_main_thread(move || crate::desktop::show_window(&a2));
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folder_and_playlist() {
        let dir = std::env::temp_dir().join(format!("xcmp-open-{}", std::process::id()));
        let sub = dir.join("sub");
        std::fs::create_dir_all(&sub).unwrap();
        for n in ["b.flac", "A.mp3", "c.txt", "sub/d.flac"] {
            std::fs::write(dir.join(n), b"x").unwrap();
        }
        let list = dir.join("mix.m3u8");
        std::fs::write(&list, format!("\u{feff}#EXTM3U\n#EXTINF:1,x\nsub/d.flac\n\n{}\nmissing.flac\nc.txt\n", dir.join("A.mp3").display())).unwrap();

        let (p, start, name) = plan(&[dir.join("b.flac")]).unwrap();
        assert_eq!(p, vec![dir.join("A.mp3"), dir.join("b.flac")]);
        assert_eq!(start, 1);
        assert_eq!(name, dir.file_name().unwrap().to_string_lossy());

        let (p, start, name) = plan(&[list.clone()]).unwrap();
        assert_eq!(p, vec![sub.join("d.flac"), dir.join("A.mp3")]);
        assert_eq!((start, name.as_str()), (0, "mix"));

        assert!(plan(&[dir.join("c.txt")]).is_none());
        let args = vec!["xcmp.exe".into(), "--minimized".into(), dir.join("b.flac").display().to_string(), dir.join("nope.flac").display().to_string()];
        assert_eq!(files_in(&args), vec![dir.join("b.flac")]);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
