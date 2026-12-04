# XC-MP

Desktop music player + library manager for LOCAL music collections (Windows first). Owner: Tarek. Built with Claude Code on a limited credit budget, so work in small, verified steps and don't read files you don't need.

## Priorities (in order)
1. UI/UX quality and motion polish
2. Reliable playback (FLAC first, other popular formats after)
3. Performance with 100k+ track libraries: no slow scans, laggy navigation or heavy resource use

When two goals conflict, the higher one wins.

## Stack (decided, don't change without asking)
- Tauri 2 shell, React 19 + TypeScript + Vite frontend
- Rust backend: library scanning and tags with `lofty`, SQLite with FTS5 (trigram) for search
- Rust playback engine: Symphonia (decode) + cpal (output). If it stalls, stop and report. Don't switch engines on your own.
- Fully custom window surface (no Mica or Acrylic)
- Audio decode, file scanning and tag reading live in Rust. The frontend only renders state and sends commands.

## Design source of truth
The design is frozen at **UI freeze v1.0 · 2026-12-01**. It is in `docs/design/`. Start with its `README.md`. Paths below are relative to `docs/design/`.

Order of authority:
1. `design-system/tokens.json`
2. `design-system/COMPONENT-REGISTRY.md` + `components.json`
3. `design-system/INTERACTION-PATTERNS.md`
4. `Desktop Music Player - XC-MP v5.0.dc.html` (working prototype)
5. `XC-MP v5.0 - States Board.dc.html` and `XC-MP v5.0 - RTL Board.dc.html`

Rules:
- The `.dc.html` and `dmp50-*.js` files are **visual references, not code to reuse**. Never copy prototype code. Rebuild every component in React.
- Generate CSS variables from `tokens.json` with a build script. No hand-copied values.
- No raw hex, no px values outside the token scales, no new shadows. Use `var()` only, without fallbacks.
- Don't take measurements from screenshots. Use the registry and tokens. Where the prototype and tokens disagree, tokens win.
- Bundle IBM Plex Sans and IBM Plex Sans Arabic. Never load fonts from the web.
- Icons: export the 24×24 SVG sprite from `ds-sprite.js` into the app's icon system. Don't add other icon families.
- Artwork comes only from the user's files. If an album has none, show the disc placeholder on `surface.raised`. Never generate art.

### Known stale text in the design docs
`DESIGN-SYSTEM.md` still says "release candidate", lists 11 type roles, and shows D-01 and D-07 as open. These are out of date. The decisions below are final:
- **D-01:** the primary button is ink, everywhere. Accent only means playback state, selection and focus.
- **D-07:** the mini player and full-screen player follow the theme.
- **D-04:** the quality badge is hidden when the format is unknown. Never show "Format unknown".
- **D-03:** the artist header stays bottom-aligned.
- Type roles: 13 (see `tokens.json`). High-contrast theme: not in v1.

### What may still change during the build
- Arabic copy (drafts pending native review). Layout and RTL rules are frozen.
- Off-scale radius and font sizes: map to the nearest token as listed in `design-system/v5.0/TOKEN-AUDIT.md`.

Anything else that needs a design change is a **change request**. Don't improvise. Stop, describe the change in one paragraph, and ask Tarek. New designs are explored outside this repo and arrive as a new frozen package (v1.1).

## v1 scope
Build only what the frozen design shows and the v1 roadmap allows. **Do not build:**
- Tag editor, "Edit tags", Batch tags, Duplicates, Genre detail (flagged V2). Leave "Edit tags" out of the context menu.
- CUE sheets, DSD, exclusive WASAPI mode, EQ/DSP, multi-channel output (downmix 5.1 to stereo)
- Native mobile (separate project)
- Mini player and full-screen player: after the core app is working and Tarek approves

If a feature is unclear, ask before building it.

## Non-negotiable engineering rules
**Performance**
- Virtualize every list over 80 rows (TanStack Virtual). Never render a big list as plain DOM.
- Pagination is keyset (indexed `WHERE`), never `OFFSET`.
- Targets at 100k tracks: cold scan < 45 s, incremental boot scan < 3 s (compare mtime + size), search < 15 ms, virtualized scroll fetch < 5 ms.
- The library stays usable while a scan runs (state S-02).

**Playback**
- Gapless FLAC. Test with a sine wave split into two files.
- If the output device is lost: pause, show S-10, never switch devices automatically.
- On restore, playback is paused.
- A play counts at 50 % of duration or 4 minutes, whichever comes first.

**Data**
- Show only metadata the library has. Drop missing fields.
- Favorites live in the app database only, never in file tags.
- File-changing actions need an explicit confirm dialog with the item count.

**RTL (in scope for v1)**
- Use logical CSS properties from the first component (`margin-inline-start`, `inset-inline-end`, `padding-inline`). One stylesheet serves both directions.
- Transport cluster, progress bar, times, volume and shortcuts never mirror (`dir="ltr"`).
- Metadata fields use `dir="auto"` and align to the interface edge, not the text edge.
- Details are in the handoff README, section RTL.

**Accessibility**
- Reduced motion makes all animation instant.
- Targets ≥ 24×24 px. Every state has a non-color cue. 2 px focus ring, never removed.

## Build order
Work in stages. Finish and verify each before the next. Stop at each gate and report.

| Stage | Build | Gate (must pass) |
|---|---|---|
| 0 | Scaffold, token build script, fonts, icon sprite, theme + accent + density switching | Light and dark with all four accents render from tokens only |
| 1 | App shell with **mock data**: title bar, sidebar, workspace, right panel, playback bar, breakpoints, resizable panels | Matches the prototype at 1440 and 1100 widths; panel widths persist |
| 2 | All Music table, virtualized, with **100,000 generated rows** | Smooth scroll, sort and filter at 100k; report numbers |
| 3 | Rust library: SQLite schema, scanner, FTS5, real folders, states S-01 to S-10 | Scan targets above; UI never blocks during a scan |
| 4 | Playback engine and queue | Gapless test, seek test, device-lost test |
| 5 | Remaining screens: Home, Albums, Album detail, Artists, Favorites, Playlists, Search + Ctrl K, Settings, RTL and Arabic | All 16 review screens and states match the registry |

## Working agreement
- At the start of each stage, write a short plan and wait for approval before large changes.
- Small commits, one concern each. Don't commit `.env` or secrets.
- Ask before adding a dependency.
- When a task is done, report in two or three lines: what works, what you verified, what's left. No long recaps.
- Documentation, research and design live in `docs/` (`docs/research/` holds the R1 to R6 reports). Read them only when the task needs them.
