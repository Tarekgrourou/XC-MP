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

/// What Windows says an output is (1.5 N22).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum DeviceKind {
    Speakers,
    /// also a headset
    Headphones,
    /// HDMI and DisplayPort
    Hdmi,
    /// S/PDIF
    Digital,
    #[default]
    Other,
}

#[derive(Debug, Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub id: String,
    /// as Windows writes it: "Speakers (PRO X 2 LIGHTSPEED)"
    pub name: String,
    pub is_default: bool,
    /// "PRO X 2 LIGHTSPEED"
    #[serde(skip_serializing_if = "Option::is_none")]
    pub adapter: Option<String>,
    /// the name without the adapter: "Speakers"
    pub label: String,
    pub kind: DeviceKind,
    /// the chosen device, not connected now
    pub missing: bool,
}

impl DeviceInfo {
    /// A device nothing more is known about than its id.
    pub fn unknown(id: String) -> DeviceInfo {
        DeviceInfo { id, name: "Output device".into(), label: "Output device".into(), ..Default::default() }
    }

    fn of(d: &cpal::Device, id: String, is_default: bool) -> DeviceInfo {
        let about = d.description().ok();
        let name = about.as_ref().map_or_else(|| id.clone(), |x| x.name().to_string());
        let adapter = about.as_ref().and_then(|x| x.driver()).filter(|a| !a.is_empty()).map(str::to_string);
        let kind = form_factor(&id).map(kind_of_form).unwrap_or_else(|| about.as_ref().map_or(DeviceKind::Other, |x| kind_of_cpal(x.device_type(), x.interface_type())));
        DeviceInfo { label: label_of(&name, adapter.as_deref()), id, name, is_default, adapter, kind, missing: false }
    }
}

/// Cuts exactly " (adapter)" off the end, in every Windows language.
fn label_of(name: &str, adapter: Option<&str>) -> String {
    adapter.and_then(|a| name.strip_suffix(&format!(" ({a})"))).filter(|l| !l.is_empty()).unwrap_or(name).to_string()
}

/// Windows' EndpointFormFactor.
fn kind_of_form(form: u32) -> DeviceKind {
    match form {
        1 => DeviceKind::Speakers,
        3 | 5 => DeviceKind::Headphones,
        8 => DeviceKind::Digital,
        9 => DeviceKind::Hdmi,
        _ => DeviceKind::Other,
    }
}

/// Only when Windows' own value can't be read: cpal writes "built in" over HDMI and S/PDIF of an HD Audio card, and
/// calls some USB speakers S/PDIF, so the device type goes first.
fn kind_of_cpal(device: cpal::DeviceType, interface: cpal::InterfaceType) -> DeviceKind {
    match (device, interface) {
        (cpal::DeviceType::Speaker, _) => DeviceKind::Speakers,
        (cpal::DeviceType::Headphones | cpal::DeviceType::Headset, _) => DeviceKind::Headphones,
        (_, cpal::InterfaceType::Hdmi | cpal::InterfaceType::DisplayPort) => DeviceKind::Hdmi,
        (_, cpal::InterfaceType::Spdif) => DeviceKind::Digital,
        _ => DeviceKind::Other,
    }
}

/// Where Windows keeps what it knows about an output, connected or not. Read only.
/// `id`: "wasapi:{0.0.0.00000000}.{guid}".
fn endpoint_key(id: &str) -> Option<String> {
    let guid = &id[id.rfind('{')?..];
    let plain = guid.len() == 38 && guid.ends_with('}') && guid[1..37].bytes().all(|b| b.is_ascii_hexdigit() || b == b'-');
    plain.then(|| format!("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\MMDevices\\Audio\\Render\\{guid}\\Properties"))
}

/// PKEY_AudioEndpoint_FormFactor
fn form_factor(id: &str) -> Option<u32> {
    use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_DWORD};
    let (key, value) = (wide(&endpoint_key(id)?), wide("{1da5d803-d492-4edd-8c23-e0c0ffee7f0e},0"));
    let (mut v, mut n) = (0u32, std::mem::size_of::<u32>() as u32);
    let r = unsafe { RegGetValueW(HKEY_LOCAL_MACHINE, key.as_ptr(), value.as_ptr(), RRF_RT_REG_DWORD, std::ptr::null_mut(), &mut v as *mut u32 as *mut _, &mut n) };
    (r == 0).then_some(v)
}

fn endpoint_text(id: &str, property: &str) -> Option<String> {
    use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ};
    let (key, value) = (wide(&endpoint_key(id)?), wide(property));
    let mut buf = [0u16; 512];
    let mut n = std::mem::size_of_val(&buf) as u32;
    let r = unsafe { RegGetValueW(HKEY_LOCAL_MACHINE, key.as_ptr(), value.as_ptr(), RRF_RT_REG_SZ, std::ptr::null_mut(), buf.as_mut_ptr() as *mut _, &mut n) };
    let text = String::from_utf16_lossy(&buf[..(n as usize / 2).min(buf.len())]);
    let text = text.trim_end_matches('\0');
    (r == 0 && !text.is_empty()).then(|| text.to_string())
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

pub fn list_devices() -> Vec<DeviceInfo> {
    let host = cpal::default_host();
    let default_id = host.default_output_device().and_then(|d| d.id().ok()).map(|i| i.to_string());
    let Ok(devs) = host.output_devices() else { return vec![] };
    devs.filter_map(|d| {
        let id = d.id().ok()?.to_string();
        let is_default = Some(&id) == default_id.as_ref();
        Some(DeviceInfo::of(&d, id, is_default))
    })
    .collect()
}

/// The list for the output picker: the chosen device comes first when it is not connected, by the name Windows
/// remembers for it.
pub fn list_with_chosen(chosen: Option<&str>) -> Vec<DeviceInfo> {
    let mut list = list_devices();
    if let Some(id) = chosen.filter(|id| !list.iter().any(|d| d.id == *id)) {
        list.insert(0, missing_device(id));
    }
    list
}

fn missing_device(id: &str) -> DeviceInfo {
    let label = endpoint_text(id, "{a45c254e-df1c-4efd-8020-67d146a850e0},2");
    let adapter = endpoint_text(id, "{b3f8fa53-0004-438e-9003-51a46e139bfc},6");
    let Some(label) = label else { return DeviceInfo { missing: true, ..DeviceInfo::unknown(id.into()) } };
    let name = adapter.as_ref().map_or_else(|| label.clone(), |a| format!("{label} ({a})"));
    DeviceInfo { id: id.into(), name, is_default: false, adapter, label, kind: form_factor(id).map(kind_of_form).unwrap_or_default(), missing: true }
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
    let cfg = device.default_output_config().map_err(|e| e.to_string())?;
    let rate = cfg.sample_rate();
    let channels = cfg.channels() as usize;
    let is_default = default_device_id().as_deref() == Some(id.as_str());
    let info = DeviceInfo::of(&device, id, is_default);
    Ok((device, info, rate, channels))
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

#[cfg(test)]
mod device_tests {
    use super::*;

    #[test]
    fn the_label_is_the_name_without_its_adapter() {
        assert_eq!(label_of("Speakers (PRO X 2 LIGHTSPEED)", Some("PRO X 2 LIGHTSPEED")), "Speakers");
        assert_eq!(label_of("Digital Output (3- High Definition Audio Device)", Some("3- High Definition Audio Device")), "Digital Output");
        assert_eq!(label_of("مكبرات الصوت (USB (2))", Some("USB (2)")), "مكبرات الصوت");
        // anything else stays whole
        assert_eq!(label_of("Speakers (Front)", Some("USB")), "Speakers (Front)");
        assert_eq!(label_of("Speakers (Front)", None), "Speakers (Front)");
        assert_eq!(label_of(" (USB)", Some("USB")), " (USB)");
    }

    #[test]
    fn kinds() {
        use cpal::{DeviceType as D, InterfaceType as I};
        assert_eq!([0, 1, 2, 3, 5, 8, 9, 77].map(kind_of_form), [DeviceKind::Other, DeviceKind::Speakers, DeviceKind::Other, DeviceKind::Headphones, DeviceKind::Headphones, DeviceKind::Digital, DeviceKind::Hdmi, DeviceKind::Other]);
        // as cpal gives them on a real PC: a USB headset "on S/PDIF", a monitor "built in"
        assert_eq!(kind_of_cpal(D::Speaker, I::Spdif), DeviceKind::Speakers);
        assert_eq!(kind_of_cpal(D::Unknown, I::BuiltIn), DeviceKind::Other);
        assert_eq!(kind_of_cpal(D::Headset, I::Bluetooth), DeviceKind::Headphones);
        assert_eq!(kind_of_cpal(D::Unknown, I::DisplayPort), DeviceKind::Hdmi);
        assert_eq!(kind_of_cpal(D::Unknown, I::Spdif), DeviceKind::Digital);
    }

    #[test]
    fn only_a_device_id_leads_to_a_registry_key() {
        assert!(endpoint_key("wasapi:{0.0.0.00000000}.{ecec0ca4-1c2b-4a1b-9c3d-0123456789ab}").unwrap().ends_with("\\{ecec0ca4-1c2b-4a1b-9c3d-0123456789ab}\\Properties"));
        for bad in ["", "wasapi:x", "{..\\..\\x}", "wasapi:{0.0.0.00000000}"] {
            assert_eq!(endpoint_key(bad), None, "{bad}");
        }
    }

    #[test]
    fn a_device_windows_does_not_know_still_has_a_row() {
        let d = missing_device("wasapi:{0.0.0.00000000}.{00000000-0000-0000-0000-000000000000}");
        assert!(d.missing && d.name == "Output device" && d.kind == DeviceKind::Other);
    }
}
