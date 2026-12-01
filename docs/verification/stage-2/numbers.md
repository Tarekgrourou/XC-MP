# Stage 2 · All Music at 100,000 rows · bench numbers

**Run:** 2026-12-01, second run after memoizing the rows (first-run numbers are in the "before" columns) · release bench build (`vite build --mode bench` + `tauri build --no-bundle`) · real Tauri WebView2 window, driven over CDP by `scripts/bench-webview.mjs`.
**Machine:** Intel Core i5-11500 (6 cores / 12 threads) · 32 GB · WebView2 158 · window 1440 × 900 · DPR 1 · balanced density (row 36 px). Measured frame interval 8.3 ms (the display ran at ≈ 120 Hz).
**Raw data:** [`bench-1x.json`](bench-1x.json), [`bench-4x.json`](bench-4x.json). 4× = `Emulation.setCPUThrottlingRate(4)` (main thread only; the worker is not throttled).

**Change between runs:** the row is a memoized component, so while scrolling only rows that enter the viewport render. The hover play button, the ⋯ button and the off-state heart are mounted only on the hovered or focused row (⋯ also on selected rows) instead of being hidden with CSS. DOM nodes while scrolling went from 1,575 to 1,205.

## Targets (CLAUDE.md)

| Target | 1× now (before) | 4× now (before) | Verdict |
|---|---|---|---|
| Virtualized scroll fetch < 5 ms | round trip p50 2.8 · **p95 4.8** · p99 5.4 · max 9.7 ms (p95 5.6) | p50 20.1 · p95 32.3 ms (p95 33.6) | **Met at p95 at 1×**, p99 just over. The worker builds a 200-row block in ≤ 0.2 ms; the rest is main-thread scheduling. Re-measure in Stage 3 over Tauri IPC. |
| Search < 15 ms | filter in worker 5.8–12.4 ms · keystroke → painted **≈ 25 ms** | worker 7.3–19.2 · keystroke → painted 65–137 ms | **Worker within target at 1×.** End-to-end still ≈ 3 frames: see note 2. |
| Smooth scroll at 100k | 0 % of frames over 16.7 ms · no long frames | **2–29 % of frames over 16.7 ms** (before 20–80 %) | **1× smooth. 4× still misses at 3,000 and 8,000 px/s.** |

## Scroll (frame time in ms)

| Phase | 1× p50 / p95 / p99 | 1× > 16.7 ms | 4× p50 / p95 / p99 | 4× > 16.7 ms now (before) |
|---|---|---|---|---|
| Steady 1,000 px/s, 4 s | 8.3 / 8.5 / 8.5 | 0.0 % | 8.3 / 16.6 / 16.8 | 2.0 % (49.1 %) |
| Steady 3,000 px/s, 4 s | 8.3 / 8.5 / 8.5 | 0.0 % | 16.6 / 24.9 / 25.1 | **29.2 %** (80.1 %) |
| Steady 8,000 px/s, 4 s | 8.3 / 8.5 / 8.6 | 0.0 % | 8.4 / 24.9 / 25.1 | **17.3 %** (21.9 %) |
| 5 flings (15,000 px/s, decaying) | 8.3 / 8.5 / 8.5 | 0.0 % | 8.3 / 16.7 / 25.0 | 9.0 % (19.6 %) |

- Long animation frames while scrolling: 0 in every phase at both speeds.
- DOM nodes, whole app: at most 1,208.
- **50 random jumps, jump → rows filled and painted:**
  - 1×: p50 24.9, p95 27.5, max 30.4 ms (before: p95 33.8).
  - 4×: p50 93.6, p95 123 ms, with 31 long frames (before: p50 110, 48 long frames).

## Sort (click a column header)

| | Worker, cold | Worker, cached | Click → painted, cold | Click → painted, cached |
|---|---|---|---|---|
| 1× | 17–27 ms | 0 ms | 33–46 ms | 13–19 ms |
| 4× | 21–43 ms | 0 ms | 51–98 ms | 16–93 ms |

- No target in CLAUDE.md for sorting.

## Generation and memory

- 100,000 rows generated in 38 ms. The collation ranks and folded filter strings take another 95 ms. Both run in the worker.
- Main-thread JS heap: 6.8 MB.

## Still open

1. **Scroll at 4× (3,000 and 8,000 px/s), 17–29 % of frames late.** No long frames, so the time is spread across many short frames. What's left per frame: the parent re-render (virtualizer, header, mapping the item list) and mounting the rows that enter the viewport.
2. **Keystroke → paint ≈ 25 ms, and sort click → paint 33–46 ms cold, at 1×.** A new view takes two round trips: the view count comes back, then the first rows are fetched. Next fix: the worker sends the first block of rows with the view reply, which removes one round trip.
