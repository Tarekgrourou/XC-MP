# Stage 6 plan · packaging (draft, waiting for Tarek's approval)

2026-12-03. Goal: one Windows installer that a person with a clean Windows 11 PC can run, open the app, add a folder and
play FLAC. No new screens. Anything that needs a design is a change request (marked **CR**).

## Where things stand
- `tauri.conf.json`: version 0.1.0, identifier `com.xcmp.desktop`, bundle targets `all`, `csp: null`.
- `src-tauri/icons/` holds the default Tauri icons. The frozen design package has no app icon.
- Logging: 7 `eprintln!` lines (engine and bench bins), nothing written to disk. No panic hook. Release profile
  `panic = "unwind"` (a tag-parse panic is caught per file).
- Settings › About shows the icon, "XC-MP", "Version {v}" (from Tauri) and one line of body text.
- Library DB and artwork live in `%APPDATA%\com.xcmp.desktop\`.

## Steps (one commit each)
1. **Release config.** Keep `tauri.bench.conf.json` for gates and make the main config the shipping one:
   - Version comes from `package.json` (one source).
   - A real CSP instead of `null`: self, the asset protocol for artwork, no remote origins.
   - Devtools off.
   - Bundle target NSIS only. MSI needs WiX and a per-machine install, so it is left out.
2. **Installer (NSIS).** Per-user install, no admin prompt. Start menu shortcut, uninstaller in Apps.
   - The uninstaller keeps the library DB and artwork by default, with a "Remove my library data" checkbox.
3. **WebView2 requirement.** Windows 11 always has it; some Windows 10 PCs don't. Recommended:
   `webviewInstallMode: embedBootstrapper`, about +2 MB, installs WebView2 when it is missing and needs internet only
   then. Alternatives:
   - `downloadBootstrapper`: smallest installer, but it always needs internet when WebView2 is missing.
   - `offlineInstaller`: about +130 MB.
4. **App icon.** Generate every size with `npx tauri icon` from one 1024 × 1024 source.
   - **CR:** the design package has no app icon. I need the source from you; I won't draw one.
5. **Logs.** `%LOCALAPPDATA%\com.xcmp.desktop\logs\xcmp.log`, rotating at 1 MB with 3 files kept, never sent anywhere.
   - Content: Rust info/warn/error (scan summary, device changes, decode errors with the file path), plus frontend
     `window.onerror` and `unhandledrejection` through one command.
   - Dependency choice: `tauri-plugin-log` (one new dependency) or a small hand-written file writer with no new
     crate. Recommended: the plugin, because it handles rotation and the frontend bridge.
6. **Crash handling.**
   - A Rust panic hook writes the message, thread, location and backtrace to `logs\crash-<time>.log`.
   - A panic on the audio thread pauses playback through the existing S-10 path instead of taking the app down.
   - A React error boundary logs and reloads the view once. There is no crash screen in the design, so no new UI.
     **CR** if you want a visible crash message.
   - No telemetry, no upload.
7. **Version and About.**
   - Set the version to 1.0.0 at release.
   - About keeps its current layout. The prototype also has rows ("Audio engine" and others); I'll check them
     against the registry and add only what the registry lists.
   - "Open logs folder" is not in the design, so it waits for v1.1 (**CR**) unless you approve it now.
8. **First-run check on a clean machine.** Windows Sandbox (Windows 11 Pro has it; you enable the feature once).
   Checklist:
   - The installer runs with no admin prompt.
   - WebView2 is present or gets installed.
   - First launch shows S-01 (empty library).
   - Add a folder, the scan finishes, a FLAC plays, the device name shows.
   - Restart: the library is kept and playback is paused.
   - Uninstall works with both checkbox settings.
   - Optional: a Windows 10 VM without WebView2, for the bootstrapper path.

## Gate
- Installer size and install time.
- Cold start to first paint on the installed build.
- Memory at idle.
- The sandbox checklist with screenshots, including one in Arabic and one dark.
- A forced panic produces a crash log, and the app keeps running or restarts cleanly.
- The log rotates.

## Decisions I need from you
1. App icon source (CR, step 4).
2. Code signing: unsigned means a SmartScreen "unknown publisher" warning. A certificate is a cost decision; it can
   come after v1.
3. WebView2 mode: embedBootstrapper (recommended) or another.
4. Logging: `tauri-plugin-log` (new dependency) or hand-written.
5. Uninstall keeps library data by default: yes or no.
6. An auto-updater is out of v1 unless you say otherwise.
