# Layout L1.4 gate · command bar pinned on Browse only · 2026-12-11

Release bench build, real WebView2 over CDP, 1440 × 900, queue closed. Real library copy (5,423 tracks); scroll on
the 100k database. Script: `scripts/layout-l1-4-gate.mjs`; raw `gate.json`, `bench-*.json`; screenshots `browse-*.png`.

`CommandBar sticky` (off by default, on in BrowsePage for all four tabs): the wrapper pins the bar at the workspace
top, exactly `--cmdbar-h` tall, with the 1 px rule once pinned. On Browse only, `.tm-head` / `.bz-thead` stick at
`--cmdbar-h` and `.bz-rail` at `--cmdbar-h + space-200`; `barPad()` adds the pinned bar's height to scroll-to-row
and rail jumps (0 on every other page, so L1.1's offsets stand there).

## Browse, scrolled 2,000 px (or to the end)

| View | Bar (top–bottom) | Pinned + rule | Table head top |
|---|---|---|---|
| Songs | 0–48 | yes | 48 |
| Artists Grouped / Table | 0–48 | yes | — / 48 (rail at 56) |
| Genres Grouped / Table | 0–48 | yes | — / 48 |
| Decades Grouped | 0–48 | yes | — |
| Decades Table | not scrollable (8 rows) | — | — |

## Every letter jump

Browse has letter rails on Artists only (`byName`: Artists sorted by name; Genres and Decades have none) and no
other "jump to group" control. Artists Grouped: 25 of 26 letters land their letter header at gap 0 under the bar,
the right letter; the last (?) is at the end of the list. Artists Table: 20 of 26 land the letter's first row at gap 0
under the head, the right letter; U V W Y # ? are within the last screen (the list cannot scroll them to the top),
and they show fully visible below. Songs keyboard focus moved above the view comes back with the row right under
the head (row top 120 = head bottom). The rails have no "current letter" state, so there is no highlight to check.

## Other pages: the bar scrolls away

Albums, Favorites Loved & rated and Habits, Genre and Decade pages: no sticky wrapper, bar above the view after
scrolling; Loved & rated head at 0. Playlists and Favorites Overview are shorter than the window here.

## Scroll at 100k (frame p95 ms · share over 16.7 ms), pre-L1 vs L1.4, back to back

| Run | 1,000 px/s | 3,000 px/s | 8,000 px/s | 5 flings |
|---|---|---|---|---|
| 1× Flat base / L1.4 | 16.8 · 26.6 / 29.6 % | 16.8 · 36.7 / 45.8 % | 16.8 · 45.0 / 38.3 % | 16.8 · 50.6 / 51.5 % |
| 1× Grouped base / L1.4 | 16.8 · 25.8 / 31.0 % | 16.8 · 40.8 / 40.4 % | 16.8 · 43.3 / 40.0 % | 16.8 · 48.8 / 48.3 % |
| 4× Flat p95 base / L1.4 | 16.8 / 16.8 | 33.4 / 16.8 | 33.3 / 33.4 | 33.3 / 33.2 |
| 4× Grouped p95 base / L1.4 | 16.8 / 16.8 | 16.8 / 16.9 | 50 / 50 | 33.3 / 33.3 |

60 Hz display; no long frames at 1× for either build; DOM nodes equal (~1,800–1,850).
