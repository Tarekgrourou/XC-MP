# Quality counts and the Loved & rated filter

2026-12-26, bench build, on a copy of the real library: 432 albums, 5,187 tracks, 46 loved or rated. `scripts/quality-gate.mjs`: **24/24** (`results.json`).

Checked: every menu count equals what its filter lists (Albums, Genre and Decade on both tabs, Loved & rated with Show), no match, clear, Back, separate from Browse, the bar at 1440 and 1100 with the queue on, English and Arabic, console clean. At 1100 the app hides the queue panel, so those two runs match the ones without it.

Median of 60 calls, in ms, including the trip between page and Rust. "Before" is the bench program built earlier the same day, before this change.

| Query | Before | After, run 1 | After, run 2 |
|---|---|---|---|
| Albums, all | 4.2 | 3.6 | 3.0 |
| Albums, Lossless | 2.6 | 3.2 | 2.7 |
| Genre page header | 1.4 | 1.6 | 1.4 |
| Loved & rated | 2.9 | 3.5 | 3.1 |

The differences are within run-to-run noise. The 100k benchmark was not run: no SQL, index, scan or list change, only counting over the index in memory.
