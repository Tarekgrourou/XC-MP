# Stage D · drop adds to library: numbers (2026-12-15)

Gate: `XCMP_WORK=<scratch> node scripts/drop-gate.mjs`, 20 of 20 (`results.json`). A drop is the app's own drag-drop
event with real paths; dragging from Explorer itself is not covered.

## Drop at 100k (test library `D:\XCMP-TestLib\Music` scanned into a fresh db, 99,946 tracks)
One file outside the library: playback starts after 102 ms; the toast shows after 1.29 s (index rebuild).
At the 41-track gate library: one file 0.27 s, a folder of 20 files 0.26 s to the toast.
Cold scan of the test library for that db took 935 s (R-04, cold file reads; not changed by this stage).

## 100k Songs scroll (release bench build), frame p95 ms / long animation frames
`bench-webview.mjs --only scroll --rates 1,4 --page songs-flat|songs-grouped`. L1.3 numbers in `../layout-l1-3/numbers.md`.

| Page | CPU | 1,000 px/s | 3,000 px/s | 8,000 px/s | flings |
|---|---|---|---|---|---|
| Songs flat | 1× | 16.8 / 0 | 16.8 / 0 | 16.8 / 0 | 16.8 / 0 |
| Songs flat | 4× | 16.8 / 0 | 16.8 / 0 | 33.4 / 0 | 33.3 / 0 |
| Songs grouped | 1× | 16.8 / 0 | 16.8 / 0 | 16.8 / 0 | 16.8 / 0 |
| Songs grouped | 4×, 3 runs | 16.8 · 17.0 · 16.8 | 33.4 · 33.4 · 33.5 | 66.7 · 50.0 · 50.1 | 33.3 · 33.4 · 33.4 |

Same as L1.3 (grouped 4× at 8,000 px/s was 33 to 50 there); the 66.7 first run did not repeat.
