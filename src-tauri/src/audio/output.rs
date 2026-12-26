//! Output side: the real-time renderer (ring buffer → device), cpal device handling and a capture sink
//! for offline tests. The renderer never allocates, locks or does I/O.

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::Arc;

/// State shared by the control thread, the decoder thread and the audio callback.
#[derive(Default)]
pub struct Shared {
    /// Frames played (handed to the device) since the stream was opened.
    pub played: AtomicU64,
    /// The callback drops everything buffered before this frame (seek / reload / stop).
    pub skip_until: AtomicU64,
    /// Linear gain target (f32 bits): volume curve applied, 0 when muted.
    pub gain: AtomicU32,
    pub paused: AtomicBool,
    /// The decoder is still producing (an empty buffer then counts as an underrun).
    pub producing: AtomicBool,
    pub underruns: AtomicU64,
    /// A track asked for while paused could not be opened: it keeps its place, and is tried again on Play.
    /// Holds the number of that load (0 = none).
    pub load_failed: AtomicU64,
    /// Set by the cpal error callback (device lost / failed).
    pub device_error: AtomicBool,
    /// how often the engine's threads woke up
    #[cfg(test)]
    pub wakes: AtomicU64,
}

impl Shared {
    pub fn set_gain(&self, g: f32) {
        self.gain.store(g.to_bits(), Ordering::Relaxed);
    }
}

/// Reads the ring buffer into the device buffer: skip after a flush, 5 ms gain ramps for
/// pause / resume / volume / after a flush, silence (without consuming) while paused.
pub struct Renderer {
    pub cons: rtrb::Consumer<f32>,
    pub shared: Arc<Shared>,
    pub channels: usize,
    env: f32,
    step: f32,
    played: u64,
}

impl Renderer {
    pub fn new(cons: rtrb::Consumer<f32>, shared: Arc<Shared>, rate: u32, channels: usize) -> Renderer {
        let played = shared.played.load(Ordering::Relaxed);
        Renderer { cons, shared, channels, env: 0.0, step: 1.0 / (0.005 * rate as f32), played }
    }

    /// Fills `out` (interleaved). Returns the number of frames taken from the ring buffer.
    pub fn render(&mut self, out: &mut [f32]) -> usize {
        let ch = self.channels;
        let sh = &*self.shared;
        // flush: drop stale samples, then fade the new ones in
        let skip_until = sh.skip_until.load(Ordering::Acquire);
        if self.played < skip_until {
            let want = ((skip_until - self.played) as usize) * ch;
            let n = want.min(self.cons.slots()) / ch * ch;
            if let Ok(chunk) = self.cons.read_chunk(n) {
                chunk.commit_all();
            }
            self.played += (n / ch) as u64;
            self.env = 0.0;
            // also while paused: the engine takes the seek over when the played frame reaches its marker
            sh.played.store(self.played, Ordering::Release);
            if self.played < skip_until {
                out.fill(0.0);
                return 0;
            }
        }
        let paused = sh.paused.load(Ordering::Relaxed);
        let target = if paused { 0.0 } else { f32::from_bits(sh.gain.load(Ordering::Relaxed)) };
        if paused && self.env == 0.0 {
            out.fill(0.0);
            return 0;
        }
        let frames = out.len() / ch;
        let avail = self.cons.slots() / ch;
        let n = frames.min(avail);
        if n < frames && !paused && sh.producing.load(Ordering::Relaxed) {
            sh.underruns.fetch_add(1, Ordering::Relaxed);
        }
        let (dst, rest) = out.split_at_mut(n * ch);
        let (filled, _) = self.cons.pop_partial_slice(dst);
        debug_assert_eq!(filled.len(), n * ch);
        for frame in dst.chunks_exact_mut(ch) {
            if self.env < target {
                self.env = (self.env + self.step).min(target);
            } else if self.env > target {
                self.env = (self.env - self.step).max(target);
            }
            for s in frame {
                *s *= self.env;
            }
        }
        rest.fill(0.0);
        self.played += n as u64;
        sh.played.store(self.played, Ordering::Release);
        n
    }
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

pub fn list_devices() -> Vec<DeviceInfo> {
    let host = cpal::default_host();
    let default_id = host.default_output_device().and_then(|d| d.id().ok()).map(|i| i.to_string());
    let Ok(devs) = host.output_devices() else { return vec![] };
    devs.filter_map(|d| {
        let id = d.id().ok()?.to_string();
        let name = d.description().ok().map(|x| x.name().to_string()).unwrap_or_else(|| id.clone());
        Some(DeviceInfo { is_default: Some(&id) == default_id.as_ref(), id, name })
    })
    .collect()
}

pub fn default_device_id() -> Option<String> {
    cpal::default_host().default_output_device().and_then(|d| d.id().ok()).map(|i| i.to_string())
}

/// An open device stream. Must stay on the thread that created it (cpal streams aren't Send on Windows).
pub struct Output {
    _stream: cpal::Stream,
    pub rate: u32,
    pub channels: usize,
    pub device: DeviceInfo,
}

/// Opens `device_id` (None = system default) in WASAPI shared mode with f32 samples at the device's own
/// mix rate. Returns the format so the decoder can convert to it.
pub fn open_device(device_id: Option<&str>) -> Result<(cpal::Device, DeviceInfo, u32, usize), String> {
    let host = cpal::default_host();
    let device = match device_id {
        Some(id) => {
            let did: cpal::DeviceId = id.parse().map_err(|_| "bad device id".to_string())?;
            host.device_by_id(&did).ok_or("device not available")?
        }
        None => host.default_output_device().ok_or("no output device")?,
    };
    let id = device.id().map_err(|e| e.to_string())?.to_string();
    let name = device.description().ok().map(|x| x.name().to_string()).unwrap_or_else(|| id.clone());
    let cfg = device.default_output_config().map_err(|e| e.to_string())?;
    let rate = cfg.sample_rate();
    let channels = cfg.channels() as usize;
    let is_default = default_device_id().as_deref() == Some(id.as_str());
    Ok((device, DeviceInfo { id, name, is_default }, rate, channels))
}

pub fn start_stream(device: cpal::Device, info: DeviceInfo, rate: u32, channels: usize, mut renderer: Renderer, shared: Arc<Shared>) -> Result<Output, String> {
    let config = cpal::StreamConfig { channels: channels as u16, sample_rate: rate, buffer_size: cpal::BufferSize::Default };
    let err_shared = shared.clone();
    let stream = device
        .build_output_stream::<f32, _, _>(
            config,
            move |data: &mut [f32], _| {
                renderer.render(data);
            },
            move |_e| {
                // DeviceNotAvailable, DeviceChanged, … : the control thread pauses and shows S-10
                err_shared.device_error.store(true, Ordering::Release);
            },
            None,
        )
        .map_err(|e| format!("stream: {e}"))?;
    stream.play().map_err(|e| format!("play: {e}"))?;
    Ok(Output { _stream: stream, rate, channels, device: info })
}
