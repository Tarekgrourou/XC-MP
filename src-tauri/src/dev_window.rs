// Where the window opens, and that it never takes the keyboard, while the app is being developed. Never in the
// installer: `ON` is false there, so none of this runs and the window opens as in `desktop::show_window`.
//
// On in debug builds (`npm run tauri dev`, `cargo build`) and in bench builds (the `dev-window` feature, which only
// tauri.bench.conf.json turns on; the gates run on those).
//   - opens on the second monitor, where it was last time (its own state file: the installed app keeps its place)
//   - shows without taking the focus
//   - XCMP_BACKGROUND (set by the gate scripts): the app's windows are never activated and open behind the others
use std::time::Duration;
use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow, WindowEvent, Wry};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

pub const ON: bool = cfg!(any(debug_assertions, feature = "dev-window"));

/// A moved window is written down this long after it came to rest.
const SETTLE: Duration = Duration::from_millis(400);

/// An automated run: no window of the app may take the focus, also not later on.
pub fn background() -> bool {
    ON && std::env::var_os("XCMP_BACKGROUND").is_some()
}

/// Test runs have a file of their own too, so a gate never moves the window you develop with.
pub fn state_file() -> &'static str {
    match (ON, background()) {
        (false, _) => tauri_plugin_window_state::DEFAULT_FILENAME,
        (true, false) => ".window-state-dev.json",
        (true, true) => ".window-state-test.json",
    }
}

/// Before the window is made: its page does not take the focus either once it is ready.
pub fn configure(config: &mut tauri::Config) {
    for w in &mut config.app.windows {
        w.focus = false;
    }
}

/// Tells the pages (main, mini) that they must not focus a window: src/modes/raise.ts.
pub fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("dev-window").js_init_script("window.__xcmpBackground = true;").build()
}

/// The installed app is open: a dev launch would hand over to it, bring it forward and quit. With files to open
/// that is what Open with does, so it stays.
#[cfg(windows)]
pub fn blocked(identifier: &str) -> bool {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenMutexW, SYNCHRONIZATION_SYNCHRONIZE};
    if std::env::args_os().len() > 1 {
        return false;
    }
    // the name tauri-plugin-single-instance gives its lock
    let name: Vec<u16> = format!("{identifier}-sim").encode_utf16().chain([0]).collect();
    // SAFETY: `name` ends in NUL and outlives the call; the handle is closed here
    unsafe {
        let h = OpenMutexW(SYNCHRONIZATION_SYNCHRONIZE, 0, name.as_ptr());
        !h.is_null() && CloseHandle(h) != 0
    }
}
#[cfg(not(windows))]
pub fn blocked(_: &str) -> bool {
    false
}

/// First show of the main window (still hidden, its last place already restored).
pub fn open(app: &AppHandle, flags: StateFlags) {
    let Some(w) = app.get_webview_window("main") else { return };
    if let Err(e) = to_second_monitor(&w) {
        log::warn!("dev window: {e}");
    }
    show_quiet(&w);
    remember(&w, flags);
}

/// Shows a window without activating it. tao shows with SW_SHOW or SW_MAXIMIZE, which both activate (also a window
/// with WS_EX_NOACTIVATE), so Windows is told no while it does.
pub fn show_quiet(w: &WebviewWindow) {
    let hold = NoActivate::new();
    let _ = w.show();
    if background() {
        to_back(w);
        // for the whole run: full screen, the mini player and dialogs would activate too
        std::mem::forget(hold);
    }
}

/// While it lives, no window of this thread can be activated (WH_CBT, HCBT_ACTIVATE).
#[cfg(windows)]
struct NoActivate(windows_sys::Win32::UI::WindowsAndMessaging::HHOOK);
#[cfg(windows)]
impl NoActivate {
    fn new() -> Self {
        use windows_sys::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
        use windows_sys::Win32::System::Threading::GetCurrentThreadId;
        use windows_sys::Win32::UI::WindowsAndMessaging::{CallNextHookEx, HCBT_ACTIVATE, SetWindowsHookExW, WH_CBT};
        unsafe extern "system" fn refuse(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
            if code == HCBT_ACTIVATE as i32 {
                return 1;
            }
            // SAFETY: passes on what Windows gave
            unsafe { CallNextHookEx(std::ptr::null_mut(), code, w, l) }
        }
        // SAFETY: a hook on this thread only, with a function that is always there
        NoActivate(unsafe { SetWindowsHookExW(WH_CBT, Some(refuse), std::ptr::null_mut(), GetCurrentThreadId()) })
    }
}
#[cfg(windows)]
impl Drop for NoActivate {
    fn drop(&mut self) {
        // SAFETY: the hook set in `new`; a null one is refused
        unsafe { windows_sys::Win32::UI::WindowsAndMessaging::UnhookWindowsHookEx(self.0) };
    }
}
#[cfg(not(windows))]
struct NoActivate;
#[cfg(not(windows))]
impl NoActivate {
    fn new() -> Self {
        NoActivate
    }
}

#[cfg(windows)]
fn to_back(w: &WebviewWindow) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{HWND_BOTTOM, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SetWindowPos};
    if let Ok(h) = w.hwnd() {
        // SAFETY: a live window of this app; only its place in the stack changes
        unsafe { SetWindowPos(h.0 as _, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE) };
    }
}
#[cfg(not(windows))]
fn to_back(_: &WebviewWindow) {}

fn to_second_monitor(w: &WebviewWindow) -> tauri::Result<()> {
    let Some(primary) = w.primary_monitor()? else { return Ok(()) };
    let all = w.available_monitors()?;
    let second: Vec<&Monitor> = all.iter().filter(|m| m.position() != primary.position()).collect();
    let (at, size) = (w.outer_position()?, w.outer_size()?);
    let areas: Vec<_> = second.iter().map(|m| (*m.position(), *m.size())).collect();
    if areas.iter().any(|(p, s)| holds(*p, *s, at, size)) {
        return Ok(());
    }
    // one monitor only: it opens there
    let Some(m) = second.first() else { return Ok(()) };
    let max = w.is_maximized()?;
    if max {
        w.unmaximize()?;
    }
    let area = m.work_area();
    let (to, fit) = centered(area.position, area.size, size);
    w.set_position(to)?;
    if fit != size {
        w.set_size(fit)?;
    }
    if max {
        w.maximize()?;
    }
    Ok(())
}

/// Is the middle of the window on this monitor? (A maximized window reaches a few pixels into the next one.)
fn holds(pos: PhysicalPosition<i32>, size: PhysicalSize<u32>, at: PhysicalPosition<i32>, win: PhysicalSize<u32>) -> bool {
    let (x, y) = (at.x + win.width as i32 / 2, at.y + win.height as i32 / 2);
    (pos.x..pos.x + size.width as i32).contains(&x) && (pos.y..pos.y + size.height as i32).contains(&y)
}

fn centered(pos: PhysicalPosition<i32>, area: PhysicalSize<u32>, win: PhysicalSize<u32>) -> (PhysicalPosition<i32>, PhysicalSize<u32>) {
    let fit = PhysicalSize::new(win.width.min(area.width), win.height.min(area.height));
    (PhysicalPosition::new(pos.x + (area.width - fit.width) as i32 / 2, pos.y + (area.height - fit.height) as i32 / 2), fit)
}

/// The window-state plugin writes its file when the app quits, but `tauri dev` kills the app to restart it: write it
/// when the window comes to rest.
fn remember(w: &WebviewWindow, flags: StateFlags) {
    let (tx, rx) = std::sync::mpsc::channel::<()>();
    w.on_window_event(move |e| {
        if let WindowEvent::Moved(_) | WindowEvent::Resized(_) = e {
            let _ = tx.send(());
        }
    });
    let app = w.app_handle().clone();
    let _ = std::thread::Builder::new().name("dev-window".into()).spawn(move || {
        while rx.recv().is_ok() {
            while rx.recv_timeout(SETTLE).is_ok() {}
            let app2 = app.clone();
            // on the main thread: the plugin's own move handler takes the same lock there
            let _ = app.run_on_main_thread(move || {
                if let Err(e) = app2.save_window_state(flags) {
                    log::warn!("dev window: {e}");
                }
            });
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECOND: (PhysicalPosition<i32>, PhysicalSize<u32>) = (PhysicalPosition::new(1920, -137), PhysicalSize::new(1920, 1080));

    #[test]
    fn a_window_belongs_to_the_monitor_under_its_middle() {
        let on = |x, y, w, h| holds(SECOND.0, SECOND.1, PhysicalPosition::new(x, y), PhysicalSize::new(w, h));
        assert!(on(2000, 0, 1440, 900));
        assert!(on(1912, -145, 1936, 1096), "maximized: 8 px over each edge");
        assert!(!on(-8, -8, 1936, 1096), "maximized on the first monitor");
        assert!(!on(900, 0, 1440, 900), "mostly on the first monitor");
    }

    #[test]
    fn moved_to_the_middle_and_never_larger_than_the_monitor() {
        assert_eq!(centered(SECOND.0, SECOND.1, PhysicalSize::new(1440, 900)), (PhysicalPosition::new(2160, -47), PhysicalSize::new(1440, 900)));
        assert_eq!(centered(SECOND.0, SECOND.1, PhysicalSize::new(2560, 1400)), (SECOND.0, SECOND.1));
    }
}
