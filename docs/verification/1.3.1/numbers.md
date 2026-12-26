# 1.3.1: regression results

Run 2026-12-26 and 27 on `release/1.3.1`. App gates on the bench build of the final code, on copies of the real library (5,187 tracks) or on their own small libraries; never on the installed app's data.

## App gates
| Gate | Result | Gate | Result |
|---|---|---|---|
| lists-13l | 125 / 125 (note 1) | select-c1 | 21 / 21 |
| detail-13d | 37 / 37 | cleanup-2 | 23 / 23 |
| versions-13a | 30 / 30 | cleanup-3 | 16 / 16 (note 3) |
| home-13h | 19 / 19 | cleanup-4 | 237 / 237 |
| playlists-13p | 24 / 24 | remove | 29 / 29 (note 4) |
| favorites-13f | 36 / 36 | removed-13r | 20 / 20 |
| smart-13s | 24 / 24 | delete | 18 / 18 |
| sweep-13q | 28 / 28 | drop | 20 / 20 |
| data-14a | 18 / 18 (note 2) | open-art | 18 / 18 |
| retag-14b | 16 / 16 | quality | 24 / 24 |
| m3u-14c | 25 / 25 | csp | no violations |
| layout-l1-4, modes | ran to the end; results only recorded | | |

1. **Failed at first, a real bug, fixed.** The window reloaded and showed Home in the middle of the test, in every full run. WebView2's own right-click menu (Back, Refresh, Print) had opened, and a mouse click on the real screen chose Refresh. The browser trace shows the menu opening about 21 s before, then the click. The app now blocks that menu outside text fields, and the gate has five checks for it. It is probably also what stopped two runs of 1.3.0 ("a row was not there for a moment"), but that cannot be checked any more.
2. **Failed at first, a real bug, fixed.** Restore brought back one of two smart playlists with the same name. Two later failures were the test's own: its port was fixed and reached another gate's app. It now takes the port from `XCMP_PORT`.
3. One early run failed "commands sent quickly": right track, paused, but at 4 s instead of 30 s. It passed in the four runs after that. Not explained.
4. One run of five had no menu on the playlist row (28 of 29). It passed in the three runs after that. Not explained.

## Unit tests
- Rust: 158 of 158 (8 timing tests, marked ignored, were not run). Clippy: known warnings only, no errors.
- Frontend: 55 of 55. The style, string and type checks pass.
- stage6 (debug build, made before the two fixes): a panic and a page error reach the log.

## Playback (`playtest`, `D:\XCMP-Fixtures`)
- Gapless: the FLAC pair at 44.1 kHz has every frame (882,000 of 882,000) and no click at the boundary (0.00198 against 0.00201 elsewhere).
- Seek: 10-hour FLAC 300 of 300 sample-exact (half within 27 ms); 2-hour MP3 100 of 100 within one frame (half within 9 ms). Three of these tests ran at the same time.
- 350 seeks in a row: still playing, memory 8.2 → 9.3 MB.
- Output lost: paused at the same place, still paused after 1 s, resumes.
- A play counts at half the track; a seek does not count.

## 100k tracks (`D:\XCMP-TestLib`, on a hard disk)
| | 1.3.1 | 1.3.0 | Target |
|---|---|---|---|
| First scan | 1,136 s (801 s reading files, 332 s listing folders) | 637 s | 45 s: **missed** |
| Nothing changed, first time after the PC restarted | 112 s, all of it listing folders | not measured | 3 s: **missed** |
| Nothing changed, again | 0.71–0.82 s | 0.68 s | 3 s |
| Search, p50 / p95 | 3.4 / 10.1 ms | 3.0 / 9.6 ms | 15 ms |
| Rows for a scroll step, p95 | 1.1 ms | 0.8 ms | 5 ms |

The scan code is the same as in 1.3.0. The first scan ran beside two builds, so its time is not comparable. The 112 s is the disk: Windows had no folder data in memory yet.

Checked against the generator: 99,781 tracks and 9,257 albums as expected, none merged or split, no wrong tag in 6,840.

Scrolling (`bench-webview.mjs`, 1920 × 1079, one run): Songs and Albums hold 60 frames a second at normal speed (p95 16.8 ms). With the processor slowed 4×:

| p95 frame, ms | 1,000 px/s | 3,000 | 8,000 | flings |
|---|---|---|---|---|
| Songs | 17 | 33 | 50 | 50 |
| Albums | 33 | 50 | 117 | 67 |

Albums at 8,000 px/s is one frame above the 1.3.0 range (67–100). p95 there moves by a frame with the load of the computer (`docs/TESTING.md`, R-01).
