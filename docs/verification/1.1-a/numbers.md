# 1.1 Stage A · gate numbers (2026-12-04)

Branch `1.1`. 1.0 = `main` (1.0.0-rc.2) built from a worktree and run back to back on the same machine.

## Migration on a copy of the real library
`%APPDATA%\com.xcmp.desktop\library.db` (+ WAL) copied to a scratch folder; `scanbench migrate _ <copy>`.

| Check | Result |
|---|---|
| Schema | v5 → v6, open + migrate 50 ms |
| Backup | `library.db.bak-20261204-215007` made before the migration |
| Rows before / after | tracks 5,423 · albums 475 · artists 302 · favorites 15 · playlists 1 (14 items) · plays 119 · pins 4: **all equal** |
| Integrity / foreign keys | `ok` / 0 problems |
| One-time tag re-read | 5,423 tracks, 0 unreadable, **58.7 s** (reads 58.7 s, writes 38 ms); flag cleared |
| New data | 4,007 tracks with a genre, 869 multi-genre (6,528 genre links); genres 151 → 198 (names now exact, no case merging); release type 1,249 · label 2,544 · comment 1,609 |
| Artist fallback (CR-04) | 66 albums get the track artist, 2 are Unknown |

The re-read time is file reads (cold cache, RISKS R-04). At 100k it will take minutes, in the background after the boot scan, with the library usable; it resumes if the app closes.

## 100k test library (`D:\XCMP-TestLib`, 99,946 tracks), `scanbench`
| | 1.0 | 1.1 |
|---|---|---|
| Cold scan, 5 alternating runs (ms) | 4,524 · 4,645 · 6,143 · 3,931 · 4,284 → **median 4,524** | 4,244 · 5,415 · 6,952 · 4,200 · 4,118 → **median 4,244** |
| Incremental boot scan ×3 (ms) | 567 / 531 / 542 · rerun 478 / 451 / 490 | 519 / 496 / 502 |
| FTS filter p95 / in-memory p95 (ms) | 5.37 / 2.20 · rerun 4.63 / 1.92 | 5.98 / 1.97 |
| Row fetch 200, p95 (ms) | 1.42 · rerun 0.70 | 0.76 |
| Cold sort Title / Album / Year (ms) | 9.2 / 10.0 / 10.6 | 9.6 / 10.6 / 11.5 |
| Artists (Name sort, rail entries) | 1,957 artists, 20 | 1,968 artists (+11 track-artist-only, CR-04), 20 |

Machine noise is about ±15 % per run (one pair of runs was slow for both builds).

## Scroll, real WebView2, 100k database (`bench-webview.mjs`)
Files: `bench-1x-1.0.json`, `bench-1x-1.1.json`, `bench-4x-1.0.json`, `bench-4x-1.1.json`.

| | 1.0 | 1.1 |
|---|---|---|
| 1×: frame p95 / frames > 16.7 ms / long frames | 5.7 ms / 0.0 % / 0 (all 4 phases) | 5.7 ms / 0.0 % / 0 (all 4 phases) |
| 1×: row fetch round trip p50 / p95 | 13.6 / 29.7 ms | 11.0 / 21.5 ms |
| 4×: frames > 16.7 ms (4 phases) | 3.4 · 11.0 · 12.6 · 5.3 % | 2.4 · 10.1 · 12.3 · 5.2 % |
| 4×: row fetch p50 / p95 | 56.1 / 170 ms | 54.0 / 159 ms |

1.1 is the same as 1.0. Both builds' 4× numbers are above the Stage 3 runs on this machine today (RISKS R-01, unchanged by 1.1).

## Unit tests
`cargo test --lib`: 41 passed. New: `classify::rail_groups_and_labels`, `rail_sort_puts_hash_after_z_and_unknown_last`, `hash_group_is_unicode_order`, `quality_classes`, `quality_sql_matches_rust`; `tags::splits_genres_as_tagged`; `db::migrates_v5_to_v6`.

## Screens
`missing-cover-b-albums.png`: Albums grid on the 100k library (no artwork in the test files). Missing cover B: title letter, 57 px on a 168 px tile (34 %); play bar note glyph; no disc. Rails: A–Z, `#`, `?`.
