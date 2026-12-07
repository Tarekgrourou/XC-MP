# 1.1 Stage H gate: strings, RTL, release (1.1.0-rc.1)

Run 2026-12-07 on branch `1.1`.

## Strings (H1)
- en.ts and ar.ts have the same 968 keys, and the 74 plurals have all 6 Arabic forms (`check-strings`).
- Against 1.0, 1.1 has 350 new keys and 11 keys whose English changed. Their Arabic drafts are listed for native review in `docs/i18n/ar-1.1-review.md`, marked draft in `ar.ts`.
- Every CR-16 term is covered:
  - "No Hi-Res albums" is "No {quality} albums".
  - "Untagged / No genre tag" is "No genre tag".
- Fixed during the audit: five strings had numbers written into the text, which ignored the Digits setting. They now use placeholders:
  - 30 days (3 Home strings);
  - 6 months (Rediscover);
  - "of 5" (album rating).
- Technical values (bit, kHz, key names) stay Western by rule.

## RTL (H2)
- Script: `scripts/stage-h-gate.mjs`. It ran on the gate test library (5,423 tracks), 1440 × 900, in Arabic. Results: `rtl-checks.json`.
- 18 screens, one screenshot each (`01`–`18-*-rtl.png`). Each one has:
  - `dir=rtl`;
  - the transport and seek bar computed LTR;
  - no element outside the window;
  - no UI errors.
- Screens:
  - Home;
  - Browse: Songs, Artists, Genres, Decades;
  - Albums: Grid, Grid with the inline preview, List, Split;
  - the Playlists page;
  - the Album, Artist, Playlist, Genre and Decade pages;
  - Favorites: Overview, Loved & rated, Habits;
  - Settings › General.
- Earlier gates also hold RTL shots of 1100-width and state variants (`1.1-b` to `1.1-f`).
- Found during the run: the bench app took the user's media keys, because it was registered with the Windows media overlay. Bench and gate apps (`XCMP_DB`) now skip that registration.

## Release (H4)
- Version **1.1.0-rc.1**: package.json, Cargo.toml, Cargo.lock.
- Installer: `src-tauri/target/release/bundle/nsis/XC-MP_1.1.0-rc.1_x64-setup.exe`.
- Real library: already at schema v8, because an earlier 1.1 build upgraded it. So installing 1.1 runs no migration.
  - Backup taken before the install: `%APPDATA%\com.xcmp.desktop\backup-before-1.1-20261207-2331\` (db, WAL, prefs).
  - Integrity check on a copy: ok, 5,423 tracks.
- `cargo test --release --lib`: 62 passed. TS, style and string checks pass.

## Left for Tarek
- Install `XC-MP_1.1.0-rc.1_x64-setup.exe` over 1.0 (close XC-MP first), then check that it opens on the real library.
- Run the Stage G manual checklist (`docs/verification/1.1-g/checklist.md`). It needs the installed app for Open with and sign-in.
- Native review of the Arabic drafts.
