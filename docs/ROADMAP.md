# XC-MP · Roadmap

Updated 2027-01-01. Versions only. Unscheduled ideas live in the Claude Design board **XC-MP · Idea Bank**; an idea moves here when it's picked for a version. The old roadmap (rev 3, with the feature-gap tables and reasoning) is `docs/archive/ROADMAP-rev3.md`.

## Shipped and built
| Version | What | State |
|---|---|---|
| **1.0** | Player core: library (SQLite + FTS5, 100k), gapless playback, all v5.0 screens, Arabic / RTL, mini and full-screen player, installer | 1.0.0-rc.2 (2026-12-04). Never tagged as final; superseded by 1.1 |
| **1.1** | Design freeze 1.1 (CR-02–CR-17): sidebar + Browse hub, Albums Grid / List / Split, detail pages, Genre / Decade, Home, rating, Favorites (Overview · Loved & rated · Habits), tray, media keys + SMTC, taskbar buttons, sleep timer, Open with. Then layout L1–L5, Remove from library, Delete file, drop files on the window | Shipped as 1.1.0-rc.2 (2026-12-15), tag `v1.1.0`; no final 1.1.0 build |
| **1.2** | Design freeze 1.2 (CR-18–CR-21): Compact density, sidebar Pinned grid, tray Controls menu. The drawn taskbar card (CR-21) was dropped later (B-04) | 1.2.0-rc.1 (2026-12-16). No final build; part of 1.3.0 |
| **1.3** | Design freeze 1.3 (CR-22–CR-32): one list system, detail pages, album versions and Files, Favorites redesign, playlist pages, Most played, Recently added, Smart playlists, Removed page. Plus 1.4-A (export and restore, daily backup, moved files), 1.4-B (hearts and pins follow a retag), 1.4-C (M3U, `.lrc`) and the five cleanup phases | **1.3.0** (2026-12-26). See `docs/STATUS.md` |
| **1.3.1** | All Music on the shared list (M16, `docs/verification/m16/numbers.md`), quality counts and the Loved & rated Quality filter (`docs/verification/quality-counts/numbers.md`), fixes | **1.3.1** (2026-12-27) |

## In progress
| Version | What | State |
|---|---|---|
| **1.4** | Design freeze 1.4 (`docs/design/v1.4/`): clearer player, queue and lists (CR-33–CR-49) and five fixes (F-1–F-5). Stages: 0 Setup → X Fixes → P Player and shell → Q Queue → L Lists → F Find → R Release | Stages 0, X (F-1–F-5) and P (CR-33–CR-36) built, 2027-01-01; Q (CR-37–CR-40, CR-49) L (CR-41–CR-46) and F (CR-47, CR-48) built, 2027-01-02 |

## Built, not released
Nothing.

## Next (after 1.4, not decided)
Candidates already promised or left open. Tek picks; anything that changes UI goes through Claude Design first (◆).
- ESLint for the frontend (new development dependency, proposed in cleanup phase 5)
- ◆ Folder page (CR-31), Fix tags on Album › Files (CR-24), left out of 1.3
- ◆ Genre / Decade About row (S6: In your library, Your listening)
- ◆ History page (or keep Favorites › Habits as the answer)
- ◆ Settings › Layout & Workspace, Settings › Keyboard; global hotkeys
- ◆ Playlist folders
- ◆ Queue album headers and a format line per row; taskbar progress bar; selection footer totals
- ◆ UI scale

Parked from the 1.4 review (Tek, 2027-01-01). Each needs its own design round and Tek's word first:
- ◆ Home redesign, customizable (`docs/design/v1.4/PARKED.md` §1)
- ◆ Sidebar collapse (`docs/design/v1.4/PARKED.md` §2, no. 10)
- ◆ Album modes (`docs/design/v1.4/PARKED.md` §2, no. 26)
- ◆ Library health (`docs/design/v1.4/PARKED.md` §2, no. 48)

Keep in mind, not scheduled; look at them when designing near them:
- ◆ Playlists in the main navigation (`docs/design/v1.4/PARKED.md` §3, no. 7)
- ◆ Library explorer: foldable, text tabs, a find field (`docs/design/v1.4/PARKED.md` §3, no. 9)
- ◆ Title, artist and artwork in the player bar are links (`docs/design/v1.4/PARKED.md` §3, no. 15)
- ◆ Panel tabs always show their names (`docs/design/v1.4/PARKED.md` §3, no. 19)
- ◆ Browse tabs named at every width (`docs/design/v1.4/PARKED.md` §3, no. 22)
- ◆ Loved is not Rated (`docs/design/v1.4/PARKED.md` §3, no. 35)

## Later (only with a real need)
- Equalizer (scope in `docs/archive/ROADMAP-rev3.md` §3)
- Library Manager / tag editor (on hold; start with single-track and album tag fix)
- Opus playback, AAC gapless, CUE, DSD, WASAPI exclusive, multichannel downmix
- Scrobbling, auto-update (needs code signing), jump list, track-change toast, custom accent colour
- High-contrast theme; mobile app (separate project)

## Cut
- Audio visualizers (2026-12-04): GPU cost (R-08). Reopen only with a measured GPU budget.
