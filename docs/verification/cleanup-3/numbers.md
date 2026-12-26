# Cleanup phase 3 · numbers (2026-12-26)

"Before" is the release build of 1.3.0-rc.2 (`main` at `2aeba1d`), "after" the release build of `cleanup/3-speed`. Libraries: a copy of a real one (5,229 tracks, 435 albums, 7 folders) and the generated 100k one (99,946 tracks, 9,257 albums, 1 folder). Never the real library itself.
Made with `scripts/cleanup-3-measure.mjs` (window thread: `scripts/ui-probe.ps1`) and `scanbench`.

## The window thread while a scan runs
Full rescan = every file is read again. 30 s of switching pages, searching, rating and adding to a playlist.

| | 500 albums, before | after | 100k, before | after |
|---|---|---|---|---|
| Longest block (gate: 100 ms) | 8,111 ms (one search) | **4.8 ms** | 576 ms | **4.7 ms** |
| Blocks over 100 ms | 1 | 0 | 7 | 0 |
| Slowest search reply | 8,116 ms | 19 ms | 129 ms | 49 ms |
| Ratings and playlist adds that failed ("database is locked") | 7 | 0 | 10 | 0 |
| Slowest rating reply | – | 174 ms | – | 1,752 ms |
| Page refreshes | 9 | 8 | 7 | 6 |

On 500 albums the scan was soon over: 15 of 61 rounds fell inside it before, 3 of 88 after. The 100k run is the real test: every round fell inside the scan (69 before, 50 after).
A rating that comes while the scan writes now waits its turn; the window stays free meanwhile. Median 5 ms.

## Rescan with nothing changed
| | 500 albums, before | after | 100k, before | after |
|---|---|---|---|---|
| Page refreshes / folders | 7 / 7 | 0 / 7 | 1 / 1 | 0 / 1 |
| Longest block | 13 ms | 2.1 ms | 93 ms | 2.7 ms |

## CPU, % of one core
Measured without the window probe, which itself costs about 4 %. "All" includes the WebView2 processes and moves with whatever else the PC does.

| | 500 albums, before | after | 100k, before | after |
|---|---|---|---|---|
| Idle, app process (12 s × 2) | 0.9 / 0.7 | 0.1 / 0.1 | 0.4 / 1.0 | 0.8 / 0.4 |
| Idle, all | 2.2 / 1.4 | 7.5 / 8.9 (see below) | 2.1 / 3.8 | 0.8 / 1.2 |
| Playing, all: Home / Favorites / Browse / Albums | 11.1 / 9.6 / 11.7 / 9.6 | 13.1 / 7.6 / 7.2 / 9.4 | 15.4 / 8.8 / 13.1 / 12.7 | 9.4 / 12.9 / 12.9 / 15.6 |

The 7.5 / 8.9 did not come back. Old and new run in turn on the same copy, two rounds: all 1.0 / 1.6 / 1.3 / 1.6 before, 0.5 / 1.3 / 0.1 / 0.7 after; app process 0.5–1.2 before, 0–0.5 after. CPU while playing shows no clear change.

## Renders
| | 500 albums, before | after | 100k, before | after |
|---|---|---|---|---|
| Page renders a minute while playing: Home, Favorites, Browse | 0 | 0 | 0 | 0 |
| Page renders a minute while playing: Albums | 488 | 0 | 490 | 0 |
| 40 mouse moves over Songs: page renders | 43 | 0 | 40 | 0 |

## 2,010 songs in Up next
| | 500 albums, before | after | 100k, before | after |
|---|---|---|---|---|
| `queue_view` reply, median | 148 ms | 52 ms | 136 ms | 42 ms |
| Reply size | 975 KB | 982 KB | 740 KB | 739 KB |
| Rows in the page | 2,110 | 129 | 2,110 | 129 |

The reply still holds every row; the player no longer waits for it.

## 100k benchmark (`scanbench`, files in the Windows cache)
| | Target | Before | After |
|---|---|---|---|
| Cold scan, 3 runs in turn | < 45 s | 9.9 / 4.7 / 4.8 s | 4.5 / 4.7 / 6.0 s |
| Incremental scan | < 3 s | 0.68 / 0.66 s | 0.55 / 0.52 s |
| Filter (index / memory), max | < 15 ms | 9.4 / 3.0 ms | 7.2 / 2.7 ms |
| Search (Ctrl K), max | < 15 ms | 13.2 ms | 13.1 ms |
| Row fetch, 200 rows, max | < 5 ms | 1.4 ms | 1.3 ms |

An earlier cold run of the new build took 9.0 s; single runs of both builds vary that much.
The first read of the generated files, not in the Windows cache and with other work running on the PC, took 16 min 37 s. That is the known open risk R-04 (`docs/TESTING.md`, 720 s then), not something this phase changes.

## Gates
- `scripts/cleanup-3-gate.mjs` on a copy of a real library, with 2,000 and with 60 songs in Up next: all passed. Next, seek, volume, pause sent without waiting: 10 of 10 end on the right track, paused, at the right second. Arrow keys, Alt + arrow, Delete, drag and focus in Up next. A rescan with nothing new refreshes no page.
- `cargo test` 156 passed, 8 ignored; `node --test scripts/tests/` 27 passed.
- Phase 2: `cleanup-2-gate.mjs` all passed. Phase 1, on the release bench build: `select-c1-gate.mjs` 21/21, `playlists-13p-gate.mjs` 24/24, `favorites-13f-gate.mjs` 36/36.
- Not tested: a sound device that is really unplugged (R-07). The check interval (2 s playing, 10 s at rest) has a unit test.
