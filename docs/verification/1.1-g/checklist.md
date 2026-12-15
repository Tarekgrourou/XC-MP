# 1.1 Stage G gate: Windows integration (CR-14, CR-15 · G5 07–08)

Built 2026-12-07 on branch `1.1` (G1–G7). The gate is a manual run on Tarek's machine with the installer
(built here: `src-tauri/target/release/bundle/nsis/XC-MP_1.0.0-rc.2_x64-setup.exe`; the version bump is Stage H). Tick each line.

## Checked here (automatically)
- **Close to tray (G2):** Close hides the window and the app keeps running. Showing it again works. With Close = Quit, Close exits.
- **Open with (G7):** started with a WAV outside the library:
  - it plays as a temporary entry;
  - the rest of its folder is queued, named after the folder;
  - no heart and no "Your library" facts. Screenshot: `open-with-temp-entry.png`.
  - Folder order, M3U parsing and argument filtering have a unit test (`open.rs`).
- **Panic safety:** code that runs in Win32 callbacks (taskbar subclass, SMTC) skips a nested call instead of panicking.
  Panics in the Stage G worker threads (sleep timer, Open with, overlay cover) end only that thread and are logged.
- `cargo test --release --lib`: 62 passed. TS, style and string checks pass. The installer builds with the Open with hooks (makensis OK).

## Manual checklist (Tarek's machine)
**Settings › General (G1)**
- [ ] Window, Start-up and Sleep timer groups match G5 07.
- [ ] Start minimized is greyed unless Launch at sign-in and Show tray icon are both on.

**Tray (G2–G3)**
- [ ] The icon follows the taskbar theme: switch Windows between light and dark while the app runs.
- [ ] Left-click shows or hides the window.
- [ ] Right-click menu:
  - now-playing line (hidden when nothing is loaded);
  - Pause / Play, Next, Previous;
  - Sleep timer ›;
  - Show XC-MP;
  - Quit XC-MP.
- [ ] Tooltip "XC-MP · Playing · title – artist" (long titles cut).
- [ ] Turning Show tray icon off removes the icon, and Close then quits.

**Start-up**
- [ ] Launch at sign-in on → sign out and back in → XC-MP starts.
- [ ] With Start minimized on, it starts in the tray, paused.
- [ ] Turning Launch at sign-in off removes the Run entry.

**Sleep timer (G4)**
- [ ] Tray › Sleep timer › 15 min: the menu shows the time left.
- [ ] The last 10 s fade out, then playback pauses and the volume comes back.
- [ ] With "Fade out" off, playback pauses without a fade.
- [ ] Off cancels the timer.
- [ ] The default length is marked "· Default".

**Media keys + Windows media overlay (G5)**
- [ ] Play/Pause, Next and Previous keys work while another app has focus.
- [ ] The overlay (volume flyout or Win + A) shows title, artist, album and cover.
- [ ] Its buttons and seek work.
- [ ] Its play state follows the app.

**Taskbar thumbnail buttons (G6)**
- [ ] Hovering the taskbar button shows Previous · Play/Pause · Next.
- [ ] The icons are crisp at your display scale.
- [ ] Play/Pause swaps its icon and tooltip.
- [ ] The buttons are greyed while nothing is loaded.
- [ ] They disappear when "Taskbar thumbnail controls" is off.
- [ ] They come back after restarting Explorer.

**Open with (G7)** — after installing
- [ ] Right-click a FLAC › Open with: XC-MP is listed.
- [ ] Your default player is unchanged.
- [ ] Opening a library file plays it, and its folder is queued.
- [ ] Opening a file outside the library plays it with no heart or rating, and nothing is added to the library.
- [ ] With XC-MP already running, opening another file hands it to the open window (no second window) and brings it forward.
- [ ] An M3U/M3U8 plays its listed files in order.
- [ ] Uninstall removes XC-MP from Open with.

**rc.2 fixes (1.1.0-rc.2)** — on the installed rc.2, light and dark, English and Arabic
- [ ] rc2-1 · Select a track row, then hover another row: the selected row is one continuous fill, number cell included (Favorites › Top rated, Album, Playlist, Browse › Songs, album inline expand).
- [ ] rc2-2 · Favorites › Habits: Top albums show the ▶ on hover and play the album; title click, double-click and Enter open it. "Loved, not played" rows have hover, ▶ on the cover, ⋯ menu, and double-click or Enter plays.
- [ ] rc2-3 · Drop a file from outside your library folders: a "Dropped files" row appears in Sidebar › Sources and Settings › Library sources with the right count; Rescan keeps it; Remove… asks with the count. Adding the file's folder as a library folder moves it there (no duplicate).

## Known limits
- Temporary entries are gone after a restart: the restored queue skips them.
- Selecting several files in Explorer and choosing Open starts one hand-off per file, so the last file wins.
- Opus is not registered: there is no decoder yet. CUE is not registered (approved).
