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
**Current version: 1.4.0** (`main`, tag `v1.4.0`; one short-lived branch per task). **1.5 is being built**, one stage per branch `1.5/<stage>`: a 1.5 change counts once its stage is built, until then the 1.4 rule stands. Design packages stack as deltas: **1.5** (`docs/design/v1.5/`, Design freeze · 2027-01-02, CR-50–CR-60, the fix F-6 and N19–N25) on **1.4** (`docs/design/v1.4/`, Design freeze · 2027-01-01, CR-33–CR-49 and the fixes F-1–F-5) on **1.3** (`docs/design/v1.3/`, Design freeze 1.3 · 2026-12-17, CR-22–CR-32) on **1.2** (`docs/design/v1.2/`, CR-18–CR-21) on **1.1** (`docs/design/v1.1/`, Design freeze 1.1 · 2026-12-04) on the **v1.0** freeze in `docs/design/`. Everything a later package doesn't name stays as the earlier one specifies. Start with the newest package's README.

Built differently from the packages, by decision (`docs/DECISIONS.md`, `docs/LAYOUT-RULES.md`):
- The drawn taskbar card of CR-21 is dropped (B-04): Windows shows its own live preview. The buttons, badge and window title stay.
- The command bar stays in view on Browse, Genre and Decade pages only (R1).

1.5 order of authority:
1. `docs/design/v1.5/CHANGE-REQUESTS.md` (CR-50 to CR-60 and F-6)
2. `docs/design/v1.5/FEATURES.md` (N19 to N25: what needs Rust or Windows work)
3. `docs/design/v1.5/STRINGS.md`
4. `docs/design/v1.5/ref/`: pictures of the target, not code to copy. Where an image and the text differ, the text is right.
5. The 1.4, 1.3, 1.2, 1.1 and v1.0 packages, for everything 1.5 doesn't touch. Tokens win over any colour or size in an image. New in 1.5, and nothing else: the tokens `art-veil` and `on-art` (CR-60), four device icons (CR-57), IBM Plex Sans weight 300 for the Ambient clock (CR-58). No new dependencies; one more `windows-sys` feature (N23).

`docs/design/v1.5/PARKED.md` is not scope. The rules 1.5 changes: `docs/LAYOUT-RULES.md` › Exceptions from 1.5 and `docs/DECISIONS.md` B-07 to B-10.

1.4 order of authority:
1. `docs/design/v1.4/CHANGE-REQUESTS.md` (CR-33 to CR-49) and `BUGS.md` (F-1 to F-5)
2. `docs/design/v1.4/STRINGS.md`
3. `docs/design/v1.4/ref/`: pictures of the target, not code to copy. Where an image and the text differ, the text is right.
4. The 1.3, 1.2, 1.1 and v1.0 packages, for everything 1.4 doesn't touch. No new tokens, icons or dependencies in 1.4: tokens win over any colour or size in an image.

`docs/design/v1.4/PARKED.md` is not scope.

1.3 order of authority:
1. `docs/design/v1.3/CHANGE-REQUESTS.md` (CR-22 to CR-32)
2. `XC-MP 1.3 - E17 D1 Detail Pages.dc.html` (detail pages, Favorites redesign)
3. `XC-MP 1.3 - E14 List System.dc.html` (list rules and the other pages; its Favorites, Genre and detail pages are superseded by E17)
4. The 1.2, 1.1 and v1.0 packages, for everything 1.3 doesn't touch. No new tokens in 1.3: tokens win over any colour on a board.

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
- Icons: export the 24×24 SVG sprite from `docs/design/v1.1/icons/xcmp-icons-1.1.svg` (`npm run gen`) into the app's icon system, stroke as drawn (1.5). `npm run icons` is something else: it makes the app icon files. `i-refresh` is renamed `i-rescan`; the alias is not exported. Don't add other icon families.
- Artwork comes only from the user's files. If an album has none, use missing cover **B** (`v1.1/graphics/GRAPHICS.md`): title letter at 96 px and up, note glyph below; never a disc (the disc is the logo's). Never generate art.
- Brand assets: `docs/design/v1.5/brand/` (`icon/xcmp.ico` app + installer icon, NSIS header and sidebar, tray icons, file-type icons, artist artworks, device icons, setup picture). Copy them as they are; never scale, recolour or regenerate them, and don't run `npm run icons`. The app carries the 1.1 files until stage 1.5-L. `docs/design/v1.1/brand/` is history.

### Known stale text in the design docs
`DESIGN-SYSTEM.md` still says "release candidate", lists 11 type roles, and shows D-01 and D-07 as open. These are out of date. The decisions below are final:
- **D-01:** the primary button is ink, everywhere. Accent only means playback state, selection and focus.
- **D-07:** the mini player and full-screen player follow the theme.
- **D-04:** the quality badge is hidden when the format is unknown. Never show "Format unknown".
- **D-03:** the artist header stays bottom-aligned.
- Type roles: 13 (see `tokens.json`). High-contrast theme: not planned yet.

### What may still change
- Arabic copy (drafts pending native review). Layout and RTL rules are frozen.
- Off-scale radius and font sizes: map to the nearest token as listed in `design-system/v5.0/TOKEN-AUDIT.md`.

Anything else that needs a design change is a **change request**. Don't improvise. Stop, describe the change in one paragraph, and ask Tarek. New designs are explored outside this repo and arrive as a new frozen package.

## Scope
**In:** everything in `docs/ROADMAP.md` › Shipped. 1.3.0 holds 1.3 plus 1.4-A (export and restore, moved files), 1.4-B (retags) and 1.4-C (M3U, `.lrc`); 1.3.1 adds the shared Songs list (M16) and the quality counts and filter; 1.4.0 adds CR-33 to CR-49.

**Don't build without Tarek's word:**
- Tag editor, "Edit tags", Batch tags, Duplicates. Leave "Edit tags" out of every context menu and Duplicates out of the sidebar.
- CUE sheets, DSD, exclusive WASAPI mode, EQ/DSP, multi-channel output (5.1 is listed as can't play)
- Folder page (CR-31), History page, playlist folders, visualizer, native mobile

If a feature is unclear, ask before building it. The scope decisions and build stages of 1.0 and 1.1 are in `docs/archive/CLAUDE-history.md`.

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
- Favorites and ratings live in the app database only, never in file tags. They follow a moved or renamed file, and a retag to a clear successor, within the limits in `docs/TESTING.md` › Known limits.
- File-changing actions need an explicit confirm dialog with the item count.

**RTL**
- Use logical CSS properties from the first component (`margin-inline-start`, `inset-inline-end`, `padding-inline`). One stylesheet serves both directions.
- Transport cluster, progress bar, times, volume and shortcuts never mirror (`dir="ltr"`).
- Metadata fields use `dir="auto"` and align to the interface edge, not the text edge.
- Details are in the handoff README, section RTL.

**Accessibility**
- Reduced motion makes all animation instant.
- Targets ≥ 24×24 px. Every state has a non-color cue. 2 px focus ring, never removed.

## Working agreement
- At the start of each task or stage, write a short plan and wait for approval before large changes.
- Small commits, one concern each. Don't commit `.env` or secrets.
- Ask before adding a dependency.
- Every pull request runs the checks in `.github/workflows/checks.yml` (build, unit tests, Rust tests, clippy). Tarek merges.
- When a task is done, report in two or three lines: what works, what you verified, what's left. No long recaps.
- Documentation, research and design live in `docs/` (`docs/research/` holds the R1 to R6 reports). Read them only when the task needs them.
