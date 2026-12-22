# 1.4-B Hearts and pins survive a retag (2026-12-22)

## Gate (`scripts/retag-14b-gate.mjs`, own library of 12 silent WAV files, release bench build): 16/16, three runs in a row
Four albums and one artist loved and pinned in the app. While it runs, the files change on disk: a new title and year, a corrected title with a Picard id and a renamed artist, a moved folder of an album without an album artist. The folder watcher picks it up; pins follow in 2.1 s, in the same order; hearts keep their dates; the open Favorites page and the sidebar show the new names without a restart. A new library with the files at another path: Restore finds 10 of 12 tracks (one album left out on purpose) and brings back exactly the 3 albums and 1 artist that are there. No page errors. Screenshot: `favorites-after-retag.png` (covers are blank there because the web view loads no lazy images while the test window is covered).

## 100k (`scanbench`, `D:\XCMP-TestLib\Music`, 99,946 files)
The test library was not written to: the database copy held the "old" keys and titles instead.

| Scan | 1.4-B | 1.4-A build, same day |
|---|---|---|
| No change | 0.62 to 0.68 s | 0.64 s |
| 201 files retagged, 19 loved and pinned albums | 0.74 s, 19 of 19 hearts and pins followed, none left behind | |
| Every file read again | 31.4 and 31.7 s | 36.7 s |
| First scan, files not in the Windows cache, D: full and other work running | 730 s (586 s reading files, 140 s listing folders, 3.9 s writing) | not measured (5.6 s with cached files) |

The first-scan figure is disk time, not comparable with the 45 s target; writing is unchanged. Repeat it on an idle machine before 1.4 ships.

Export 0.58 s, restore preview 1.7 s, restore 3.4 s with nothing new (1.4-A: 0.49, 1.3 and 2.8 s; one run each).

## Earlier gates, run again with a working error check
The gates' "no page errors" check read `window.__xcmpErrors`, which nothing in the app ever set: it could not fail, in 1.4-A or in the 1.3 gates. `webview-cdp.mjs` now fills it (uncaught errors, rejections, `console.error`; checked with three planted errors).
- `data-14a-gate.mjs`: 18/18. One pin in the library copy already pointed at an album that is gone; it was never shown and is no longer restored, so the gate counts live pins.
- `sweep-13q-gate.mjs`: 28/28. It first showed 5 errors, all from the script's own key presses sent to `window`; real ones land on an element. The script now presses on the page body.
- Not run again: the other 1.3 and 1.1 stage gates that use the same check.

The helper could also attach to the hidden tray window while it was still at `about:blank` (an empty page, or a start-up timeout). It now takes only the main window.

## Tests
`cargo test --release --lib`: 101 passed, 7 ignored (timings). New: seven in `carry` (title, year, album artist, Picard id; half-finished retag; uneven and even split; merge; moved folder; artist rename and split; album text with a Picard id) and `userdata::albums_are_found_by_their_tracks`.
`tsc`, `check:styles`, `check:strings`.

## Skipped
Playback suite and scroll bench: neither is touched.
