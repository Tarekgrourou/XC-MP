# 1.3-Q gate · Sweep to E14 (Queue, peek, Albums List / Split, All playlists, Search) · 2026-12-21

## Gate (`gate.json`, 25 / 25)
`XCMP_WORK=<copy> node scripts/sweep-13q-gate.mjs` on a read-only copy of the real library (5,229 tracks, 435 albums), release bench build. Every screen at light 1440, dark, Arabic (RTL) and 1100 px: `<screen>-{light,dark,rtl,1100}.png`; History open: `queue-history.png`. Board pairs (E14 left, build right): `compare/*.png`.

- Queue: Now playing caption + card (accent fill and title, live bars, position); "Then from Arrival" on one caption line; hover swaps the time for × and grip; History 50 rows = backend 50, no track twice in a row.
- Peek: one header line (title, facts, Play · Open album › · ×); P2 rows with plays; 3 columns at 1440, 2 at 1100; the card row below always starts under the peek (was drawn over it at 1100 before the fix).
- Albums List: Album · Artist · Year · Tracks · Length · Format · Plays; format is a badge, none when unknown.
- Albums Split: track count on every left row; compact header with Play · Open album; Tracks section with Track order and Columns; no footer line.
- All playlists: P4 table Playlist · Tracks · Length · Updated, no grid; 32 px mosaic; first rows 20 ms after navigation, smart counts filled after (3 smart playlists, backend counts match).
- Search: Songs group, "artist · album" subs, time or kind at the trailing edge, initials for artists, scope line kept.
- 1100: no sideways scroll on any screen. Console: no page errors.

## 100k (synthetic 99,946 tracks · 9,257 albums · 331,805 play events)
| Read | Median | Max |
|---|---|---|
| `play_history(50)` (`lists_timing`, release) | 0.91 ms | 1.09 ms |
| `smart_names` (8) | 0.13 ms | |
| `smart_list` (8, counted, async) | 32 ms | |

Scroll (`bench-webview.mjs --only scroll --size 1920x1079 --page albums-list|albums-split|albums`, `bench/`): p50 frame · over 16.7 ms · long animation frames.

| Page | 1× (all four phases) | 4× steady 1,000 · 3,000 · 8,000 · flings |
|---|---|---|
| Albums grid (reference) | 16.7 · 43–49 % · 0 LoAF | 16.7 · 16.7 · 16.7 · 16.7 (LoAF 0 · 0 · 15 · 9) |
| All Music (reference) | 16.7 · 42–50 % · 0 LoAF | 16.7 · 16.7 · 16.7 · 16.7 (LoAF 1 · 1 · 2 · 2) |
| Albums › List | 16.7 · 42–54 % · 0 LoAF | 33.4 · 66.6 · 16.7 · 16.7 (LoAF 2 · 23 · 18 · 31) |
| Albums › Split (left list) | 16.7 · 41–50 % · 0 LoAF | 33.4 · 50.1 · 16.7 · 16.7 (LoAF 0 · 2 · 22 · 20) |

- Split before the fix: opened straight into Split, the left list was unbounded and rendered all 9,257 rows (112,315 DOM nodes, a 32 s frame at 4×). After: 1,790 nodes.
- List and Split are heavier than All Music under 4× throttle at slow steady speeds. Their row rendering is unchanged by 1.3-Q (only the column set changed): every visible row re-renders when a row enters or leaves, where All Music rows are memoized. 1× is a steady 16.7 ms with no long frames.

## Tests skipped
- Full regression and the release work: held until Tarek has seen the board differences (`compare/`).
