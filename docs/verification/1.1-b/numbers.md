# 1.1 Stage B gate · Sidebar + Browse · 2026-12-05

Release bench build (`tauri.bench.conf.json`), real Tauri WebView2 over CDP, 1920×1079, balanced density.
100k: the generated 99,946-track database used for Stage A (`bench/11.db`). Screenshots: copy of the real
library (5,423 tracks). Baselines: Stage A `docs/verification/1.1-a/bench-*-1.0.json` (1.0) and `-1.1.json`
(1.1 after Stage A). Raw files: `bench-{1x,4x}-songs-{flat,grouped}.json`, `ipc.json`, `gate.json`.

## Scroll at 100k (frame p95 ms · share of frames over 16.7 ms)

| Run | 1,000 px/s | 3,000 px/s | 8,000 px/s | 5 flings |
|---|---|---|---|---|
| 1× · 1.0 (Stage A) | 5.7 · 0 % | 5.7 · 0 % | 5.7 · 0 % | 5.7 · 0 % |
| 1× · Browse Songs Flat | 5.7 · 0 % | 5.7 · 0 % | 5.7 · 0 % | 5.7 · 0 % |
| 1× · Browse Songs Grouped | 5.7 · 0 % | 5.7 · 0 % | 5.7 · 0 % | 5.7 · 0 % |
| 4× · 1.0 (Stage A) | 11.2 · 3.4 % | 27.7 · 11.0 % | 33.2 · 12.6 % | 16.7 · 5.3 % |
| 4× · Flat (median of 3 runs) | 11.2 · 3.5 % | 27.8 · 9.6 % | 27.8 · 12.6 % | 16.7 · 5.0 % |
| 4× · Grouped | 16.7 · 4.6 % | 27.9 · 12.9 % | 33.3 · 10.7 % | 16.6 · 4.4 % |

4× is noisy: the first Flat run showed 48.9 % at 3,000 px/s, and two reruns gave 9.6 % and 3.4 %. No long
animation frames at 1×. DOM nodes stay at about 1,830, as in 1.0.

## Jump, block fetch, sort, filter (ms)

| | Jump to filled p50 / p95 | Block fetch p50 / p95 | Sort click→paint median / max | Filter "l" key→paint |
|---|---|---|---|---|
| 1× · 1.0 | 27.3 / 36.3 | 11.0 / 21.5 | 24.9 / 37 | 25.1 |
| 1× · Flat | 29.2 / 41.5 | 14.5 / 26.9 | 23.5 / 39 | 20.7 |
| 1× · Grouped | 26.4 / 34.5 | 14.4 / 23.3 | 32.6 / 40 | 25.4 |
| 4× · 1.0 | 159 / 200 | 54 / 159 | 144 / 198 | 149 |
| 4× · Flat | 153 / 210 | 54 / 154 | 117 / 141 | 62 |
| 4× · Grouped | 195 / 237 | 76 / 189 | 126 / 180 | 98 |

Grouped at 4× is about 20–40 % slower to fill a jump than Flat. The block query is the same (groups come
once with the view, blocks reuse it). The extra time is the main thread drawing album headers and asking for
their heads. At 1× Grouped is level with 1.0. Main heap: 19.6 MB Flat, 22.5 MB Grouped at 1× (1.0: 27.9 MB).

## Browse queries over IPC at 100k (ms, round trip)

| Call | First | p50 | p95 |
|---|---|---|---|
| summary | 2.1 | 1.0 | 1.3 |
| Songs grouped · album artist · first block | 1.9 | 1.3 | 1.7 |
| Songs grouped · year ↓ | 1.6 | 1.3 | 1.6 |
| Songs grouped · block at 50k | 2.1 | 1.1 | 1.4 |
| Songs · Hi-Res chip | 1.5 | 1.1 | 1.7 |
| Songs · filter "love" | 1.4 | 1.1 | 1.5 |
| Artists A–Z / plays / Lossless | 1.7 / 1.2 / 2.0 | 1.0 / 1.3 / 1.4 | 1.4 / 1.8 / 1.6 |
| Genres · tracks | 1.5 | 1.1 | 1.6 |
| Decades | 1.4 | 1.2 | 1.5 |
| Album heads · 40 | 3.4 | 2.1 | 2.5 |

"First" is the first call from the script; the app had already built its index at boot.

## Screenshots (real library)

`03`–`09` light, `03` and `07` dark, `15`–`17` at 1100 (panel closed), `03` RTL. The letter rail stays put
while the list scrolls (`gate.json`: rail top 252 → 52 px after scrolling 2,000 px, i.e. pinned at the
workspace top + `space-200`).

## Unit tests

`cargo test`: 47 passed. Browse (`browse.rs`): `artists_group_by_album_artist_newest_first`,
`genres_as_tagged_with_no_genre_bucket`, `decades_bucket_unknown_years`, `quality_chip_narrows_tracks_first`,
`strips_most_played_first_for_genres_and_decades`, and `songs_grouped_query` on a database fixture (album
groups, quality narrowing, genre narrowing incl. "No genre tag", group track ids under a chip).
There is no frontend test runner in the project; the rules live in Rust.
