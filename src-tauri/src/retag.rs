//! One-time tag re-read after the v6 migration (1.1 Stage A). Tracks scanned by 1.0 have no multi-genre, release
//! type, label or comment; this pass reads their tags once (the same `tags::read` the scanner uses) and writes only
//! those fields. The scanner's own logic is not touched (RISKS R-04).
//! Runs on the scanner thread, in chunks with a transaction each, so the library stays usable (S-02). Resumable:
//! the session flag holds the last finished track id; it is removed when the pass is done.
use crate::db::RETAG_FLAG;
use crate::scan::Caches;
use crate::tags::{self, ReadResult};
use rayon::prelude::*;
use rusqlite::{params, Connection, OptionalExtension};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Instant;

const CHUNK: usize = 2000;

#[derive(Debug, Default, Clone, serde::Serialize)]
pub struct RetagStats {
    pub tracks: usize,
    pub unreadable: usize,
    pub with_genres: usize,
    pub multi_genre: usize,
    pub with_release_type: usize,
    pub with_label: usize,
    pub with_comment: usize,
    pub read_ms: u128,
    pub write_ms: u128,
}

/// The id the pass resumes after, or None when nothing is pending.
fn resume_after(c: &Connection) -> rusqlite::Result<Option<i64>> {
    let v: Option<String> = c.query_row("SELECT value FROM session WHERE key = ?1", [RETAG_FLAG], |r| r.get(0)).optional()?;
    Ok(v.map(|v| v.strip_prefix("after:").and_then(|n| n.parse().ok()).unwrap_or(0)))
}

pub fn pending(c: &Connection) -> bool {
    resume_after(c).ok().flatten().is_some()
}

/// Re-reads every present, supported track once. `progress(done, total)` after each chunk.
pub fn run(c: &mut Connection, pause: &AtomicBool, progress: &dyn Fn(usize, usize)) -> rusqlite::Result<RetagStats> {
    let mut st = RetagStats::default();
    let Some(after) = resume_after(c)? else { return Ok(st) };
    let todo: Vec<(i64, PathBuf)> = {
        let mut q = c.prepare("SELECT id, path FROM tracks WHERE id > ?1 AND missing = 0 AND unsupported = 0 ORDER BY id")?;
        let rows = q.query_map([after], |r| Ok((r.get::<_, i64>(0)?, PathBuf::from(r.get::<_, String>(1)?))))?;
        rows.collect::<rusqlite::Result<_>>()?
    };
    let total = todo.len();
    let mut seen_change = *crate::remove::gate();
    let mut caches = Caches::load(c)?;
    progress(0, total);
    for chunk in todo.chunks(CHUNK) {
        while pause.load(Ordering::Relaxed) {
            std::thread::sleep(std::time::Duration::from_millis(200));
        }
        let tr = Instant::now();
        let parsed: Vec<ReadResult> = crate::scan::pool().install(|| chunk.par_iter().map(|(_, p)| tags::read(p)).collect());
        st.read_ms += tr.elapsed().as_millis();
        let tw = Instant::now();
        let gate = crate::remove::gate();
        if *gate != seen_change {
            seen_change = *gate;
            caches = Caches::load(c)?;
        }
        let tx = c.transaction()?;
        for ((id, _), res) in chunk.iter().zip(parsed) {
            st.tracks += 1;
            // a file that can't be read now keeps what 1.0 stored (the scanner decides about it on its next pass)
            let ReadResult::Ok(p) = res else {
                st.unreadable += 1;
                continue;
            };
            if !tx.prepare_cached("SELECT COUNT(*) FROM tracks WHERE id = ?1")?.query_row([id], |r| r.get::<_, bool>(0))? {
                continue; // removed from the library meanwhile
            }
            let first = caches.set_genres(&tx, *id, &p.genres, false)?;
            tx.prepare_cached("UPDATE tracks SET genre_id = ?2, release_type = ?3, label = ?4, comment = ?5 WHERE id = ?1")?
                .execute(params![id, first, p.release_type, p.label, p.comment])?;
            st.with_genres += (!p.genres.is_empty()) as usize;
            st.multi_genre += (p.genres.len() > 1) as usize;
            st.with_release_type += p.release_type.is_some() as usize;
            st.with_label += p.label.is_some() as usize;
            st.with_comment += p.comment.is_some() as usize;
        }
        let last = chunk.last().map(|(id, _)| *id).unwrap_or(after);
        tx.execute("UPDATE session SET value = ?2 WHERE key = ?1", params![RETAG_FLAG, format!("after:{last}")])?;
        tx.commit()?;
        drop(gate);
        st.write_ms += tw.elapsed().as_millis();
        progress(st.tracks, total);
    }
    let tx = c.transaction()?;
    crate::repair::cleanup(&tx)?;
    tx.execute("DELETE FROM session WHERE key = ?1", [RETAG_FLAG])?;
    tx.commit()?;
    Ok(st)
}
