# Layout L1 fixes gate · 2026-12-11

Release bench build, real WebView2 over CDP, 1440 × 900, queue closed. Real library copy (5,423 tracks); scroll on
the 100k database. Script: `scripts/layout-l1-fixes-gate.mjs`; raw `gate.json`, `bench-*.json`.

## Fix 4: the command bar scrolls away

Scrolled 1,500 px (or to the end): bar fully above the view on Browse Songs / Artists / Genres / Decades (and
Genres, Artists in Table view), Albums, Favorites Loved & rated and Habits, Genre and Decade pages. Playlists and
Favorites Overview are shorter than the window here, so there is nothing to scroll. Table heads sit at the workspace
top (0) on Songs, Loved & rated and the Browse tables; letter rails at top + `space-200` (8). `away-*.png`.

## Fix 3: Decade year row

Root cause: the album grid measured its place in the workspace with `offsetTop`, which counts only to the nearest
positioned ancestor (`.al-body`), so `scrollMargin` was 0. Every grid jump (year row, A–Z rail, keyboard letter)
landed one header-and-bar too high (216 px on the Decade page, 148 on Albums), and the old sticky-bar padding
(64) added to it: the row at the top was the previous year's last row. Fix: `useScrollMargin` measures from the
bounding rects and again when the page above the list changes height (all six virtual pages that used offsetTop);
the pressed year stays marked until a wheel, touch, pointer or key on the workspace; then the mark follows the row
that fills the top (more than half shown, its last album decides). Unit tests: `node --test
scripts/tests/years.test.mjs` (5 pass).

| Pressed | '10 | '11 | '12 | '13 | '14 | '15 | '16 | '17 | '18 | '19 |
|---|---|---|---|---|---|---|---|---|---|---|
| Marked at once and 0.9 s later | '10 | '11 | '12 | '13 | '14 | '15 | '16 | '17 | '18 | '19 |
| First album's row top (px) | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 56 (end of list) |

Wheel by hand, 6 × 400 down then 3 × 400 up: the mark matches the top row every time ('11 '12 '12 '12 '13 '14 /
'13 '12 '12). After a jump to '15 and a wheel up, the mark moves to '13 with the view. Rails: Albums B/M/S,
Artists grouped B/M/S and Artists table B/M/S (under the sticky head) all land their row at 0.

## Scroll at 100k (frame p95 ms · share over 16.7 ms), pre-L1 vs this build, back to back

| Run | 1,000 px/s | 3,000 px/s | 8,000 px/s | 5 flings |
|---|---|---|---|---|
| 1× base Flat / fix Flat | 16.8 · 18.8 / 22.1 % | 16.8 · 39.2 / 42.5 % | 16.8 · 45.0 / 39.4 % | 16.8 · 49.6 / 48.1 % |
| 1× base Grouped / fix Grouped | 16.8 · 24.6 / 27.1 % | 16.8 · 40.4 / 42.5 % | 16.8 · 39.6 / 42.1 % | 16.8 · 51.3 / 49.2 % |
| 4× base / fix Flat p95 | 16.8 / 16.8 | 16.8 / 16.8 | 33.3 / 33.4 | 33.2 / 33.3 |
| 4× base / fix Grouped p95 | 16.9 / 33.4 | 49.9 / 16.9 | 50 / 66.7 | 33.3 / 33.3 |

60 Hz display (p50 16.7 at 1×; "over 16.7" counts 16.8 jitter). No long frames at 1× for either; DOM nodes equal.
4× is noisy for both builds in both directions.
