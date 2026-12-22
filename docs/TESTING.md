# XC-MP · Testing

Updated 2026-12-16. What's tested, what's waiting, and what's broken. Results live in `docs/verification/<stage>/`. How to choose tests: CLAUDE.md › Testing policy (100k benchmark only for scalability changes).

## Release gates
| Version / work | Automated (Claude Code) | Manual (Tek) | State |
|---|---|---|---|
| 1.0 stages 0–6 | Stage gates, 100k numbers (`verification/stage-*`) | Unplug test (stage-4), clean-machine install (stage-6) | Built and gated; the two manual checks never run |
| 1.1 stages A–H | Gates `verification/1.1-a` … `1.1-h` | Stage G checklist `verification/1.1-g/checklist.md` | Accepted 2026-12-07 (the boxes were never ticked in the file) |
| Layout L1–L5 | `verification/layout-*` | Page-by-page review | Accepted 2026-12-15 |
| Remove, Delete file, Drop | `verification/remove`, `delete`, `drop` | Quick checks with rc.2 | Done 2026-12-14/15; rc.2 drop gate 20 of 20 |
| **1.2.0-rc.1** | `verification/1.2/numbers.md`, `gapless.json` | **`verification/1.2/checklist.md`: 0 of 27 done** | **Waiting on Tek** |

## Waiting on Tek
1. 1.2.0-rc.1 install + checklist (above).
2. Arabic native review: `docs/i18n/ar-1.1-review.md`, `docs/i18n/ar-1.2-review.md`.
3. Physical output-device unplug (R-07): `verification/stage-4/numbers.md`.
4. Cold-cache scan on the real library + drive type / Defender exclusion check (R-04).
5. Clean-machine install: `verification/stage-6/numbers.md`.
6. Queue: exact steps if a keyboard move or "Then from" still duplicates tracks (old A5, `docs/archive/ISSUES-1.0-rc1.md`).

## Open bugs
Add one line per bug: date · what · where · steps. Fixed bugs move to the CHANGELOG.

| Date | Bug | Where | State |
|---|---|---|---|
| 2026-12-16 | Row density changes the list's style, not just its height. Compact track lists get rounded rows, no dividers, a 640 px width cap and a 24 px cover; Balanced and Comfortable keep square full-width rows with dividers. Cause: CR-18 (L1 Tight table) was built as `.tk[data-compact]` overrides in `src/ui/tracklist/tracklist.css` and `compact` branches in `TrackList.tsx`, so it only reaches R3 TrackList pages; All Music (`.tm-row`) stays square with dividers at every density, and the Album preview / Split (`.tl-row`) is rounded at every density. CR-18 asked for a Lists density setting, not the global one. | Album, Playlist, Artist, Favorites track lists | Fixed in 1.3-L (`1.3/lists`): density changes row height only; `docs/verification/1.3-l/` |

## Known limits (by design, not bugs)
- Taskbar card "Loading next" never shows: the player has no loading state (1.2).
- Opus can't play (R-06); AAC has a short gap between tracks (R-05).
- Unsigned installer: Windows SmartScreen warns "unknown publisher".
- Ratings, favorites and playlist slots are lost when a moved or renamed file can't be told apart from another (same size, length and tags; 1.4-A links only a single match), or when a file is moved and retagged between two scans.
- Album and artist hearts and pins follow a retag (1.4-B) only to a clear successor: not when an album is split evenly or one artist becomes two. Pinned genres do not follow.

## Risks
Full history: `docs/archive/RISKS-detail.md`.

| ID | Risk | State |
|---|---|---|
| R-01 | Scroll under 4× CPU throttle | Open, small (Albums +2 points at 8k px/s); idle-machine run still owed |
| R-02 / R-02b | Moved files / retagged albums lose favorites | Moved source folders (A9) and single moved or renamed files (1.4-A) keep their track; album and artist hearts and pins follow a retag (1.4-B). Export / restore (1.4-A) as a safety net |
| R-03 | Row fetch p95 11 ms while scrolling (prefetch hides it) | Open, not user-visible |
| R-04 | Cold-cache scan of 100k files: 720 s (target 45 s); warm 3.8 s | Open, waiting on Tek's real-library check |
| R-05 | AAC gapless | Accepted |
| R-06 | Opus not playable | Accepted; reopen if the library has `.opus` |
| R-07 | Physical device loss unverified | Open until the unplug test |
| R-08 | Now-playing bars GPU cost | Mitigated (7.8 % GPU while playing) |
