//! Ambient (1.5 CR-58): keeps the screen on while it shows (N23), and the clock's 12 or 24 hours.
//! The request belongs to the process, not to a thread: Tauri commands run on different ones. Windows drops it by
//! itself when the app ends, however it ends.
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

static AWAKE: Mutex<Option<Request>> = Mutex::new(None);
/// Ambient is open, music plays and the setting is on: what the page says.
static WANTED: AtomicBool = AtomicBool::new(false);

/// Ask Windows to keep the screen on, or take that back. Asking twice holds one request.
pub fn set_awake(on: bool) -> bool {
    let mut held = AWAKE.lock().unwrap_or_else(|e| e.into_inner());
    if on && held.is_none() {
        *held = Request::new();
    } else if !on {
        *held = None;
    }
    held.is_some()
}

/// Keep the screen on if the page wants it and the main window can be seen. The page isn't told when its window goes
/// to the tray, so this is decided here, again whenever the window is shown, hidden, minimized or focused.
pub fn refresh(app: &AppHandle) -> bool {
    let seen = || app.get_webview_window("main").is_some_and(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false));
    set_awake(WANTED.load(Ordering::SeqCst) && seen())
}

/// true: the screen is kept on now.
#[tauri::command]
pub fn ambient_awake(app: AppHandle, on: bool) -> bool {
    WANTED.store(on, Ordering::SeqCst);
    refresh(&app)
}

/// Windows › Settings › Time › Short time: 24 hours?
#[tauri::command]
pub fn clock_24h() -> bool {
    short_time().is_none_or(|f| is_24h(&f))
}

/// "HH:mm" and "H:mm" are 24 hours, "h:mm tt" is 12. Quoted text is not part of the pattern ("H'h'mm").
fn is_24h(format: &str) -> bool {
    format.split('\'').step_by(2).any(|part| part.contains('H'))
}

#[cfg(windows)]
fn short_time() -> Option<String> {
    use windows_sys::Win32::Globalization::{GetLocaleInfoEx, LOCALE_SSHORTTIME};
    let mut buf = [0u16; 80];
    // SAFETY: null is the user's locale; the buffer and its length belong together
    let n = unsafe { GetLocaleInfoEx(std::ptr::null(), LOCALE_SSHORTTIME, buf.as_mut_ptr(), buf.len() as i32) };
    (n > 1).then(|| String::from_utf16_lossy(&buf[..n as usize - 1]))
}
#[cfg(not(windows))]
fn short_time() -> Option<String> {
    None
}

/// One power request, "display required". Dropping it takes it back.
struct Request(#[cfg(windows)] usize);

#[cfg(windows)]
impl Request {
    fn new() -> Option<Self> {
        use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
        use windows_sys::Win32::System::Power::{PowerCreateRequest, PowerRequestDisplayRequired, PowerSetRequest};
        use windows_sys::Win32::System::Threading::{REASON_CONTEXT, REASON_CONTEXT_0};
        const VERSION: u32 = 0; // POWER_REQUEST_CONTEXT_VERSION
        const SIMPLE_STRING: u32 = 1; // POWER_REQUEST_CONTEXT_SIMPLE_STRING
        // shown by `powercfg /requests`
        let mut why: Vec<u16> = "XC-MP Ambient is open and music is playing\0".encode_utf16().collect();
        let context = REASON_CONTEXT { Version: VERSION, Flags: SIMPLE_STRING, Reason: REASON_CONTEXT_0 { SimpleReasonString: why.as_mut_ptr() } };
        // SAFETY: Windows copies the context; the handle is checked and closed once
        unsafe {
            let h = PowerCreateRequest(&context);
            if h.is_null() || h == INVALID_HANDLE_VALUE {
                log::warn!("keep the screen on: no request");
                return None;
            }
            if PowerSetRequest(h, PowerRequestDisplayRequired) == 0 {
                log::warn!("keep the screen on: refused");
                CloseHandle(h);
                return None;
            }
            Some(Request(h as usize))
        }
    }
}
#[cfg(windows)]
impl Drop for Request {
    fn drop(&mut self) {
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::Power::{PowerClearRequest, PowerRequestDisplayRequired};
        // SAFETY: the handle made in `new`, closed here only
        unsafe {
            PowerClearRequest(self.0 as _, PowerRequestDisplayRequired);
            CloseHandle(self.0 as _);
        }
    }
}
#[cfg(not(windows))]
impl Request {
    fn new() -> Option<Self> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hours_from_the_short_time_format() {
        for f in ["HH:mm", "H:mm", "H'h'mm"] {
            assert!(is_24h(f), "{f}");
        }
        for f in ["h:mm tt", "hh:mm tt", "tt h:mm", "h'H'mm"] {
            assert!(!is_24h(f), "{f}");
        }
    }

    #[cfg(windows)]
    #[test]
    fn one_request_taken_back_at_once() {
        assert!(set_awake(true));
        assert!(set_awake(true));
        assert!(!set_awake(false));
        assert!(!set_awake(false));
        assert!(set_awake(true));
        assert!(!set_awake(false));
    }
}
