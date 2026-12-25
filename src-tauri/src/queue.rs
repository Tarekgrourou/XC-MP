//! Play queue (owned by Rust; the UI only renders it).
//!   now       the track playing (one play instance = one `seq`)
//!   up_next   "Added by you": Play next inserts at the front, Add to queue appends
//!   context   a snapshot of the list played from (name, ordered ids); re-sorting or filtering that list
//!             later does not change it
//!   history   this session
//! Next = up_next first, then the context in play order (shuffled order when shuffle is on).
//! Missing / unsupported / offline tracks are skipped. `prepared` holds items the decoder already asked for
//! (gapless look-ahead); they are committed by `advance_to(seq)` when playback really crosses into them.

use serde::{Deserialize, Serialize};
use std::collections::{HashSet, VecDeque};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum Repeat {
    #[default]
    Off,
    All,
    One,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "kind", content = "at")]
pub enum Origin {
    UpNext,
    /// position in the context's play order
    Context(usize),
    History,
    Repeat,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Now {
    pub seq: u64,
    pub track_id: i64,
    pub origin: Origin,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Context {
    pub name: String,
    pub ids: Vec<i64>,
    /// play order: indices into `ids` (identity unless shuffled)
    pub order: Vec<u32>,
    /// position in `order` of the last context track that played
    pub cur: usize,
    /// files opened from Windows (Open with): Previous goes to the file before, whatever played earlier
    #[serde(default)]
    pub opened: bool,
}

#[derive(Debug, Clone, Copy)]
struct Prepared {
    seq: u64,
    track_id: i64,
    origin: Origin,
}

#[derive(Debug, Clone, Copy, Default)]
struct Cursor {
    upnext_taken: usize,
    ctx: Option<usize>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Queue {
    pub now: Option<Now>,
    pub up_next: VecDeque<i64>,
    pub context: Option<Context>,
    pub history: Vec<i64>,
    pub shuffle: bool,
    pub repeat: Repeat,
    pub next_seq: u64,
    /// Settings › Playback › When the queue ends: Repeat queue. A setting, not session state (the UI sets it at start).
    #[serde(skip)]
    pub wrap_at_end: bool,
    #[serde(skip)]
    prepared: VecDeque<Prepared>,
    #[serde(skip)]
    shuffle_seed: u64,
    /// changes with every new context
    #[serde(skip)]
    context_no: u64,
    /// the decoder was told that nothing follows
    #[serde(skip)]
    told_end: bool,
    /// Open with: the rest of the list is still being read, and Next or the track's end is waiting for it
    #[serde(skip)]
    filling: bool,
    #[serde(skip)]
    waiting: bool,
}

const HISTORY_MAX: usize = 500;

/// A seed from the system, different every time and never 0 (the generator below would stay at 0).
fn system_seed() -> u64 {
    use std::hash::{BuildHasher, Hasher};
    std::collections::hash_map::RandomState::new().build_hasher().finish().max(1)
}

fn permutation(n: usize, first: usize, seed: &mut u64) -> Vec<u32> {
    if *seed == 0 {
        *seed = system_seed(); // a new queue, or one restored from the last session (the seed is not saved)
    }
    let mut rest: Vec<u32> = (0..n as u32).filter(|i| *i as usize != first).collect();
    for i in (1..rest.len()).rev() {
        *seed ^= *seed << 13;
        *seed ^= *seed >> 7;
        *seed ^= *seed << 17;
        let j = (*seed % (i as u64 + 1)) as usize;
        rest.swap(i, j);
    }
    let mut out = Vec::with_capacity(n);
    if first < n {
        out.push(first as u32);
    }
    out.extend(rest);
    out
}

impl Queue {
    pub fn new() -> Queue {
        Queue { next_seq: 1, ..Default::default() }
    }

    fn seq(&mut self) -> u64 {
        self.next_seq += 1;
        self.next_seq
    }

    /// True when the decoder has already been handed a next item (the engine must reload if that changes).
    /// Tracks whose files are in use: the playing one and those the decoder already asked for.
    pub fn in_use(&self) -> Vec<i64> {
        self.now.iter().map(|n| n.track_id).chain(self.prepared.iter().map(|p| p.track_id)).collect()
    }

    pub fn has_prepared(&self) -> bool {
        !self.prepared.is_empty()
    }

    fn invalidate(&mut self) -> bool {
        let had = !self.prepared.is_empty() || self.told_end;
        self.prepared.clear();
        self.told_end = false;
        had
    }

    /// Play a list from `start` (double-click / Enter / row Play).
    pub fn play_context(&mut self, name: String, ids: Vec<i64>, start: usize) -> Option<Now> {
        if ids.is_empty() {
            return None;
        }
        let start = start.min(ids.len() - 1);
        let order = if self.shuffle { permutation(ids.len(), start, &mut self.shuffle_seed) } else { (0..ids.len() as u32).collect() };
        let cur = order.iter().position(|i| *i as usize == start).unwrap_or(0);
        if let Some(n) = self.now {
            self.push_history(n.track_id);
        }
        let track_id = ids[start];
        self.context_no += 1;
        (self.filling, self.waiting) = (false, false);
        self.context = Some(Context { name, ids, order, cur, opened: false });
        self.invalidate();
        let now = Now { seq: self.seq(), track_id, origin: Origin::Context(cur) };
        self.now = Some(now);
        Some(now)
    }

    /// Open with: the file plays now, the rest of its list comes later (`fill`). Returns the context's number for that.
    pub fn play_opened(&mut self, name: String, id: i64) -> Option<(Now, u64)> {
        let now = self.play_context(name, vec![id], 0)?;
        self.context.as_mut()?.opened = true;
        self.filling = true;
        Some((now, self.context_no))
    }

    /// Is context `no` still the one that plays?
    pub fn is_context(&self, no: u64) -> bool {
        self.context_no == no
    }

    /// The rest of an opened list: the files before and after the first one, in folder order. Returns whether the engine
    /// must reload its look-ahead, or the track to play now when Next or the end of the track was waiting for the list.
    pub fn fill(&mut self, no: u64, before: Vec<i64>, after: Vec<i64>, playable: &dyn Fn(i64) -> bool) -> (bool, Option<Now>) {
        if self.context_no != no {
            return (false, None);
        }
        let waiting = std::mem::take(&mut self.waiting);
        self.filling = false;
        let Some(c) = self.context.as_mut() else { return (false, None) };
        let at = before.len();
        let n = at + c.ids.len() + after.len();
        c.ids = before.into_iter().chain(c.ids.drain(..)).chain(after).collect();
        // the opened file is the only one so far (or gone: then the place where it was)
        let first = at.min(n.saturating_sub(1));
        c.order = if self.shuffle { permutation(n, first, &mut self.shuffle_seed) } else { (0..n as u32).collect() };
        c.cur = c.order.iter().position(|i| *i as usize == first).unwrap_or(0);
        let cur = c.cur;
        if let Some(now) = self.now.as_mut().filter(|n| matches!(n.origin, Origin::Context(_))) {
            now.origin = Origin::Context(cur);
        }
        let reload = self.invalidate();
        let next = if waiting { self.context_from(cur + 1, playable) } else { None };
        (reload, next.and_then(|(p, id)| self.jump(p, id)))
    }

    /// Next or the end of the track while the list is still being read: it goes on when the list is there.
    pub fn wait_for_fill(&mut self) -> bool {
        self.waiting = self.filling;
        self.filling
    }

    /// The first playable context track at or after `from` in play order.
    fn context_from(&self, from: usize, playable: &dyn Fn(i64) -> bool) -> Option<(usize, i64)> {
        let c = self.context.as_ref()?;
        (from..c.order.len()).map(|p| (p, c.ids[c.order[p] as usize])).find(|(_, id)| playable(*id))
    }

    /// Play after the queue ended: the same list again from its first track (in the same shuffled order), or the last
    /// track when there is no list.
    pub fn restart(&mut self, playable: &dyn Fn(i64) -> bool) -> Option<Now> {
        self.now = None;
        if let Some((p, id)) = self.context_from(0, playable) {
            return self.jump(p, id);
        }
        let track_id = self.history.last().copied().filter(|id| playable(*id))?;
        self.invalidate();
        self.now = Some(Now { seq: self.seq(), track_id, origin: Origin::History });
        self.now
    }

    /// Play has something to start, also when nothing is loaded.
    pub fn can_play(&self) -> bool {
        self.now.is_some() || !self.history.is_empty() || self.context.as_ref().is_some_and(|c| !c.ids.is_empty())
    }

    fn push_history(&mut self, id: i64) {
        self.history.push(id);
        if self.history.len() > HISTORY_MAX {
            self.history.remove(0);
        }
    }

    fn cursor_after(&self, seq: u64) -> Option<Cursor> {
        let mut c = Cursor { upnext_taken: 0, ctx: self.context.as_ref().map(|c| c.cur) };
        if self.now.map(|n| n.seq) == Some(seq) {
            return Some(c);
        }
        for p in &self.prepared {
            match p.origin {
                Origin::UpNext => c.upnext_taken += 1,
                Origin::Context(i) => c.ctx = Some(i),
                _ => {}
            }
            if p.seq == seq {
                return Some(c);
            }
        }
        None
    }

    fn candidate(&self, c: &mut Cursor, last_track: i64) -> Option<(i64, Origin)> {
        if self.repeat == Repeat::One {
            return Some((last_track, Origin::Repeat));
        }
        if c.upnext_taken < self.up_next.len() {
            let id = self.up_next[c.upnext_taken];
            c.upnext_taken += 1;
            return Some((id, Origin::UpNext));
        }
        let ctx = self.context.as_ref()?;
        let n = ctx.order.len();
        let mut p = c.ctx.map_or(0, |p| p + 1);
        if p >= n {
            if self.repeat == Repeat::All || self.wrap_at_end {
                p = 0;
            } else {
                return None;
            }
        }
        c.ctx = Some(p);
        Some((ctx.ids[ctx.order[p] as usize], Origin::Context(p)))
    }

    /// The decoder asks what follows play instance `seq`. Unplayable tracks are skipped.
    pub fn next_after(&mut self, seq: u64, playable: &dyn Fn(i64) -> bool) -> Option<(u64, i64)> {
        let next = self.look_ahead(seq, playable);
        self.told_end = next.is_none();
        next
    }

    fn look_ahead(&mut self, seq: u64, playable: &dyn Fn(i64) -> bool) -> Option<(u64, i64)> {
        // drop look-ahead beyond `seq` (it is being asked again)
        if let Some(pos) = self.prepared.iter().position(|p| p.seq == seq) {
            self.prepared.truncate(pos + 1);
        } else if self.now.map(|n| n.seq) == Some(seq) {
            self.prepared.clear();
        } else {
            return None;
        }
        let mut c = self.cursor_after(seq)?;
        let mut last = self.prepared.back().map(|p| p.track_id).or(self.now.map(|n| n.track_id)).unwrap_or(0);
        let limit = self.up_next.len() + self.context.as_ref().map_or(0, |c| c.ids.len()) + 1;
        for _ in 0..limit {
            let (id, origin) = self.candidate(&mut c, last)?;
            if playable(id) {
                let seq = self.seq();
                self.prepared.push_back(Prepared { seq, track_id: id, origin });
                return Some((seq, id));
            }
            if origin == Origin::Repeat {
                return None;
            }
            last = id;
        }
        None
    }

    /// Track of a play instance (now or look-ahead).
    pub fn track_of(&self, seq: u64) -> Option<i64> {
        if self.now.map(|n| n.seq) == Some(seq) {
            return self.now.map(|n| n.track_id);
        }
        self.prepared.iter().find(|p| p.seq == seq).map(|p| p.track_id)
    }

    /// What would play after `seq`, without preparing it (album ReplayGain looks one track ahead).
    pub fn peek_after(&self, seq: u64, playable: &dyn Fn(i64) -> bool) -> Option<i64> {
        let mut c = self.cursor_after(seq)?;
        let mut last = self.track_of(seq)?;
        let limit = self.up_next.len() + self.context.as_ref().map_or(0, |c| c.ids.len()) + 1;
        for _ in 0..limit {
            let (id, origin) = self.candidate(&mut c, last)?;
            if playable(id) {
                return Some(id);
            }
            if origin == Origin::Repeat {
                return None;
            }
            last = id;
        }
        None
    }

    /// Playback crossed into `seq` (gapless boundary): commit the look-ahead up to it.
    pub fn advance_to(&mut self, seq: u64) -> bool {
        if self.now.map(|n| n.seq) == Some(seq) {
            return false;
        }
        while let Some(p) = self.prepared.pop_front() {
            if let Some(n) = self.now {
                self.push_history(n.track_id);
            }
            match p.origin {
                Origin::UpNext => {
                    self.up_next.pop_front();
                }
                Origin::Context(i) => {
                    if let Some(c) = self.context.as_mut() {
                        c.cur = i;
                    }
                }
                _ => {}
            }
            self.now = Some(Now { seq: p.seq, track_id: p.track_id, origin: p.origin });
            if p.seq == seq {
                return true;
            }
        }
        false
    }

    /// User pressed Next.
    pub fn skip(&mut self, playable: &dyn Fn(i64) -> bool) -> Option<Now> {
        let seq = self.now?.seq;
        let repeat = self.repeat;
        if repeat == Repeat::One {
            self.repeat = Repeat::Off; // Next leaves the repeated track
        }
        let next = self.next_after(seq, playable);
        self.repeat = repeat;
        let (s, _) = next?;
        self.advance_to(s);
        self.now
    }

    /// Play the context track at place `at` of the play order now ("Then from" row). Refused when another track is there
    /// (the queue changed since the row was drawn). Up next stays, and the context goes on from the new place.
    pub fn jump(&mut self, at: usize, track_id: i64) -> Option<Now> {
        let c = self.context.as_mut()?;
        if c.order.get(at).and_then(|i| c.ids.get(*i as usize)) != Some(&track_id) {
            return None;
        }
        c.cur = at;
        if let Some(n) = self.now {
            self.push_history(n.track_id);
        }
        self.invalidate();
        let now = Now { seq: self.seq(), track_id, origin: Origin::Context(at) };
        self.now = Some(now);
        Some(now)
    }

    /// User pressed Previous: restart when more than 3 s in, else go back in history. In files opened from Windows: the
    /// file before this one; the first one restarts.
    pub fn previous(&mut self, position_ms: u64, playable: &dyn Fn(i64) -> bool) -> Option<Now> {
        let now = self.now?;
        if let (Some(c), Origin::Context(at)) = (self.context.as_ref().filter(|c| c.opened), now.origin) {
            let back = (0..at).rev().map(|p| (p, c.ids[c.order[p] as usize])).find(|(_, id)| playable(*id));
            if let Some((p, id)) = back.filter(|_| position_ms <= 3000) {
                return self.jump(p, id);
            }
            self.invalidate();
            self.now = Some(Now { seq: self.seq(), ..now });
            return self.now;
        }
        if position_ms > 3000 || self.history.is_empty() {
            self.invalidate();
            let again = Now { seq: self.seq(), ..now };
            self.now = Some(again);
            return Some(again);
        }
        let id = self.history.pop()?;
        self.invalidate();
        self.up_next.push_front(now.track_id);
        let back = Now { seq: self.seq(), track_id: id, origin: Origin::History };
        self.now = Some(back);
        Some(back)
    }

    /// Play next (front) / Add to queue (back). Returns true when the engine must reload its look-ahead.
    pub fn add(&mut self, ids: &[i64], next: bool) -> bool {
        if next {
            for id in ids.iter().rev() {
                self.up_next.push_front(*id);
            }
        } else {
            self.up_next.extend(ids);
        }
        self.invalidate()
    }

    pub fn remove_up_next(&mut self, index: usize) -> bool {
        if index < self.up_next.len() {
            self.up_next.remove(index);
        }
        self.invalidate()
    }

    /// Up next reorder (Alt ↑ / Alt ↓, Move up / Move down): the entry at `from` goes before the one now at `to`
    /// (`to` = length: the end). Drops the look-ahead like any other Up next change.
    pub fn move_up_next(&mut self, from: usize, to: usize) -> bool {
        if from >= self.up_next.len() {
            return false;
        }
        let id = self.up_next.remove(from).unwrap();
        let at = if to > from { to - 1 } else { to }.min(self.up_next.len());
        self.up_next.insert(at, id);
        self.invalidate()
    }

    pub fn clear_up_next(&mut self) -> bool {
        self.up_next.clear();
        self.invalidate()
    }

    pub fn set_shuffle(&mut self, on: bool) -> bool {
        self.shuffle = on;
        if let Some(c) = self.context.as_mut() {
            let current = c.order.get(c.cur).copied().unwrap_or(0) as usize;
            c.order = if on { permutation(c.ids.len(), current, &mut self.shuffle_seed) } else { (0..c.ids.len() as u32).collect() };
            c.cur = c.order.iter().position(|i| *i as usize == current).unwrap_or(0);
        }
        self.invalidate()
    }

    pub fn set_repeat(&mut self, r: Repeat) -> bool {
        self.repeat = r;
        self.invalidate()
    }

    pub fn set_wrap_at_end(&mut self, on: bool) -> bool {
        self.wrap_at_end = on;
        self.invalidate()
    }

    /// Tracks removed from the library leave Up next, the context and the history. The playing one plays to its end,
    /// and the context keeps its place (that entry is no longer playable, so it is not played again).
    /// Returns true when the engine must reload its look-ahead.
    pub fn purge(&mut self, gone: &HashSet<i64>) -> bool {
        self.up_next.retain(|i| !gone.contains(i));
        self.history.retain(|i| !gone.contains(i));
        if let Some(c) = self.context.as_mut() {
            let here = c.order.get(c.cur).copied();
            let mut at = vec![None; c.ids.len()];
            let mut ids = Vec::with_capacity(c.ids.len());
            for (i, id) in c.ids.iter().enumerate() {
                if !gone.contains(id) || here == Some(i as u32) {
                    at[i] = Some(ids.len() as u32);
                    ids.push(*id);
                }
            }
            c.order = c.order.iter().filter_map(|i| at[*i as usize]).collect();
            c.cur = here.and_then(|i| at[i as usize]).and_then(|i| c.order.iter().position(|o| *o == i)).unwrap_or(0);
            c.ids = ids;
        }
        self.invalidate()
    }

    /// Upcoming context tracks after the current one, in play order (for the queue panel).
    pub fn upcoming_context(&self, limit: usize) -> (Vec<i64>, usize) {
        let Some(c) = self.context.as_ref() else { return (vec![], 0) };
        let start = c.cur + 1;
        let total = c.order.len().saturating_sub(start);
        (c.order.iter().skip(start).take(limit).map(|i| c.ids[*i as usize]).collect(), total)
    }

    /// Every track still to come: Up next, then the rest of the context.
    pub fn upcoming(&self) -> Vec<i64> {
        self.up_next.iter().copied().chain(self.upcoming_context(usize::MAX).0).collect()
    }

    /// The queue ran out: nothing is playing any more (history keeps the last track).
    pub fn ended(&mut self) {
        if let Some(n) = self.now.take() {
            self.push_history(n.track_id);
        }
        self.prepared.clear();
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn up_next_moves() {
        let mut q = super::Queue::new();
        q.add(&[1, 2, 3, 4], false);
        q.move_up_next(0, 2); // Alt ↓ on the first
        assert_eq!(q.up_next.iter().copied().collect::<Vec<_>>(), vec![2, 1, 3, 4]);
        q.move_up_next(3, 2); // Alt ↑ on the last
        assert_eq!(q.up_next.iter().copied().collect::<Vec<_>>(), vec![2, 1, 4, 3]);
        q.move_up_next(9, 0); // out of range: no change
        assert_eq!(q.up_next.len(), 4);
        // A5: every move (any from / to, including drops at the end) keeps one entry per track
        for from in 0..4 {
            for to in 0..=4 {
                let before: Vec<i64> = q.up_next.iter().copied().collect();
                q.move_up_next(from, to);
                let mut after: Vec<i64> = q.up_next.iter().copied().collect();
                assert_eq!(after.len(), 4);
                after.sort();
                let mut b = before.clone();
                b.sort();
                assert_eq!(after, b);
            }
        }
    }

    use super::*;
    const ALL: &dyn Fn(i64) -> bool = &|_| true;

    #[test]
    fn context_then_up_next_order() {
        let mut q = Queue::new();
        let now = q.play_context("Album".into(), vec![1, 2, 3], 0).unwrap();
        q.add(&[9], false);
        let (s1, t1) = q.next_after(now.seq, ALL).unwrap();
        assert_eq!(t1, 9); // up next before the context
        let (s2, t2) = q.next_after(s1, ALL).unwrap();
        assert_eq!(t2, 2);
        assert!(q.advance_to(s2));
        assert_eq!(q.now.unwrap().track_id, 2);
        assert!(q.up_next.is_empty());
        assert_eq!(q.history, vec![1, 9]);
    }

    #[test]
    fn skips_unplayable_and_ends() {
        let mut q = Queue::new();
        let now = q.play_context("L".into(), vec![1, 2, 3], 0).unwrap();
        let playable = |id: i64| id != 2;
        let (s, t) = q.next_after(now.seq, &playable).unwrap();
        assert_eq!(t, 3);
        assert!(q.next_after(s, &playable).is_none());
    }

    #[test]
    fn repeat_all_wraps_and_one_repeats() {
        let mut q = Queue::new();
        let now = q.play_context("L".into(), vec![1, 2], 1).unwrap();
        q.set_repeat(Repeat::All);
        assert_eq!(q.next_after(now.seq, ALL).unwrap().1, 1);
        q.set_repeat(Repeat::One);
        assert_eq!(q.next_after(now.seq, ALL).unwrap().1, 2);
    }

    #[test]
    fn queue_end_setting_wraps_without_repeat() {
        let mut q = Queue::new();
        let now = q.play_context("L".into(), vec![1, 2], 1).unwrap();
        assert!(q.next_after(now.seq, ALL).is_none());
        q.set_wrap_at_end(true);
        assert_eq!(q.next_after(now.seq, ALL).unwrap().1, 1);
    }

    #[test]
    fn shuffle_plays_every_track_once() {
        let mut q = Queue::new();
        q.set_shuffle(true);
        let ids: Vec<i64> = (1..=50).collect();
        let mut seq = q.play_context("L".into(), ids, 10).unwrap().seq;
        let mut seen = vec![11i64];
        while let Some((s, t)) = q.next_after(seq, ALL) {
            q.advance_to(s);
            seen.push(t);
            seq = s;
        }
        seen.sort();
        assert_eq!(seen, (1..=50).collect::<Vec<_>>());
    }

    #[test]
    fn changing_queue_after_lookahead_invalidates() {
        let mut q = Queue::new();
        let now = q.play_context("L".into(), vec![1, 2, 3], 0).unwrap();
        q.next_after(now.seq, ALL);
        assert!(q.add(&[7], true)); // engine must reload
        assert_eq!(q.next_after(now.seq, ALL).unwrap().1, 7);
    }

    #[test]
    fn peek_does_not_prepare() {
        let mut q = Queue::new();
        let now = q.play_context("L".into(), vec![1, 2, 3], 0).unwrap();
        assert_eq!(q.peek_after(now.seq, ALL), Some(2));
        assert!(!q.has_prepared());
        let (s, _) = q.next_after(now.seq, ALL).unwrap();
        assert_eq!(q.peek_after(s, ALL), Some(3));
        assert_eq!(q.track_of(s), Some(2));
        assert_eq!(q.in_use(), vec![1, 2]); // playing, and loaded to play next
    }

    #[test]
    fn purge_keeps_the_place() {
        for shuffle in [false, true] {
            let mut q = Queue::new();
            q.set_shuffle(shuffle);
            let now = q.play_context("L".into(), (1..=6).collect(), 2).unwrap(); // 3 plays
            q.add(&[2, 9], false);
            q.next_after(now.seq, ALL);
            let gone = HashSet::from([1, 2, 3]);
            assert!(q.purge(&gone)); // the look-ahead was a removed track
            assert_eq!(q.now.unwrap().track_id, 3); // plays to its end
            let left = |id: i64| !gone.contains(&id);
            let (mut seq, mut seen) = (now.seq, vec![]);
            while let Some((s, t)) = q.next_after(seq, &left) {
                q.advance_to(s);
                seen.push(t);
                seq = s;
            }
            assert_eq!(seen[0], 9); // what is left of Up next first
            seen.sort();
            assert_eq!(seen, vec![4, 5, 6, 9]);
        }
    }

    /// H8: every session shuffles in its own order, also after the queue was saved and restored.
    #[test]
    fn shuffle_differs_between_sessions() {
        let ids: Vec<i64> = (1..=40).collect();
        let order = |mut q: Queue| {
            q.set_shuffle(true);
            q.play_context("L".into(), ids.clone(), 0).unwrap();
            q.context.unwrap().order
        };
        assert_ne!(order(Queue::new()), order(Queue::new()), "two sessions");
        let restored = || serde_json::from_str::<Queue>(&serde_json::to_string(&Queue::new()).unwrap()).unwrap();
        let (a, b) = (order(restored()), order(restored()));
        assert_ne!(a, b, "two restored sessions");
        // the old generator was stuck at 0 here: every swap took the first entry (2, 3, 4 … in order)
        let in_a_row = a.windows(2).filter(|w| w[1] == w[0] + 1).count();
        assert!(in_a_row < 15, "{in_a_row} of 39 neighbours still in order");
    }

    /// T4: jump to a "Then from" row.
    #[test]
    fn jump_goes_on_from_the_new_place() {
        for shuffle in [false, true] {
            let mut q = Queue::new();
            q.set_shuffle(shuffle);
            let now = q.play_context("L".into(), vec![1, 2, 3, 2, 5, 6], 0).unwrap(); // 2 is there twice
            q.add(&[9], false);
            q.next_after(now.seq, ALL);
            let c = q.context.as_ref().unwrap();
            let order: Vec<i64> = c.order.iter().map(|i| c.ids[*i as usize]).collect();
            let other = order[2];
            assert!(q.jump(3, if order[3] == other { 77 } else { other }).is_none(), "another track is there");
            assert!(q.jump(6, 1).is_none(), "past the end");
            assert_eq!(q.now.unwrap().seq, now.seq, "a refused jump changes nothing");
            let n = q.jump(3, order[3]).unwrap();
            assert_eq!((n.track_id, q.history.clone()), (order[3], vec![1]));
            assert_eq!(q.up_next, [9]);
            let (mut seq, mut seen) = (n.seq, vec![]);
            while let Some((s, t)) = q.next_after(seq, ALL) {
                q.advance_to(s);
                seen.push(t);
                seq = s;
            }
            assert_eq!(seen, [&[9], &order[4..]].concat(), "Up next, then the rest in the same order");
        }
    }

    #[test]
    fn previous_restarts_or_goes_back() {
        let mut q = Queue::new();
        let now = q.play_context("L".into(), vec![1, 2], 0).unwrap();
        let (s, _) = q.next_after(now.seq, ALL).unwrap();
        q.advance_to(s);
        assert_eq!(q.previous(5000, ALL).unwrap().track_id, 2); // restart
        assert_eq!(q.previous(1000, ALL).unwrap().track_id, 1); // back
        assert_eq!(q.up_next.front(), Some(&2));
    }

    /// T6: the opened file plays alone, then the rest of its folder comes in around it.
    #[test]
    fn an_opened_file_gets_its_folder_later() {
        let open = |q: &mut Queue| {
            q.play_context("Old".into(), vec![90, 91], 0);
            q.play_opened("Folder".into(), 3).unwrap()
        };
        let mut q = Queue::new();
        let (now, no) = open(&mut q);
        assert!(q.next_after(now.seq, ALL).is_none(), "nothing follows yet");
        let (reload, jump) = q.fill(no, vec![1, 2], vec![4, 5], ALL);
        assert!(reload, "the decoder was told that nothing follows");
        assert!(jump.is_none());
        assert_eq!(q.now.unwrap(), Now { origin: Origin::Context(2), ..now }, "the same play goes on");
        assert_eq!(q.next_after(now.seq, ALL).unwrap().1, 4);
        // Previous: the file before, not what played before the folder; then Next comes back
        assert_eq!(q.previous(1000, ALL).unwrap().track_id, 2);
        assert_eq!(q.skip(ALL).unwrap().track_id, 3);
        assert_eq!(q.previous(1000, &|id| id != 2).unwrap().track_id, 1, "one that can't play is passed over");
        assert_eq!(q.previous(1000, ALL).unwrap().track_id, 1, "the first file restarts");
        assert!(q.up_next.is_empty());

        // something else was started meanwhile: the list is dropped
        let mut q = Queue::new();
        let (_, no) = open(&mut q);
        q.play_context("New".into(), vec![7, 8], 0);
        assert_eq!(q.fill(no, vec![1, 2], vec![4], ALL), (false, None));
        assert_eq!(q.context.as_ref().unwrap().ids, [7, 8]);

        // Next, or a short file's end, before the list is in
        for ended in [false, true] {
            let mut q = Queue::new();
            let (_, no) = open(&mut q);
            assert!(q.skip(ALL).is_none() && q.wait_for_fill());
            if ended {
                q.ended();
            }
            assert_eq!(q.fill(no, vec![1, 2], vec![4, 5], &|id| id != 4).1.unwrap().track_id, 5);
        }

        // shuffle: the opened file first, then all the others once
        let mut q = Queue::new();
        q.set_shuffle(true);
        let (now, no) = open(&mut q);
        q.fill(no, vec![1, 2], vec![4, 5], ALL);
        let (mut seq, mut seen) = (now.seq, vec![]);
        while let Some((s, t)) = q.next_after(seq, ALL) {
            q.advance_to(s);
            seen.push(t);
            seq = s;
        }
        seen.sort();
        assert_eq!(seen, [1, 2, 4, 5]);
    }

    /// Play after the queue ended starts the same list again from its first track.
    #[test]
    fn restart_plays_the_same_list() {
        let mut q = Queue::new();
        assert!(!q.can_play() && q.restart(ALL).is_none());
        q.set_shuffle(true);
        q.play_context("L".into(), (1..=9).collect(), 4).unwrap();
        let order = q.context.as_ref().unwrap().order.clone();
        while q.skip(ALL).is_some() {}
        q.ended();
        assert!(q.now.is_none() && q.can_play());
        assert_eq!(q.restart(ALL).unwrap().track_id, 5);
        assert_eq!(q.context.as_ref().unwrap().order, order);
        assert_eq!(q.restart(&|id| id != 5).unwrap().origin, Origin::Context(1), "the first one that can play");
        // no list, only what played
        let mut q = Queue { history: vec![3, 4], ..Queue::new() };
        assert_eq!(q.restart(ALL).unwrap().track_id, 4);
    }
}
