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

## Start here
Read `docs/STATUS.md` first: current version, next actions, where everything lives. Then `docs/BUILD-NOTES.md` for engineering detail. Update STATUS at the end of any task that changes it.

## Design source of truth
**Current release: 1.2** (`main`; one short-lived branch per task). **Building: 1.3** (list system + detail pages, `1.3.0-beta.0`). Design packages stack as deltas: **1.3** (`docs/design/v1.3/`, Design freeze 1.3 · 2026-12-17, CR-22–CR-32) on **1.2** (`docs/design/v1.2/`, CR-18–CR-21) on **1.1** (`docs/design/v1.1/`, Design freeze 1.1 · 2026-12-04) on the **v1.0** freeze in `docs/design/`. Everything a later package doesn't name stays as the earlier one specifies. Start with the newest package's README.

1.3 order of authority (read `docs/design/v1.3/FEATURES.md` before planning; build in the gated stages of `v1.3/prompts/BUILD-PROMPTS-1.3.md`):
1. `docs/design/v1.3/CHANGE-REQUESTS.md` (CR-22 to CR-32)
2. `XC-MP 1.3 - E17 D1 Detail Pages.dc.html` (detail pages, Favorites redesign)
3. `XC-MP 1.3 - E14 List System.dc.html` (list rules and the other pages; its Favorites, Genre and detail pages are superseded by E17)
4. The 1.2, 1.1 and v1.0 packages, for everything 1.3 doesn't touch. No new tokens in 1.3: tokens win over any colour on a board. Open decisions are listed in `v1.3/README.md`; don't build those items until Tarek decides.

1.1 order of authority:
1. `docs/design/v1.1/CHANGE-REQUESTS.md` (CR-02 to CR-16)
2. The viewers `docs/design/v1.1/XC-MP 1.1 - G2…G6 Screens.dc.html`; a later gate wins where they overlap. G2 is drawn on the old sidebar (G3 supersedes it); G4 screen 10 is a rejected test.
3. `docs/design/v1.1/graphics/GRAPHICS.md` and `brand/README.md` for graphics and brand assets
4. The v1.0 freeze below, for everything 1.1 doesn't touch. No new tokens in 1.1: tokens still win over any screen.

v1.0 freeze: **UI freeze v1.0 · 2026-12-01**, in `docs/design/`. Paths below are relative to `docs/design/`.

v1.0 order of authority:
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
- Icons: export the 24×24 SVG sprite from `docs/design/v1.1/icons/xcmp-icons-1.1.svg` (`npm run icons`) into the app's icon system, stroke as drawn (1.5). `i-refresh` is renamed `i-rescan`; the alias is not exported. Don't add other icon families.
- Artwork comes only from the user's files. If an album has none, use missing cover **B** (`v1.1/graphics/GRAPHICS.md`): title letter at 96 px and up, note glyph below; never a disc (the disc is the logo's). Never generate art.
- Brand assets: `docs/design/v1.1/brand/` (`xcmp.ico` app + installer icon, NSIS header and sidebar, tray icons).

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

## 1.1 scope (decided by Tarek, 2026-12-04)
- Scope: **FULL** (all stages A–H in `docs/archive/PLAN-1.1.md`, no cuts).
- **Favorites page** (CR-17, G6: Overview · Loved & rated · Habits): approved 2026-12-04, built in Stage F. Until then leave the 1.0 Favorites page untouched.
- **Media keys + Windows media overlay** (SMTC): in, Stage G.
- **Edit tags** stays out of every context menu (even though CR-12 lists it). **Duplicates** stays out of the sidebar (CR-02).
- Out for 1.1: History page, playlist folders, tag editor, visualizer, mobile (`v1.1/PARKED-1.2.md`).
- Rating (CR-08) lives in the app database only (`tracks.rating`), never in file tags. Like favorites, it is lost when a file moves (R-02).
- New dependencies still need asking (stage G list in `docs/archive/PLAN-1.1.md`).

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

**Testing policy (permanent, decided by Tarek 2026-12-11)**
The 100k benchmark is a scalability validation tool, not a routine development gate. Choose tests by the risk and scope of the change; never lower test quality just to save credits.
- Routine development: run only the targeted tests for the functionality you changed.
- UI, styling, layout, animation and minor interaction changes: lightweight functional verification (dev server preview, the affected screens and states, console clean). No 100k run.
- Primary performance baseline: a realistic library of about 500 albums.
- Run the 100k benchmark only when a change materially affects database operations, indexing, search, library scanning, virtualization, caching, memory management or overall scalability.
- Full regression suite: at major milestones (stage gates) and before releases.
- Don't rebuild the whole app when the existing dev tooling (Vite dev server, `cargo check`/`cargo test` on the touched crate, unit tests) can verify the change.
- Don't re-run unchanged tests that already passed unless the new change could invalidate their result.
- Keep every existing benchmark script and performance threshold; the targets above still apply when the 100k benchmark runs.
- Every report lists the tests run, the tests skipped, and why.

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

Stages 0–6 are done (1.0). 1.1 and 1.2 are built (`docs/ROADMAP.md`). **1.1 build order, kept for reference** (details, CRs and gates in `docs/archive/PLAN-1.1.md`; prompts in `docs/archive/BUILD-PROMPTS-1.1.md`):

| Stage | Build | Gate |
|---|---|---|
| A · Foundation | CLAUDE.md + STATUS, 1.1 sprite, brand assets, missing cover B, DB v6 migration (rating, multi-genre, release type, label, comment, one-time tag re-read), artist fallback, letter rail, quality classes | Migration on a copy of the real library with backup; 100k numbers unchanged; rail + quality unit tests |
| B · Sidebar + Browse | New sidebar, Browse hub (Songs, Artists, Genres, Decades), quality chips, tab memory, context menu order, three new states | 100k grouped scroll and sort numbers; G3 03–09, 15–17 match |
| C · Albums + Playlists | Albums Grid / List / Split, Ctrl + scroll 7→3, 512 px thumbnails, Playlists page | G3 10–14, 18 match; thumbnail cache size |
| D · Detail pages | Album, Artist, Playlist pages with info column and cards | G4 01–07 match |
| E · Genre + Decade pages | Header, Albums / Songs switch, year jump row | G4 08–09 match |
| F · Home + Rating + Favorites | Four Home sections + first run; rating UI; Favorites page (CR-17) | G2 01–06, G3 01–02, G6 01–07 match |
| G · Windows integration | Settings › General rows, tray, close-to-tray, launch at sign-in, sleep timer, taskbar buttons, Open with, media keys + SMTC | Manual checklist on Tarek's machine |
| H · Strings + release | CR-16 Arabic drafts, RTL pass, version bump, installer | RTL screenshot per new screen; installer runs |

## Working agreement
- At the start of each stage, write a short plan and wait for approval before large changes.
- Small commits, one concern each. Don't commit `.env` or secrets.
- Ask before adding a dependency.
- When a task is done, report in two or three lines: what works, what you verified, what's left. No long recaps.
- Documentation, research and design live in `docs/` (`docs/research/` holds the R1 to R6 reports). Read them only when the task needs them.
