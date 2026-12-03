# Stage 6 · packaging

2026-12-03. Shipping build `npx tauri build`; behaviour checks on the release bench build with a throwaway copy of
the 100k DB (`scripts/csp-gate.mjs`, `scripts/stage6-gate.mjs`).

## Installer
| | |
|---|---|
| File | `src-tauri/target/release/bundle/nsis/XC-MP_1.0.0-rc.1_x64-setup.exe` |
| Size | 6.82 MiB (7,156,503 bytes); was 9.62 MiB before the dev tools were left out |
| Version | 1.0.0-rc.1 (NSIS accepts the pre-release tag) |
| Install mode | per-user, `%LOCALAPPDATA%\XC-MP`, no admin prompt; Apps entry "XC-MP 1.0.0-rc.1" |
| Silent install time | 1.9–2.1 s |
| WebView2 | embedded bootstrapper, silent; runs only when WebView2 is missing |
| Signing | none: Windows shows "unknown publisher" (SmartScreen) |
| Uninstall | removes the app and the Apps entry; library data and logs kept byte for byte. Tauri's "Delete the application data" checkbox (unticked) removes `%APPDATA%` and `%LOCALAPPDATA%\com.xcmp.desktop` |

## Installed app (this PC, not a clean machine)
- Fresh DB and fresh WebView folder: S-01 "Add your music" in 895–993 ms from launch to the shell.
- No bench hooks in the shipping build (`__xcmpSetPrefs` undefined).
- About: "Version 1.0.0-rc.1", library data folder, logs folder, "Logs stay on this computer" (`installed-about.png`).

## CSP (release build)
- No violations from page load through Albums and Arabic. The one violation before the fix was the sprite's inline
  `style`.
- `xcart://` artwork loads in the Albums grid. 16 of the 37 cards have a cover; the others show the disc
  placeholder, which is not a CSP block.
- IBM Plex Sans and IBM Plex Sans Arabic both load. `document.fonts.check` passes on Arabic text, and the Arabic
  interface renders RTL (`csp-albums-en.png`, `csp-albums-ar.png`).

## Logs and crashes
| Check | Result |
|---|---|
| Log file | `%LOCALAPPDATA%\com.xcmp.desktop\logs\xcmp.log`, info and above, 1 MB × 3 rotation, file target only |
| Start line | `XC-MP 1.0.0-rc.1 starting` |
| Forced panic (`XCMP_TEST_PANIC=1`) | logged with thread, location and backtrace; the app kept running |
| Frontend error | `[ui] Uncaught Error: stage6-ui-test` logged |
| Scan | one line per source with its stats |
| Prefs isolation | gate runs no longer touch the real `prefs.json` (own file next to the throwaway DB) |

## Clean-machine check
**Not done.** Windows Sandbox is not enabled on this PC. Windows 11 Pro supports it, but enabling it needs admin
rights and a reboot. Checklist for Tarek (Sandbox, second user account or VM):
1. Run the installer: no admin prompt; SmartScreen shows "unknown publisher"; WebView2 is present or gets installed.
2. First launch shows S-01 in about 1 s.
3. Add a folder, the scan finishes, a FLAC plays and the device name shows.
4. Restart: the library is still there and playback is paused.
5. Settings › About shows the version and both folders; `xcmp.log` exists there.
6. Uninstall once with the checkbox unticked (data stays) and once ticked (data removed).

## Found and fixed during Stage 6
- The installer shipped `scanbench.exe` and `playtest.exe`. They now sit behind the `dev-tools` feature.
- Gate runs wrote the user's real `prefs.json` (theme, language, mute) since prefs moved to the store. The library
  DB was never affected.
- Symphonia panics on a broken file are now an unplayable file (S-07), not a dead audio thread.
