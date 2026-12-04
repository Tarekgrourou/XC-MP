# Changelog

## Unreleased

### Design-token gaps (merge into `tokens.json` in design v1.1)
- `src/styles/layout.tokens.json` holds the shell dimensions that the frozen v1.0 `tokens.json` lacks: title bar and playback bar height, transport column widths, sidebar / rail / right-panel widths with their min and max, and the workspace minimum. Each value cites its source in the README, `COMPONENT-REGISTRY.md` or `INTERACTION-PATTERNS.md`. They are a gap in `tokens.json`, not new design values, and should move there in v1.1.
- Stage 5A added to `layout.tokens.json`: `menu-w-min` 200 (registry XC-Menu), the All Music column widths for Genre, Bitrate, Sample rate, Plays, Date added, Last played, Filename, Path, Size and the Year / Time / Format minimums (all from `dmp50-logic.js` COLS). `palette-w` 640 (search palette) and `dialog-w` 520 are **build values with no design source** (kept, decided 2026-12-01); v1.1 should specify them.
- Breakpoints (1440, 1280, 1100, minimum window 960 × 600) are defined once in `src/shell/breakpoints.ts`, because `var()` cannot be used in media queries.

### Values without a spec
- Center column 480 / 400 is confirmed by `dmp50-logic.js` (`barW`); the build applies it to transport + seek together.
- Title-bar search field width (200 = 5 × `space-1000`) and volume slider width (120 = 3 × `space-1000`) are in neither the registry nor `dmp50-logic.js`. Placeholders until v1.1 specifies them.
- In RTL the window controls mirror to the left edge (decided 2026-12-01).

### Icon addendum (accepted 2026-12-01; merge into the design system's sprite in v1.1)
- Three density glyphs (`dens-compact`, `dens-balanced`, `dens-comfortable`) are added by `scripts/export-icons.mjs`. The prototype draws them inline in the All Music density segment (`dmp50-workspace.js`); they are not in `ds-sprite.js`. Same paths, sprite stroke rules.

### Change requests (open)
- **CR-01 App icon (logged 2026-12-03).** The frozen v1.0 package has no app icon, so the Windows installer, taskbar and Start menu use a plain placeholder: `src-tauri/icons/placeholder.svg`, the disc from the sprite on a flat square, ink on the light surface. Tarek is making the real icon. To swap it in, save a 1024 × 1024 PNG as `src-tauri/icons/source.png` and run `npm run icons`, which regenerates every size. The design package should add the icon in v1.1.

## 1.0.0-rc.2 · 2026-12-04

Fixes from rc.1 real-library testing (`docs/ISSUES.md`): A bugs, B design mismatches, C1 approved for v1. No new features, no design changes.

- A1, A3, A4, A9: Sources re-link renamed or moved folders, merge nested sources and show "folder not found".
- A2: Rescan, Change location and Remove on every source; the remove confirm shows the item count.
- A4: A scan reports progress as soon as it starts, so the health chip never says "up to date" mid-scan.
- A5: Dragging a row inside Up next reorders it instead of adding a copy.
- A6, B2: The queue panel and Ctrl K show album artwork.
- A7, B6, B7: Home has See all on Favorites and New, Play favorites / Shuffle, and covers in favorite rows.
- A8, B1, B4, B5: The play bar seek grows with the window and the device name ellipsizes; Home fills the workspace; tab labels ellipsize.
- B3: Sidebar Artists tree album rows show the cover before title and year.
- B8: Info panel groups are Track, Source audio, File and Output.
- B9: Home has no doubled gap above the first section.
- C1: The mouse wheel over the volume control changes the volume.
- Also: Settings menus open above the dialog and every option can be clicked; the play bar seek group fits its column at the minimum width; Sidebar A–Z scrolls the letter heading to the top of the artist list; Albums restore the open preview and viewport when you come back.
