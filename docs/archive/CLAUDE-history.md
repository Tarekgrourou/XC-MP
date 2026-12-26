# CLAUDE.md, history

Moved out of `CLAUDE.md` on 2026-12-26 (cleanup phase 5). Finished stages and the scope decisions of 1.0 and 1.1, as they were written. Not instructions for new work.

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
