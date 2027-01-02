# 1.4.0: regression and release results

Run 2027-01-02 on `release/1.4.0` (main with PR 53, plus the version number; no app code changed here). Always on copies of the real library (5,033 tracks) or on small libraries made by the scripts; never on the installed app's data.

**Installer:** `XC-MP_1.4.0_x64-setup.exe`, 7.7 MB, not signed. SHA-256 `C3D0F78C663A4252DDE79119C161D7BCA8141503EBB3C11660D013F011647527`. It was **unpacked, not run**: running it would replace the installed app. So the setup steps themselves are line 1 of `checklist.md`.

## Every line of the 1.4 package, on the app from the installer
`XCMP_RELEASE=1` with the unpacked exe: **833 of 833**.

| Line | What was seen | Script |
|---|---|---|
| F-1 | Both panels, both directions, pointer behind and ahead of the edge: 8 px handle, one line at the edge, resize cursor | fixes-14x (66) |
| F-2 | Ctrl A and a drag select nothing on Home, Browse, Album, Queue, Info, Lyrics, Settings, a dialog and Properties. Ctrl A still selects rows in lists and Albums, and text in fields. Dragging tracks works. Copy on every path | fixes-14x |
| F-3 | Text cursor only over fields; buttons, sliders and edges keep theirs | fixes-14x |
| F-4 | At 960 the queue covers Browse (four tabs), Genre, Decade, Albums (Grid, List, Split) and a scrolled Album. A press beside it closes it; menus and dialogs open above | fixes-14x |
| F-5 | Every column on, custom widths: the app is as wide as the window at 960, 1100, 1366, 1920, shrinking and growing | fixes-14x |
| CR-33 | Both Home shelves end in a cover; View all with the total opens Recently added, See all stays on Rediscover. Browse and Album keep "+N more" | player-14p (390), rest-14r (10) |
| CR-34 | Order from the start in both directions, width, same text in the palette; free space drags; disabled with no library | player-14p, rest-14r |
| CR-35 | S and R through every state, names, words from 1400 px, nothing in the transport moves | player-14p |
| CR-36 | Order of the end buttons, count, tab logic, tooltips, mini player and full screen by button and key and disabled with nothing loaded, the Settings switch. Seek bar at least as long as the table asks, no overlap, 960 to 1920 | player-14p, rest-14r |
| CR-37 | The parts with count and length, source line, disc headings, shuffle, 150 left of a playlist, reorder, remove, Clear, no reorder in Up next, empty queue | queue-14q (107) |
| CR-38 | Notice, footer, tracks below still play, Turn off and its focus; a status message, no animation | queue-14q, rest-14r |
| CR-39 | Five groups, position and contents with one and two discs, Copy, Show in folder, folding, nothing cut | queue-14q |
| CR-40 | Every state, the error with a locked file and Try again, press a line, keys, Back to current line, new track; panel and full screen | queue-14q |
| CR-41 | Tag numbers, "2.1" with two discs, none without a number, playing bars, Flat as before | lists-14l (161) |
| CR-42 | Album column off and back, Columns menu, format only where it differs, "Can't play" always | lists-14l, rest-14r |
| CR-43 | The four situations, tooltips, cut title, compact bar, same track as Home, one line from 1920 to 960 | lists-14l |
| CR-44 | Genre, decade, No genre tag, Unknown year | lists-14l |
| CR-45 | Tab order, Ctrl 3 and 4, hidden header buttons, Back, the page on its own | lists-14l |
| CR-46 | Tabs and counts, filter inside a tab, empty tab, label, the smart playlist's line | lists-14l |
| CR-47 | Order, at most 5, genres, Play and Open, every destination by mouse and key, footer, Clear, no results, Arabic | find-14f (99) |
| CR-48 | Saved only on use, last 8, run, remove, Clear all, kept after a reload; not in an export | find-14f, rest-14r |
| CR-49 | The same parts, every row plays, keys, 300 added tracks, nothing follows | queue-14q |
| Looks | 15 pages and panels, light and dark, English and Arabic, at 1920, 1440, 1366 and 960: nothing cut or sticking out | all of them |

Also on that app: version 1.4.0 in About, no content-security violation, a clean console, no test hooks in the page.

## Older app gates (bench build of the same code)
| Gate | Result | Gate | Result |
|---|---|---|---|
| lists-13l | 125 / 125 (a) | select-c1 | 21 / 21 |
| detail-13d | 37 / 37 (a) | cleanup-2 | 23 / 23 (a) |
| versions-13a | 30 / 30 | cleanup-3 | all passed |
| home-13h | 19 / 19 (b) | cleanup-4 | 237 / 237 (a) |
| playlists-13p | 24 / 24 | remove | 29 / 29 |
| favorites-13f | 36 / 36 | removed-13r | 20 / 20 |
| smart-13s | 24 / 24 | delete | 18 / 18 |
| sweep-13q | 28 / 28 | drop | 20 / 20 (a) |
| data-14a | 18 / 18 | open-art | 18 / 18 (c) |
| retag-14b | 16 / 16 | quality | 24 / 24 |
| m3u-14c | 25 / 25 | csp | no violations (c) |
| stage6 (debug build) | a panic and a page error reach the log | layout-l1-4, modes | ran to the end; results only recorded |

No failure was a bug in the app. What changed in the scripts:
- **(a) They looked for something 1.4 moved on purpose:** detail-13d, the second album button (CR-43); lists-13l, the Album column in Songs, Grouped (CR-42), and it now ends with an error when a check fails; cleanup-2, rows of Up next (CR-37); drop, the Queue button, now in the player bar (CR-36), and already open in the full-size test window; cleanup-4, the shuffle pill (CR-35).
- **(b) Test data:** home-13h expects a recent play, so its copy of the library gets one.
- **(c) Timing:** open-art looked at the queue's covers after a fixed 3 s and failed twice while builds and other gates kept the disk busy; it now waits up to 20 s (covers were there after 3.0 s on the run that counts). csp reloaded the page before the app had opened it.

## Unit tests
- Rust: 167 of 167 (8 timing tests, marked ignored, were not run). Clippy: known kinds of warnings, no errors.
- Frontend: 70 of 70. Style, string and type checks pass.

## Playback (`playtest`, `D:\XCMP-Fixtures`)
- Gapless: both 44.1 kHz pairs have every frame (882,000 of 882,000) and no click at the boundary (0.00198 against 0.00201 elsewhere).
- Seek: 10-hour FLAC 300 of 300 sample-exact (half within 26 ms); 2-hour MP3 100 of 100 within one frame.
- 350 seeks in a row: still playing, memory 7.6 → 8.0 MB, slowest 42 ms. In an earlier run beside gates on the same disk, at least one MP3 seek was not confirmed within 2 s; it did not come back alone.
- Output lost: paused at the same place, still paused after 1 s, resumes. Simulated; the unplug check by hand passed on 1.3.0.
- A play counts at half the track; a seek does not count.
- Not run: `loopback` (it plays aloud on the speakers).

## 100k tracks (`D:\XCMP-TestLib`, on a hard disk)
| | 1.4.0 | 1.3.1 | Target |
|---|---|---|---|
| First scan | 426 s (422 s of it reading files) | 1,136 s | 45 s: **missed** |
| Nothing changed | 0.61–0.65 s | 0.71–0.82 s | 3 s |
| Search while typing, p50 / p95 | 3.5 / 10.1 ms | 3.4 / 10.1 ms | 15 ms |
| Rows for a scroll step, p95 | 1.0 ms | 1.1 ms | 5 ms |

The first scan ran beside one app gate for three minutes, and part of the files had been read shortly before, so its time is not a clean comparison with 1.3.1. The scan code is the same.

A second full scan, with most files still in memory, took 213 s. Checked against the generator: 99,781 tracks and 9,257 albums as expected, none merged or split, no wrong tag in 6,840.

One search of the whole run took 16.7 ms, above the target; p95 is what the target is held to.

Scrolling (`bench-webview.mjs`, 1920 × 1079, one run), 95 % of frames within, ms. The test window now opens on a 180 Hz screen, so 5.7 is full speed; earlier runs were on 60 Hz (16.8) and can't be compared one to one.

| | 1,000 px/s | 3,000 | 8,000 | flings |
|---|---|---|---|---|
| Songs | 5.7 | 5.7 | 5.7 | 5.7 |
| Albums | 5.7 | 5.7 | 5.7 | 5.7 |
| Songs, processor slowed 4× | 17 | 33 | 44 | 17 |
| Albums, processor slowed 4× | 28 | 50 | 61 | 22 |

## Seen, not changed
- Full-screen lyrics lines stand close together; the "1" on the full-screen Repeat button sits far from its icon.
- The Columns button sticks out 2 px at 1100.
- In Arabic Most played with the panel open, "184 تشغيلًا" wraps.
