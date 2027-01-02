# XC-MP 1.5 · What needs Rust or Windows

| Id | For | Stage |
|---|---|---|
| N19, N20, N21 | the setup, its engine and its test | I1 |
| N22 | device type and adapter name | P |
| N23 | keep the screen on | M |
| N24 | artist pictures | A |
| N25 | file-type icons | L |

UI only: CR-51, CR-56, CR-58 (except N23), CR-59, CR-60, F-6.

## N19 · `XC-MP-Setup-1.5.0.exe`
A second, tiny Tauri app that carries the normal NSIS installer inside it and runs it silently. NSIS keeps doing what it does well: files, registry, Start menu, uninstaller, "Open with".

**Why this way.** NSIS pages can only take a side picture, a header and an icon. Drawing a whole window in NSIS means bitmaps per screen scale. A Tauri window reuses our tokens, fonts and CSS, and adds no new technology to the project. **Cost:** the download grows by the size of a small Tauri app. That size is not known yet. Report it in stage I1. Stop and tell Tek if the total passes 20 MB (today: 7.7 MB).

**Where**
- `src-setup/`: Rust crate, product "XC-MP Setup", identifier `com.xcmp.setup`, `bundle.active = false`. Same dependency versions as the app. Only crates the app already uses.
- `setup/`: the page. Plain TypeScript, no React, its own small Vite config, the generated token CSS and the bundled fonts.
- `npm run setup:build`: 1) `tauri build` for the app, 2) checks the NSIS file's version equals `package.json`, 3) builds the setup with that file embedded (`include_bytes!`, path from `build.rs`; no file = build error), 4) writes `src-tauri/target/release/bundle/setup/XC-MP-Setup-<version>.exe` and prints its size and SHA-256.

**Before any window**
1. Any argument that starts with `/` (`/S`, `/P`, `/UPDATE`…): run the inner installer with the same arguments, wait, return its exit code. No window.
2. WebView2 missing, or the window can't be created: run the inner installer normally. It shows its own windows (CR-52) and installs WebView2.

**Reading what's installed:** `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\XC-MP`: `DisplayVersion`, `InstallLocation` (stored in quotes), `MainBinaryName`. If the exe isn't there, treat it as a first install with that folder. Compare versions as semver, rc included.

**Running the inner installer**
- Unpack to a new folder with a random name in `%TEMP%`. Create the file new, then hold it open so nothing can replace it while it runs.
- Before starting: can the folder be created and written, and is there space? If not: Folder refused. Remove an empty folder the test made.
- Is the app running? Ask the Restart Manager about the installed exe, as Tauri's `process.nsh` does. If yes: App is open. Nothing is closed before the person agrees. The silent installer then closes the app itself.
- Arguments by case:

| Case | Arguments |
|---|---|
| First install, shortcut on | `/S /D=<folder>` |
| First install, shortcut off | `/S /NODESKTOP /D=<folder>` |
| Update, or older setup | `/S /UPDATE /D=<folder>` (keeps the shortcuts as they are) |
| Install again | `/S /D=<folder>`, with `/NODESKTOP` if the desktop shortcut is missing |

- **`/D=` must be last and must not be quoted, even with spaces in the path.** Use `raw_arg`. Test a folder with a space and one with Arabic letters.
- Don't use `/NS` for "no desktop shortcut": in Tauri it removes the Start menu shortcut too.
- Success = exit code 0, **and** the registry shows this version, **and** the exe exists. Anything else is Failed, with the code.
- Never kill the inner installer.

**After**
- Open XC-MP: never start it as administrator, even if the setup was.
- Log to `%TEMP%\XC-MP-Setup.log` (steps, paths, exit code). Show log opens it.
- Keep the setup's own WebView2 data in the same temp folder. Delete the folder on exit. If it is locked, the next setup run removes leftovers older than a day, only folders with our prefix.
- One setup at a time: a second start brings the first to the front.
- The setup never touches `%APPDATA%\com.xcmp.desktop`.

**Unchanged:** the file is not signed, so Windows SmartScreen still warns about it **before** this window appears.

## N20 · `/NODESKTOP` in `nsis/hooks.nsh`
In silent mode Tauri always makes a desktop shortcut. At the end of `NSIS_HOOK_POSTINSTALL`: if the command line has `/NODESKTOP`, delete `$DESKTOP\${PRODUCTNAME}.lnk`. Save and restore the registers you use. The existing "Open with" lines don't change.

## N21 · Clean-machine test in GitHub Actions
The installer has never been run on a clean machine, and running it on Tek's PC replaces the real app. GitHub's `windows-latest` runner is a clean machine.
- New workflow `setup-check.yml`, started by hand (`workflow_dispatch`). `contents: read`, no secrets, nothing published.
- The setup's install code is tested by Rust integration tests that refuse to run unless `GITHUB_ACTIONS=true`.

| # | Test | Expect |
|---|---|---|
| 1 | First install, default folder | exit 0, exe, registry version, Start menu and desktop shortcuts, "Open with" entries |
| 2 | First install, shortcut off | no desktop shortcut, Start menu shortcut there |
| 3 | Folder with a space, folder with Arabic letters | installed there |
| 4 | 1.4.0, then update (build 1.4.0 from its tag or commit; don't store the file in the repo) | new version, same folder, a desktop shortcut the user deleted doesn't come back |
| 5 | Install again with the Start menu shortcut deleted | it is back |
| 6 | App running | reported as open, and not closed before the person agrees |
| 7 | Folder without write access | Folder refused, nothing left behind |
| 8 | `/S` passed to the outer file | no window, same exit code |
| 9 | A file in `%APPDATA%\com.xcmp.desktop` before an update | unchanged after |
| 10 | File types (N25): first install, then update from 1.4.0 | the nine new types are listed in "Open with", `XCMP.Audio` still opens the app, no default was changed |
| 11 | Uninstall, silent | exe, shortcuts and "Open with" entries gone, `%APPDATA%` data kept |

The window itself is checked on Tek's PC with a fake engine (`npm run setup:dev`, `?state=ready|update|…`). It installs nothing.

## N22 · Device type and adapter name
`DeviceInfo` in `src-tauri/src/audio/output.rs` has only id, name and isDefault. Add two optional fields:
- `adapter`: from cpal 0.18 `DeviceDescription::driver()`.
- `kind`: `speakers | headphones | hdmi | digital | other`, from `device_type()` and `interface_type()`.
- `label`: the Windows name without the adapter: if `name` ends with ` (adapter)`, cut exactly that. This works in every Windows language.

cpal already reads these from Windows, so **no new dependency**. Checked in cpal's source, not on a real device: the first step of stage P prints them for every device on this PC. If a field is empty or wrong, show the full name with the speaker icon, and tell Tek.
The saved output is still matched by id only.

## N23 · Keep the screen on
A command `ambient_awake(on)`. Use a Windows power request (`PowerCreateRequest`, `PowerSetRequest` with `PowerRequestDisplayRequired`), not `SetThreadExecutionState`: that one belongs to a thread, and Tauri commands run on different ones. It needs one more feature of `windows-sys`, `Win32_System_Power`. No new crate.
- On only while all three are true: Ambient open, music playing, the setting is on.
- Released on pause, on leaving, when the window closes, and by Windows itself if the app crashes. Check with `powercfg /requests`.

## N24 · Artist pictures
**Database: version 11 to 12**, one new table. Back up first, as the earlier steps do.
```
artist_pictures(fold TEXT PRIMARY KEY, kind TEXT NOT NULL, value TEXT NOT NULL, colors TEXT, updated_at INTEGER NOT NULL)
```
| kind | value | colors |
|---|---|---|
| `art` | `01` to `12` | four hex values, kept as they were on Save |
| `album` | the album's `gkey`, like `fav_albums` | |
| `file` | the stored file's name | |

No row = initials. The key is `fold`, like `fav_artists`, so a rescan doesn't lose it.

- **Retag:** `carry.rs` moves `fav_artists` when an artist's name changes. Move this table the same way. If both names have a picture, the new name's stays.
- **Own file:** decode off the UI thread with the `image` crate we have. Refuse files over 64 MB or over 12,000 px on a side before decoding. Apply the EXIF rotation, crop to the centre square, scale to 512 px, save as JPEG 90 (PNG if it has transparency) in `<app data>/artist-pictures/<hash>.<ext>`. Write to a temp file, then rename. Delete files that no row uses at start-up, not at once, so Cancel and undo are safe.
- **Showing it:** the picture goes through the existing `xcart` protocol with its own path (`/artist/<file>`), same size rules and cache. That protocol reads a number from the end of the path today, so the new path is checked first. Accept only names that exist in the table: no path from the page reaches the disk.
- **The list:** the page loads all rows once (there are few) and keeps them in a map, updated by an event after Save. No query per row. `ArtistAvatar` gets only the name today and needs the artist's id or fold: show in the plan how each of its callers has it.
- **Artwork colours:** four colours from the artist's covers: paper, ink, main, second = `--a1` to `--a4` in the SVG files. The method used for the drawings is in `brand/artist-art/palette.py`. Port the idea, not the code: cluster the cover at 80 px into 12 colours, take the lightest, darkest and most vivid, and the one furthest from those three, then move each into its lightness band (paper .78–.93, ink .10–.24, main .40–.62, second .50–.74). Use the album with the most plays, else the newest. Main and ink, and main and paper, need 1.8:1 or more, else use the default colours. Compute when the window opens, at most 150 ms.
- **Export and restore:** `userdata.rs` › `Export` gets `artist_pictures` with `#[serde(default)]`, so older files still load. Own pictures go inside as base64. An older app ignores the field. Report how much 50 pictures add to the file.

Tests: v11 → v12 on a real copy, an interrupted upgrade (the existing test that stops at each step), retag, export and restore, a path with `..` in the protocol.

## N25 · File types in `nsis/hooks.nsh`
Today eight audio endings share `XCMP.Audio` and two share `XCMP.Playlist`, both with the app icon.
- Ship the nine `.ico` files as bundle resources. Confirm in the plan where NSIS puts them under `$INSTDIR`.
- One class per type with its own name and `DefaultIcon`: `XCMP.flac`, `.wav`, `.aiff` (also for `.aif`), `.mp3`, `.m4a`, `.aac`, `.ogg`, `.m3u`, `.m3u8`. Names: "FLAC audio", "WAV audio", … "M3U playlist".
- `OpenWithProgids` of each ending lists the new class. Remove the old value there, so XC-MP doesn't appear twice.
- **Keep the classes `XCMP.Audio` and `XCMP.Playlist`** with their open command. People who chose XC-MP in 1.4 have that name stored by Windows; deleting it would reset their choice.
- Never write the ending's own default value or `UserChoice`. Keep `SHChangeNotify` at the end.
- Uninstall removes all eleven classes and every `OpenWithProgids` value, old and new.

This is from reading, not tested on Windows. The first check is the risky one: on the GitHub runner, set `.flac` to `XCMP.Audio` the 1.4 way, update, and see that it still opens XC-MP.
