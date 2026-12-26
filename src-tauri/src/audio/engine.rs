//! Playback engine: control thread (owns the device, COM MTA) + decoder thread (producer) + audio callback
//! (consumer, `output::Renderer`). See the Stage 4 plan.
//!
//! Track boundaries and positions: the decoder pushes a `Marker` whenever it starts writing a track
//! (or restarts after a seek), stamped with the absolute output frame it starts at. The callback counts
//! frames played. Current track and position = the last marker at or before the played frame.

use super::convert::Converter;
use super::decode::Source;
use super::output::{self, DeviceInfo, Output, Renderer, Shared};
use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::Arc;
use std::time::{Duration, Instant};

/// One play of one track. `seq` is unique per play instance (the same track played twice gets two seqs).
#[derive(Debug, Clone)]
pub struct PlayItem {
    pub seq: u64,
    pub track_id: i64,
    pub path: PathBuf,
    /// Linear ReplayGain factor (1.0 = none)
    pub gain: f32,
    pub duration_ms: u64,
}

/// What plays after a track (the queue). Called on the decoder thread when a track's file ends.
pub trait Feed: Send + Sync {
    fn next_after(&self, seq: u64) -> Option<PlayItem>;
    /// A file could not be opened or decoded (S-07): the queue should skip it.
    fn unplayable(&self, item: &PlayItem, reason: &str);
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum State {
    Stopped,
    Playing,
    Paused,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub state: State,
    pub seq: u64,
    pub track_id: i64,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub device: Option<DeviceInfo>,
    /// S-10: the output device was lost; playback is paused until the user acts.
    pub output_lost: bool,
    pub underruns: u64,
    #[cfg(test)]
    pub wakes: u64,
    /// Signal path (Settings › Audio): the shared-mode stream rate (0 = no stream) and the playing item's ReplayGain factor.
    pub out_rate: u32,
    pub gain: f32,
}

#[derive(Debug, Clone)]
pub enum Event {
    Status(Status),
    /// Playback crossed into a new track (gapless boundary or user action).
    TrackStarted { seq: u64, track_id: i64 },
    /// The queue ran out after play instance `after`.
    Ended { after: u64 },
    /// The play-count rule was met for this play (50 % of duration or 4 minutes).
    PlayCounted { track_id: i64 },
    OutputLost { device: String },
    OutputRestored { device: String },
    /// Play was asked for while no track is loaded (the queue ended).
    NothingLoaded,
}

pub enum Sink {
    /// A real device (None = system default).
    Device(Option<String>),
    /// Capture for tests: no device. `realtime` paces rendering like a device clock; otherwise it renders as
    /// fast as the decoder allows (offline).
    Capture { rate: u32, channels: usize, out: Arc<std::sync::Mutex<Vec<f32>>>, realtime: bool },
}

enum Cmd {
    /// `paused` None: goes on as it is (Next while paused stays paused)
    Play { item: PlayItem, start_ms: u64, paused: Option<bool> },
    Toggle,
    SetPaused(bool),
    Seek(u64),
    Stop,
    Reload,
    SetGain(f32),
    SetOutput(Option<String>),
    Status(Sender<Status>),
    SimulateDeviceLoss,
    Shutdown,
}

/// Where a track (or a restart after a seek) begins in the output stream. `item: None` = the queue ended here.
#[derive(Clone, Debug)]
struct Marker {
    frame: u64,
    item: Option<Arc<PlayItem>>,
    start_ms: u64,
    /// the play instance this marker follows (what ended, when `item` is None)
    after: u64,
    /// the load (play, seek, stop) it belongs to; the control thread ignores those of an earlier one
    load: u64,
}

impl Marker {
    fn seq(&self) -> u64 {
        self.item.as_ref().map_or(u64::MAX, |i| i.seq)
    }
}

enum DecCmd {
    Attach { prod: rtrb::Producer<f32>, markers: rtrb::Producer<Marker>, rate: u32, channels: usize, written: u64 },
    Play { item: PlayItem, start_ms: u64, paused: bool, load: u64 },
    Stop,
    Shutdown,
}

pub struct Engine {
    tx: Sender<Cmd>,
}

impl Engine {
    pub fn start(sink: Sink, feed: Arc<dyn Feed>, events: Box<dyn Fn(Event) + Send>) -> Engine {
        let (tx, rx) = channel();
        std::thread::Builder::new()
            .name("xcmp-audio-control".into())
            .spawn(move || control_thread(sink, feed, events, rx))
            .expect("spawn audio control thread");
        Engine { tx }
    }
    /// `paused` None: plays on when something plays, else stays paused.
    pub fn play(&self, item: PlayItem, start_ms: u64, paused: impl Into<Option<bool>>) {
        let paused = paused.into();
        let _ = self.tx.send(Cmd::Play { item, start_ms, paused });
    }
    pub fn toggle(&self) {
        let _ = self.tx.send(Cmd::Toggle);
    }
    pub fn set_paused(&self, p: bool) {
        let _ = self.tx.send(Cmd::SetPaused(p));
    }
    pub fn seek(&self, ms: u64) {
        let _ = self.tx.send(Cmd::Seek(ms));
    }
    pub fn stop(&self) {
        let _ = self.tx.send(Cmd::Stop);
    }
    /// The queue changed after the next track was already pre-decoded: restart the current track at its
    /// current position so the decoder asks for the (new) next track again.
    pub fn reload(&self) {
        let _ = self.tx.send(Cmd::Reload);
    }
    /// Volume 0…1 (cubic curve), muted → 0.
    pub fn set_volume(&self, volume: f32, muted: bool) {
        let g = if muted { 0.0 } else { volume.clamp(0.0, 1.0).powi(3) };
        let _ = self.tx.send(Cmd::SetGain(g));
    }
    pub fn set_output(&self, id: Option<String>) {
        let _ = self.tx.send(Cmd::SetOutput(id));
    }
    pub fn status(&self) -> Option<Status> {
        let (tx, rx) = channel();
        self.tx.send(Cmd::Status(tx)).ok()?;
        rx.recv_timeout(Duration::from_secs(2)).ok()
    }
    /// Ends the audio threads.
    pub fn shutdown(&self) {
        let _ = self.tx.send(Cmd::Shutdown);
    }
    /// Test hook: runs the exact path a real device error takes (S-10).
    pub fn simulate_device_loss(&self) {
        let _ = self.tx.send(Cmd::SimulateDeviceLoss);
    }
}

impl Drop for Engine {
    fn drop(&mut self) {
        self.shutdown();
    }
}

// ------------------------------------------------------------------------------------------------
// decoder thread

fn open_at(item: &PlayItem, start_ms: u64) -> Result<Source, String> {
    let mut src = Source::open(&item.path)?;
    let frame = start_ms * src.rate as u64 / 1000;
    if frame > 0 {
        src.seek(frame).map_err(|e| format!("seek failed: {e}"))?;
    }
    Ok(src)
}

/// M12: listing the devices costs a few ms, so at rest it is done less often. A device that fails while its stream is
/// open reports that itself, within `REST`.
fn device_check_every(state: State, lost: bool) -> Duration {
    Duration::from_secs(if state == State::Playing || lost { 2 } else { 10 })
}

/// How long the engine sleeps at rest (nothing plays or loads); a command wakes it at once.
const REST: Duration = Duration::from_secs(1);
/// The decoder looks this often whether a full buffer has room again, and at rest `DECODER_REST` (the buffer holds a
/// second, so it is back in time).
const DECODER_WAIT: Duration = Duration::from_millis(5);
const DECODER_REST: Duration = Duration::from_millis(250);

/// The next track after `seq` that opens. The feed leaves out the ones that did not, so this ends (repeat included).
fn open_next(feed: &dyn Feed, seq: u64) -> Option<(PlayItem, Source)> {
    let mut next = feed.next_after(seq);
    while let Some(n) = next {
        match Source::open(&n.path) {
            Ok(s) => return Some((n, s)),
            Err(e) => {
                feed.unplayable(&n, &e);
                next = feed.next_after(n.seq);
            }
        }
    }
    None
}

/// The marker's item: a length the library doesn't know comes from the file.
fn marked(item: &PlayItem, src: &Source) -> Option<Arc<PlayItem>> {
    let mut i = item.clone();
    if i.duration_ms == 0 {
        i.duration_ms = src.total_frames.unwrap_or(0) * 1000 / src.rate.max(1) as u64;
    }
    Some(Arc::new(i))
}

fn decoder_thread(rx: Receiver<DecCmd>, shared: Arc<Shared>, feed: Arc<dyn Feed>) {
    let mut prod: Option<rtrb::Producer<f32>> = None;
    let mut markers: Option<rtrb::Producer<Marker>> = None;
    let (mut out_rate, mut out_ch) = (48_000u32, 2usize);
    let mut written: u64 = 0;
    let mut cur: Option<(PlayItem, Source)> = None;
    let mut conv: Option<Converter> = None;
    let mut load = 0u64;
    let mut pending: Vec<f32> = Vec::new(); // converted samples not yet in the ring

    // returns false on Shutdown
    let handle = |cmd: DecCmd,
                      prod: &mut Option<rtrb::Producer<f32>>,
                      markers: &mut Option<rtrb::Producer<Marker>>,
                      cur: &mut Option<(PlayItem, Source)>,
                      conv: &mut Option<Converter>,
                      pending: &mut Vec<f32>,
                      written: &mut u64,
                      load: &mut u64,
                      out_rate: &mut u32,
                      out_ch: &mut usize|
     -> bool {
        match cmd {
            DecCmd::Attach { prod: p, markers: m, rate, channels, written: w } => {
                *prod = Some(p);
                *markers = Some(m);
                *out_rate = rate;
                *out_ch = channels;
                *written = w;
                *cur = None;
                *conv = None;
                pending.clear();
            }
            DecCmd::Play { item, start_ms, paused, load: n } => {
                *load = n;
                // everything already buffered is stale
                shared.skip_until.store(*written, Ordering::Release);
                pending.clear();
                *conv = None;
                *cur = None;
                let after = item.seq;
                let opened = match open_at(&item, start_ms) {
                    Ok(src) => Some((item, src, start_ms)),
                    Err(e) => {
                        feed.unplayable(&item, &e);
                        if paused {
                            shared.producing.store(false, Ordering::Relaxed);
                            shared.load_failed.store(n, Ordering::Release);
                            return true;
                        }
                        open_next(&*feed, item.seq).map(|(i, s)| (i, s, 0))
                    }
                };
                let marker = Marker { frame: *written, item: opened.as_ref().and_then(|(i, s, _)| marked(i, s)), start_ms: opened.as_ref().map_or(0, |o| o.2), after, load: n };
                if let Some(m) = markers.as_mut() {
                    let _ = m.push(marker);
                }
                shared.producing.store(opened.is_some(), Ordering::Relaxed);
                *cur = opened.map(|(i, s, _)| (i, s));
            }
            DecCmd::Stop => {
                shared.skip_until.store(*written, Ordering::Release);
                pending.clear();
                *cur = None;
                *conv = None;
                shared.producing.store(false, Ordering::Relaxed);
            }
            DecCmd::Shutdown => return false,
        }
        true
    };

    // a command that came while the buffer was full; since when it is full
    let mut early: Option<DecCmd> = None;
    let mut full: Option<Instant> = None;
    loop {
        #[cfg(test)]
        shared.wakes.fetch_add(1, Ordering::Relaxed);
        // commands first (non-blocking while decoding, blocking while idle)
        let cmd = if early.is_some() { early.take() } else if cur.is_some() || !pending.is_empty() { rx.try_recv().ok() } else { rx.recv().ok().or(Some(DecCmd::Shutdown)) };
        if let Some(c) = cmd {
            if !handle(c, &mut prod, &mut markers, &mut cur, &mut conv, &mut pending, &mut written, &mut load, &mut out_rate, &mut out_ch) {
                return;
            }
            continue;
        }
        let Some(p) = prod.as_mut() else {
            std::thread::sleep(Duration::from_millis(5));
            continue;
        };
        // 1. push what's pending; wait (briefly) while the ring is full
        if !pending.is_empty() {
            let (done, _) = p.push_partial_slice(&pending);
            let n = done.len() / out_ch * out_ch;
            if n > 0 {
                written += (n / out_ch) as u64;
                pending.drain(..n);
            }
            if n > 0 {
                full = None;
            }
            if !pending.is_empty() {
                // half a second: a seek while paused still empties the buffer first
                let rest = full.get_or_insert_with(Instant::now).elapsed() > Duration::from_millis(500) && shared.paused.load(Ordering::Relaxed);
                early = match rx.recv_timeout(if rest { DECODER_REST } else { DECODER_WAIT }) {
                    Err(RecvTimeoutError::Disconnected) => Some(DecCmd::Shutdown),
                    r => r.ok(),
                };
            }
            continue;
        }
        // 2. decode more
        let Some((item, src)) = cur.as_mut() else { continue };
        if conv.as_ref().is_none_or(|c| !c.accepts(src.rate, src.channels)) {
            if let Some(mut old) = conv.take() {
                pending.extend_from_slice(old.finish());
            }
            match Converter::new(src.rate, src.channels, out_rate, out_ch) {
                Ok(c) => conv = Some(c),
                Err(e) => {
                    feed.unplayable(item, &e);
                    cur = None;
                    continue;
                }
            }
            if !pending.is_empty() {
                continue;
            }
        }
        let c = conv.as_mut().expect("converter");
        c.set_input_channels(src.channels);
        match src.next() {
            Ok(Some(samples)) => {
                let gain = item.gain;
                pending.extend_from_slice(c.push(samples, gain));
            }
            res => {
                if let Err(e) = res {
                    // a decode failure mid-file: treat as the end of this file
                    feed.unplayable(item, &e);
                }
                // 3. end of file: gapless hand-off to the next item
                let prev_seq = item.seq;
                let opened = open_next(&*feed, prev_seq);
                match opened {
                    Some((n, s)) => {
                        // a rate change drains the old resampler first; same rate continues seamlessly
                        if !c.accepts(s.rate, s.channels) {
                            let tail = conv.take().map(|mut c| c.finish().to_vec()).unwrap_or_default();
                            pending.extend_from_slice(&tail);
                        }
                        let boundary = written + (pending.len() / out_ch) as u64;
                        if let Some(m) = markers.as_mut() {
                            let _ = m.push(Marker { frame: boundary, item: marked(&n, &s), start_ms: 0, after: prev_seq, load });
                        }
                        cur = Some((n, s));
                    }
                    None => {
                        let tail = conv.take().map(|mut c| c.finish().to_vec()).unwrap_or_default();
                        pending.extend_from_slice(&tail);
                        let end = written + (pending.len() / out_ch) as u64;
                        if let Some(m) = markers.as_mut() {
                            let _ = m.push(Marker { frame: end, item: None, start_ms: 0, after: prev_seq, load });
                        }
                        cur = None;
                        shared.producing.store(false, Ordering::Relaxed);
                    }
                }
            }
        }
    }
}

// ------------------------------------------------------------------------------------------------
// control thread

#[cfg(windows)]
fn com_mta() {
    // A long-lived MTA thread owns the device enumerator (cpal#1302: an STA owner thread exiting crashes
    // later COM calls). cpal's own STA request then returns RPC_E_CHANGED_MODE, which it accepts.
    unsafe {
        windows_sys::Win32::System::Com::CoInitializeEx(std::ptr::null(), windows_sys::Win32::System::Com::COINIT_MULTITHREADED as u32);
    }
}
#[cfg(not(windows))]
fn com_mta() {}

const RING_SECONDS: f32 = 1.0;
const COUNT_CAP_MS: u64 = 240_000;

struct Ctl {
    shared: Arc<Shared>,
    dec: Sender<DecCmd>,
    markers: Option<rtrb::Consumer<Marker>>,
    queue: VecDeque<Marker>,
    current: Option<Marker>,
    output: Option<Output>,
    capture: Option<(u32, usize, Arc<std::sync::Mutex<Vec<f32>>>)>,
    capture_renderer: Option<Renderer>,
    rate: u32,
    channels: usize,
    want_device: Option<String>,
    state: State,
    lost: Option<DeviceInfo>,
    lost_position: u64,
    restored_sent: bool,
    gain: f32,
    // the item to restart from (resume after loss, reload, device change)
    last_item: Option<PlayItem>,
    /// where the last track was asked to start, and that place while its file could not be opened (paused)
    load_at: u64,
    /// it has not started to sound: `last_item` at `load_at` is what was asked for
    pending: bool,
    loads: u64,
    waiting_at: Option<u64>,
    counted_seq: u64,
    played_in_seq: u64,
    last_played: u64,
}

impl Ctl {
    fn playing_item(&self) -> Option<&Arc<PlayItem>> {
        self.current.as_ref().and_then(|m| m.item.as_ref())
    }

    /// Hands a track to the decoder.
    fn load(&mut self, item: PlayItem, start_ms: u64) {
        self.load_at = start_ms;
        self.pending = true;
        self.waiting_at = None;
        self.loads += 1;
        self.queue.clear();
        let _ = self.dec.send(DecCmd::Play { item, start_ms, paused: self.state != State::Playing, load: self.loads });
    }

    fn position_ms(&self) -> u64 {
        if self.lost.is_some() {
            return self.lost_position;
        }
        if let Some(ms) = self.waiting_at {
            return ms;
        }
        let played = self.shared.played.load(Ordering::Acquire);
        match &self.current {
            Some(m) if m.item.is_some() => m.start_ms + played.saturating_sub(m.frame) * 1000 / self.rate.max(1) as u64,
            _ => 0,
        }
    }

    /// The track the last command asked for and its place, also while the one before it still sounds: Seek right after
    /// Next moves the new track.
    fn asked_for(&self) -> Option<(PlayItem, u64)> {
        if self.pending && self.lost.is_none() {
            return self.last_item.clone().map(|i| (i, self.load_at));
        }
        self.playing_item().map(|i| (**i).clone()).or_else(|| self.last_item.clone()).map(|i| (i, self.position_ms()))
    }

    fn status(&self) -> Status {
        let it = if self.waiting_at.is_some() { self.last_item.as_ref() } else { self.playing_item().map(|i| &**i) };
        // an unknown length does not hold the position back
        let end = it.map_or(0, |i| if i.duration_ms == 0 { u64::MAX } else { i.duration_ms });
        Status {
            state: self.state,
            seq: it.map_or(0, |i| i.seq),
            track_id: it.map_or(0, |i| i.track_id),
            position_ms: self.position_ms().min(end),
            duration_ms: it.map_or(0, |i| i.duration_ms),
            device: self.output.as_ref().map(|o| o.device.clone()).or_else(|| self.lost.clone()),
            output_lost: self.lost.is_some(),
            underruns: self.shared.underruns.load(Ordering::Relaxed),
            #[cfg(test)]
            wakes: self.shared.wakes.load(Ordering::Relaxed),
            out_rate: if self.output.is_some() { self.rate } else { 0 },
            gain: it.map_or(1.0, |i| i.gain),
        }
    }

    /// (Re)open the sink and hand a fresh ring buffer to the decoder.
    fn open_sink(&mut self) -> Result<(), String> {
        self.output = None;
        let (rate, channels) = if let Some((r, c, _)) = &self.capture {
            (*r, *c)
        } else {
            let (device, info, rate, ch) = output::open_device(self.want_device.as_deref())?;
            let (prod, cons) = rtrb::RingBuffer::<f32>::new((rate as f32 * RING_SECONDS) as usize * ch);
            self.attach(prod, rate, ch);
            let renderer = Renderer::new(cons, self.shared.clone(), rate, ch);
            self.output = Some(output::start_stream(device, info, rate, ch, renderer, self.shared.clone())?);
            return Ok(());
        };
        let (prod, cons) = rtrb::RingBuffer::<f32>::new((rate as f32 * RING_SECONDS) as usize * channels);
        self.attach(prod, rate, channels);
        self.capture_renderer = Some(Renderer::new(cons, self.shared.clone(), rate, channels));
        Ok(())
    }

    fn attach(&mut self, prod: rtrb::Producer<f32>, rate: u32, channels: usize) {
        let (mp, mc) = rtrb::RingBuffer::<Marker>::new(256);
        self.markers = Some(mc);
        self.queue.clear();
        self.current = None;
        self.rate = rate;
        self.channels = channels;
        self.shared.device_error.store(false, Ordering::Release);
        let written = self.shared.played.load(Ordering::Acquire);
        self.shared.skip_until.store(written, Ordering::Release);
        let _ = self.dec.send(DecCmd::Attach { prod, markers: mp, rate, channels, written });
    }
}

fn control_thread(sink: Sink, feed: Arc<dyn Feed>, events: Box<dyn Fn(Event) + Send>, rx: Receiver<Cmd>) {
    com_mta();
    let shared = Arc::new(Shared::default());
    shared.set_gain(1.0);
    shared.paused.store(true, Ordering::Relaxed);
    let (dtx, drx) = channel();
    {
        let (shared, feed) = (shared.clone(), feed.clone());
        std::thread::Builder::new()
            .name("xcmp-decoder".into())
            .spawn(move || decoder_thread(drx, shared, feed))
            .expect("spawn decoder thread");
    }
    let mut capture_realtime = false;
    let (want_device, capture) = match sink {
        Sink::Device(id) => (id, None),
        Sink::Capture { rate, channels, out, realtime } => {
            capture_realtime = realtime;
            (None, Some((rate, channels, out)))
        }
    };
    let mut c = Ctl {
        shared: shared.clone(),
        dec: dtx,
        markers: None,
        queue: VecDeque::new(),
        current: None,
        output: None,
        capture,
        capture_renderer: None,
        rate: 48_000,
        channels: 2,
        want_device,
        state: State::Stopped,
        lost: None,
        lost_position: 0,
        restored_sent: false,
        gain: 1.0,
        last_item: None,
        load_at: 0,
        pending: false,
        loads: 0,
        waiting_at: None,
        counted_seq: 0,
        played_in_seq: 0,
        last_played: 0,
    };
    let mut last_status = Instant::now();
    let mut last_device_check = Instant::now();
    let mut capture_buf: Vec<f32> = Vec::new();
    let capture_t0 = Instant::now();
    let mut capture_rendered: u64 = 0;

    loop {
        let rests = c.state != State::Playing && (!c.pending || c.waiting_at.is_some());
        let tick = if rests { REST } else { Duration::from_millis(if c.capture.is_some() { 0 } else { 25 }) };
        let got = rx.recv_timeout(tick);
        #[cfg(test)]
        shared.wakes.fetch_add(1, Ordering::Relaxed);
        let state_cmd = matches!(&got, Ok(Cmd::Play { .. } | Cmd::Toggle | Cmd::SetPaused(_) | Cmd::Seek(_) | Cmd::Stop | Cmd::Reload));
        match got {
            Ok(cmd) => match cmd {
                Cmd::Shutdown => {
                    let _ = c.dec.send(DecCmd::Shutdown);
                    return;
                }
                Cmd::Play { item, start_ms, paused } => {
                    let paused = paused.unwrap_or(c.state != State::Playing);
                    if c.output.is_none() && c.capture_renderer.is_none() && c.lost.is_none() {
                        if let Err(e) = c.open_sink() {
                            // the chosen device isn't there: S-10 instead of falling back to another one
                            log_err(&format!("open output: {e}"));
                            let id = c.want_device.clone().unwrap_or_default();
                            c.lost = Some(DeviceInfo { id, name: "Output device".into(), is_default: false });
                            c.restored_sent = false;
                            events(Event::OutputLost { device: "Output device".into() });
                        }
                    }
                    c.last_item = Some(item.clone());
                    c.counted_seq = 0;
                    c.played_in_seq = 0;
                    c.shared.paused.store(paused || c.lost.is_some(), Ordering::Relaxed);
                    c.state = if paused || c.lost.is_some() { State::Paused } else { State::Playing };
                    if c.lost.is_some() {
                        c.lost_position = start_ms;
                    }
                    c.load(item, start_ms);
                }
                Cmd::Toggle | Cmd::SetPaused(_) => {
                    let pause = match cmd {
                        Cmd::SetPaused(p) => p,
                        _ => c.state == State::Playing,
                    };
                    if !pause && c.lost.is_some() {
                        // Resume after S-10: reopen the chosen device, restart at the saved position
                        let lost = c.lost.take();
                        if c.open_sink().is_err() {
                            c.lost = lost;
                            continue; // still gone: stay paused (S-10 stays up)
                        }
                        if let Some(item) = c.last_item.clone() {
                            c.state = State::Playing;
                            c.load(item, c.lost_position);
                        }
                    }
                    if c.last_item.is_some() {
                        c.shared.paused.store(pause, Ordering::Relaxed);
                        c.state = if pause { State::Paused } else { State::Playing };
                    } else if !pause {
                        events(Event::NothingLoaded);
                    }
                }
                Cmd::Seek(ms) => {
                    if let Some((item, _)) = c.asked_for() {
                        let ms = if item.duration_ms > 0 { ms.min(item.duration_ms.saturating_sub(1)) } else { ms };
                        if c.lost.is_some() {
                            c.lost_position = ms;
                        } else {
                            c.load(item, ms);
                        }
                    }
                }
                Cmd::Reload => {
                    if let Some((item, pos)) = c.asked_for().filter(|_| c.pending || c.playing_item().is_some()) {
                        c.load(item, pos);
                    }
                }
                Cmd::Stop => {
                    let _ = c.dec.send(DecCmd::Stop);
                    c.shared.paused.store(true, Ordering::Relaxed);
                    c.state = State::Stopped;
                    c.current = None;
                    c.last_item = None;
                    c.waiting_at = None;
                    c.pending = false;
                    c.queue.clear();
                    c.loads += 1;
                }
                Cmd::SetGain(g) => {
                    c.gain = g;
                    c.shared.set_gain(g);
                }
                Cmd::SetOutput(id) => {
                    c.want_device = id;
                    let asked = c.asked_for();
                    // choosing an output after S-10 does not start playback by itself
                    let keep_paused = c.state != State::Playing || c.lost.is_some();
                    let lost = c.lost.take();
                    match c.open_sink() {
                        Ok(()) => {
                            c.shared.paused.store(keep_paused, Ordering::Relaxed);
                            if keep_paused && c.state == State::Playing {
                                c.state = State::Paused;
                            }
                            if let Some((item, resume_at)) = asked {
                                c.load(item, resume_at);
                            }
                        }
                        Err(e) => {
                            log_err(&format!("set output: {e}"));
                            c.lost = lost.or_else(|| Some(DeviceInfo { id: c.want_device.clone().unwrap_or_default(), name: "Output device".into(), is_default: false }));
                            c.restored_sent = false;
                            events(Event::OutputLost { device: c.lost.as_ref().map_or_else(String::new, |d| d.name.clone()) });
                        }
                    }
                    events(Event::Status(c.status()));
                }
                Cmd::Status(tx) => {
                    let _ = tx.send(c.status());
                }
                Cmd::SimulateDeviceLoss => {
                    c.shared.device_error.store(true, Ordering::Release);
                }
            },
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => {
                let _ = c.dec.send(DecCmd::Shutdown);
                return;
            }
        }

        // capture sink: render as fast as the decoder fills the ring
        if let (Some((_, ch, out)), Some(r)) = (c.capture.as_ref(), c.capture_renderer.as_mut()) {
            let ch = *ch;
            let avail = r.cons.slots() / ch;
            let ended = c.queue.back().is_some_and(|m| m.item.is_none()) || c.current.as_ref().is_some_and(|m| m.item.is_none());
            // real-time pacing: never get ahead of a device clock
            let budget = if capture_realtime {
                let due = (capture_t0.elapsed().as_secs_f64() * c.rate as f64) as u64;
                due.saturating_sub(capture_rendered) as usize
            } else {
                usize::MAX
            };
            if avail > 0 && budget > 0 && !shared.paused.load(Ordering::Relaxed) {
                let frames = avail.min(4096).min(budget);
                capture_rendered += frames as u64;
                capture_buf.resize(frames * ch, 0.0);
                let n = r.render(&mut capture_buf);
                out.lock().unwrap().extend_from_slice(&capture_buf[..n * ch]);
            } else if shared.paused.load(Ordering::Relaxed) && shared.played.load(Ordering::Acquire) < shared.skip_until.load(Ordering::Acquire) {
                // a paused device still calls back: a seek is taken over in silence
                capture_buf.resize(64 * ch, 0.0);
                r.render(&mut capture_buf);
                std::thread::sleep(Duration::from_micros(200));
            } else if !ended {
                if capture_realtime {
                    capture_rendered = capture_rendered.max(((capture_t0.elapsed().as_secs_f64() * c.rate as f64) as u64).saturating_sub(4096));
                }
                std::thread::sleep(Duration::from_micros(200));
            }
        }

        // markers → current track, gapless boundaries
        if let Some(mc) = c.markers.as_mut() {
            while let Ok(m) = mc.pop() {
                // a seek or a new track replaced what was loaded: its start, next track or end no longer counts
                if m.load == c.loads {
                    c.queue.push_back(m);
                }
            }
        }
        let played = c.shared.played.load(Ordering::Acquire);
        // the newest marker at or before the played frame is what's playing; markers passed over by a flush
        // produce no events
        // a track asked for while paused did not open: it waits at its place, and is tried again once playing
        if c.shared.load_failed.swap(0, Ordering::AcqRel) == c.loads && c.loads > 0 && c.lost.is_none() {
            c.waiting_at = Some(c.load_at);
            events(Event::Status(c.status()));
        }
        if c.waiting_at.is_some() && c.state == State::Playing {
            if let Some(item) = c.last_item.clone() {
                c.load(item, c.load_at);
            }
        }
        let mut newest: Option<Marker> = None;
        while c.queue.front().is_some_and(|m| m.frame <= played) {
            newest = c.queue.pop_front();
        }
        if let Some(m) = newest {
            let new_track = c.current.as_ref().is_none_or(|cur| cur.seq() != m.seq());
            c.current = Some(m.clone());
            c.pending = false;
            match &m.item {
                None => {
                    if c.state != State::Stopped {
                        c.state = State::Stopped;
                        c.shared.paused.store(true, Ordering::Relaxed);
                        c.last_item = None;
                        events(Event::Ended { after: m.after });
                    }
                }
                Some(item) => {
                    c.last_item = Some((**item).clone());
                    if new_track {
                        c.counted_seq = 0;
                        c.played_in_seq = 0;
                        events(Event::TrackStarted { seq: item.seq, track_id: item.track_id });
                    }
                }
            }
            events(Event::Status(c.status()));
        }

        // play count: frames actually played in this play instance (seeking forward doesn't count)
        let delta = played.saturating_sub(c.last_played);
        c.last_played = played;
        if let Some(item) = c.playing_item().cloned() {
            if c.counted_seq != item.seq {
                c.played_in_seq += delta;
                let need_ms = if item.duration_ms == 0 { COUNT_CAP_MS } else { (item.duration_ms / 2).clamp(1, COUNT_CAP_MS) };
                if c.played_in_seq * 1000 / c.rate.max(1) as u64 >= need_ms {
                    c.counted_seq = item.seq;
                    events(Event::PlayCounted { track_id: item.track_id });
                }
            }
        }

        // S-10: device lost → pause, keep the position, never switch devices
        if c.shared.device_error.swap(false, Ordering::AcqRel) && c.output.is_some() {
            c.lost_position = c.asked_for().map_or(0, |a| a.1);
            let dev = c.output.take().map(|o| o.device);
            let _ = c.dec.send(DecCmd::Stop);
            c.shared.paused.store(true, Ordering::Relaxed);
            if c.state == State::Playing {
                c.state = State::Paused;
            }
            let name = dev.as_ref().map_or("Output device".to_string(), |d| d.name.clone());
            c.lost = dev.or_else(|| Some(DeviceInfo { id: String::new(), name: name.clone(), is_default: false }));
            c.restored_sent = false;
            events(Event::OutputLost { device: name });
            events(Event::Status(c.status()));
        }
        if c.capture.is_none() && last_device_check.elapsed() >= device_check_every(c.state, c.lost.is_some()) {
            last_device_check = Instant::now();
            let devices = output::list_devices();
            if let Some(o) = c.output.as_ref() {
                // device gone without an error callback, or (System default mode) Windows changed the default
                let gone = !devices.iter().any(|d| d.id == o.device.id);
                let default_moved = c.want_device.is_none() && devices.iter().any(|d| d.is_default && d.id != o.device.id);
                if gone || default_moved {
                    c.shared.device_error.store(true, Ordering::Release);
                }
            } else if let Some(lost) = c.lost.as_ref() {
                if !c.restored_sent && devices.iter().any(|d| d.id == lost.id) {
                    c.restored_sent = true;
                    events(Event::OutputRestored { device: lost.name.clone() });
                }
            }
        }

        // report play / pause / seek / stop right away; while playing, also at 10 Hz
        if state_cmd || (c.state == State::Playing && last_status.elapsed() >= Duration::from_millis(100)) {
            last_status = Instant::now();
            events(Event::Status(c.status()));
        }
    }
}

fn log_err(msg: &str) {
    log::error!("audio: {msg}");
}

#[cfg(test)]
mod tests {
    use super::super::testkit::{dir, until, wav};
    use super::*;
    use std::sync::Mutex;

    struct ListFeed(Vec<PlayItem>);
    impl Feed for ListFeed {
        fn next_after(&self, seq: u64) -> Option<PlayItem> {
            self.0.iter().find(|i| i.seq == seq + 1).cloned()
        }
        fn unplayable(&self, _: &PlayItem, _: &str) {}
    }

    type Out = Arc<Mutex<Vec<f32>>>;
    /// (event, frames captured when it came)
    type Log = Arc<Mutex<Vec<(Event, usize)>>>;

    fn start(list: Vec<PlayItem>, realtime: bool) -> (Engine, Out, Log) {
        let (out, log): (Out, Log) = Default::default();
        let (o, l) = (out.clone(), log.clone());
        let sink = Sink::Capture { rate: 8000, channels: 2, out: out.clone(), realtime };
        let e = Engine::start(sink, Arc::new(ListFeed(list)), Box::new(move |ev| {
            let frames = o.lock().unwrap().len() / 2;
            l.lock().unwrap().push((ev, frames));
        }));
        (e, out, log)
    }
    fn item(seq: u64, path: PathBuf, duration_ms: u64) -> PlayItem {
        PlayItem { seq, track_id: seq as i64, path, gain: 1.0, duration_ms }
    }
    fn has(log: &Log, f: impl Fn(&Event) -> bool) -> bool {
        log.lock().unwrap().iter().any(|(e, _)| f(e))
    }

    /// M12: a paused engine sleeps, and still answers at once.
    #[test]
    fn a_paused_engine_rests() {
        let d = dir("rest");
        wav(&d.join("a.wav"), 8000, 2, 60_000, 1000);
        let it = item(1, d.join("a.wav"), 60_000);
        let (e, out, _) = start(vec![it.clone()], true);
        e.play(it, 0, false);
        assert!(until(3000, || !out.lock().unwrap().is_empty()));
        e.set_paused(true);
        std::thread::sleep(Duration::from_millis(1000));
        let before = e.status().unwrap().wakes;
        std::thread::sleep(Duration::from_millis(1000));
        let woke = e.status().unwrap().wakes - before;
        assert!(woke <= 12, "woke {woke} times in a second");
        // a seek, then Play, straight out of the rest
        let t = Instant::now();
        e.seek(30_000);
        assert!(until(2000, || e.status().is_some_and(|s| s.position_ms == 30_000 && s.state == State::Paused)));
        e.set_paused(false);
        assert!(until(2000, || e.status().is_some_and(|s| s.position_ms > 30_000)));
        assert!(t.elapsed() < Duration::from_millis(400), "{:?}", t.elapsed());
        drop(e);
        let _ = std::fs::remove_dir_all(&d);
    }

    /// M12: the devices are looked at every 2 s while music plays (S-10) or a lost one is waited for, else less often.
    #[test]
    fn devices_are_checked_less_often_at_rest() {
        assert_eq!(device_check_every(State::Playing, false), Duration::from_secs(2));
        assert_eq!(device_check_every(State::Paused, true), Duration::from_secs(2));
        assert_eq!(device_check_every(State::Paused, false), Duration::from_secs(10));
        assert_eq!(device_check_every(State::Stopped, false), Duration::from_secs(10));
    }

    /// T5a: the callback takes a seek over while paused, and plays nothing past it.
    #[test]
    fn a_paused_render_reaches_the_seek_point() {
        let shared = Arc::new(Shared::default());
        shared.set_gain(1.0);
        shared.paused.store(true, Ordering::Relaxed);
        let (mut prod, cons) = rtrb::RingBuffer::<f32>::new(1000);
        for _ in 0..1000 {
            prod.push(1.0).unwrap();
        }
        let mut r = Renderer::new(cons, shared.clone(), 8000, 2);
        shared.skip_until.store(200, Ordering::Release);
        let mut buf = [9.0f32; 128];
        r.render(&mut buf);
        assert_eq!(shared.played.load(Ordering::Acquire), 200);
        assert_eq!(r.cons.slots(), 600, "nothing past the seek point is used up");
        r.render(&mut buf);
        assert_eq!((shared.played.load(Ordering::Acquire), r.cons.slots()), (200, 600));
        assert!(buf.iter().all(|s| *s == 0.0));
    }

    /// T5a: pause, seek: the status is at the new place, still paused, also close to the end of the file.
    #[test]
    fn a_paused_seek_keeps_its_place() {
        let d = dir("pseek");
        wav(&d.join("a.wav"), 8000, 2, 6000, 1000);
        wav(&d.join("b.wav"), 8000, 2, 6000, 1000);
        let list = vec![item(1, d.join("a.wav"), 6000), item(2, d.join("b.wav"), 6000)];
        let (e, out, _) = start(list.clone(), true);
        e.play(list[0].clone(), 0, false);
        assert!(until(3000, || !out.lock().unwrap().is_empty()));
        e.set_paused(true);
        for ms in [5000, 5950, 1000, 5990, 3000] {
            e.seek(ms);
            assert!(until(2000, || e.status().is_some_and(|s| s.position_ms == ms && s.state == State::Paused && s.seq == 1)), "seek to {ms}: {:?}", e.status());
        }
        drop(e);
        let _ = std::fs::remove_dir_all(&d);
    }

    /// H9: a file that can't be opened makes way for the next one; with none left, playback stops.
    #[test]
    fn a_file_that_cannot_be_opened_is_passed_over() {
        let d = dir("bad");
        wav(&d.join("ok.wav"), 8000, 2, 400, 1000);
        let list = vec![item(1, d.join("gone.wav"), 400), item(2, d.join("gone2.wav"), 400), item(3, d.join("ok.wav"), 400), item(4, d.join("gone.wav"), 400)];
        let (e, _, log) = start(list.clone(), true);
        e.play(list[0].clone(), 0, false);
        assert!(until(2000, || has(&log, |e| matches!(e, Event::TrackStarted { seq: 3, .. }))), "moved on to the playable one");
        assert!(until(3000, || has(&log, |e| matches!(e, Event::Ended { .. }))));
        // after the end: a bad file alone ends again
        log.lock().unwrap().clear();
        e.play(list[3].clone(), 0, false);
        assert!(until(2000, || has(&log, |e| matches!(e, Event::Ended { .. }))), "stops when nothing is left");
        assert_eq!(e.status().unwrap().state, State::Stopped);
        drop(e);
        let _ = std::fs::remove_dir_all(&d);
    }

    /// H9: a track loaded paused keeps its place when its file is not there (a drive not plugged in yet).
    #[test]
    fn a_paused_track_waits_for_its_file() {
        let d = dir("wait");
        wav(&d.join("next.wav"), 8000, 2, 3000, 1000);
        let list = vec![item(1, d.join("late.wav"), 3000), item(2, d.join("next.wav"), 3000)];
        let (e, _, log) = start(list.clone(), true);
        e.play(list[0].clone(), 1500, true);
        assert!(until(5000, || e.status().is_some_and(|s| s.seq == 1 && s.position_ms == 1500 && s.state == State::Paused)), "{:?}", e.status());
        assert!(!has(&log, |e| matches!(e, Event::TrackStarted { .. } | Event::Ended { .. })));
        wav(&d.join("late.wav"), 8000, 2, 3000, 1000);
        e.toggle();
        assert!(until(5000, || e.status().is_some_and(|s| s.seq == 1 && s.position_ms > 1500 && s.position_ms < 2900 && s.state == State::Playing)), "{:?}", e.status());
        drop(e);
        let _ = std::fs::remove_dir_all(&d);
    }

    /// A track of unknown length counts as played at half of the length the decoder finds, not after 1 ms.
    #[test]
    fn unknown_length_does_not_count_at_once() {
        let d = dir("len");
        wav(&d.join("a.wav"), 8000, 2, 6000, 1000);
        let it = item(1, d.join("a.wav"), 0);
        let (e, _, log) = start(vec![it.clone()], false);
        e.play(it, 0, false);
        assert!(until(4000, || has(&log, |e| matches!(e, Event::Ended { .. }))));
        let at: Vec<usize> = log.lock().unwrap().iter().filter(|(e, _)| matches!(e, Event::PlayCounted { .. })).map(|x| x.1).collect();
        assert_eq!(at.len(), 1);
        assert!((24_000..29_000).contains(&at[0]), "counted after {} frames of 48000", at[0]);
        drop(e);
        let _ = std::fs::remove_dir_all(&d);
    }

    /// Something started or moved in the moment the track before it ends goes on playing.
    #[test]
    fn an_end_that_comes_late_does_not_stop_the_new_track() {
        let d = dir("late-end");
        wav(&d.join("ok.wav"), 8000, 2, 60_000, 1000);
        let list = vec![item(1, d.join("gone.wav"), 400), item(9, d.join("ok.wav"), 60_000)];
        let (e, _, _) = start(list.clone(), true);
        for _ in 0..60 {
            e.play(list[0].clone(), 0, false); // ends at once
            e.play(list[1].clone(), 0, false);
            assert!(until(5000, || e.status().is_some_and(|s| s.seq == 9 && s.position_ms > 0)), "{:?}", e.status());
            assert_eq!(e.status().unwrap().state, State::Playing);
        }
        drop(e);
        let _ = std::fs::remove_dir_all(&d);
    }
}
