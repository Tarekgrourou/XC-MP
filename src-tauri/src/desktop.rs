// Windows integration (1.1 Stage G, CR-14 / CR-15, G5 07–08): tray icon and menu, Close = Minimize to tray,
// launch at sign-in (+ Start minimized). The settings live in the UI's prefs; Rust reads prefs.json once at start
// (before the window shows) and the UI sends every change with `desktop_config`, along with the menu labels in the
// interface language. Everything here runs on the main thread: no unwrap on anything that can fail.
use crate::audio::engine::State as Play;
use crate::player::PlayerState;
use serde::Deserialize;
use std::path::Path;
use std::sync::Mutex;
use tauri::image::Image;
use tauri::menu::{CheckMenuItem, IconMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use std::time::{Duration, Instant};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

const TRAY: &str = "main";
/// Sleep timer lengths in minutes (the UI's SLEEP_LENGTHS; labels come in the same order).
const SLEEP_LENGTHS: [u32; 6] = [15, 30, 45, 60, 90, 120];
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
}

impl Default for Config {
    fn default() -> Self {
        Config { close_button: "tray".into(), tray_icon: true, thumb_buttons: true, sign_in: false, start_minimized: false, sleep_min: 30, sleep_fade: true }
    }
}

impl Config {
    /// Close hides the window only while there is a tray icon to bring it back.
    pub fn close_to_tray(&self) -> bool {
        self.close_button == "tray" && self.tray_icon
    }
}

/// Tray menu and tooltip text, in the interface language (sent by the UI; English until then).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Labels {
    pub play: String,
    pub pause: String,
    pub next: String,
    pub previous: String,
    pub show: String,
    pub quit: String,
    pub playing: String,
    pub paused: String,
    pub sleep: String,
    pub sleep_off: String,
    pub sleep_default: String,
    /// "{n} min left"
    pub sleep_left: String,
    /// one per SLEEP_LENGTHS, "15 min" …
    pub sleep_lens: Vec<String>,
    /// Arabic interface with Arabic-Indic digits (Settings › Language & region)
    pub arabic_digits: bool,
}

impl Default for Labels {
    fn default() -> Self {
        let s = |x: &str| x.to_string();
        Labels {
            play: s("Play"),
            pause: s("Pause"),
            next: s("Next"),
            previous: s("Previous"),
            show: s("Show XC-MP"),
            quit: s("Quit XC-MP"),
            playing: s("Playing"),
            paused: s("Paused"),
            sleep: s("Sleep timer"),
            sleep_off: s("Off"),
            sleep_default: s("Default"),
            sleep_left: s("{n} min left"),
            sleep_lens: SLEEP_LENGTHS.iter().map(|m| format!("{m} min")).collect(),
            arabic_digits: false,
        }
    }
}

#[derive(Default)]
struct Now {
    track: Option<(i64, String, Option<String>, Option<String>, Option<i64>)>,
    state: Option<Play>,
    /// 32 px cover for the now-playing menu line (album id, RGBA)
    art: Option<(i64, Image<'static>)>,
}

struct Sleep {
    end: Instant,
    len: u32,
}

struct Desktop {
    cfg: Config,
    labels: Labels,
    now: Now,
    light_taskbar: bool,
    sleep: Option<Sleep>,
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
    *DESKTOP.lock().unwrap_or_else(|e| e.into_inner()) = Some(Desktop { cfg: cfg.clone(), labels: Labels::default(), now: Now::default(), light_taskbar: light, sleep: None, cover: None, sleep_gen: 0 });
    let menu = build_menu(app)?;
    let tray = TrayIconBuilder::with_id(TRAY)
        .icon(tray_image(light))
        .tooltip("XC-MP")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| on_menu(app, e.id().as_ref()))
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                toggle_window(tray.app_handle());
            }
        })
        .build(app)?;
    tray.set_visible(cfg.tray_icon)?;
    watch_taskbar_theme(app.clone());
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
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn toggle_window(app: &AppHandle) {
    let Some(w) = app.get_webview_window("main") else { return };
    let shown = w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false);
    if shown {
        let _ = w.hide();
    } else {
        show_window(app);
    }
}

pub fn quit(app: &AppHandle) {
    if let Some(st) = app.try_state::<crate::AppState>() {
        st.player.save_session();
    }
    app.exit(0);
}

fn on_menu(app: &AppHandle, id: &str) {
    let Some(st) = app.try_state::<crate::AppState>() else { return };
    match id {
        "toggle" => st.player.toggle(),
        "next" => st.player.next(),
        "prev" => st.player.previous(),
        "show" => show_window(app),
        "quit" => quit(app),
        "sleep:off" => stop_sleep(app),
        id => {
            if let Some(m) = id.strip_prefix("sleep:").and_then(|m| m.parse::<u32>().ok()) {
                start_sleep(app, m);
            }
        }
    }
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let (sleep_len, sleep_left, default_len) = with(|d| (d.sleep.as_ref().map(|s| s.len), d.sleep.as_ref().map(|s| minutes_left(s.end)), d.cfg.sleep_min)).unwrap_or((None, None, 30));
    let (labels, now_line, art, playing, loaded) = with(|d| {
        let line = d.now.track.as_ref().map(|(_, title, artist, album, _)| {
            let sub: Vec<&str> = [artist.as_deref(), album.as_deref()].into_iter().flatten().collect();
            (title.clone(), sub.join(" · "))
        });
        (d.labels.clone(), line, d.now.art.as_ref().map(|a| a.1.clone()), d.now.state == Some(Play::Playing), d.now.track.is_some())
    })
    .unwrap_or_else(|| (Labels::default(), None, None, false, false));
    let menu = Menu::new(app)?;
    // now-playing line: hidden when nothing is loaded (CR-15)
    if let Some((title, sub)) = now_line {
        menu.append(&IconMenuItem::with_id(app, "np", menu_text(&title), false, art, None::<&str>)?)?;
        if !sub.is_empty() {
            menu.append(&MenuItem::with_id(app, "np2", menu_text(&sub), false, None::<&str>)?)?;
        }
        menu.append(&PredefinedMenuItem::separator(app)?)?;
    }
    let toggle = if playing { &labels.pause } else { &labels.play };
    menu.append(&MenuItem::with_id(app, "toggle", format!("{toggle}\tSpace"), loaded, None::<&str>)?)?;
    menu.append(&MenuItem::with_id(app, "next", &labels.next, loaded, None::<&str>)?)?;
    menu.append(&MenuItem::with_id(app, "prev", &labels.previous, loaded, None::<&str>)?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    // Sleep timer › (CR-15): the time left while it runs, Off, then the lengths; the Settings default is marked
    let sleep = Submenu::with_id(app, "sleep", &labels.sleep, true)?;
    if let Some(left) = sleep_left {
        let text = digits(&labels.sleep_left.replace("{n}", &left.to_string()), labels.arabic_digits);
        sleep.append(&MenuItem::with_id(app, "sleep:left", text, false, None::<&str>)?)?;
        sleep.append(&PredefinedMenuItem::separator(app)?)?;
    }
    sleep.append(&CheckMenuItem::with_id(app, "sleep:off", &labels.sleep_off, true, sleep_len.is_none(), None::<&str>)?)?;
    for (i, m) in SLEEP_LENGTHS.iter().enumerate() {
        let base = labels.sleep_lens.get(i).cloned().unwrap_or_else(|| format!("{m} min"));
        let text = if *m == default_len { format!("{base} · {}", labels.sleep_default) } else { base };
        sleep.append(&CheckMenuItem::with_id(app, format!("sleep:{m}"), text, true, sleep_len == Some(*m), None::<&str>)?)?;
    }
    menu.append(&sleep)?;
    menu.append(&MenuItem::with_id(app, "show", &labels.show, true, None::<&str>)?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, "quit", &labels.quit, true, None::<&str>)?)?;
    Ok(menu)
}

fn minutes_left(end: Instant) -> u64 {
    end.saturating_duration_since(Instant::now()).as_secs().div_ceil(60)
}

fn digits(s: &str, arabic: bool) -> String {
    if !arabic {
        return s.into();
    }
    s.chars().map(|c| c.to_digit(10).and_then(|d| char::from_u32(0x0660 + d)).unwrap_or(c)).collect()
}

/// Sleep timer (CR-14): after `min` minutes pause; with "At the end" on, fade out over the last 10 seconds. The
/// volume the UI set is put back after the pause, so the next play starts at it.
fn start_sleep(app: &AppHandle, min: u32) {
    let Some(my_gen) = with(|d| {
        d.sleep_gen += 1;
        d.sleep = Some(Sleep { end: Instant::now() + Duration::from_secs(min as u64 * 60), len: min });
        d.sleep_gen
    }) else {
        return;
    };
    refresh(app);
    let app = app.clone();
    let _ = std::thread::Builder::new().name("sleep-timer".into()).spawn(move || {
        let mut faded = false;
        let mut shown = u64::MAX;
        loop {
            std::thread::sleep(Duration::from_millis(100));
            let Some(Some((end, fade))) = with(|d| (d.sleep_gen == my_gen).then(|| d.sleep.as_ref().map(|s| (s.end, d.cfg.sleep_fade))).flatten()) else {
                break;
            };
            let Some(st) = app.try_state::<crate::AppState>() else { break };
            let left = end.saturating_duration_since(Instant::now());
            if left.is_zero() {
                st.player.set_paused(true);
                std::thread::sleep(Duration::from_millis(400)); // let the output drain before the volume comes back
                st.player.fade(1.0);
                faded = false;
                with(|d| {
                    if d.sleep_gen == my_gen {
                        d.sleep = None;
                    }
                });
                let app2 = app.clone();
                let _ = app.run_on_main_thread(move || refresh(&app2));
                break;
            }
            if fade && left <= FADE {
                st.player.fade(left.as_secs_f32() / FADE.as_secs_f32());
                faded = true;
            }
            // the time left in the menu, once a minute
            let m = minutes_left(end);
            if m != shown {
                shown = m;
                let app2 = app.clone();
                let _ = app.run_on_main_thread(move || refresh(&app2));
            }
        }
        // stopped or replaced during the fade: full volume again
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
    refresh(app);
}

/// Menu text: `&` is the Win32 mnemonic marker, doubled to show as itself.
fn menu_text(s: &str) -> String {
    s.replace('&', "&&")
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
    if let Ok(menu) = build_menu(app) {
        let _ = t.set_menu(Some(menu));
    }
    if let Some(tip) = with(|d| tooltip(&d.labels, &d.now)) {
        let _ = t.set_tooltip(Some(tip));
    }
}

/// Player state → tray menu and tooltip, only when the track or play state changed (position ticks are ignored).
pub fn on_player(app: &AppHandle, s: &PlayerState) {
    let key = s.track.as_ref().map(|r| r.id);
    let Some((changed, track_changed)) = with(|d| {
        let old = (d.now.track.as_ref().map(|t| t.0), d.now.state);
        d.now.track = s.track.as_ref().map(|r| (r.id, r.title.clone(), r.artist.clone(), r.album.clone(), r.album_id));
        d.now.state = Some(s.state);
        (old != (key, Some(s.state)), old.0 != key)
    }) else {
        return;
    };
    if !changed {
        return;
    }
    let album = s.track.as_ref().and_then(|r| r.album_id);
    let have = with(|d| d.now.art.as_ref().map(|a| a.0)).flatten();
    if album.is_some() && album != have {
        request_art(app, album.unwrap_or_default());
    }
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
        crate::taskbar::set_playing(s2.state == Play::Playing, s2.track.is_some());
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

fn request_art(app: &AppHandle, album: i64) {
    let Some(svc) = crate::ART.get() else { return };
    let app = app.clone();
    svc.request(
        album,
        64,
        Box::new(move |reply| {
            let crate::art::Reply::Image(bytes) = reply else { return };
            let Some(img) = crate::art::decode(&bytes) else { return };
            let rgba = img.resize_to_fill(32, 32, image::imageops::FilterType::Triangle).to_rgba8();
            let (w, h) = rgba.dimensions();
            let image = Image::new_owned(rgba.into_raw(), w, h);
            with(|d| {
                if d.now.track.as_ref().and_then(|t| t.4) == Some(album) {
                    d.now.art = Some((album, image));
                }
            });
            let app2 = app.clone();
            let _ = app.run_on_main_thread(move || refresh(&app2));
        }),
    );
}

/// Settings › General and the menu labels from the UI (on start and on every change).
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
    crate::taskbar::configure(cfg.thumb_buttons, &l.previous, &l.play, &l.pause, &l.next);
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

    #[test]
    fn sleep_minutes_and_digits() {
        assert_eq!(minutes_left(Instant::now() + Duration::from_secs(90)), 2);
        assert_eq!(minutes_left(Instant::now()), 0);
        assert_eq!(digits("12 min", true), "١٢ min");
        assert_eq!(digits("12 min", false), "12 min");
    }
}
