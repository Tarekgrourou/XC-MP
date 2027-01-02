# Handoff: XC-MP 1.5 · new logo, longer seek bar, Ambient, artist pictures, own setup

**Design freeze · 2027-01-02.** In the repo this package lives in `docs/design/v1.5/`. It stacks on 1.4 → 1.3 → 1.2 → 1.1 → v1.0. Only what is listed here changes.

Boards (Claude Design, private): https://claude.ai/artifact/LGi4dzQuWWELSJTWsdkmTi

## Start here
1. **`PLAN.md`**: the stages, their order, and what can go wrong.
2. **`CHANGE-REQUESTS.md`**: CR-50 to CR-60 and bug F-6, with rules, states, sizes and "Done when".
3. **`FEATURES.md`**: N19 to N25, what needs Rust or Windows work.
4. **`STRINGS.md`**: every new or changed string. App strings in English and Arabic draft, setup strings in English only.
5. **`PARKED.md`**: what is left out. **Nothing in it is built in 1.5.**
6. **`prompts/BUILD-PROMPTS-1.5.md`**: one prompt per stage (plan → "go" → build → check → stop).
7. `brand/`: final files to copy. `ref/`: 45 pictures of the target.

Order of authority: `CHANGE-REQUESTS.md` → `FEATURES.md` → `STRINGS.md` → `ref/` → the earlier packages. Tokens win over any colour or size in an image.

Checked against `main` at 1.4.0 (`0c18416`), and against Tauri's NSIS source at `tauri-cli-v2.13.0` and cpal 0.18.0. **Nothing in this package has been built or run on Windows.** N19, N22 and N25 come from reading source code, so their stages prove them first.

## Design rules
- The existing design language, IBM Plex Sans, spacing and components stay. Setup looks like the app: light, same buttons, same fields.
- **No new dependencies.** One more `windows-sys` feature (N23) is allowed.
- New tokens: only `art-veil` and `on-art` (CR-60). New icons: only the four device icons (CR-57). New font weight: IBM Plex Sans 300, Latin and Arabic, for the Ambient clock only (`scripts/copy-fonts.mjs` bundles 400, 500 and 600 today).
- Accent means playback state, selection and focus only.
- The logo is greyscale and never mirrored. Files at 32 px and below are separate drawings with a thicker line. **Never make them by scaling a bigger one**, so `npm run icons` must not run.
- Every app string goes in `src/i18n` with its Arabic draft. Logical CSS only. Transport, seek and volume never mirror.
- Targets at least 24 px, the 2 px focus ring, reduced motion respected.
- The SVG and PNG files in `brand/` carry a `c2pa` metadata block that records where they came from. It is harmless. When you put an SVG inline (artworks, device icons), take only the shapes, not the `<metadata>` block.
- `ref/` was rendered from drawings, not from the app. **It is a picture of the target, not code to copy.** Its library is a small sample. Where an image and the text differ, the text is right.

## Rules this package changes
| Existing rule | Change | Where |
|---|---|---|
| CR-36 (1.4): two mode buttons, artwork switch in Settings | One Listening modes menu again, with Ambient. The switch moves back into it | CR-56, CR-58 |
| CR-36 (1.4): Queue button with a word | Icon and count | CR-56 |
| v1.0: output name and quality in the player bar | In the picker and the tooltip. Words only when the output is lost | CR-56 |
| v1: "never artist photos" (`ArtistAvatar.tsx`) | Initials stay the default, but the person can set a picture. The app still never finds photos by itself | CR-55 |
| 1.3: round accent badge on a playing pin | White bars on a dark veil | CR-60 |
| 1.1 CR-15: one file class for all audio | One per type, the old one stays for people who use it | CR-54 |

## Decisions already made in this package
Change them before the stage starts.
1. **Output name and quality leave the player bar.** It gives the seek bar most of its new length.
2. **Ambient starts by itself after 3 minutes** in full screen. Settings can turn it off.
3. **Shift F11** opens Ambient. Any key leaves it, and does nothing else.
4. **Artwork colours are fixed when you save.** New albums don't change a picture you chose.
5. **Setup is in English only**, always light, with one still picture of the app.
6. **The setup is built last.** If stage I1 fails, 1.5.0 ships with the normal installer and everything else.

## Files in `ref/`
| File | Shows |
|---|---|
| `app-icon`, `taskbar-tray` | CR-50 (`app-icon`: the old icon above, the new one below) |
| `about`, `about-dark` | CR-51 |
| `nsis-installer`, `nsis-uninstaller` | CR-52 |
| `setup-ready`, `setup-installing`, `setup-done` | CR-53, first install |
| `setup-update`, `setup-app-open`, `setup-same-version`, `setup-older-setup` | CR-53, already installed |
| `setup-folder-refused`, `setup-no-space`, `setup-failed` | CR-53, errors |
| `file-icons` | CR-54 |
| `artists-default`, `artists-mixed` | CR-55, before and after changing four artists |
| `picture-hover`, `picture-menu` | CR-55, how to open the window |
| `picture-initials`, `picture-artwork`, `picture-own-file`, `picture-drag`, `picture-bad-file`, `picture-no-covers`, `picture-dark` | CR-55, the window |
| `bar-1920`, `bar-widths`, `bar-states` | CR-56 |
| `output-picker`, `picker-states` | CR-57 |
| `modes-menu`, `modes-menu-dark`, `modes-menu-arabic` | CR-58, also the whole app in dark and Arabic |
| `full-screen`, `settings-full-screen` | CR-58, the new button and the settings |
| `ambient`, `ambient-warm`, `ambient-paused`, `ambient-no-cover` | CR-58 |
| `pins-peek`, `app-pins-open` | CR-59 |
| `playing-marker` | CR-60 |
