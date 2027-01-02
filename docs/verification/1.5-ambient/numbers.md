# 1.5 stage M: Listening modes and Ambient (CR-58, N23) · 2027-01-02

`scripts/ambient-15m-gate.mjs`, in the real app (debug build) on a copy of a real library, English and Arabic: **126 of 126**. Every check is in `results.json`.

## "Done when", by number
| # | Result |
|---|---|
| 1 | **Done.** Every way in (menu, Shift F11, clock button, by itself after 1, 3 or 10 minutes) and out (key, click, wheel, pointer) goes back to the app or the full-screen player it came from, with the focus where it was |
| 2 | **Done.** Weakest text: white cover 4.97, black 8.61, yellow 4.85, a real cover 4.91, no cover 8.29. Clock and title 10.8 or more |
| 3 | **Done.** 960×640 to 3440×1440, both languages: nothing overlaps; a very long title takes two lines |
| 4 | **Done, with a note on memory** (below). CPU is lower than the full-screen player's |
| 5 | **Done as far as it can be seen without an administrator.** Windows says the screen is kept on while Ambient plays; not when paused, left, minimized, closed to the tray or killed. Which program asks: `powercfg`, last section |
| 6 | **Done.** F11 and Ctrl M as before, also from Ambient |

## One hour
`scripts/ambient-hour.mjs`, 18 songs, details in `hour.json`. CPU in % of one core.

| | Full-screen player, before | Ambient, start | Ambient, end | Full-screen player, after |
|---|---|---|---|---|
| Page CPU | 47.8 | 39.0 | 34.6 (average 36.7) | 39.7 |
| App CPU (audio, debug build) | 30.8 | 31.0 | 30.4 | 30.6 |
| Memory, all processes (MB) | 400 to 426 | 414 | 459 | 421 to 449 |
| Script memory (MB) | 9.2 | 9.5 | 9.7 | 9.5 |
| Page elements | 3,172 | 3,173 | 2,912 | 2,859 |

Memory swings between 414 and 537 MB as covers load and are let go. The middle value of each 20 minutes is 427, 442 and 451 MB, so it drifts up a little; but it was back at 424 MB at minute 58, script memory is level and page elements fall. Read as Chromium's own cache, not a leak. The hour ran before the fix below, which changes neither drawing nor memory.

## Found by the last checks, and fixed
- **The screen could stay on behind a hidden window.** WebView2 doesn't tell the page when its window goes to the tray. Pausing and playing with a media key there asked Windows again. Now Rust asks only while the window is shown and not minimized.
- **The two new commands had no lane** (`lanes.rs`), so a quick "on, off" could arrive in the wrong order.

## Also run
173 Rust tests, clippy (nothing in the files of this stage), 75 unit tests, `tsc`, `check:styles`, `check:strings`, `player-15p-gate` (105 of 105) and `rest-14r-gate` (11 of 11), both updated for the fourth menu line. These two ran before the lane fix.

Not run: the 100k benchmark (nothing here touches the library), `modes-gate` (needs the 100k library) and the full regression suite (before the release).

## Decided while building
- The clock follows Windows' 12 or 24 hours; with 12 there is no AM/PM.
- The full-screen player gets the clock button and nothing else from its picture.
- At the end of the queue Ambient stays, paused, with the last song.

## For Tek, by hand
In a dev build (`npm run tauri dev`; the installed app is 1.4), play music and open Ambient with Shift F11. In a PowerShell window opened as administrator:

```powershell
powercfg /requests
```

Under DISPLAY: `xcmp.exe` with "XC-MP Ambient is open and music is playing". Pause, run it again: that line is gone. The same after leaving Ambient.
