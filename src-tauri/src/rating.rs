//! Track rating (1.1 CR-08): 1–5 stars, 0 = unrated, in the app database only (`tracks.rating`), never in
//! file tags. `rated_at` dates the rating for Favorites › Loved & rated (CR-17); ratings from before v8 have none.
//! The in-memory track index and the album averages are updated in place, so no rebuild is needed.

use crate::library::{Library, SortKey};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::Ordering;

type R<T> = rusqlite::Result<T>;

/// A track's rating before a change, for Undo.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RatingPrev {
    pub id: i64,
    pub rating: u8,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub rated_at: Option<i64>,
}

/// Per album: (sum of ratings, rated tracks). The card average is sum / rated, shown when rated ≥ 1.
pub fn album_ratings(c: &Connection) -> R<HashMap<i64, (u32, u32)>> {
    c.prepare("SELECT album_id, SUM(rating), COUNT(*) FROM tracks WHERE rating > 0 AND album_id IS NOT NULL GROUP BY album_id")?
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, (r.get::<_, i64>(1)? as u32, r.get::<_, i64>(2)? as u32))))?
        .collect()
}

impl Library {
    /// Sets the rating of `ids` (0 clears). Returns the previous values for Undo. A track that already has this
    /// rating keeps its date.
    pub fn rating_set(&self, ids: &[i64], rating: u8) -> R<Vec<RatingPrev>> {
        let rating = rating.min(5);
        let now = crate::db::now_ms();
        let _user = self.user_data.lock().unwrap();
        let prev = self.write(|tx| {
            let mut get = tx.prepare_cached("SELECT rating, rated_at, album_id FROM tracks WHERE id = ?1")?;
            let mut set = tx.prepare_cached("UPDATE tracks SET rating = ?2, rated_at = ?3 WHERE id = ?1")?;
            let mut prev = Vec::with_capacity(ids.len());
            for (i, id) in ids.iter().enumerate() {
                let Some((old, at, album)) = get.query_row(params![id], |r| Ok((r.get::<_, i64>(0)? as u8, r.get::<_, Option<i64>>(1)?, r.get::<_, Option<i64>>(2)?))).optional()? else {
                    continue;
                };
                if old != rating {
                    // one millisecond apart, the last one now: "newest first" keeps the selection's order
                    let at_new = (rating > 0).then(|| now - (ids.len() - 1 - i) as i64);
                    set.execute(params![id, rating, at_new])?;
                }
                prev.push((RatingPrev { id: *id, rating: old, rated_at: at }, album));
            }
            Ok(prev)
        })?;
        let changes: Vec<(i64, Option<i64>, u8, u8)> = prev.iter().map(|(p, al)| (p.id, *al, p.rating, rating)).collect();
        self.sync_ratings(&changes);
        Ok(prev.into_iter().map(|(p, _)| p).collect())
    }

    /// Undo for `rating_set`: each track's old rating and date.
    pub fn rating_restore(&self, prev: &[RatingPrev]) -> R<()> {
        let _user = self.user_data.lock().unwrap();
        let changes = self.write(|tx| {
            let mut get = tx.prepare_cached("SELECT rating, album_id FROM tracks WHERE id = ?1")?;
            let mut set = tx.prepare_cached("UPDATE tracks SET rating = ?2, rated_at = ?3 WHERE id = ?1")?;
            let mut out = Vec::with_capacity(prev.len());
            for p in prev {
                let Some((now, album)) = get.query_row(params![p.id], |r| Ok((r.get::<_, i64>(0)? as u8, r.get::<_, Option<i64>>(1)?))).optional()? else {
                    continue;
                };
                set.execute(params![p.id, p.rating.min(5), p.rated_at])?;
                out.push((p.id, album, now, p.rating.min(5)));
            }
            Ok(out)
        })?;
        self.sync_ratings(&changes);
        Ok(())
    }

    /// In-memory side of a rating change: (track, album, old, new).
    fn sync_ratings(&self, changes: &[(i64, Option<i64>, u8, u8)]) {
        if let Some(idx) = self.index.read().unwrap().clone() {
            for (id, _, _, new) in changes {
                if let Some(p) = idx.pos_of.get(id) {
                    idx.rating[*p as usize].store(*new, Ordering::Relaxed);
                }
            }
            idx.drop_sorts(SortKey::Rating);
        }
        let mut favs = self.favs.write().unwrap();
        for (_, album, old, new) in changes {
            let Some(al) = album else { continue };
            let e = favs.album_ratings.entry(*al).or_insert((0, 0));
            if *old > 0 {
                e.0 = e.0.saturating_sub(*old as u32);
                e.1 = e.1.saturating_sub(1);
            }
            if *new > 0 {
                e.0 += *new as u32;
                e.1 += 1;
            }
        }
    }
}
