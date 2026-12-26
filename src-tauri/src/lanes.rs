//! Where a command runs (cleanup phase 3, H11). The window's thread only passes commands on: one that reads the
//! library, touches the disk or rebuilds the index there freezes the whole app while it works.
//!
//! - `Window`: instant, or needs the window's thread.
//! - `Player`: play, seek, next and queue edits, one after another in the order they were given. Media keys, the
//!   taskbar buttons and the tray use the same line (`player`).
//! - `Write`: small changes to the user's data (ratings, favorites, playlists), in order.
//! - `Pool`: everything else, side by side. Pages ignore replies to an older request.
//! - `Own`: async commands, which leave the window's thread by themselves.

use std::sync::mpsc::{channel, Sender};
use std::sync::OnceLock;
use std::time::Duration;
use tauri::Manager;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lane {
    Window,
    Player,
    Write,
    Pool,
    Own,
}

const WINDOW: &[&str] = &[
    "prefs_file", "desktop_config", "sleep_state", "sleep_set", "sleep_add", "tray_menu_size", "tray_menu_sub", "tray_menu_hide", "tray_menu_show_app",
    "tray_menu_quit", "taskbar_icons", "taskbar_state", "taskbar_theme", "library_ready", "scan_pause", "rescan", "source_rescan",
    // straight to the engine: a volume drag never waits behind a track that is being opened
    "player_set_volume",
];
const PLAYER: &[&str] = &[
    "player_state", "player_play_view", "player_play_ids", "player_shuffle_ids", "player_shuffle_view", "player_play_group", "player_toggle", "player_set_paused",
    "player_seek", "player_next", "player_previous", "player_set_shuffle", "player_set_repeat", "player_set_queue_end", "player_set_output", "player_set_replaygain",
    "player_simulate_loss", "queue_jump", "queue_add", "queue_remove", "queue_clear", "queue_move",
];
const WRITE: &[&str] = &[
    "fav_set", "fav_restore", "rating_set", "rating_restore", "home_rediscover_refresh", "smart_set_sort", "smart_create", "smart_update", "smart_rename", "smart_delete",
    "smart_played", "playlist_played", "playlist_create", "playlist_rename", "playlist_delete", "playlist_add", "playlist_remove", "playlist_restore", "playlist_move",
    "pin_set", "pins_reorder",
];
const POOL: &[&str] = &[
    "player_outputs", "queue_view", "group_track_ids", "albums_query", "albums_rows", "albums_selection", "album_detail", "art_stats", "artists_query", "artists_rows",
    "artist_detail", "artist_albums", "library_search", "library_properties", "library_reveal", "library_reveal_removed", "library_missing", "library_relink",
    "favorites_overview", "favorites_query", "favorites_play_ids", "favorite_albums_query", "favorite_artists", "smart_names", "smart_detail", "smart_count",
    "smart_track_ids", "playlists_list", "playlist_detail", "playlist_rows", "playlist_rows_bin", "album_extra", "album_files", "artist_extra", "artist_tracks_sorted",
    "tracks_rows_bin", "playlist_extra", "playlist_order", "playlist_rows_at", "pins_list", "library_status", "library_query", "library_rows", "library_rows_bin",
    "library_ids", "library_follow", "browse_query", "browse_summary", "browse_groups", "browse_group", "album_heads", "track_genres", "source_add", "source_remove",
    "source_relocate", "source_impact",
];
const OWN: &[&str] = &[
    "art_cache_size", "art_cache_clear", "home_data", "most_played", "recently_added", "play_history", "track_lyrics", "favorites_summary", "favorites_loved", "habits",
    "habits_forgotten_ids", "userdata_export", "userdata_preview", "userdata_restore", "playlist_export", "playlist_import", "smart_list", "track_states",
    "library_remove_impact", "library_remove", "library_excluded", "library_restore", "library_removed_page", "library_removed_tracks", "library_restore_albums",
    "library_delete_impact", "library_delete_files", "library_drop",
];

/// The lane of a command; None: it is in no list (the test below fails, and it runs in the pool).
pub fn listed(cmd: &str) -> Option<Lane> {
    [(WINDOW, Lane::Window), (PLAYER, Lane::Player), (WRITE, Lane::Write), (POOL, Lane::Pool), (OWN, Lane::Own)].into_iter().find(|(l, _)| l.contains(&cmd)).map(|(_, l)| l)
}

type Task = Box<dyn FnOnce() + Send>;

/// One thread that runs tasks in the order they were posted.
pub struct Line(Sender<Task>);

impl Line {
    pub fn start(name: &str) -> Line {
        let (tx, rx) = channel::<Task>();
        let run = move || {
            while let Ok(task) = rx.recv() {
                // a task that panics (the hook logs it) must not end the line for the ones after it
                let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(task));
            }
        };
        std::thread::Builder::new().name(name.into()).spawn(run).expect("spawn command line");
        Line(tx)
    }

    pub fn post(&self, task: impl FnOnce() + Send + 'static) {
        let _ = self.0.send(Box::new(task));
    }

    /// Waits until everything posted so far has run, at most `max`.
    pub fn drain(&self, max: Duration) -> bool {
        let (tx, rx) = channel();
        self.post(move || {
            let _ = tx.send(());
        });
        rx.recv_timeout(max).is_ok()
    }
}

fn player_line() -> &'static Line {
    static LINE: OnceLock<Line> = OnceLock::new();
    LINE.get_or_init(|| Line::start("xcmp-player-commands"))
}

fn write_line() -> &'static Line {
    static LINE: OnceLock<Line> = OnceLock::new();
    LINE.get_or_init(|| Line::start("xcmp-user-data"))
}

/// Runs `run(invoke)` in the command's lane.
pub fn dispatch(invoke: tauri::ipc::Invoke, run: &std::sync::Arc<dyn Fn(tauri::ipc::Invoke) -> bool + Send + Sync>) -> bool {
    let lane = listed(invoke.message.command()).unwrap_or(Lane::Pool);
    if matches!(lane, Lane::Window | Lane::Own) {
        return run(invoke);
    }
    let run = run.clone();
    let task = move || {
        run(invoke);
    };
    match lane {
        Lane::Player => player_line().post(task),
        Lane::Write => write_line().post(task),
        _ => drop(tauri::async_runtime::spawn_blocking(task)),
    }
    true
}

/// A player command from outside the page (media keys, taskbar, tray, Open with, a drop), in line with the page's.
pub fn player(app: &tauri::AppHandle, f: impl FnOnce(&crate::player::Player) + Send + 'static) {
    let app = app.clone();
    player_line().post(move || {
        if let Some(st) = app.try_state::<crate::AppState>() {
            f(&st.player);
        }
    });
}

/// A small write to the user's data, in line with the page's.
pub fn write(f: impl FnOnce() + Send + 'static) {
    write_line().post(f);
}

/// Before the app quits: commands already given are carried out (a library that stays busy is not waited for longer).
pub fn finish() {
    player_line().drain(Duration::from_secs(3));
    write_line().drain(Duration::from_secs(8));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    #[test]
    fn every_command_has_one_lane() {
        let src = include_str!("lib.rs");
        let from = src.find("tauri::generate_handler![").unwrap() + "tauri::generate_handler![".len();
        let names: Vec<&str> = src[from..from + src[from..].find("])").unwrap()].split(',').map(|n| n.trim().rsplit("::").next().unwrap()).filter(|n| !n.is_empty()).collect();
        assert!(names.len() > 100, "{}", names.len());
        for n in &names {
            let lists = [WINDOW, PLAYER, WRITE, POOL, OWN].iter().filter(|l| l.contains(n)).count();
            assert_eq!(lists, 1, "{n}: put it in exactly one list in lanes.rs");
        }
        for n in [WINDOW, PLAYER, WRITE, POOL, OWN].concat() {
            assert!(names.contains(&n), "{n} is no command any more");
        }
    }

    /// Async commands leave the window's thread by themselves, every other one must be sent away: a command in `OWN`
    /// that is not async would run on the window's thread.
    #[test]
    fn own_commands_are_async() {
        let src = include_str!("lib.rs");
        for n in OWN {
            let at = src.find(&format!("fn {n}(")).unwrap_or_else(|| panic!("{n}"));
            let head = &src[src[..at].rfind("#[tauri::command").unwrap()..at];
            assert!(head.contains("async"), "{n}");
        }
    }

    #[test]
    fn a_line_keeps_the_order_and_survives_a_panic() {
        let line = Line::start("test-line");
        let seen = Arc::new(Mutex::new(Vec::new()));
        for i in 0..200 {
            let s = seen.clone();
            line.post(move || {
                if i == 50 {
                    panic!("test: one command fails");
                }
                if i % 40 == 0 {
                    std::thread::sleep(Duration::from_millis(5));
                }
                s.lock().unwrap().push(i);
            });
        }
        assert!(line.drain(Duration::from_secs(5)));
        assert_eq!(*seen.lock().unwrap(), (0..200).filter(|i| *i != 50).collect::<Vec<_>>());
    }

    #[test]
    fn draining_a_busy_line_gives_up() {
        let line = Line::start("test-busy");
        line.post(|| std::thread::sleep(Duration::from_millis(400)));
        assert!(!line.drain(Duration::from_millis(50)));
    }
}
