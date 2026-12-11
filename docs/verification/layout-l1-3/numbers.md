# L1.3 · R7 box interaction (C4 · Two zones): gate numbers

## Click table (real app, real mouse and key events, 5,423-track library)
`node scripts/layout-l1-3-gate.mjs` → `gate.json`: 16 box types × 5 actions = 80 rows, **0 problems**.

| Box | Art click | Text click | Text double-click | Ctrl-click (text) | Enter |
|---|---|---|---|---|---|
| Album card (Albums grid) | plays | opens | opens | selects | opens |
| Album card (Home shelf) | plays | opens | opens | (no selection there) | opens |
| Album row (List) | plays | opens | opens | selects | opens |
| Album row (Split) | plays | shows it in the pane (kept exception) | same | same | opens |
| Track row (Songs, Album, Artist, Playlist, Loved & rated) | plays | selects | plays | selects (Album, Artist: single) | plays |
| Top rated row | plays | selects | plays | selects | plays |
| In rotation row (Home) | plays | selects | plays | – | plays |
| Recently loved tile | plays | opens album / selects track | same | selects | plays |
| Loved artist | plays | opens | opens | – | opens |
| Strip tile (Browse) | plays | opens | opens | – | opens |
| Playlist tile | plays | opens | opens | – | opens |
| Queue row (Up next) | plays (moves to front, skips) | selects | plays | – | plays |

Rules checked: no single action both selects and plays; the art plays in one click everywhere; double-click plays track rows and queue rows only.
(A track row's double-click shows "selects + plays": the first click of the pair selects, the pair plays. That is the R7 track rule.)

## 100k Songs scroll (k100 library, release bench build, back to back, 3 runs each)
`bench-webview.mjs --only scroll --rates 1,4 --page songs-flat|songs-grouped`. Base = L1.2 build (2f0acb7). Frame p95 ms / long animation frames.

| Page | Rate | Pattern | L1.2 (3 runs) | L1.3 (3 runs) |
|---|---|---|---|---|
| Songs flat | 1× | all four patterns | 16.8 / 0 every run | 16.8 / 0 every run |
| Songs flat | 4× | 1,000 px/s | 16.8 · 16.8 · 16.8 | 16.8 · 16.8 · 16.8 |
| Songs flat | 4× | 3,000 px/s | 16.8 · 16.8 · 17.0 | 16.8 · 16.8 · 17.0 |
| Songs flat | 4× | 8,000 px/s | 33.3 · 33.4 · 33.3 | 33.4 · 33.4 · 33.4 |
| Songs flat | 4× | flings | 16.8 · 33.2 · 16.9 | 33.3 · 33.3 · 33.3 |
| Songs grouped | 1× | all four patterns | 16.8 / 0 (one 50 ms max) | 16.8 / 0 every run |
| Songs grouped | 4× | 1,000 px/s | 16.8 · 16.8 · 16.8 | 16.8 · 16.8 · 16.8 |
| Songs grouped | 4× | 3,000 px/s | 33.3 · 33.3 · 33.2 | 33.3 · 33.3 · 33.4 |
| Songs grouped | 4× | 8,000 px/s | 49.9 · 33.4 · 33.4 | 33.4 · 49.9 · 50.0 |
| Songs grouped | 4× | flings | 33.3 · 33.3 · 33.3 | 33.3 · 33.3 · 33.4 |

Unchanged at 1×; 4× within run-to-run noise. DOM +56 to +64 nodes (one zone span per row).
An earlier L1.3 build was slower at 4× (one run p95 116 ms): the underline rule used `:has(.box-art:hover)` on every track row; replaced by sibling selectors and the ▶ label is now built only for the active row.

## Screenshots
`<theme>-<lang>-<box>-<1 rest|2 hover|3 selected|4 playing>.png`, light / dark / Arabic; `contact-sheet.png` puts them side by side. Boxes that have no selection (Home shelf card, Loved artist, Strip tile, Playlist tile) have no "selected" shot; the queue has no "playing" shot (the playing track is not an Up next row).
