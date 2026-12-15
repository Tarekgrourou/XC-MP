# L4 · R4 Shelf: gate numbers

## Shelf end edge (real app, release build, 5,423-track library copy)
`XCMP_WORK=<copy> node scripts/layout-l4-gate.mjs` → `gate.json` + screenshots. End edge of the last column vs the section action (Shuffle, Open artist, Play · See all), shelves on screen; **0 problems**.

| Where | Shelves | Full | Columns | Card px | Worst Δ px | OK |
|---|---|---|---|---|---|---|
| Browse decades · 1920 queue open | 3 | 3 | 7 | 172 | 0 | ✓ |
| Browse genres · 1920 queue open | 3 | 3 | 7 | 172 | 0 | ✓ |
| Browse decades · 1440 | 2 | 2 | 6 | 177.3 | 0 | ✓ |
| Browse genres · 1440 | 2 | 2 | 6 | 177.3 | 0 | ✓ |
| Browse decades · 1100 | 2 | 2 | 4 | 187 | 0 | ✓ |
| Browse genres · 1100 | 2 | 2 | 4 | 187 | 0 | ✓ |
| Album More by (many) · 1440 | 1 | 1 | 6 | 177.3 | 0 | ✓ |
| Artist Discography · 1440 | 2 | 2 | 6 | 177.3 | 0 | ✓ |
| Home rows · 1440 | 2 | 2 | 6 | 177.3 | 0 | ✓ |
| Favorites Recently loved · 1440 | 1 | 1 | 6 | 177.3 | 0 | ✓ |

More by with 4 albums (The West Coast Pop Art Experimental Band): 4 cards in 6 columns, card 177.3 px = the computed 177.3 px (no stretch) ✓

## Clicks, one shelf of each type

| Shelf | ▶ | text click | double-click | right-click |
|---|---|---|---|---|
| Browse strip tile (Decades) | plays | opens | opens | Remove album from library… |
| Album card (More by) | plays | preview | opens | Remove album from library… |
| Recently loved tile | plays | selects | plays | Remove from library… |

Album cards on More by, Discography and Home (preview toggles on art and text click, ▶ plays, double-click opens without a preview frame, Enter / Esc / ✕): `layout-l1-3-fix2-gate.mjs` with `XCMP_ONLY`, `cards/gate.json`: 18 rows, one miss (More by ▶ while the page was still laying out), passed on 2 re-runs (`cards/gate-more-by-rerun.json`).

## 100k Songs scroll (k100, 99,946 tracks, release bench builds, 3 runs each)
`bench-webview.mjs --only scroll --rates 1,4 --page songs-flat|songs-grouped`. Frame p95 ms / long animation frames.

| Page | Rate | Pattern | l3 | l4 |
|---|---|---|---|---|
| songs-flat | 1× | 5 flings (15,000 px/s, decaying) | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/2 · 16.8/0 |
| songs-flat | 1× | steady 1,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-flat | 1× | steady 3,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/1 |
| songs-flat | 1× | steady 8,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-flat | 4× | 5 flings (15,000 px/s, decaying) | 33.2/0 · 16.9/0 · 33.3/0 | 33.3/0 · 33.3/0 · 33.3/0 |
| songs-flat | 4× | steady 1,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-flat | 4× | steady 3,000 px/s | 16.8/1 · 16.8/1 · 16.8/1 | 33.3/1 · 16.9/1 · 16.9/1 |
| songs-flat | 4× | steady 8,000 px/s | 33.4/1 · 33.3/0 · 33.4/0 | 33.4/0 · 33.4/1 · 33.5/0 |
| songs-grouped | 1× | 5 flings (15,000 px/s, decaying) | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-grouped | 1× | steady 1,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-grouped | 1× | steady 3,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-grouped | 1× | steady 8,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-grouped | 4× | 5 flings (15,000 px/s, decaying) | 33.3/0 · 33.3/0 · 33.4/0 | 33.4/2 · 33.4/3 · 33.4/3 |
| songs-grouped | 4× | steady 1,000 px/s | 16.8/0 · 16.8/1 · 16.8/0 | 16.8/0 · 16.8/0 · 16.9/5 |
| songs-grouped | 4× | steady 3,000 px/s | 33.3/1 · 33.3/1 · 33.3/1 | 33.3/1 · 33.4/2 · 33.4/2 |
| songs-grouped | 4× | steady 8,000 px/s | 33.4/1 · 33.4/0 · 50.1/4 | 50/2 · 50/3 · 50/0 |

Unchanged at 1×. At 4×, grouped 8,000 px/s reads 50 (L3 33 · 33 · 50; L2 67 · 50 · 50): run-to-run noise; the Songs page has no shelves.
