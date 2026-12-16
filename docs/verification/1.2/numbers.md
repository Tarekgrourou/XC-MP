# 1.2 release gate: test suite (1.2.0-rc.1)

Run 2026-12-16 on branch `1.2/final` (from `dev-1.2` at `2ebef00`: P2, M3, L1, T2 merged). Raw output: `suite.log`, `gapless.json`.

## Run
- `cargo test --release --lib`: 78 passed (62 in 1.1).
- `npm run build`: style check (155 files), string check (1,058 keys, 89 plurals × 6 Arabic forms), `tsc` and `vite build` pass.
- Playback gate tests (`playtest`, fixtures in `D:\XCMP-Fixtures`, same as Stage 4):
  - **gapless:** FLAC, WAV and FLAC → WAV pairs at 44.1 and 48 kHz. In all six, the click measure at the track boundary is no larger than elsewhere in the sine (44.1 kHz: 0.00198 at the boundary vs 0.00201 elsewhere; 48 kHz: 0.00168 vs 0.00171).
  - **seekacc:** 100 / 100 seeks within one frame; p50 8.2 ms, p95 10.4 ms.
  - **storm:** 350 seeks, still Playing afterwards; working set 8.3 → 8.9 MB.
  - **loss:** output lost → Paused at the same position, still paused after 1 s; resume continues from there.
- Merged dev build on the real library (5,425 tracks): starts, Home, Pinned grid and the inline album expand render.
- Taskbar card on the real taskbar: sharp at 100 % (see `checklist.md`).

## Skipped, and why
- **100k benchmark:** 1.2 changes no database, scan, search, index or caching code. Compact density only changes the row height inside the existing virtual list. Per the testing policy, the 100k run is for scalability changes.
- **`playtest loopback`:** it plays the sine pair through the speakers. The offline gapless test covers the same engine path.
- **RTL screenshots of the new surfaces:** the Arabic drafts are not reviewed yet; the RTL pass follows the native review. The new code follows the RTL rules (each card line in its own direction; transport and times `dir="ltr"`), but Arabic screens of the tray menu and card are in the manual checklist.
- **Tray menu, multi-monitor, DPI and Windows theme switching:** need Tarek's machine; in `checklist.md`.

## Release
- Version **1.2.0-rc.1**: package.json, package-lock.json, Cargo.toml, Cargo.lock.
- Installer: `src-tauri/target/release/bundle/nsis/XC-MP_1.2.0-rc.1_x64-setup.exe`.
- No schema change in 1.2: installing over 1.1 runs no migration.
