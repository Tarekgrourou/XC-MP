# Layout L1 gate · R5 + R1 · 2026-12-11

Release bench build, real WebView2 over CDP. Screenshots: copy of the real library (5,423 tracks). Scroll: 100k
database scanned today from `D:\XCMP-TestLib` (99,946 tracks). Raw: `gate.json`, `bench-*.json`. Script:
`scripts/layout-l1-gate.mjs`.

## Header and command bar (1440 × 900, `gate.json`)

Shrink order on every bar (R1, Tarek 2026-12-11): 1 Columns → icon button · 2 sort value truncates at
`--cmdbar-sort-max` (92) · 3 filter 200 → `--cmdbar-filter-min` (140) · 4 tab labels hide · 5 count hides · 6 the
words "Quality" / "Sort" hide. Browse's four bars hide labels **as a group**: each tab records, at step 3, the
width it needs to keep its labels (per language, kept in localStorage), and every tab hides them when its bar is
narrower than the widest need (Songs).

| | Header top / height | Bar top / height | Bar width | Tab labels | Steps taken |
|---|---|---|---|---|---|
| Queue closed (light, dark, Arabic) | 60 / 44 on all 4 | 128 / 48 on all 4 | 1124 on all 4 | **shown on all 4** | Songs 1–3 (Arabic: 1) · others none |
| Queue open | 60 / 44 on all 4 | 128 / 48 on all 4 | 806 Songs · 796 others | **hidden on all 4** | Songs 1–6 · Artists, Genres 1–5 · Decades 1–4 |
| 1100, queue closed and open | 60 / 44 | 128 / 48 | 828–850 | hidden on all 4 | 4–6 |
| Albums, Playlists, Favorites (3 tabs) | 60 / 44 | 128 / 48 | 1124 | — | none |
| Genre, Decade pages (detail header above) | — | 188 / 48 | 1124 | — | none |

Every slot sits on one line and no bar overflows (`scrollWidth − clientWidth = 0`) in all 46 measurements. With the
queue open the Songs bar is 10 px wider (its workspace has no page scrollbar; the table scrolls itself); top,
start edge and height match. Contact sheets: `sheet-browse-*.png` (4 tabs stacked, same crop),
`sheet-narrow-1100-queue.png`.

## Sticky (scrolled 2,000 px)

Songs and Genres: bar pinned at 52 (workspace top 44 + `space-200`), `data-pinned` set (1 px rule shown), Songs
table head flush under the bar (gap 0). `sticky-*.png`.

## Scroll at 100k (frame p95 ms · share over 16.7 ms), same machine, same session

Measured on the first L1 build. The shrink-order change after it touches only the bar (CSS and fit steps).

The display is vsync-paced at 60 Hz today (p50 16.7 at 1×), so "over 16.7 ms" counts 16.8 ms jitter. Earlier gates'
5.7 ms p95 came from a different refresh state, so pre-L1 (`12db757`) was rebuilt and run here as the baseline.

| Run | 1,000 px/s | 3,000 px/s | 8,000 px/s | 5 flings |
|---|---|---|---|---|
| 1× base · Flat | 16.8 · 26.7 % | 16.8 · 38.3 % | 16.8 · 42.9 % | 16.8 · 47.1 % |
| 1× L1 · Flat (2 runs) | 16.8 · 25.8 / 32.1 % | 16.8 · 37.9 / 42.1 % | 16.8 · 41.7 / 45.0 % | 16.8 · 48.0 / 50.1 % |
| 1× base · Grouped | 16.8 · 30.8 % | 16.8 · 42.5 % | 16.8 · 44.2 % | 16.8 · 51.2 % |
| 1× L1 · Grouped (2 runs) | 16.8 · 25.4 / 29.9 % | 16.8 · 42.9 / 40.0 % | 16.8 · 38.6 / 44.2 % | 16.8 · 51.3 / 51.2 % |
| 4× base · Flat | 16.9 | 33.3 | 66.7 | 33.4 |
| 4× L1 · Flat (2 runs) | 16.8 / 16.8 | 33.3 / 16.9 | 33.4 / 33.4 | 33.2 / 33.2 |
| 4× base · Grouped | 16.8 | 33.4 | 50 | 33.4 |
| 4× L1 · Grouped (2 runs) | 16.8 / 16.8 | 33.3 / 33.5 | 66.6 / 83.4 | 33.4 / 33.3 |

No long animation frames at 1× for either build; DOM nodes ~1,820–1,844 for both. L1 is level with base within the
run-to-run spread; 4× Grouped at 8,000 px/s is noisy for both (50 base, 66.6 / 83.4 L1).
