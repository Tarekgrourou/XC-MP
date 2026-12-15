# L3 · R3 One TrackList: gate numbers

## Lists (real app, release bench build, 5,423-track library copy, 1440 × 900, light, default density)
`XCMP_WORK=<copy> node scripts/layout-l3-gate.mjs` → `gate.json`, `list-*.png`, `sheet.png`: **71 / 71 checks pass**.

Every list has the same header (32 px, sticky, caption caps 11 px muted, 1 px `--border-strong` line), 1 px `--border-subtle` row dividers, no row radius. Rows: Single 36 (Album, Artist all tracks, All Music), Double 48 (Artist top tracks, Playlist, Top rated, Loved & rated).

| List | ↓ | Shift ↓ (2 selected) | Enter plays | Menu key (Remove from library…) | text click selects | Ctrl-click adds | text click doesn't play | # / art plays | double-click plays | right-click (Remove from library…) | drag (Custom order) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Album | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| Artist · Top tracks | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| Artist · All tracks | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| Playlist | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ row 1 → below row 3 |
| Favorites · Top rated | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| Favorites · Loved & rated | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| All Music | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – |

Loved & rated at 1440: **10 rows** without scrolling (48 px rows, first row at 292 px in a 772 px workspace; L2: 8).

## Scroll (k100 library, 99,946 tracks; 5k = a 5,000-track playlist in it; release bench builds back to back, 3 runs each)
`bench-webview.mjs --only scroll --rates 1,4 --page songs-flat|songs-grouped|playlist --playlist 1`. L2 = `28e8b96` build. Frame p95 ms / long animation frames per run. Summary: `node scripts/bench-table.mjs docs/verification/layout-l3/bench l2 l3`.

| Page | Rate | Pattern | l2 | l3 |
|---|---|---|---|---|
| pl5k | 1× | 5 flings (15,000 px/s, decaying) | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| pl5k | 1× | steady 1,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| pl5k | 1× | steady 3,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| pl5k | 1× | steady 8,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| pl5k | 4× | 5 flings (15,000 px/s, decaying) | 99.9/26 · 83.4/28 · 83.3/26 | 50/5 · 50/14 · 50/12 |
| pl5k | 4× | steady 1,000 px/s | 33.3/0 · 33.3/1 · 33.3/1 | 16.8/1 · 16.8/0 · 16.8/2 |
| pl5k | 4× | steady 3,000 px/s | 83.4/13 · 50.1/0 · 66.7/4 | 33.4/0 · 33.4/0 · 33.4/1 |
| pl5k | 4× | steady 8,000 px/s | 133.4/16 · 116.7/19 · 133.4/17 | 83.4/15 · 99.9/18 · 83.4/18 |
| songs-flat | 1× | 5 flings (15,000 px/s, decaying) | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-flat | 1× | steady 1,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-flat | 1× | steady 3,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-flat | 1× | steady 8,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-flat | 4× | 5 flings (15,000 px/s, decaying) | 33.3/2 · 33.2/0 · 33.3/2 | 33.2/0 · 16.9/0 · 33.3/0 |
| songs-flat | 4× | steady 1,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-flat | 4× | steady 3,000 px/s | 33.3/1 · 16.8/1 · 16.8/1 | 16.8/1 · 16.8/1 · 16.8/1 |
| songs-flat | 4× | steady 8,000 px/s | 33.5/0 · 33.3/0 · 33.4/3 | 33.4/1 · 33.3/0 · 33.4/0 |
| songs-grouped | 1× | 5 flings (15,000 px/s, decaying) | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-grouped | 1× | steady 1,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-grouped | 1× | steady 3,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-grouped | 1× | steady 8,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-grouped | 4× | 5 flings (15,000 px/s, decaying) | 33.4/4 · 33.3/0 · 33.3/1 | 33.3/0 · 33.3/0 · 33.4/0 |
| songs-grouped | 4× | steady 1,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/1 · 16.8/0 |
| songs-grouped | 4× | steady 3,000 px/s | 33.4/1 · 33.3/1 · 33.3/1 | 33.3/1 · 33.3/1 · 33.3/1 |
| songs-grouped | 4× | steady 8,000 px/s | 66.8/10 · 50/1 · 50/1 | 33.4/1 · 33.4/0 · 50.1/4 |

All Music unchanged (within run-to-run noise). The 5k playlist is faster at 4×: its rows are now memoised in the shared layer, so a block load doesn't re-render visible rows.
