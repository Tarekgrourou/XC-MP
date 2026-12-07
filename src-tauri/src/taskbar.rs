// Taskbar thumbnail toolbar (1.1 Stage G, CR-15, G5 08): Previous · Play/Pause · Next under the taskbar preview.
// Raw Win32 on windows-sys: ITaskbarList3 is called through its vtable (only the two methods used are typed), the
// main window is subclassed for the button clicks (WM_COMMAND / THBN_CLICKED) and for "TaskbarButtonCreated" (sent
// when the taskbar button exists, again after Explorer restarts: the buttons are added then). The 16 px white icons
// are the sprite's, drawn by the UI and sent as RGBA (`taskbar_icons`). Everything runs on the main thread.
use std::cell::RefCell;
use std::ffi::c_void;
use std::sync::OnceLock;
use tauri::{AppHandle, Manager};
use windows_sys::core::{GUID, HRESULT};
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::Graphics::Gdi::{CreateBitmap, DeleteObject};
use windows_sys::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
use windows_sys::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass, THUMBBUTTON, THBF_DISABLED, THBF_ENABLED, THBF_HIDDEN, THBN_CLICKED, THB_FLAGS, THB_ICON, THB_TOOLTIP};
use windows_sys::Win32::UI::WindowsAndMessaging::{CreateIconIndirect, DestroyIcon, RegisterWindowMessageW, HICON, ICONINFO, WM_COMMAND};

const CLSID_TASKBAR_LIST: GUID = GUID::from_u128(0x56fdf344_fd6d_11d0_958a_006097c9a090);
const IID_ITASKBAR_LIST3: GUID = GUID::from_u128(0xea1afb91_9e28_4b86_90e9_9e9f8a5eefaf);
const ID_PREV: u32 = 1;
const ID_TOGGLE: u32 = 2;
const ID_NEXT: u32 = 3;

type Fn0 = unsafe extern "system" fn(*mut c_void) -> HRESULT;
type ThumbFn = unsafe extern "system" fn(*mut c_void, HWND, u32, *const THUMBBUTTON) -> HRESULT;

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
    fn add(&self, hwnd: HWND, b: &[THUMBBUTTON; 3]) -> HRESULT {
        unsafe { ((*self.vtbl()).thumb_bar_add_buttons)(self.0 as *mut c_void, hwnd, 3, b.as_ptr()) }
    }
    fn update(&self, hwnd: HWND, b: &[THUMBBUTTON; 3]) -> HRESULT {
        unsafe { ((*self.vtbl()).thumb_bar_update_buttons)(self.0 as *mut c_void, hwnd, 3, b.as_ptr()) }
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
}

impl Drop for Icons {
    fn drop(&mut self) {
        for h in [self.prev, self.play, self.pause, self.next] {
            if !h.is_null() {
                unsafe { DestroyIcon(h) };
            }
        }
    }
}

struct Bar {
    hwnd: HWND,
    list: Option<List>,
    added: bool,
    icons: Icons,
    show: bool,
    playing: bool,
    loaded: bool,
    tips: [String; 4], // previous, play, pause, next
}

thread_local! {
    static BAR: RefCell<Option<Bar>> = const { RefCell::new(None) };
}
static APP: OnceLock<AppHandle> = OnceLock::new();
static CREATED_MSG: OnceLock<u32> = OnceLock::new();

/// Main thread, before the main window first shows.
pub fn setup(app: &AppHandle, show: bool) {
    let Some(w) = app.get_webview_window("main") else { return };
    let Ok(hwnd) = w.hwnd() else { return };
    let hwnd = hwnd.0 as HWND;
    let _ = APP.set(app.clone());
    let name: Vec<u16> = "TaskbarButtonCreated\0".encode_utf16().collect();
    let _ = CREATED_MSG.set(unsafe { RegisterWindowMessageW(name.as_ptr()) });
    BAR.with(|b| {
        *b.borrow_mut() = Some(Bar {
            hwnd,
            list: None,
            added: false,
            icons: Icons::default(),
            show,
            playing: false,
            loaded: false,
            tips: ["Previous".into(), "Play".into(), "Pause".into(), "Next".into()],
        })
    });
    if unsafe { SetWindowSubclass(hwnd, Some(subclass), 0x584d, 0) } == 0 {
        log::warn!("taskbar: subclass failed");
    }
}

unsafe extern "system" fn subclass(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM, _id: usize, _data: usize) -> LRESULT {
    if Some(&msg) == CREATED_MSG.get() {
        // a new taskbar button (first show, or Explorer restarted): the buttons go on again
        BAR.with(|b| {
            if let Some(bar) = b.try_borrow_mut().ok().as_deref_mut().and_then(Option::as_mut) {
                bar.list = List::create();
                bar.added = false;
            }
        });
        sync();
    } else if msg == WM_COMMAND && ((wp >> 16) & 0xffff) as u32 == THBN_CLICKED {
        let id = (wp & 0xffff) as u32;
        if let Some(st) = APP.get().and_then(|a| a.try_state::<crate::AppState>()) {
            match id {
                ID_PREV => st.player.previous(),
                ID_TOGGLE => st.player.toggle(),
                ID_NEXT => st.player.next(),
                _ => {}
            }
        }
        return 0;
    }
    unsafe { DefSubclassProc(hwnd, msg, wp, lp) }
}

fn tip(s: &str) -> [u16; 260] {
    let mut out = [0u16; 260];
    for (i, u) in s.encode_utf16().take(259).enumerate() {
        out[i] = u;
    }
    out
}

/// Add or update the three buttons from the current state.
fn sync() {
    BAR.with(|b| {
        // a message sent to the window while the bar is in use (re-entry): skip rather than panic in a callback
        let Ok(mut b) = b.try_borrow_mut() else { return };
        let Some(bar) = b.as_mut() else { return };
        let Some(list) = bar.list.as_ref() else { return };
        // hidden when the setting is off; greyed while nothing is loaded
        let flags = if !bar.show {
            THBF_HIDDEN
        } else if bar.loaded {
            THBF_ENABLED
        } else {
            THBF_DISABLED
        };
        let button = |id: u32, icon: HICON, t: &str| THUMBBUTTON { dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS, iId: id, iBitmap: 0, hIcon: icon, szTip: tip(t), dwFlags: flags };
        let (toggle_icon, toggle_tip) = if bar.playing { (bar.icons.pause, &bar.tips[2]) } else { (bar.icons.play, &bar.tips[1]) };
        let buttons = [button(ID_PREV, bar.icons.prev, &bar.tips[0]), button(ID_TOGGLE, toggle_icon, toggle_tip), button(ID_NEXT, bar.icons.next, &bar.tips[3])];
        let hr = if bar.added { list.update(bar.hwnd, &buttons) } else { list.add(bar.hwnd, &buttons) };
        if hr >= 0 {
            bar.added = true;
        } else {
            log::warn!("taskbar buttons: {hr:#x}");
        }
    });
}

/// Settings › General › Taskbar thumbnail controls, and the tooltips in the interface language.
pub fn configure(show: bool, previous: &str, play: &str, pause: &str, next: &str) {
    BAR.with(|b| {
        if let Some(bar) = b.try_borrow_mut().ok().as_deref_mut().and_then(Option::as_mut) {
            bar.show = show;
            bar.tips = [previous.into(), play.into(), pause.into(), next.into()];
        }
    });
    sync();
}

/// Play/Pause swaps icon and tooltip with the play state.
pub fn set_playing(playing: bool, loaded: bool) {
    let changed = BAR.with(|b| {
        b.try_borrow_mut().ok().as_deref_mut().and_then(Option::as_mut).is_some_and(|bar| {
            let c = bar.playing != playing || bar.loaded != loaded;
            bar.playing = playing;
            bar.loaded = loaded;
            c
        })
    });
    if changed {
        sync();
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

/// The sprite's prev / play / pause / next, drawn white by the UI at the small-icon size for its DPI.
#[tauri::command]
pub fn taskbar_icons(app: AppHandle, size: u32, prev: Vec<u8>, play: Vec<u8>, pause: Vec<u8>, next: Vec<u8>) {
    let _ = app.run_on_main_thread(move || {
        BAR.with(|b| {
            if let Some(bar) = b.try_borrow_mut().ok().as_deref_mut().and_then(Option::as_mut) {
                bar.icons = Icons { prev: icon(size, &prev), play: icon(size, &play), pause: icon(size, &pause), next: icon(size, &next) };
            }
        });
        sync();
    });
}
