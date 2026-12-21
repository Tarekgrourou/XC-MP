# 1.3-T Hardening: Albums List and Split rows (2026-12-21)

Change: Albums › List and Albums › Split render their rows in a small layer that alone subscribes to the scroll range (as All Music and the Albums grid). Rows are memoized with one stable handler object, and the range moves in steps of 8 rows, so most scroll frames commit nothing. Before, every range change re-rendered the whole page; in Split that included the detail pane and its track list.

## Scroll, 100k synthetic library (99,946 tracks, 9,257 albums)
`bench-webview.mjs --only scroll --rates 1,4 --page albums-list|albums-split --settle 8000 --size 1920x1079`, results in `bench/`. p50 frame in ms · long animation frames (LoAF). Steady 1,000 · 3,000 · 8,000 px/s · flings.

| Page | 1.3-Q, 4× | 1.3-T, 4× | 1.3-T, 1× |
|---|---|---|---|
| Albums › List | 33.4 · 66.6 · 16.7 · 16.7 (LoAF 2 · 23 · 18 · 31) | 16.7 · 16.8 · 16.7 · 16.7 (LoAF 2 · 5 · 16 · 27) | 16.7 at every speed, 0 LoAF |
| Albums › Split | 33.4 · 50.1 · 16.7 · 16.7 (LoAF 0 · 2 · 22 · 20) | 16.7 · 16.7 · 16.7 · 16.7 (LoAF 0 · 0 · 2 · 1) | 16.7 at every speed, 0 LoAF |
| All Music (1.3-Q reference) | 16.7 · 16.7 · 16.7 · 16.7 (LoAF 1 · 1 · 2 · 2) | | |

- Split runs started right after another app instance closed gave 33.4 at 3,000 px/s (LoAF 0–1, no blocking). After a 30 s pause it held 16.7 at every speed, as recorded above. Read the 4× figures as within that range.
- The bench sometimes times out at start when run right after another instance (also in 1.3-Q). A Split probe in the same profile showed 32 rows within 1 s, so the wait is not in Split itself.
- Tried and dropped: paint containment (`contain: content`) on Split rows. No change in the numbers.
- DOM nodes: List 2,170 (was 1,940), Split 1,946 (was 1,790), from the 8-row steps.

## Other tests
- `tsc`, `check:styles`, `check:strings`: pass.
- 1.3-Q gate on a copy of the real library (List and Split columns, badges, header, Tracks section, 1100 px, console): 28/28.

## Skipped
- The full regression suite: unchanged since rc.1 except these two React files, which the gate and the bench cover.
- Item 2 of 1.3-T (bugs from the 1.3 checklist): waits on Tek's checklist run.
