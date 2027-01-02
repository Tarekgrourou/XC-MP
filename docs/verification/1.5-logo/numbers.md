# 1.5 stage L: logo (CR-50, CR-51, CR-52) · file icons taken out (CR-54, N25) · 2027-01-02

| Part | What was checked | Result |
|---|---|---|
| App icon (CR-50) | The 8 images inside `xcmp.exe`, the installer and the uninstaller against `brand/icon/xcmp.ico` | The same bytes, and no other image |
| Files | Every copied PNG, tray icon and BMP against `brand/`. No placeholder file left | The same bytes |
| Tray (CR-50) | The release build with the taskbar light → dark → light, photographed in the tray (`tray-*.png`) | Black, white, black, without a restart |
| About (CR-51) | `scripts/about-15l-gate.mjs` on the release build: light and dark, English and Arabic, at 1920, 1440, 1280, 1100 and 960 px; 100, 150, 200 and 250 %; keyboard; console | 36 of 36 |
| Installer art (CR-52) | The NSIS file built, and unpacked with 7-Zip (never run here): header and side picture | The same bytes. 8,126,124 bytes (1.4.0: 8,041,306) |
| File types (CR-54, N25) | Two runs on a clean Windows Server 2025 on GitHub | **Failed: taken out of this stage**, see below |

Also run: `check:styles`, `check:strings`, `tsc`, 70 frontend unit tests, three release builds.

Not run: Rust tests and clippy here (no Rust code changed; the pull request runs them), the 100k benchmark and the full regression suite (nothing in the library, lists or playback changed).

## File types: why they are out
The prompt said to take them out if the `.flac` check fails. The work is kept on the local branch `1.5/file-types`.

| | 1.4.0 chosen | After the update to 1.5 |
|---|---|---|
| `.flac` | Media Player opens it | Media Player opens it |
| `.ogg` | XC-MP opens it | **Windows asks which app to use** |

- **`.flac` was not really tested.** GitHub's machine comes with Media Player chosen for it, and Windows refused to remove that choice ("Access is denied"), so it failed with 1.4.0 as well.
- **`.ogg` was a fair test and the update broke it.** `XCMP.Audio` was still registered with its open command (1.5 writes it again); what changed for `.ogg` is its "Open with" list: `XCMP.ogg` added, `XCMP.Audio` removed. Which of the two causes it is not known.
- **Not the same as a choice made by hand.** The script sets the ending's own class; a person's choice is stored in `UserChoice`, which a script can't write. So this does not prove that Tek's choice would be lost, only that it is not safe to assume it stays.
- **The second run stopped there:** the prompt waited for an answer until the 15 minute limit. What the first run showed: after the update and after a first install all nine types were registered with name and icon, XC-MP appeared once in "Open with", and uninstalling left nothing.

## Found, not fixed
Tab leaves a dialog after its last button when that button holds an icon (Settings › About, Appearance, Playback, Audio). Older than 1.5: the focus trap in `src/ui/Dialog.tsx` takes the icon's `<use href>` for a link.

## For Tek, with the beta
The taskbar, Alt Tab, Start menu and desktop shortcut show the new icon. Windows keeps old icons for a while.
