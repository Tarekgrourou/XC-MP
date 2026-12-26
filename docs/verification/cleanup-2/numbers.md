# Cleanup phase 2 · gate numbers (2026-12-25)

"Before" is the release build of phase 1 (the same day), "after" is 1.3.0-rc.2. Test libraries of their own, never the real one.

## Open with, a folder of 200 FLACs of 26.5 MB (hard disk), from launch
Three runs each, alternating. Cold = the folder's files are out of the Windows file cache; the app itself is warm.

| | Before | After |
|---|---|---|
| First sound, cold | 16.8 / 17.1 / 17.4 s | **0.68 / 0.74 / 0.75 s** |
| First sound, warm | 0.63 / 0.64 / 0.64 s | 0.57 / 0.59 / 0.60 s |
| Whole folder in the queue, cold | 16.9–17.4 s | 17.7–18.1 s |
| Whole folder in the queue, warm | 0.68–0.83 s | 0.63–0.65 s |

What is left of the cold time is start-up: the window's page answers after 0.57–0.60 s, with or without a file to open.

## CPU, % of one core, app and its WebView2 processes
| | Before | After |
|---|---|---|
| Idle, 12 s × 2, everything | 0.4 / 1.4 | 0.1 / 0.3 |
| Playing, everything | 13.5–26.1 (median 19.2, n = 10) | 7.5–25.8 (median 14.1, n = 10) |
| Playing, the Rust process alone | 1.3–3.3 | 1.3–3.8 |

No increase. The spread between runs of the same build is larger than the difference between the builds.

## Playback tests
- `playtest gapless`: the same numbers as before for every pair (44.1 kHz: all 882,000 frames, error −90.3 dB, no step at the boundary).
- `playtest seekacc`: 300 of 300 seeks sample-exact in the 10-hour FLAC, 100 of 100 within one frame in the MP3.
- `cargo test`: 137 passed, 0 failed, 8 ignored (100k timing tests). `node --test`: 21 passed. `npm run build`: ok.
- The player, queue and engine tests also ran 40 times under load without a failure. That stress run found a race that is fixed here: a late "end" of the track before could stop the one just started.

## Tests seen failing before the fix
T5a (render and engine), H8, H9 (engine and player), unknown length, H10, M3 (the audio control thread waited 5.5 s for a busy library), M5. T4 and M4 are new functions, so their tests could not run on the old code; they were written with the functions.

## Real app
`node scripts/cleanup-2-gate.mjs <fixtures>`: all passed. Drag, release, cancel, track change and wheel in the play bar and the mini player; "Then from"; Play after the end; the 6-channel file; quit and start again while paused with shuffle on.

## Taskbar and mini player, seen on this PC (Windows 11, light taskbar)
| Window | Hover | Peek |
|---|---|---|
| Normal | live window, four buttons, title "Track · Artist" | live window |
| Maximised | live window, four buttons | live window |
| Minimised | live window, four buttons | live window |
| Closed to the tray and restored | live window, four buttons | live window |

Alt+Tab and Win+Tab, window maximised: live window. No gray window anywhere. Not looked at: Alt+Tab and Win+Tab in the other three states, a dark taskbar.

Mini player: no taskbar preview of its own while open. It stays visible when the main window is minimised. With "always on top" off, Show main window puts it behind and Ctrl M brings it to the front again (read from the window order).

## 30-minute playback run
**Run 1, void as a 30-minute check.** It played for 22 minutes: the paused seek stayed at 1:00.000, the deleted Track 005 was passed over, and after a restart the same track came back paused at the same millisecond. At 23:39:12 Windows reported the output device gone (Logi Z207; Windows' own audio log has the change at the same second). The app paused and did not switch devices, as designed.

**Run 2, void.** The test script hung at the restart after 15 minutes (it waited for a reply from an app that had already quit). Playback had no stall until then. Script fixed.

**Run 3, passed (2026-12-26, 02:41–03:12).** 30.5 minutes, 12 tracks, 0 stalls, 0 failures, no console errors. Track 005, deleted while the app ran, was passed over. Seek while paused: 1:00.000 kept. Quit and restart: Track 007 at 1:57.939 before and after, paused.
