// Windows integration (1.1 Stage G, CR-14 / CR-15, G5 07–08): tray icon, Close = Minimize to tray,
// launch at sign-in (+ Start minimized). 1.2 CR-20 (M3): the tray's right-click opens the Controls menu, a small
// borderless window (`tray`, the same React app at ?tray) placed toward the screen from the icon; the sleep timer
// gains Add 15 min and End of track / album / queue. The settings live in the UI's prefs; Rust reads prefs.json once at start
// (before the window shows) and the UI sends every change with `desktop_config`, along with the menu labels in the
// interface language. Everything here runs on the main thread: no unwrap on anything that can fail.
use crate::audio::engine::State as Play;
use crate::player::{PlayerState, StopAfter};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::image::Image;
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

const TRAY: &str = "main";
/// The Controls menu window (1.2 CR-20).
const MENU: &str = "tray";
const FADE: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Config {
    pub close_button: String,
    pub tray_icon: bool,
    pub thumb_buttons: bool,
    pub sign_in: bool,
    pub start_minimized: bool,
    pub sleep_min: u32,
    pub sleep_fade: bool,
    /// interface direction (the Controls menu's submenu prefers the inline end)
    pub rtl: bool,
}

impl Default for Config {
    fn default() -> Self {
        Config { close_button: "tray".into(), tray_icon: true, thumb_buttons: true, sign_in: false, start_minimized: false, sleep_min: 30, sleep_fade: true, rtl: false }
    }
}

impl Config {
    /// Close hides the window only while there is a tray icon to bring it back.
    pub fn close_to_tray(&self) -> bool {
        self.close_button == "tray" && self.tray_icon
    }
}

/// Tooltip and taskbar button text, in the interface language (sent by the UI; English until then).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Labels {
    pub play: String,
    pub pause: String,
    pub next: String,
    pub previous: String,
    pub playing: String,
    pub paused: String,
    pub love: String,
    pub unlove: String,
    pub cant_play: String,
}

impl Default for Labels {
    fn default() -> Self {
        let s = |x: &str| x.to_string();
        Labels { play: s("Play"), pause: s("Pause"), next: s("Next"), previous: s("Previous"), playing: s("Playing"), paused: s("Paused"), love: s("Love"), unlove: s("Remove from loved"), cant_play: s("Can't play") }
    }
}

#[derive(Default)]
struct Now {
    track: Option<(i64, String, Option<String>, Option<String>, Option<i64>)>,
    state: Option<Play>,
}

/// Sleep timer: a length (stops at `end`) or an end-of point (the player stops there).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum SleepMode {
    Time,
    Track,
    Album,
    Queue,
}

struct Sleep {
    mode: SleepMode,
    /// Time: when it stops
    end: Option<Instant>,
    /// Time: the length picked, in minutes (the menu's checked preset)
    len: u32,
}

/// What the Controls menu shows of the sleep timer.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SleepView {
    /// off · time · track · album · queue
    pub mode: &'static str,
    pub len: u32,
    /// Time: seconds left
    pub left_sec: u64,
    pub fade: bool,
    /// Settings › General › Default length
    pub default_len: u32,
}

/// A rectangle in physical pixels.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Px {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Edge {
    Bottom,
    Top,
    Left,
    Right,
}

/// Where the menu opens from: the tray icon, its monitor and work area, and that monitor's scale.
#[derive(Clone, Copy, Debug)]
struct Anchor {
    icon: Px,
    monitor: Px,
    work: Px,
    scale: f64,
}

#[derive(Default)]
struct MenuWin {
    anchor: Option<Anchor>,
    /// the menu panel, CSS px (reported by the page)
    size: (f64, f64),
    /// the sleep submenu panel while open, CSS px
    sub: Option<(f64, f64)>,
    /// hidden by focus loss: a right-click on the icon right after it is the same click, not a new open
    hidden_at: Option<Instant>,
}

struct Desktop {
    cfg: Config,
    labels: Labels,
    now: Now,
    light_taskbar: bool,
    sleep: Option<Sleep>,
    menu: MenuWin,
    /// the Windows media overlay's cover on disk (album id, file)
    cover: Option<(i64, std::path::PathBuf)>,
    /// bumped on every start / stop: a timer thread ends when its generation is gone
    sleep_gen: u64,
}

static DESKTOP: Mutex<Option<Desktop>> = Mutex::new(None);

fn with<R>(f: impl FnOnce(&mut Desktop) -> R) -> Option<R> {
    DESKTOP.lock().ok()?.as_mut().map(f)
}

pub fn config() -> Config {
    with(|d| d.cfg.clone()).unwrap_or_default()
}

/// The UI's prefs file, `{ "prefs": { … } }`; missing or unreadable = defaults.
pub fn read_prefs(path: &Path) -> Config {
    std::fs::read(path)
        .ok()
        .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok())
        .and_then(|v| v.get("prefs").cloned())
        .and_then(|p| serde_json::from_value(p).ok())
        .unwrap_or_default()
}

/// Launched by Windows at sign-in with Start minimized on: stay in the tray.
pub fn start_hidden(cfg: &Config) -> bool {
    std::env::args().any(|a| a == "--minimized") && cfg.sign_in && cfg.start_minimized && cfg.tray_icon
}

pub fn setup(app: &AppHandle, cfg: Config) -> tauri::Result<()> {
    let light = taskbar_light();
    *DESKTOP.lock().unwrap_or_else(|e| e.into_inner()) = Some(Desktop { cfg: cfg.clone(), labels: Labels::default(), now: Now::default(), light_taskbar: light, sleep: None, menu: MenuWin { size: (MENU_W, 330.0), ..MenuWin::default() }, cover: None, sleep_gen: 0 });
    let tray = TrayIconBuilder::with_id(TRAY)
        .icon(tray_image(light))
        .tooltip("XC-MP")
        .on_tray_icon_event(|tray, e| match e {
            // left-click keeps its 1.1 job: show / hide the window
            TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } => toggle_window(tray.app_handle()),
            TrayIconEvent::Click { button: MouseButton::Right, button_state: MouseButtonState::Up, rect, position, .. } => {
                let p = rect.position.to_physical::<f64>(1.0);
                let sz = rect.size.to_physical::<f64>(1.0);
                let icon = Px { x: p.x.round() as i32, y: p.y.round() as i32, w: sz.width.round() as i32, h: sz.height.round() as i32 };
                // opened from the keyboard (Win + B, Shift + F10): the pointer is not on the icon
                let inside = position.x >= p.x && position.x <= p.x + sz.width && position.y >= p.y && position.y <= p.y + sz.height;
                toggle_menu(tray.app_handle(), icon, !inside);
            }
            _ => {}
        })
        .build(app)?;
    tray.set_visible(cfg.tray_icon)?;
    watch_taskbar_theme(app.clone());
    // created hidden now, so a right-click only moves and shows it
    menu_window(app);
    Ok(())
}

fn tray_image(light: bool) -> Image<'static> {
    // black mark on a light taskbar, white on a dark one (brand/README.md)
    let bytes: &'static [u8] = if light { include_bytes!("../icons/tray/tray-black.ico") } else { include_bytes!("../icons/tray/tray-white.ico") };
    Image::from_bytes(bytes).unwrap_or_else(|_| Image::new_owned(vec![0; 4], 1, 1))
}

fn tray(app: &AppHandle) -> Option<TrayIcon> {
    app.tray_by_id(TRAY)
}

pub fn show_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if crate::dev_window::background() {
            crate::dev_window::show_quiet(&w);
        } else {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
        crate::ambient::refresh(app); // seen again (N23)
    }
}

fn toggle_window(app: &AppHandle) {
    let Some(w) = app.get_webview_window("main") else { return };
    let shown = w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false);
    if shown {
        crate::ambient::set_awake(false); // hidden: the screen may turn off (N23)
        let _ = w.hide();
    } else {
        show_window(app);
    }
}

pub fn quit(app: &AppHandle) {
    if let Some(st) = app.try_state::<crate::AppState>() {
        crate::lanes::finish();
        st.player.save_session();
    }
    app.exit(0);
}

fn sleep_view() -> SleepView {
    with(|d| {
        let (mode, len, left) = match &d.sleep {
            None => ("off", 0, 0),
            Some(s) => match s.mode {
                SleepMode::Time => ("time", s.len, s.end.map_or(0, |e| e.saturating_duration_since(Instant::now()).as_secs())),
                SleepMode::Track => ("track", 0, 0),
                SleepMode::Album => ("album", 0, 0),
                SleepMode::Queue => ("queue", 0, 0),
            },
        };
        SleepView { mode, len, left_sec: left, fade: d.cfg.sleep_fade, default_len: d.cfg.sleep_min }
    })
    .unwrap_or(SleepView { mode: "off", len: 0, left_sec: 0, fade: true, default_len: 30 })
}

/// The Controls menu follows the timer (it counts down by itself between these).
fn sleep_changed(app: &AppHandle) {
    let _ = app.emit_to(MENU, "sleep-changed", sleep_view());
}

fn player_stop_after(app: &AppHandle, m: StopAfter) {
    crate::lanes::player(app, move |p| p.set_stop_after(m));
}

/// Starts (or replaces) the timer: a length in minutes, or an end-of point.
fn start_sleep(app: &AppHandle, mode: SleepMode, min: u32) {
    let Some(my_gen) = with(|d| {
        d.sleep_gen += 1;
        let end = (mode == SleepMode::Time).then(|| Instant::now() + Duration::from_secs(min as u64 * 60));
        d.sleep = Some(Sleep { mode, end, len: if mode == SleepMode::Time { min } else { 0 } });
        d.sleep_gen
    }) else {
        return;
    };
    player_stop_after(
        app,
        match mode {
            SleepMode::Time => StopAfter::None,
            SleepMode::Track => StopAfter::Track,
            SleepMode::Album => StopAfter::Album,
            SleepMode::Queue => StopAfter::Queue,
        },
    );
    sleep_changed(app);
    let app = app.clone();
    let _ = std::thread::Builder::new().name("sleep-timer".into()).spawn(move || {
        let mut faded = false;
        loop {
            std::thread::sleep(Duration::from_millis(100));
            let Some(Some((mode, end, fade))) = with(|d| (d.sleep_gen == my_gen).then(|| d.sleep.as_ref().map(|s| (s.mode, s.end, d.cfg.sleep_fade))).flatten()) else {
                break;
            };
            let Some(st) = app.try_state::<crate::AppState>() else { break };
            // time left before the stop point (end-of modes: only in the last track before it)
            let left = match (mode, end) {
                (SleepMode::Time, Some(end)) => Some(end.saturating_duration_since(Instant::now())),
                (SleepMode::Time, None) => None,
                _ => st.player.playing_times().filter(|_| st.player.ends_with_current()).map(|(pos, dur)| Duration::from_millis(dur.saturating_sub(pos))),
            };
            if mode == SleepMode::Time && left.is_some_and(|l| l.is_zero()) {
                crate::lanes::player(&app, |p| p.set_paused(true));
                std::thread::sleep(Duration::from_millis(400)); // let the output drain before the volume comes back
                st.player.fade(1.0);
                faded = false;
                with(|d| {
                    if d.sleep_gen == my_gen {
                        d.sleep = None;
                    }
                });
                sleep_changed(&app);
                break;
            }
            if let Some(l) = left.filter(|l| fade && *l <= FADE) {
                st.player.fade(l.as_secs_f32() / FADE.as_secs_f32());
                faded = true;
            }
        }
        // stopped, replaced or ended during the fade: full volume again
        if faded {
            if let Some(st) = app.try_state::<crate::AppState>() {
                st.player.fade(1.0);
            }
        }
    });
}

fn stop_sleep(app: &AppHandle) {
    with(|d| {
        d.sleep_gen += 1;
        d.sleep = None;
    });
    player_stop_after(app, StopAfter::None);
    sleep_changed(app);
}

/// The player reached an end-of stop point (player::UiEvent::StopReached): the timer is done.
pub fn on_stop_reached(app: &AppHandle, resume_next: bool) {
    with(|d| {
        d.sleep_gen += 1;
        d.sleep = None;
    });
    let app = app.clone();
    let _ = std::thread::Builder::new().name("sleep-stop".into()).spawn(move || {
        if let Some(st) = app.try_state::<crate::AppState>() {
            if resume_next {
                crate::lanes::player(&app, |p| p.resume_after_stop());
            }
            std::thread::sleep(Duration::from_millis(400));
            st.player.fade(1.0);
        }
        sleep_changed(&app);
    });
}

#[tauri::command]
pub fn sleep_state() -> SleepView {
    sleep_view()
}

/// Sleep timer from the Controls menu: "off", "time" (with `min`), "track", "album" or "queue".
#[tauri::command]
pub fn sleep_set(app: AppHandle, mode: String, min: Option<u32>) {
    match mode.as_str() {
        "time" => start_sleep(&app, SleepMode::Time, min.unwrap_or(30).clamp(1, 24 * 60)),
        "track" => start_sleep(&app, SleepMode::Track, 0),
        "album" => start_sleep(&app, SleepMode::Album, 0),
        "queue" => start_sleep(&app, SleepMode::Queue, 0),
        _ => stop_sleep(&app),
    }
}

/// Add 15 min: a running length timer gets later (its preset stays checked).
#[tauri::command]
pub fn sleep_add(app: AppHandle, min: u32) {
    with(|d| {
        if let Some(s) = d.sleep.as_mut().filter(|s| s.mode == SleepMode::Time) {
            s.end = s.end.map(|e| e + Duration::from_secs(min as u64 * 60));
        }
    });
    sleep_changed(&app);
}

/// "XC-MP · Playing · title – artist", cut to Windows' 127 characters (UTF-16 units).
fn tooltip(labels: &Labels, now: &Now) -> String {
    let Some((_, title, artist, _, _)) = &now.track else { return "XC-MP".into() };
    let state = if now.state == Some(Play::Playing) { &labels.playing } else { &labels.paused };
    let mut s = format!("XC-MP · {state} · {title}");
    if let Some(a) = artist {
        s.push_str(" – ");
        s.push_str(a);
    }
    cut_utf16(&s, 127)
}

fn cut_utf16(s: &str, max: usize) -> String {
    let mut n = 0;
    let mut out = String::new();
    for c in s.chars() {
        n += c.len_utf16();
        if n > max {
            out.pop();
            out.push('…');
            break;
        }
        out.push(c);
    }
    out
}

fn refresh(app: &AppHandle) {
    let Some(t) = tray(app) else { return };
    if let Some(tip) = with(|d| tooltip(&d.labels, &d.now)) {
        let _ = t.set_tooltip(Some(tip));
    }
}

/// Player state → tray tooltip, taskbar and media overlay, only when the track or play state changed (position ticks are ignored).
pub fn on_player(app: &AppHandle, s: &PlayerState) {
    let key = s.track.as_ref().map(|r| r.id);
    let Some((changed, track_changed)) = with(|d| {
        let old = (d.now.track.as_ref().map(|t| t.0), d.now.state);
        d.now.track = s.track.as_ref().map(|r| (r.id, r.title.clone(), r.artist.clone(), r.album.clone(), r.art_id()));
        d.now.state = Some(s.state);
        (old != (key, Some(s.state)), old.0 != key)
    }) else {
        return;
    };
    if !changed {
        return;
    }
    let album = s.track.as_ref().and_then(|r| r.art_id());
    let cover = with(|d| d.cover.as_ref().filter(|c| Some(c.0) == album).map(|c| c.1.clone())).flatten();
    if track_changed && cover.is_none() {
        if let Some(a) = album {
            request_cover(app, a, s.clone());
        }
    }
    let app2 = app.clone();
    let s2 = s.clone();
    let _ = app.run_on_main_thread(move || {
        refresh(&app2);
        crate::taskbar::set_playing(s2.state == Play::Playing, s2.track.is_some(), s2.can_play);
        crate::media::update(&s2, cover.as_ref(), track_changed);
    });
}

/// The overlay's cover: the album's 300 px JPEG written to the temp folder (Windows reads it from a file).
fn request_cover(app: &AppHandle, album: i64, s: PlayerState) {
    let Some(svc) = crate::ART.get() else { return };
    let app = app.clone();
    svc.request(
        album,
        300,
        Box::new(move |reply| {
            let crate::art::Reply::Image(bytes) = reply else { return };
            let path = std::env::temp_dir().join(format!("xcmp-cover-{album}.jpg"));
            if std::fs::write(&path, &bytes).is_err() {
                return;
            }
            let old = with(|d| d.cover.replace((album, path.clone()))).flatten();
            if let Some((_, p)) = old.filter(|o| o.1 != path) {
                let _ = std::fs::remove_file(p);
            }
            // still the same track: give the overlay its cover
            if with(|d| d.now.track.as_ref().map(|t| t.0)).flatten() != s.track.as_ref().map(|t| t.id) {
                return;
            }
            let _ = app.run_on_main_thread(move || {
                if let Some(t) = &s.track {
                    crate::media::set_cover(&t.title, t.artist.as_deref(), t.album.as_deref(), s.duration_ms, &path);
                }
            });
        }),
    );
}

/// Settings › General and the tooltip / taskbar labels from the UI (on start and on every change).
#[tauri::command]
pub fn desktop_config(app: AppHandle, cfg: Config, labels: Labels) {
    let old = with(|d| {
        let old = d.cfg.clone();
        d.cfg = cfg.clone();
        d.labels = labels;
        old
    });
    if let Some(t) = tray(&app) {
        let _ = t.set_visible(cfg.tray_icon);
    }
    let l = with(|d| d.labels.clone()).unwrap_or_default();
    crate::taskbar::configure(cfg.thumb_buttons, [l.previous, l.play, l.pause, l.next, l.love, l.unlove, l.paused, l.cant_play]);
    if old.as_ref().map(|o| o.sign_in) != Some(cfg.sign_in) || old.is_none() {
        set_sign_in(&app, cfg.sign_in);
    }
    refresh(&app);
    // no tray icon to come back from: a hidden window shows again
    if !cfg.tray_icon {
        if let Some(w) = app.get_webview_window("main") {
            if !w.is_visible().unwrap_or(true) {
                show_window(&app);
            }
        }
    }
}

/// Launch at sign-in: the Run key (tauri-plugin-autostart, launched with `--minimized`). Throwaway databases
/// (benches, gates: XCMP_DB) never touch it.
fn set_sign_in(app: &AppHandle, on: bool) {
    if std::env::var_os("XCMP_DB").is_some() {
        return;
    }
    use tauri_plugin_autostart::ManagerExt;
    let al = app.autolaunch();
    let now = al.is_enabled().unwrap_or(false);
    let r = match (on, now) {
        (true, false) => al.enable(),
        (false, true) => al.disable(),
        _ => Ok(()),
    };
    if let Err(e) = r {
        log::warn!("launch at sign-in: {e}");
    }
}

/// HKCU …\Themes\Personalize\SystemUsesLightTheme (the taskbar's theme, not the apps').
fn taskbar_light() -> bool {
    use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
    let key: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\0".encode_utf16().collect();
    let name: Vec<u16> = "SystemUsesLightTheme\0".encode_utf16().collect();
    let mut v: u32 = 0;
    let mut n = std::mem::size_of::<u32>() as u32;
    let r = unsafe { RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), RRF_RT_REG_DWORD, std::ptr::null_mut(), &mut v as *mut u32 as *mut _, &mut n) };
    r == 0 && v == 1
}

/// Swap the tray icon when the taskbar theme changes: block on the Personalize key's change notification.
fn watch_taskbar_theme(app: AppHandle) {
    let _ = std::thread::Builder::new().name("taskbar-theme".into()).spawn(move || {
        use windows_sys::Win32::System::Registry::{RegCloseKey, RegNotifyChangeKeyValue, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, KEY_NOTIFY, REG_NOTIFY_CHANGE_LAST_SET};
        let path: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\0".encode_utf16().collect();
        let mut key: HKEY = std::ptr::null_mut();
        if unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, path.as_ptr(), 0, KEY_NOTIFY, &mut key) } != 0 {
            return;
        }
        loop {
            if unsafe { RegNotifyChangeKeyValue(key, 0, REG_NOTIFY_CHANGE_LAST_SET, std::ptr::null_mut(), 0) } != 0 {
                break;
            }
            let light = taskbar_light();
            let changed = with(|d| std::mem::replace(&mut d.light_taskbar, light) != light).unwrap_or(false);
            if changed {
                let app2 = app.clone();
                let _ = app.run_on_main_thread(move || {
                    if let Some(t) = tray(&app2) {
                        let _ = t.set_icon(Some(tray_image(light)));
                    }
                });
            }
        }
        unsafe { RegCloseKey(key) };
    });
}

// ---------- Controls menu window (1.2 CR-20 · M3) ----------

/// Room around the panels for their shadow (elev-3), CSS px. The page draws the panels inset by it.
pub const MENU_MARGIN: f64 = 32.0;
/// Space between the tray icon and the menu, and between the menu and its submenu, CSS px.
const MENU_GAP: f64 = 8.0;
const MENU_W: f64 = 288.0;

/// Which screen edge the taskbar is on: the side where the work area is shorter than the monitor; an auto-hidden
/// taskbar takes no work area, so then the monitor edge nearest the icon.
pub fn taskbar_edge(monitor: Px, work: Px, icon: Px) -> Edge {
    if work.y + work.h < monitor.y + monitor.h {
        return Edge::Bottom;
    }
    if work.y > monitor.y {
        return Edge::Top;
    }
    if work.x > monitor.x {
        return Edge::Left;
    }
    if work.x + work.w < monitor.x + monitor.w {
        return Edge::Right;
    }
    let (cx, cy) = (icon.x + icon.w / 2, icon.y + icon.h / 2);
    let d = [(monitor.y + monitor.h - cy, Edge::Bottom), (cy - monitor.y, Edge::Top), (cx - monitor.x, Edge::Left), (monitor.x + monitor.w - cx, Edge::Right)];
    d.iter().min_by_key(|(n, _)| *n).map(|(_, e)| *e).unwrap_or(Edge::Bottom)
}

/// The menu panel's top-left (physical px): toward the screen from the icon, centred on it along the taskbar,
/// kept inside the work area, never over the icon.
pub fn place_menu(monitor: Px, work: Px, icon: Px, w: i32, h: i32, gap: i32) -> (i32, i32, Edge) {
    let edge = taskbar_edge(monitor, work, icon);
    let (cx, cy) = (icon.x + icon.w / 2, icon.y + icon.h / 2);
    let (x, y) = match edge {
        Edge::Bottom => (cx - w / 2, icon.y - gap - h),
        Edge::Top => (cx - w / 2, icon.y + icon.h + gap),
        Edge::Left => (icon.x + icon.w + gap, cy - h / 2),
        Edge::Right => (icon.x - gap - w, cy - h / 2),
    };
    let x = x.clamp(work.x, (work.x + work.w - w).max(work.x));
    let y = y.clamp(work.y, (work.y + work.h - h).max(work.y));
    (x, y, edge)
}

/// The submenu beside the menu: on the side with room (the inline end first), bottoms aligned when the taskbar is at
/// the bottom (it opens upward), tops aligned otherwise. Returns (sub x, sub y) in physical px.
pub fn place_sub(work: Px, menu: Px, w: i32, h: i32, gap: i32, edge: Edge, rtl: bool) -> (i32, i32) {
    let right = menu.x + menu.w + gap;
    let left = menu.x - gap - w;
    let fits_right = right + w <= work.x + work.w;
    let fits_left = left >= work.x;
    let x = match (rtl, fits_right, fits_left) {
        (false, true, _) | (true, true, false) => right,
        _ if fits_left => left,
        _ => right,
    };
    let y = if edge == Edge::Bottom { menu.y + menu.h - h } else { menu.y };
    (x, y.clamp(work.y, (work.y + work.h - h).max(work.y)))
}

fn menu_window(app: &AppHandle) -> Option<WebviewWindow> {
    if let Some(w) = app.get_webview_window(MENU) {
        return Some(w);
    }
    let w = WebviewWindowBuilder::new(app, MENU, WebviewUrl::App("index.html?tray".into()))
        .title("XC-MP")
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .visible(false)
        .focused(false)
        .inner_size(MENU_W + 2.0 * MENU_MARGIN, 360.0)
        .build()
        .map_err(|e| log::warn!("tray menu window: {e}"))
        .ok()?;
    let app2 = app.clone();
    w.on_window_event(move |e| {
        // focus loss closes it: a click outside, another window, the app window coming to the front
        if let WindowEvent::Focused(false) = e {
            hide_menu(&app2);
        }
    });
    Some(w)
}

/// What the page needs to lay its panels out in the window (CSS px from the window's top-left).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MenuLayout {
    pub menu_x: f64,
    pub menu_y: f64,
    pub sub_x: f64,
    pub sub_y: f64,
    /// the submenu opens to the physical left of the menu
    pub sub_left: bool,
    /// bottom · top · left · right
    pub edge: &'static str,
}

/// Puts the window where the menu (and the submenu, when open) belong; returns where the page draws them.
fn layout_menu(app: &AppHandle) -> Option<MenuLayout> {
    let (anchor, (mw, mh), sub) = with(|d| (d.menu.anchor, d.menu.size, d.menu.sub))?;
    let a = anchor?;
    let w = menu_window(app)?;
    let k = a.scale;
    let px = |v: f64| (v * k).round() as i32;
    let rtl = with(|d| d.cfg.rtl).unwrap_or(false);
    let (x, y, edge) = place_menu(a.monitor, a.work, a.icon, px(mw), px(mh), px(MENU_GAP));
    let menu = Px { x, y, w: px(mw), h: px(mh) };
    let mut bounds = menu;
    let mut sub_at = (x, y);
    if let Some((sw, sh)) = sub {
        let (sx, sy) = place_sub(a.work, menu, px(sw), px(sh), px(MENU_GAP), edge, rtl);
        sub_at = (sx, sy);
        let l = bounds.x.min(sx);
        let t = bounds.y.min(sy);
        let r = (bounds.x + bounds.w).max(sx + px(sw));
        let b = (bounds.y + bounds.h).max(sy + px(sh));
        bounds = Px { x: l, y: t, w: r - l, h: b - t };
    }
    let m = px(MENU_MARGIN);
    let win = Px { x: bounds.x - m, y: bounds.y - m, w: bounds.w + 2 * m, h: bounds.h + 2 * m };
    // position first: the window takes the target monitor's scale before it is sized in physical px
    let _ = w.set_position(PhysicalPosition::new(win.x, win.y));
    let _ = w.set_size(PhysicalSize::new(win.w.max(1) as u32, win.h.max(1) as u32));
    let css = |v: i32| v as f64 / k;
    Some(MenuLayout {
        menu_x: css(x - win.x),
        menu_y: css(y - win.y),
        sub_x: css(sub_at.0 - win.x),
        sub_y: css(sub_at.1 - win.y),
        sub_left: sub_at.0 < x,
        edge: match edge {
            Edge::Bottom => "bottom",
            Edge::Top => "top",
            Edge::Left => "left",
            Edge::Right => "right",
        },
    })
}

fn toggle_menu(app: &AppHandle, icon: Px, keyboard: bool) {
    let Some(w) = menu_window(app) else { return };
    if w.is_visible().unwrap_or(false) {
        hide_menu(app);
        return;
    }
    // the right-click that took focus away from the open menu also lands here: it only closed it
    if with(|d| d.menu.hidden_at.is_some_and(|t| t.elapsed() < Duration::from_millis(350))).unwrap_or(false) {
        return;
    }
    let cx = icon.x as f64 + icon.w as f64 / 2.0;
    let cy = icon.y as f64 + icon.h as f64 / 2.0;
    let Ok(Some(m)) = app.monitor_from_point(cx, cy) else { return };
    let (mp, ms, wa) = (m.position(), m.size(), m.work_area());
    let anchor = Anchor {
        icon,
        monitor: Px { x: mp.x, y: mp.y, w: ms.width as i32, h: ms.height as i32 },
        work: Px { x: wa.position.x, y: wa.position.y, w: wa.size.width as i32, h: wa.size.height as i32 },
        scale: m.scale_factor(),
    };
    with(|d| {
        d.menu.anchor = Some(anchor);
        d.menu.sub = None;
    });
    let layout = layout_menu(app);
    let _ = app.emit_to(MENU, "tray-menu-open", serde_json::json!({ "keyboard": keyboard, "layout": layout, "sleep": sleep_view() }));
    let _ = w.show();
    let _ = w.set_focus();
}

fn hide_menu(app: &AppHandle) {
    let Some(w) = app.get_webview_window(MENU) else { return };
    if !w.is_visible().unwrap_or(false) {
        return;
    }
    with(|d| {
        d.menu.hidden_at = Some(Instant::now());
        d.menu.sub = None;
    });
    let _ = w.hide();
    let _ = app.emit_to(MENU, "tray-menu-closed", ());
}

/// The page measured its menu panel (CSS px): the window follows while it is open.
#[tauri::command]
pub fn tray_menu_size(app: AppHandle, width: f64, height: f64) -> Option<MenuLayout> {
    with(|d| d.menu.size = (width, height));
    let open = app.get_webview_window(MENU).is_some_and(|w| w.is_visible().unwrap_or(false));
    open.then(|| layout_menu(&app)).flatten()
}

/// Sleep timer › opens (with its panel size) or closes the submenu beside the menu.
#[tauri::command]
pub fn tray_menu_sub(app: AppHandle, open: bool, width: f64, height: f64) -> Option<MenuLayout> {
    with(|d| d.menu.sub = open.then_some((width, height)));
    layout_menu(&app)
}

/// Esc, or a click that goes somewhere: closes the menu.
#[tauri::command]
pub fn tray_menu_hide(app: AppHandle) {
    hide_menu(&app);
}

/// Cover, Up next, Show XC-MP: the app comes to the front (on `page`: "now" or "queue") and the menu closes.
#[tauri::command]
pub fn tray_menu_show_app(app: AppHandle, page: Option<String>) {
    hide_menu(&app);
    show_window(&app);
    if let Some(p) = page {
        let _ = app.emit_to("main", "tray-show", p);
    }
}

#[tauri::command]
pub fn tray_menu_quit(app: AppHandle) {
    hide_menu(&app);
    quit(&app);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tooltip_is_cut_to_127_utf16_units() {
        let labels = Labels::default();
        let mut now = Now::default();
        assert_eq!(tooltip(&labels, &now), "XC-MP");
        now.track = Some((1, "😀".repeat(100), Some("A".into()), None, None));
        now.state = Some(Play::Paused);
        let t = tooltip(&labels, &now);
        assert!(t.encode_utf16().count() <= 127, "{}", t.encode_utf16().count());
        assert!(t.starts_with("XC-MP · Paused · 😀") && t.ends_with('…'));
    }

    #[test]
    fn prefs_file_to_config() {
        let dir = std::env::temp_dir().join(format!("xcmp-desk-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("prefs.json");
        std::fs::write(&p, r#"{"prefs":{"theme":"dark","closeButton":"quit","trayIcon":false,"signIn":true,"sleepMin":45}}"#).unwrap();
        let c = read_prefs(&p);
        assert_eq!((c.close_button.as_str(), c.tray_icon, c.sign_in, c.sleep_min, c.thumb_buttons), ("quit", false, true, 45, true));
        assert!(!c.close_to_tray());
        assert!(read_prefs(&dir.join("none.json")).close_to_tray(), "no prefs yet = defaults");
    }

    fn px(x: i32, y: i32, w: i32, h: i32) -> Px {
        Px { x, y, w, h }
    }

    #[test]
    fn menu_opens_toward_the_screen_for_each_taskbar_edge() {
        // 1920 × 1080 at 100 %, 48 px taskbar, 24 px icon near the far end of the bar, menu 288 × 330
        let mon = px(0, 0, 1920, 1080);
        let (w, h, g) = (288, 330, 8);
        // bottom: above the icon, inside the work area, right edge clamped
        let (x, y, e) = place_menu(mon, px(0, 0, 1920, 1032), px(1840, 1044, 24, 24), w, h, g);
        assert_eq!(e, Edge::Bottom);
        // the work area ends above the taskbar: the menu sits on its edge, clear of the icon
        assert_eq!((x, y), (1920 - w, 1032 - h));
        // top: below the icon
        let (x, y, e) = place_menu(mon, px(0, 48, 1920, 1032), px(1840, 12, 24, 24), w, h, g);
        assert_eq!(e, Edge::Top);
        assert_eq!((x, y), (1920 - w, 48), "on the work area's top edge, below the icon");
        // left: beside the icon, to its right
        let (x, y, e) = place_menu(mon, px(48, 0, 1872, 1080), px(12, 1000, 24, 24), w, h, g);
        assert_eq!(e, Edge::Left);
        assert_eq!((x, y), (48, 1080 - h), "on the work area's left edge, beside the icon");
        // right: beside the icon, to its left
        let (x, y, e) = place_menu(mon, px(0, 0, 1872, 1080), px(1884, 500, 24, 24), w, h, g);
        assert_eq!(e, Edge::Right);
        assert_eq!((x, y), (1872 - w, 512 - h / 2), "on the work area's right edge, beside the icon");
    }

    #[test]
    fn menu_never_covers_the_icon_at_any_scale_or_monitor() {
        // second monitor to the left at 200 %, negative coordinates; bottom taskbar 96 px
        let mon = px(-3840, 0, 3840, 2160);
        let work = px(-3840, 0, 3840, 2064);
        let icon = px(-200, 2088, 48, 48);
        let (w, h) = (576, 660);
        let (x, y, e) = place_menu(mon, work, icon, w, h, 16);
        assert_eq!(e, Edge::Bottom);
        assert!(y + h <= icon.y, "above the icon");
        assert!(x >= work.x && x + w <= work.x + work.w, "inside the work area");
        // auto-hidden bottom taskbar: no work-area difference, the nearest edge wins
        let (_, _, e) = place_menu(px(0, 0, 1920, 1080), px(0, 0, 1920, 1080), px(1800, 1060, 20, 20), 288, 330, 8);
        assert_eq!(e, Edge::Bottom);
    }

    #[test]
    fn submenu_takes_the_side_with_room_and_opens_upward_at_the_bottom() {
        let work = px(0, 0, 1920, 1032);
        // menu at the right edge: no room on the right, the submenu goes left
        let menu = px(1632, 694, 288, 330);
        let (x, y) = place_sub(work, menu, 200, 380, 8, Edge::Bottom, false);
        assert_eq!(x, 1632 - 8 - 200);
        assert_eq!(y + 380, 694 + 330, "bottoms aligned");
        // room on the right: the inline end (LTR) first; RTL prefers the left
        let menu = px(400, 60, 288, 330);
        assert_eq!(place_sub(work, menu, 200, 380, 8, Edge::Top, false), (696, 60));
        assert_eq!(place_sub(work, menu, 200, 380, 8, Edge::Top, true), (192, 60));
    }
}
