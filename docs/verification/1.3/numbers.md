# 1.3 release gate: test suite (1.3.0-rc.1)

Run 2026-12-21 on branch `1.3/sweep` (from `main` with 1.3-0 to 1.3-S merged, plus 1.3-Q). Raw output: `suite.log`.

## Run
- `cargo test --release --lib`: 90 passed, 6 ignored (the 100k timing tests, run on their own; 78 in 1.2).
- `npm run build`: style check (167 files), string check (1,275 Arabic keys, 98 plurals × 6 forms), `tsc` and `vite build` pass.
- Playback gate tests (`playtest`, fixtures in `D:\XCMP-Fixtures`, as in 1.2):
  - **gapless:** FLAC, WAV and FLAC → WAV pairs at 44.1 and 48 kHz. In all six, the click measure at the track boundary is no larger than elsewhere (44.1 kHz: 0.00198 vs 0.00201; 48 kHz: 0.00168 vs 0.00171). Same figures as 1.2, including the −34 dB peak far from the 48 kHz boundary (a fixture artefact, frame 685,418).
  - **seekacc:** MP3 100 / 100 seeks within one frame, p50 8.2 ms, p95 9.8 ms; FLAC 10 h 300 / 300 sample-exact, p50 18.4 ms.
  - **storm:** 350 seeks on each file, still Playing; working set 7.6 → 9.7 MB (FLAC), 8.6 → 9.0 MB (MP3).
  - **loss:** output lost → Paused at the same position (1,420 ms), still paused after 1 s; resume continues.
- Stage gates on copies of the real library: 1.3-L 116/116, 1.3-D 37/37, 1.3-A 30/30, 1.3-F 36/36, 1.3-P 24/24, 1.3-H 19/19, 1.3-R 20/20, 1.3-S 24/24, 1.3-Q 28/28.
- 100k timings: in each stage's `BUILD-NOTES.md` section; 1.3-Q's in `docs/verification/1.3-q/numbers.md`.

## Skipped, and why
- **Re-running the earlier stage gates on the merged branch:** each passed on its own branch, and 1.3-Q touches only the screens its own gate covers (Queue, peek, Albums List / Split, All playlists, Search). The release build on Tarek's machine (`checklist.md`) covers the rest.
- **`playtest loopback`:** plays the sine pair through the speakers; the offline gapless test covers the same engine path.
- **Native review of the 1.3 Arabic strings:** still drafts; RTL layout is in the gate screenshots.

## Release
- Version **1.3.0-rc.1**: package.json, package-lock.json, Cargo.toml, Cargo.lock.
- Installer: `src-tauri/target/release/bundle/nsis/XC-MP_1.3.0-rc.1_x64-setup.exe`.
- Database v11 (v9 → v10 in 1.3-R, v10 → v11 in 1.3-S): installing over 1.2 migrates on the first start.
