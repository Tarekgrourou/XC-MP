# XC-MP · Roadmap

Updated 2027-01-02. Versions only. Unscheduled ideas live in the Claude Design board **XC-MP · Idea Bank**; an idea moves here when it's picked for a version. The old roadmap (rev 3, with the feature-gap tables and reasoning) is `docs/archive/ROADMAP-rev3.md`.

## Shipped and built
| Version | What | State |
|---|---|---|
| **1.0** | Player core: library (SQLite + FTS5, 100k), gapless playback, all v5.0 screens, Arabic / RTL, mini and full-screen player, installer | 1.0.0-rc.2 (2026-12-04). Never tagged as final; superseded by 1.1 |
| **1.1** | Design freeze 1.1 (CR-02–CR-17): sidebar + Browse hub, Albums Grid / List / Split, detail pages, Genre / Decade, Home, rating, Favorites (Overview · Loved & rated · Habits), tray, media keys + SMTC, taskbar buttons, sleep timer, Open with. Then layout L1–L5, Remove from library, Delete file, drop files on the window | Shipped as 1.1.0-rc.2 (2026-12-15), tag `v1.1.0`; no final 1.1.0 build |
| **1.2** | Design freeze 1.2 (CR-18–CR-21): Compact density, sidebar Pinned grid, tray Controls menu. The drawn taskbar card (CR-21) was dropped later (B-04) | 1.2.0-rc.1 (2026-12-16). No final build; part of 1.3.0 |
| **1.3** | Design freeze 1.3 (CR-22–CR-32): one list system, detail pages, album versions and Files, Favorites redesign, playlist pages, Most played, Recently added, Smart playlists, Removed page. Plus 1.4-A (export and restore, daily backup, moved files), 1.4-B (hearts and pins follow a retag), 1.4-C (M3U, `.lrc`) and the five cleanup phases | **1.3.0** (2026-12-26). See `docs/STATUS.md` |
| **1.3.1** | All Music on the shared list (M16, `docs/verification/m16/numbers.md`), quality counts and the Loved & rated Quality filter (`docs/verification/quality-counts/numbers.md`), fixes | **1.3.1** (2026-12-27) |
| **1.4** | Design freeze 1.4 (`docs/design/v1.4/`): clearer player, queue, lists and search (CR-33–CR-49) and five fixes (F-1–F-5) | **1.4.0** (2027-01-02), tag `v1.4.0` (`docs/verification/1.4.0/`) |

## In progress
**1.5** · Design freeze 1.5 (`docs/design/v1.5/`, 2027-01-02): new logo, longer seek bar, Ambient, artist pictures, own setup. One stage = one session, one branch, one PR; builds are 1.5.0-beta.N. Order, risks and where it can stop: `docs/design/v1.5/PLAN.md`.

| Stage | What | Ids | State |
|---|---|---|---|
| **0 · Setup** | Package in the repo, docs updated | | Done |
| **L · Logo and file icons** | New icon everywhere, About, file-type icons | CR-50, 51, 52, 54, N25 | Built on `1.5/logo`, without CR-54 / N25: the update check failed |
| **P · Player bar and pins** | Longer seek bar, output picker, pins tile, playing marker, "190 plays" fix | CR-56, 57, 59, 60, F-6, N22 | Next |
| **M · Listening modes** | The menu and Ambient | CR-58, N23 | |
| **A · Artist pictures** | The picture window, pictures everywhere (database v12) | CR-55, N24 | |
| **I1 · Setup engine** | A setup that installs, with no design | N19, N20, N21 | High risk: if it fails, 1.5 ships with the normal installer |
| **I2 · Setup window** | The designed setup | CR-53 | |
| **R · Release** | 1.5.0 | | |

## Built, not released
Nothing.

## Next (not decided)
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
- Code signing (the real fix for the SmartScreen warning; yearly cost, worth it once other people download XC-MP), then auto-update (`docs/design/v1.5/PARKED.md`)
- Ambient on a second screen or as a Windows screen saver, if Ambient gets used (`docs/design/v1.5/PARKED.md`)
- CUE file icon: drawn, waits for CUE support (`docs/design/v1.5/PARKED.md`)
- README banner and social card, once their tagline is approved (`docs/design/v1.5/PARKED.md`)
- Scrobbling, jump list, track-change toast, custom accent colour
- High-contrast theme; mobile app (separate project)

## Cut
- Audio visualizers (2026-12-04): GPU cost (R-08). Reopen only with a measured GPU budget.
