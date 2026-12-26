//! M5: files with more than two channels are not played in v1. The scanner marks them; this pass checks the tracks
//! that were scanned before it did, once per source: audio properties only, no tags, nothing else is changed. Runs on
//! the scanner thread after the boot scan, in chunks, and goes on where it stopped (session key per source). A source
//! that is offline now gets its turn at a later start.
use crate::tags;
use rayon::prelude::*;
use rusqlite::{params, Connection, OptionalExtension};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

const CHUNK: usize = 500;
const DONE: &str = "done";

fn key(source: i64) -> String {
    format!("channels:{source}")
}

fn set(c: &Connection, source: i64, value: &str) -> rusqlite::Result<()> {
    c.execute("INSERT OR REPLACE INTO session(key, value) VALUES (?1, ?2)", params![key(source), value]).map(|_| ())
}

/// A source added now is read by a scanner that knows: nothing to check.
pub fn skip(c: &Connection, source: i64) -> rusqlite::Result<()> {
    set(c, source, DONE)
}

/// Checks what is left. Returns (files looked at, tracks marked).
pub fn run(c: &mut Connection, pause: &AtomicBool) -> rusqlite::Result<(usize, usize)> {
    let (mut looked, mut marked) = (0, 0);
    let sources: Vec<i64> = c.prepare("SELECT id FROM sources WHERE status = 'ok' ORDER BY id")?.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    for source in sources {
        let at: Option<String> = c.query_row("SELECT value FROM session WHERE key = ?1", [key(source)], |r| r.get(0)).optional()?;
        if at.as_deref() == Some(DONE) {
            continue;
        }
        let after: i64 = at.and_then(|v| v.parse().ok()).unwrap_or(0);
        // MP3 has at most two channels
        let todo: Vec<(i64, PathBuf)> = c
            .prepare("SELECT id, path FROM tracks WHERE source_id = ?1 AND id > ?2 AND missing = 0 AND unsupported = 0 AND path NOT LIKE '%.mp3' ORDER BY id")?
            .query_map([source, after], |r| Ok((r.get(0)?, PathBuf::from(r.get::<_, String>(1)?))))?
            .collect::<rusqlite::Result<_>>()?;
        for chunk in todo.chunks(CHUNK) {
            while pause.load(Ordering::Relaxed) {
                std::thread::sleep(std::time::Duration::from_millis(200));
            }
            let wide: Vec<i64> = crate::scan::pool().install(|| chunk.par_iter().filter(|(_, p)| tags::channels(p).is_some_and(|n| n > tags::MAX_CHANNELS)).map(|(id, _)| *id).collect());
            let _gate = crate::remove::gate();
            let tx = c.transaction()?;
            for id in wide {
                marked += tx.execute("UPDATE tracks SET unsupported = 1 WHERE id = ?1", [id])?;
            }
            set(&tx, source, &chunk[chunk.len() - 1].0.to_string())?;
            tx.commit()?;
            looked += chunk.len();
        }
        set(c, source, DONE)?;
    }
    Ok((looked, marked))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::testkit::{dir, wav};

    /// M5: a new scan marks a 5.1 file "can't play" and keeps what is known about it; tracks scanned earlier are found
    /// by the one-time check.
    #[test]
    fn more_than_two_channels_cannot_play() {
        let d = dir("channels");
        let music = d.join("Album");
        std::fs::create_dir_all(&music).unwrap();
        wav(&music.join("stereo.wav"), 8000, 2, 300, 0);
        wav(&music.join("surround.wav"), 8000, 6, 300, 0);
        let mut c = crate::db::open(&d.join("library.db")).unwrap();
        let no = AtomicBool::new(false);
        let s = crate::scan::add_source(&c, &music.to_string_lossy()).unwrap();
        let st = crate::scan::scan_source(&mut c, s, &music, true, &no, &|_| {}).unwrap();
        assert_eq!(st.unsupported, 1);
        let rows = |c: &Connection| -> Vec<(String, bool, Option<i64>, bool)> {
            c.prepare("SELECT path, unsupported, duration_ms, album_id IS NOT NULL FROM tracks ORDER BY path").unwrap()
                .query_map([], |r| Ok((r.get::<_, String>(0)?.rsplit('\\').next().unwrap().to_string(), r.get(1)?, r.get(2)?, r.get(3)?))).unwrap().map(|r| r.unwrap()).collect()
        };
        let want = vec![("stereo.wav".to_string(), false, Some(300), true), ("surround.wav".to_string(), true, Some(300), true)];
        assert_eq!(rows(&c), want, "it keeps its length and album");
        assert_eq!(run(&mut c, &no).unwrap(), (0, 0), "a source added now needs no check");

        // as an earlier version left it
        c.execute_batch("UPDATE tracks SET unsupported = 0; DELETE FROM session WHERE key LIKE 'channels:%'; UPDATE sources SET status = 'offline'").unwrap();
        assert_eq!(run(&mut c, &no).unwrap(), (0, 0), "an offline source waits");
        c.execute_batch("UPDATE sources SET status = 'ok'").unwrap();
        assert_eq!(run(&mut c, &no).unwrap(), (2, 1));
        assert_eq!(rows(&c), want);
        assert_eq!(run(&mut c, &no).unwrap(), (0, 0), "once");
        drop(c);
        let _ = std::fs::remove_dir_all(&d);
    }
}
