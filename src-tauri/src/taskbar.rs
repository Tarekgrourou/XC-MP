// Taskbar (1.1 Stage G CR-15; 1.2 CR-21 · T2 Now playing card): the thumbnail toolbar Previous · Play/Pause · Next ·
// Love, the thumbnail picture, the overlay badge and the window title.
// Raw Win32 on windows-sys: ITaskbarList3 is called through its vtable (only the methods used are typed), the main
// window is subclassed for the button clicks (WM_COMMAND / THBN_CLICKED), for "TaskbarButtonCreated" (sent when the
// taskbar button exists, again after Explorer restarts: the buttons are added then) and for the thumbnail requests.
// The picture: the window says it has an iconic bitmap; when the taskbar wants the thumbnail (WM_DWMSENDICONICTHUMBNAIL,
// only while it is shown) Rust asks the UI for a picture at that size ("taskbar-thumb"), and the UI draws it on a
// canvas and sends it back (`taskbar_thumb`). While playing, the bitmap is invalidated once a second so the taskbar
// asks again; it only asks while the thumbnail is open, and the timer stops when it stops asking. The live preview
// (Peek) stays the real window. If the picture fails, the window stops claiming one: Windows' own preview returns.
// The 16 px icons are the sprite's, drawn by the UI and sent as RGBA (`taskbar_icons`). Everything runs on the main
// thread.
use std::cell::RefCell;
use std::ffi::c_void;
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use windows_sys::core::{GUID, HRESULT, PCWSTR};
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::Graphics::Dwm::{DwmInvalidateIconicBitmaps, DwmSetIconicThumbnail, DwmSetWindowAttribute, DWMWA_FORCE_ICONIC_REPRESENTATION, DWMWA_HAS_ICONIC_BITMAP};
use windows_sys::Win32::Graphics::Gdi::{CreateBitmap, CreateDIBSection, DeleteObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS};
use windows_sys::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
use windows_sys::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass, THUMBBUTTON, THBF_DISABLED, THBF_ENABLED, THBF_HIDDEN, THBN_CLICKED, THB_FLAGS, THB_ICON, THB_TOOLTIP};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateIconIndirect, DestroyIcon, KillTimer, RegisterWindowMessageW, SetTimer, HICON, ICONINFO, WM_COMMAND, WM_DWMSENDICONICTHUMBNAIL, WM_SETTINGCHANGE, WM_TIMER,
};

const CLSID_TASKBAR_LIST: GUID = GUID::from_u128(0x56fdf344_fd6d_11d0_958a_006097c9a090);
const IID_ITASKBAR_LIST3: GUID = GUID::from_u128(0xea1afb91_9e28_4b86_90e9_9e9f8a5eefaf);
const ID_PREV: u32 = 1;
const ID_TOGGLE: u32 = 2;
const ID_NEXT: u32 = 3;
const ID_LOVE: u32 = 4;
const BUTTONS: usize = 4;
/// redraw timer while the thumbnail is open
const TIMER: usize = 0x584e;
/// the taskbar stopped asking for this long: the thumbnail is closed, the timer stops
const QUIET: Duration = Duration::from_millis(2500);
/// a request the UI never answered: the picture is given up (Windows' preview returns)
const UNANSWERED: Duration = Duration::from_secs(3);

type Fn0 = unsafe extern "system" fn(*mut c_void) -> HRESULT;
type ThumbFn = unsafe extern "system" fn(*mut c_void, HWND, u32, *const THUMBBUTTON) -> HRESULT;
type OverlayFn = unsafe extern "system" fn(*mut c_void, HWND, HICON, PCWSTR) -> HRESULT;

/// ITaskbarList3 vtable, in declaration order (IUnknown, ITaskbarList, ITaskbarList2, ITaskbarList3).
#[repr(C)]
struct Vtbl {
    _query_interface: usize,
    _add_ref: usize,
    release: unsafe extern "system" fn(*mut c_void) -> u32,
    hr_init: Fn0,
    _add_tab: usize,
    _delete_tab: usize,
    _activate_tab: usize,
    _set_active_alt: usize,
    _mark_fullscreen_window: usize,
    _set_progress_value: usize,
    _set_progress_state: usize,
    _register_tab: usize,
    _unregister_tab: usize,
    _set_tab_order: usize,
    _set_tab_active: usize,
    thumb_bar_add_buttons: ThumbFn,
    thumb_bar_update_buttons: ThumbFn,
    _thumb_bar_set_image_list: usize,
    set_overlay_icon: OverlayFn,
}

struct List(*mut *const Vtbl);

impl List {
    fn create() -> Option<List> {
        let mut p: *mut c_void = std::ptr::null_mut();
        let hr = unsafe { CoCreateInstance(&CLSID_TASKBAR_LIST, std::ptr::null_mut(), CLSCTX_INPROC_SERVER, &IID_ITASKBAR_LIST3, &mut p) };
        if hr < 0 || p.is_null() {
            log::warn!("taskbar list: {hr:#x}");
            return None;
        }
        let l = List(p as *mut *const Vtbl);
        if unsafe { ((*l.vtbl()).hr_init)(l.0 as *mut c_void) } < 0 {
            return None;
        }
        Some(l)
    }
    fn vtbl(&self) -> *const Vtbl {
        unsafe { *self.0 }
    }
    fn add(&self, hwnd: HWND, b: &[THUMBBUTTON; BUTTONS]) -> HRESULT {
        unsafe { ((*self.vtbl()).thumb_bar_add_buttons)(self.0 as *mut c_void, hwnd, BUTTONS as u32, b.as_ptr()) }
    }
    fn update(&self, hwnd: HWND, b: &[THUMBBUTTON; BUTTONS]) -> HRESULT {
        unsafe { ((*self.vtbl()).thumb_bar_update_buttons)(self.0 as *mut c_void, hwnd, BUTTONS as u32, b.as_ptr()) }
    }
    fn overlay(&self, hwnd: HWND, icon: HICON, desc: &str) -> HRESULT {
        let d: Vec<u16> = desc.encode_utf16().chain([0]).collect();
        unsafe { ((*self.vtbl()).set_overlay_icon)(self.0 as *mut c_void, hwnd, icon, d.as_ptr()) }
    }
}

impl Drop for List {
    fn drop(&mut self) {
        unsafe { ((*self.vtbl()).release)(self.0 as *mut c_void) };
    }
}

#[derive(Default)]
struct Icons {
    prev: HICON,
    play: HICON,
    pause: HICON,
    next: HICON,
    love: HICON,
    loved: HICON,
    badge_paused: HICON,
    badge_warn: HICON,
}

impl Icons {
    fn all(&self) -> [HICON; 8] {
        [self.prev, self.play, self.pause, self.next, self.love, self.loved, self.badge_paused, self.badge_warn]
    }
}

impl Drop for Icons {
    fn drop(&mut self) {
        for h in self.all() {
            if !h.is_null() {
                unsafe { DestroyIcon(h) };
            }
        }
    }
}

/// The overlay badge on the taskbar button (CR-21): only when paused or when the track can't play.
#[derive(Clone, Copy, PartialEq, Eq, Default, Debug)]
pub enum Badge {
    #[default]
    None,
    Paused,
    Warn,
}

/// Previous, Play, Pause, Next, Love, Remove from loved, Paused (badge), Can't play (badge).
pub type Tips = [String; 8];

struct Bar {
    hwnd: HWND,
    list: Option<List>,
    added: bool,
    icons: Icons,
    show: bool,
    playing: bool,
    loaded: bool,
    /// Play has something to start (also after the queue ended, when nothing is loaded)
    can_play: bool,
    loved: bool,
    badge: Badge,
    /// the badge Windows shows now (set only on change)
    shown_badge: Option<Badge>,
    tips: Tips,
    /// the window claims an iconic thumbnail (off after a failure)
    iconic: bool,
    last_request: Option<Instant>,
    pending: bool,
    timer: bool,
}

thread_local! {
    static BAR: RefCell<Option<Bar>> = const { RefCell::new(None) };
}
static APP: OnceLock<AppHandle> = OnceLock::new();
static CREATED_MSG: OnceLock<u32> = OnceLock::new();

fn with_bar<R>(f: impl FnOnce(&mut Bar) -> R) -> Option<R> {
    // a message sent to the window while the bar is in use (re-entry): skip rather than panic in a callback
    BAR.with(|b| b.try_borrow_mut().ok().as_deref_mut().and_then(Option::as_mut).map(f))
}

/// Claim (or give back) the thumbnail. Both attributes: without FORCE, Windows keeps showing the live window while it
/// is not minimised and never asks for the picture.
fn set_iconic(hwnd: HWND, on: bool) -> bool {
    let v: i32 = on as i32;
    let p = &v as *const i32 as *const c_void;
    unsafe { DwmSetWindowAttribute(hwnd, DWMWA_FORCE_ICONIC_REPRESENTATION as u32, p, 4) >= 0 && DwmSetWindowAttribute(hwnd, DWMWA_HAS_ICONIC_BITMAP as u32, p, 4) >= 0 }
}

/// Main thread, before the main window first shows.
pub fn setup(app: &AppHandle, show: bool) {
    let Some(w) = app.get_webview_window("main") else { return };
    let Ok(hwnd) = w.hwnd() else { return };
    let hwnd = hwnd.0 as HWND;
    let _ = APP.set(app.clone());
    let name: Vec<u16> = "TaskbarButtonCreated\0".encode_utf16().collect();
    let _ = CREATED_MSG.set(unsafe { RegisterWindowMessageW(name.as_ptr()) });
    let iconic = set_iconic(hwnd, true);
    if !iconic {
        log::warn!("taskbar: no iconic thumbnail, Windows' preview stays");
    }
    BAR.with(|b| {
        *b.borrow_mut() = Some(Bar {
            hwnd,
            list: None,
            added: false,
            icons: Icons::default(),
            show,
            playing: false,
            loaded: false,
            can_play: false,
            loved: false,
            badge: Badge::None,
            shown_badge: None,
            tips: ["Previous", "Play", "Pause", "Next", "Love", "Remove from loved", "Paused", "Can't play"].map(String::from),
            iconic,
            last_request: None,
            pending: false,
            timer: false,
        })
    });
    if unsafe { SetWindowSubclass(hwnd, Some(subclass), 0x584d, 0) } == 0 {
        log::warn!("taskbar: subclass failed");
    }
}

/// The picture failed (no answer, or Windows refused it): Windows' own preview from now on.
fn give_up(bar: &mut Bar) {
    log::warn!("taskbar: thumbnail picture failed, using Windows' preview");
    bar.iconic = false;
    bar.pending = false;
    set_iconic(bar.hwnd, false);
    if bar.timer {
        unsafe { KillTimer(bar.hwnd, TIMER) };
        bar.timer = false;
    }
}

unsafe extern "system" fn subclass(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM, _id: usize, _data: usize) -> LRESULT {
    if Some(&msg) == CREATED_MSG.get() {
        // a new taskbar button (first show, or Explorer restarted): the buttons and badge go on again
        with_bar(|bar| {
            bar.list = List::create();
            bar.added = false;
            bar.shown_badge = None;
        });
        sync();
    } else if msg == WM_COMMAND && ((wp >> 16) & 0xffff) as u32 == THBN_CLICKED {
        let id = (wp & 0xffff) as u32;
        if let Some(app) = APP.get() {
            match id {
                ID_LOVE => {
                    let _ = app.emit_to("main", "taskbar-love", ());
                }
                _ => {
                    if let Some(st) = app.try_state::<crate::AppState>() {
                        match id {
                            ID_PREV => st.player.previous(),
                            ID_TOGGLE => st.player.toggle(),
                            ID_NEXT => st.player.next(),
                            _ => {}
                        }
                    }
                }
            }
        }
        return 0;
    } else if msg == WM_DWMSENDICONICTHUMBNAIL {
        // the taskbar wants the thumbnail: the UI draws it at most this size
        let (w, h) = (((lp >> 16) & 0xffff) as u32, (lp & 0xffff) as u32);
        let ask = with_bar(|bar| {
            if !bar.iconic {
                return false;
            }
            let now = Instant::now();
            if bar.pending && bar.last_request.is_some_and(|t| now - t > UNANSWERED) {
                give_up(bar);
                return false;
            }
            bar.pending = true;
            bar.last_request = Some(now);
            if bar.playing && !bar.timer {
                bar.timer = unsafe { SetTimer(hwnd, TIMER, 1000, None) } != 0;
            }
            true
        });
        if ask == Some(true) {
            // once per size (the request repeats every second while open)
            static LAST: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
            if LAST.swap((w << 16) | h, std::sync::atomic::Ordering::Relaxed) != (w << 16) | h {
                log::info!("taskbar thumbnail requested at {w}x{h}");
                #[cfg(debug_assertions)]
                eprintln!("taskbar thumbnail requested at {w}x{h}");
            }
            if let Some(app) = APP.get() {
                // dev builds: XCMP_THUMB_TEST=1 draws 1 px stripes instead of the card, to see whether Windows rescales it
                let test = cfg!(debug_assertions) && std::env::var_os("XCMP_THUMB_TEST").is_some();
                let _ = app.emit_to("main", "taskbar-thumb", ThumbRequest { width: w, height: h, light: taskbar_light(), test });
            }
            return 0;
        }
    } else if msg == WM_SETTINGCHANGE {
        // light / dark taskbar switched ("ImmersiveColorSet"): the UI redraws the button icons for it
        if let Some(app) = APP.get() {
            let _ = app.emit_to("main", "taskbar-theme", taskbar_light());
        }
    } else if msg == WM_TIMER && wp == TIMER {
        with_bar(|bar| {
            let open = bar.last_request.is_some_and(|t| t.elapsed() < QUIET);
            if open && bar.playing && bar.iconic {
                unsafe { DwmInvalidateIconicBitmaps(hwnd) };
            } else {
                unsafe { KillTimer(hwnd, TIMER) };
                bar.timer = false;
            }
        });
        return 0;
    }
    unsafe { DefSubclassProc(hwnd, msg, wp, lp) }
}

#[derive(Clone, serde::Serialize)]
struct ThumbRequest {
    width: u32,
    height: u32,
    /// the Windows taskbar is light (the picture follows it, not the app theme)
    light: bool,
    /// dev only: a 1 px stripe test picture
    test: bool,
}

/// HKCU …\Themes\Personalize SystemUsesLightTheme: 1 = light taskbar. Missing (older Windows) = dark, the default.
pub fn taskbar_light() -> bool {
    let key: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\0".encode_utf16().collect();
    let name: Vec<u16> = "SystemUsesLightTheme\0".encode_utf16().collect();
    let mut v: u32 = 0;
    let mut size = 4u32;
    let r = unsafe { RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), RRF_RT_REG_DWORD, std::ptr::null_mut(), &mut v as *mut u32 as *mut c_void, &mut size) };
    r == 0 && v == 1
}

fn tip(s: &str) -> [u16; 260] {
    let mut out = [0u16; 260];
    for (i, u) in s.encode_utf16().take(259).enumerate() {
        out[i] = u;
    }
    out
}

/// Add or update the four buttons and the badge from the current state.
fn sync() {
    with_bar(|bar| {
        let Some(list) = bar.list.as_ref() else { return };
        // hidden when the setting is off; greyed while nothing is loaded (never hidden by state)
        let flags = |id: u32| {
            if !bar.show {
                THBF_HIDDEN
            } else if bar.loaded || (id == ID_TOGGLE && bar.can_play) {
                THBF_ENABLED
            } else {
                THBF_DISABLED
            }
        };
        let button = |id: u32, icon: HICON, t: &str| THUMBBUTTON { dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS, iId: id, iBitmap: 0, hIcon: icon, szTip: tip(t), dwFlags: flags(id) };
        let (toggle_icon, toggle_tip) = if bar.playing { (bar.icons.pause, &bar.tips[2]) } else { (bar.icons.play, &bar.tips[1]) };
        let (love_icon, love_tip) = if bar.loved { (bar.icons.loved, &bar.tips[5]) } else { (bar.icons.love, &bar.tips[4]) };
        let buttons = [
            button(ID_PREV, bar.icons.prev, &bar.tips[0]),
            button(ID_TOGGLE, toggle_icon, toggle_tip),
            button(ID_NEXT, bar.icons.next, &bar.tips[3]),
            button(ID_LOVE, love_icon, love_tip),
        ];
        let hr = if bar.added { list.update(bar.hwnd, &buttons) } else { list.add(bar.hwnd, &buttons) };
        if hr >= 0 {
            bar.added = true;
        } else {
            log::warn!("taskbar buttons: {hr:#x}");
        }
        if bar.shown_badge != Some(bar.badge) {
            let (icon, desc) = match bar.badge {
                Badge::None => (std::ptr::null_mut(), ""),
                Badge::Paused => (bar.icons.badge_paused, bar.tips[6].as_str()),
                Badge::Warn => (bar.icons.badge_warn, bar.tips[7].as_str()),
            };
            // the badge icon may not have arrived yet: try again when it does
            if bar.badge == Badge::None || !icon.is_null() {
                if list.overlay(bar.hwnd, icon, desc) >= 0 {
                    bar.shown_badge = Some(bar.badge);
                }
            }
        }
    });
}

/// Settings › General › Taskbar thumbnail controls, and the tooltips in the interface language.
pub fn configure(show: bool, tips: Tips) {
    with_bar(|bar| {
        bar.show = show;
        bar.tips = tips;
    });
    sync();
}

/// Play/Pause swaps icon and tooltip with the play state.
pub fn set_playing(playing: bool, loaded: bool, can_play: bool) {
    let changed = with_bar(|bar| {
        let c = bar.playing != playing || bar.loaded != loaded || bar.can_play != can_play;
        bar.playing = playing;
        bar.loaded = loaded;
        bar.can_play = can_play;
        if c && bar.iconic {
            // the picture shows the state: redraw it if the thumbnail is open
            unsafe { DwmInvalidateIconicBitmaps(bar.hwnd) };
        }
        c
    });
    if changed == Some(true) {
        sync();
    }
}

/// The window title (CR-21): "Title · Artist" while a track is loaded (setting on), else the product name.
pub fn window_title(show: bool, title: Option<&str>, artist: Option<&str>) -> String {
    match (show, title.map(str::trim).filter(|t| !t.is_empty())) {
        (true, Some(t)) => match artist.map(str::trim).filter(|a| !a.is_empty()) {
            Some(a) => format!("{t} · {a}"),
            None => t.to_string(),
        },
        _ => "XC-MP".to_string(), // strings-ok: product name
    }
}

/// From the UI on every change that the taskbar shows: ♥ of the current track, the badge, the window title.
#[tauri::command]
pub fn taskbar_state(app: AppHandle, loved: bool, badge: String, show_title: bool, title: Option<String>, artist: Option<String>) {
    let badge = match badge.as_str() {
        "paused" => Badge::Paused,
        "warn" => Badge::Warn,
        _ => Badge::None,
    };
    if let Some(w) = app.get_webview_window("main") {
        let want = window_title(show_title, title.as_deref(), artist.as_deref());
        if w.title().ok().as_deref() != Some(want.as_str()) {
            let _ = w.set_title(&want);
        }
    }
    let _ = app.run_on_main_thread(move || {
        with_bar(|bar| {
            bar.loved = loved;
            bar.badge = badge;
            if bar.iconic {
                unsafe { DwmInvalidateIconicBitmaps(bar.hwnd) };
            }
        });
        sync();
    });
}

/// The Windows taskbar is light (the button icons are drawn dark on it).
#[tauri::command]
pub fn taskbar_theme() -> bool {
    taskbar_light()
}

/// The thumbnail picture from the UI: straight-alpha RGBA, `width` × `height` (at most what was asked).
#[tauri::command]
pub fn taskbar_thumb(app: AppHandle, width: u32, height: u32, rgba: Vec<u8>) {
    let _ = app.run_on_main_thread(move || {
        with_bar(|bar| {
            bar.pending = false;
            if !bar.iconic {
                return;
            }
            let bmp = dib(width, height, &rgba);
            if bmp.is_null() {
                give_up(bar);
                return;
            }
            let hr = unsafe { DwmSetIconicThumbnail(bar.hwnd, bmp, 0) };
            unsafe { DeleteObject(bmp) };
            if hr < 0 {
                log::warn!("taskbar thumbnail: {hr:#x}");
                give_up(bar);
            }
        });
    });
}

/// A 32-bit top-down DIB section from straight-alpha RGBA (premultiplied BGRA, as DWM wants it).
fn dib(width: u32, height: u32, rgba: &[u8]) -> windows_sys::Win32::Graphics::Gdi::HBITMAP {
    if width == 0 || height == 0 || rgba.len() != (width * height * 4) as usize {
        return std::ptr::null_mut();
    }
    let mut info: BITMAPINFO = unsafe { std::mem::zeroed() };
    info.bmiHeader = BITMAPINFOHEADER {
        biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
        biWidth: width as i32,
        biHeight: -(height as i32),
        biPlanes: 1,
        biBitCount: 32,
        biCompression: BI_RGB,
        ..unsafe { std::mem::zeroed() }
    };
    let mut bits: *mut c_void = std::ptr::null_mut();
    let bmp = unsafe { CreateDIBSection(std::ptr::null_mut(), &info, DIB_RGB_COLORS, &mut bits, std::ptr::null_mut(), 0) };
    if bmp.is_null() || bits.is_null() {
        return std::ptr::null_mut();
    }
    let out = unsafe { std::slice::from_raw_parts_mut(bits as *mut u8, rgba.len()) };
    premultiply_bgra(rgba, out);
    bmp
}

fn premultiply_bgra(rgba: &[u8], out: &mut [u8]) {
    for (s, d) in rgba.chunks_exact(4).zip(out.chunks_exact_mut(4)) {
        let a = s[3] as u32;
        let m = |c: u8| ((c as u32 * a + 127) / 255) as u8;
        d[0] = m(s[2]);
        d[1] = m(s[1]);
        d[2] = m(s[0]);
        d[3] = s[3];
    }
}

/// An HICON from straight-alpha RGBA (`size` × `size`).
fn icon(size: u32, rgba: &[u8]) -> HICON {
    if size == 0 || rgba.len() != (size * size * 4) as usize {
        return std::ptr::null_mut();
    }
    let bgra: Vec<u8> = rgba.chunks_exact(4).flat_map(|p| [p[2], p[1], p[0], p[3]]).collect();
    let stride = size.div_ceil(16) as usize * 2; // 1-bit rows are WORD aligned
    let mask = vec![0u8; stride * size as usize];
    unsafe {
        let color = CreateBitmap(size as i32, size as i32, 1, 32, bgra.as_ptr() as *const c_void);
        let mask_bmp = CreateBitmap(size as i32, size as i32, 1, 1, mask.as_ptr() as *const c_void);
        let info = ICONINFO { fIcon: 1, xHotspot: 0, yHotspot: 0, hbmMask: mask_bmp, hbmColor: color };
        let h = CreateIconIndirect(&info);
        DeleteObject(color);
        DeleteObject(mask_bmp);
        h
    }
}

/// The sprite's icons drawn by the UI at the small-icon size for its DPI: prev / play / pause / next / ♥ (white),
/// ♥ loved (favorite red), and the two badges (paused, can't play).
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn taskbar_icons(app: AppHandle, size: u32, prev: Vec<u8>, play: Vec<u8>, pause: Vec<u8>, next: Vec<u8>, love: Vec<u8>, loved: Vec<u8>, badge_paused: Vec<u8>, badge_warn: Vec<u8>) {
    let _ = app.run_on_main_thread(move || {
        with_bar(|bar| {
            bar.icons = Icons {
                prev: icon(size, &prev),
                play: icon(size, &play),
                pause: icon(size, &pause),
                next: icon(size, &next),
                love: icon(size, &love),
                loved: icon(size, &loved),
                badge_paused: icon(size, &badge_paused),
                badge_warn: icon(size, &badge_warn),
            };
            bar.shown_badge = None;
        });
        sync();
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn window_title_is_title_and_artist_while_a_track_is_loaded() {
        assert_eq!(window_title(true, Some("Holocene"), Some("Bon Iver")), "Holocene · Bon Iver");
        assert_eq!(window_title(true, Some("Holocene"), None), "Holocene");
        assert_eq!(window_title(true, Some("Holocene"), Some("  ")), "Holocene");
        assert_eq!(window_title(true, None, Some("Bon Iver")), "XC-MP");
        assert_eq!(window_title(true, Some(" "), None), "XC-MP");
        assert_eq!(window_title(false, Some("Holocene"), Some("Bon Iver")), "XC-MP", "setting off");
    }

    #[test]
    fn thumbnail_pixels_are_premultiplied_bgra() {
        let rgba = [255, 128, 0, 255, 255, 255, 255, 0, 200, 100, 50, 128];
        let mut out = [0u8; 12];
        premultiply_bgra(&rgba, &mut out);
        assert_eq!(&out[0..4], &[0, 128, 255, 255], "opaque: channels swapped only");
        assert_eq!(&out[4..8], &[0, 0, 0, 0], "transparent: black");
        assert_eq!(&out[8..12], &[25, 50, 100, 128], "half: scaled by alpha");
    }
}
