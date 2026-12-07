// Media keys + the Windows media overlay (1.1 Stage G, decided 2026-12-04): System Media Transport Controls through
// souvlaki. Windows routes the keyboard's media keys to the SMTC session, so one handler covers both. The controls
// live on the main thread (WinRT objects of the main window); the player calls in through `update`.
use crate::audio::engine::State as Play;
use crate::player::PlayerState;
use souvlaki::{MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition, PlatformConfig};
use std::cell::RefCell;
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Manager};

thread_local! {
    static CONTROLS: RefCell<Option<MediaControls>> = const { RefCell::new(None) };
}

/// On the main thread, after the main window exists.
pub fn setup(app: &AppHandle) {
    let Some(w) = app.get_webview_window("main") else { return };
    let Ok(hwnd) = w.hwnd() else { return };
    let config = PlatformConfig { display_name: "XC-MP", dbus_name: "xcmp", hwnd: Some(hwnd.0 as *mut std::ffi::c_void) };
    let mut controls = match MediaControls::new(config) {
        Ok(c) => c,
        Err(e) => {
            log::warn!("media controls: {e:?}");
            return;
        }
    };
    let handle = app.clone();
    let attached = controls.attach(move |e: MediaControlEvent| {
        let Some(st) = handle.try_state::<crate::AppState>() else { return };
        match e {
            MediaControlEvent::Play => st.player.set_paused(false),
            MediaControlEvent::Pause | MediaControlEvent::Stop => st.player.set_paused(true),
            MediaControlEvent::Toggle => st.player.toggle(),
            MediaControlEvent::Next => st.player.next(),
            MediaControlEvent::Previous => st.player.previous(),
            MediaControlEvent::SetPosition(MediaPosition(d)) => st.player.seek(d.as_millis() as u64),
            _ => {}
        }
    });
    if let Err(e) = attached {
        log::warn!("media controls: {e:?}");
        return;
    }
    let _ = controls.set_playback(MediaPlayback::Stopped);
    CONTROLS.with(|c| *c.borrow_mut() = Some(controls));
}

/// Track or play state changed (called on the main thread). `cover` = a JPEG on disk for the overlay, once loaded.
pub fn update(s: &PlayerState, cover: Option<&PathBuf>, track_changed: bool) {
    CONTROLS.with(|c| {
        let Ok(mut c) = c.try_borrow_mut() else { return };
        let Some(controls) = c.as_mut() else { return };
        if track_changed {
            if let Some(t) = &s.track {
                let url = cover.map(|p| format!("file://{}", p.display()));
                let _ = controls.set_metadata(MediaMetadata {
                    title: Some(&t.title),
                    artist: t.artist.as_deref(),
                    album: t.album.as_deref(),
                    cover_url: url.as_deref(),
                    duration: Some(Duration::from_millis(s.duration_ms)),
                });
            }
        }
        let progress = Some(MediaPosition(Duration::from_millis(s.position_ms)));
        let playback = match (s.track.is_some(), s.state) {
            (false, _) | (_, Play::Stopped) => MediaPlayback::Stopped,
            (_, Play::Playing) => MediaPlayback::Playing { progress },
            (_, Play::Paused) => MediaPlayback::Paused { progress },
        };
        let _ = controls.set_playback(playback);
    });
}

/// The overlay's cover: set once the artwork for the playing album has been written to disk.
pub fn set_cover(s_title: &str, artist: Option<&str>, album: Option<&str>, duration_ms: u64, cover: &PathBuf) {
    CONTROLS.with(|c| {
        let Ok(mut c) = c.try_borrow_mut() else { return };
        let Some(controls) = c.as_mut() else { return };
        let url = format!("file://{}", cover.display());
        let _ = controls.set_metadata(MediaMetadata { title: Some(s_title), artist, album, cover_url: Some(&url), duration: Some(Duration::from_millis(duration_ms)) });
    });
}
