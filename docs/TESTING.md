# XC-MP · Testing

Updated 2027-01-02. What's tested, what's waiting, and what's broken. Results live in `docs/verification/<stage>/`. How to choose tests: CLAUDE.md › Testing policy (100k benchmark only for scalability changes).

## Release gates
| Version / work | Automated (Claude Code) | Manual (Tek) | State |
|---|---|---|---|
| 1.0 stages 0–6 | Stage gates, 100k numbers (`verification/stage-*`) | Unplug test (stage-4), clean-machine install (stage-6) | Built and gated; the two manual checks never run |
| 1.1 stages A–H | Gates `verification/1.1-a` … `1.1-h` | Stage G checklist `verification/1.1-g/checklist.md` | Accepted 2026-12-07 (the boxes were never ticked in the file) |
| Layout L1–L5 | `verification/layout-*` | Page-by-page review | Accepted 2026-12-15 |
| Remove, Delete file, Drop | `verification/remove`, `delete`, `drop` | Quick checks with rc.2 | Done 2026-12-14/15; rc.2 drop gate 20 of 20 |
| 1.2.0-rc.1, 1.3.0-rc.1, rc.2 | `verification/1.2/`, `verification/1.3/`, `1.3-*`, `1.4-*` | Their checklists were never run | Replaced by the 1.3.0 checklist |
| **1.3.0** (checked as rc.3) | `verification/1.3.0/numbers.md` | `verification/1.3.0/checklist.md`: 15 of 15 | Accepted 2026-12-26 |
| **1.3.1** | `verification/1.3.1/numbers.md` | None: no change that needs the hardware checks again | Gates passed 2026-12-27; two bugs found and fixed, two one-time misses not explained |
| **1.4.0** | `verification/1.4.0/numbers.md` (stages: `verification/1.4-*`) | `verification/1.4.0/checklist.md`: 12 lines | Gates passed 2027-01-02; waiting for the checklist |

## Waiting on Tek
1. The 1.4.0 checklist on the real library: `verification/1.4.0/checklist.md`.
2. Clean-machine install, when a second PC is at hand: `verification/stage-6/numbers.md`.

## Open bugs
Add one line per bug: date · what · where · steps. Fixed bugs move to the CHANGELOG.

| Date | Bug | Where | State |
|---|---|---|---|
| 2026-12-16 | Row density changes the list's style, not just its height. Compact track lists get rounded rows, no dividers, a 640 px width cap and a 24 px cover; Balanced and Comfortable keep square full-width rows with dividers. Cause: CR-18 (L1 Tight table) was built as `.tk[data-compact]` overrides in `src/ui/tracklist/tracklist.css` and `compact` branches in `TrackList.tsx`, so it only reaches R3 TrackList pages; All Music (`.tm-row`) stays square with dividers at every density, and the Album preview / Split (`.tl-row`) is rounded at every density. CR-18 asked for a Lists density setting, not the global one. | Album, Playlist, Artist, Favorites track lists | Fixed in 1.3-L (`1.3/lists`): density changes row height only; `docs/verification/1.3-l/` |
| 2027-01-02 | Tab leaves a dialog after its last button when that button holds an icon (Settings › About, Appearance, Playback, Audio). Older than 1.5. The focus trap takes the icon's `<use href>` for a link | `src/ui/Dialog.tsx` (`FOCUSABLE`) | Open |

## Known limits (by design, not bugs)
- Opus can't play (R-06); AAC has a short gap between tracks (R-05).
- Unsigned installer: Windows SmartScreen warns "unknown publisher".
- Ratings, favorites and playlist slots are lost when a moved or renamed file can't be told apart from another (same size, length and tags; 1.4-A links only a single match), or when a file is moved and retagged between two scans.
- Album and artist hearts and pins follow a retag (1.4-B) only to a clear successor: not when an album is split evenly or one artist becomes two. Pinned genres do not follow.

## Risks
Full history: `docs/archive/RISKS-detail.md`.

| ID | Risk | State |
|---|---|---|
| R-01 | Scroll under 4× CPU throttle | Not seen again: measured in turn on 2026-12-26, 1.3-Q, the 1.3.0 list and the shared list have the same medians (`docs/verification/m16/numbers.md`). p95 there moves by a frame with the load of the computer, so compare only runs made in turn |
| R-02 / R-02b | Moved files / retagged albums lose favorites | Moved source folders (A9) and single moved or renamed files (1.4-A) keep their track; album and artist hearts and pins follow a retag (1.4-B). Export / restore (1.4-A) as a safety net |
| R-03 | Row fetch p95 11 ms while scrolling (prefetch hides it) | Open, not user-visible |
| R-04 | First scan of the 100k test library on a hard disk: 637 s (target 45 s); nothing changed: 0.7 s, but 112 s the first time after a PC restart (1.3.1); 1.4.0: 426 s | Open, target missed on a hard disk; Tek decides. Nearly all of it is the disk reading the files. The real library (5,423 tracks, two SSDs and a hard disk), nothing cached: about 46 s, 34 s of it the hard disk |
| R-05 | AAC gapless | Accepted |
| R-06 | Opus not playable | Accepted; reopen if the library has `.opus` |
| R-07 | Physical device loss | Closed 2026-12-26: the unplug check passed on 1.3.0-rc.3 |
| R-08 | Now-playing bars GPU cost | Mitigated (7.8 % GPU while playing) |
