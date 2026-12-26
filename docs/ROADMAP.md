# XC-MP · Roadmap

Updated 2026-12-17. Versions only. Unscheduled ideas live in the Claude Design board **XC-MP · Idea Bank**; an idea moves here when it's picked for a version. The old roadmap (rev 3, with the feature-gap tables and reasoning) is `docs/archive/ROADMAP-rev3.md`.

## Shipped and built
| Version | What | State |
|---|---|---|
| **1.0** | Player core: library (SQLite + FTS5, 100k), gapless playback, all v5.0 screens, Arabic / RTL, mini and full-screen player, installer | 1.0.0-rc.2 (2026-12-04). Never tagged as final; superseded by 1.1 |
| **1.1** | Design freeze 1.1 (CR-02–CR-17): sidebar + Browse hub, Albums Grid / List / Split, detail pages, Genre / Decade, Home, rating, Favorites (Overview · Loved & rated · Habits), tray, media keys + SMTC, taskbar buttons, sleep timer, Open with. Then layout L1–L5, Remove from library, Delete file, drop files on the window | Shipped as 1.1.0-rc.2 (2026-12-15), tag `v1.1.0`; no final 1.1.0 build |
| **1.2** | Design freeze 1.2 (CR-18–CR-21): Compact density, sidebar Pinned grid, tray Controls menu, taskbar Now playing card | **1.2.0-rc.1** on `main` (2026-12-16), waiting on Tek's checks. See `docs/STATUS.md` |

## Building: 1.3 · list system + detail pages
Design freeze 1.3 · 2026-12-17 (`docs/design/v1.3/`, CR-22–CR-32), stacks on 1.2. Version `1.3.0-beta.0`. What's UI-only and what's real backend work: `docs/design/v1.3/FEATURES.md`.
- One list component for every track list; density = row height only (fixes the Compact density bug in `docs/TESTING.md`)
- D1 detail template (band header, compact bar on scroll) for Album, Artist, Playlist, Genre, Decade
- Album versions + Files tab; Favorites redesign (Overview · Loved & rated · Habits on the list system); playlist pages
- New list pages: Most played, Recently added; Home updates
- Open (Tek decides, `v1.3/README.md`): Removed / Recycle Bin page (CR-30), Smart playlists (CR-27), Folder page (CR-31), Fix tags on Album › Files (CR-24)

## Next (1.4, not decided)
Candidates already promised or left open. Tek picks; anything that changes UI goes through Claude Design first (◆).
- **All Music on the shared list (M16):** decided 2026-12-26, after 1.3.0 final, as its own task; plan in `docs/PLAN-M16.md`. No UI change; needs the 100k benchmark
- ~~Export and restore user data; relink single moved / renamed files (R-02)~~: built in 1.4-A (merged, PR #30), with a daily database backup
- ~~Favorites survive a retag (R-02b)~~: built in 1.4-B (merged, PR #31)
- Per-quality counts in the Quality dropdown; quality filter on Loved & rated (needs Rust queries)
- ◆ Genre / Decade About row (S6: In your library, Your listening)
- ◆ History page (or keep Favorites › Habits as the answer)
- ◆ Settings › Layout & Workspace, Settings › Keyboard; global hotkeys
- ~~M3U import / export; sidecar `.lrc` lyrics~~: built in 1.4-C (`1.4/m3u-lrc`)
- ◆ Playlist folders
- ◆ Queue album headers and a format line per row; taskbar progress bar; selection footer totals
- ◆ UI scale

## Later (only with a real need)
- Equalizer (scope in `docs/archive/ROADMAP-rev3.md` §3)
- Library Manager / tag editor (on hold; start with single-track and album tag fix)
- Opus playback, AAC gapless, CUE, DSD, WASAPI exclusive, multichannel downmix
- Folder view, scrobbling, auto-update (needs code signing), jump list, track-change toast, custom accent colour
- High-contrast theme; mobile app (separate project)

## Cut
- Audio visualizers (2026-12-04): GPU cost (R-08). Reopen only with a measured GPU budget.
