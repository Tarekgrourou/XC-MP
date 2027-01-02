# 1.5 stage L: logo and file icons (CR-50, CR-51, CR-52, CR-54, N25) · 2027-01-02

| Part | What was checked | Result |
|---|---|---|
| App icon (CR-50) | The 8 images inside `xcmp.exe`, the installer and the uninstaller against `brand/icon/xcmp.ico` | The same bytes, and no other image |
| Files | Every copied PNG, tray icon and BMP against `brand/`. No placeholder file left | The same bytes |
| Tray (CR-50) | The release build with the taskbar light → dark → light, photographed in the tray (`tray-*.png`) | Black, white, black, without a restart |
| About (CR-51) | `scripts/about-15l-gate.mjs` on the release build: light and dark, English and Arabic, at 1920, 1440, 1280, 1100 and 960 px; 100, 150, 200 and 250 %; keyboard; console | 36 of 36 |
| Installer art (CR-52) | The NSIS file built, and unpacked with 7-Zip (never run here): header and side picture | The same bytes. 8,273,065 bytes (1.4.0: 8,041,306) |
| File types (CR-54, N25) | `.github/workflows/file-types-check.yml` on a clean Windows Server 2025 (run 53294492456, commit `0f77e87`, the same files as `main` after the merge), and the nine icons in the unpacked installer against `brand/` | 62 of 62, and the same bytes |

Also run: `check:styles`, `check:strings`, `tsc`, 70 frontend unit tests, four release builds.

Rust tests and clippy ran on GitHub with the pull request (passed). Not run: the 100k benchmark and the full regression suite (nothing in the library, lists or playback changed).

## File types: what the check does
It installs 1.4.0, chooses XC-MP for `.flac` in Windows' own window (Properties › Change › Set default, by mouse), updates, double-clicks the files, installs again, chooses another app and XC-MP again, uninstalls, and repeats the basics on a first install. Windows seals each choice itself (`UserChoice`), as it does for a person.

**N25 as written broke the choice made in 1.4.** It says to take `XCMP.Audio` off the "Open with" list, so that XC-MP does not show twice. Three ways were tried after a real choice:

| "Open with" list after the update | Double click on `.flac` | XC-MP in Windows' window |
|---|---|---|
| New class only (N25 as written) | **Windows asks which app to use** | once |
| Old and new | XC-MP | once |
| Old only | XC-MP | once |

So the installer reads the stored choice: where it is the old class, both stay listed; everywhere else only the new one, so that choosing XC-MP gives the type's own icon. The choice is never written.

**Limit, wider than CR-54 says.** After choosing XC-MP in 1.4, files keep the app icon. Choosing another app and straight back to XC-MP does not change that: Windows takes the old class again. It takes three steps: choose another app, install XC-MP again (or the next update), choose XC-MP.

**Not shown by the check:** how the icons look in Explorer at 16, 32, 48 and 256 px (it asks Windows which icon file belongs to the type), and Windows 11 on a real PC (the machine is Server 2025, build 26100).

## Found, not fixed
Tab leaves a dialog after its last button when that button holds an icon (Settings › About, Appearance, Playback, Audio). Older than 1.5: the focus trap in `src/ui/Dialog.tsx` takes the icon's `<use href>` for a link.

## For Tek, with the beta
1. The taskbar, Alt Tab, Start menu and desktop shortcut show the new icon. Windows keeps old icons for a while.
2. If XC-MP was already chosen for FLAC: a double click still opens it.
3. A type for which XC-MP is chosen for the first time gets its own icon in Explorer.
