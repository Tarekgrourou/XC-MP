# Stage 2 · All Music at 100,000 rows · bench numbers

**Run:** 2026-12-01 · release bench build (`vite build --mode bench` + `tauri build --no-bundle`) · real Tauri WebView2 window, driven over CDP by `scripts/bench-webview.mjs`.
**Machine:** Intel Core i5-11500 (6 cores / 12 threads) · 32 GB · WebView2 158 · window 1440 × 900 · DPR 1 · balanced density (row 36 px). Measured frame interval 8.3 ms (the display ran at ≈ 120 Hz).
**Raw data:** [`bench-1x.json`](bench-1x.json), [`bench-4x.json`](bench-4x.json). 4× = `Emulation.setCPUThrottlingRate(4)` (main thread only; the worker is not throttled).

## Targets (CLAUDE.md)

| Target | 1× | 4× | Verdict |
|---|---|---|---|
| Virtualized scroll fetch < 5 ms | round trip p50 3.1 · **p95 5.6** · p99 12.4 ms | p50 19.6 · p95 33.6 ms | **Missed at p95.** The worker builds a 200-row block in ≤ 0.2 ms; the rest is the main thread being busy with the frame when the reply lands. The user never sees it, because rows are prefetched one block ahead (no skeleton in any run). |
| Search < 15 ms | filter in worker 5.8–12.8 ms · keystroke → painted **≈ 25 ms** | worker 5.1–14.7 · keystroke → painted 31–155 ms | **Worker within target.** End-to-end it is 3 frames at 1×. Search proper (FTS5, Ctrl K) is Stage 3 / 5. |
| Smooth scroll at 100k | 0 % of frames over 16.7 ms · no long frames | **20–80 % of frames over 16.7 ms** | **1× smooth; 4× not.** See below. |

## Scroll (frame time in ms)

| Phase | 1× p50 / p95 / p99 | 1× > 16.7 ms | 4× p50 / p95 / p99 | 4× > 16.7 ms |
|---|---|---|---|---|
| Steady 1,000 px/s, 4 s | 8.3 / 8.5 / 8.5 | 0.0 % | 16.7 / 25.1 / 33.3 | 49.1 % |
| Steady 3,000 px/s, 4 s | 8.3 / 8.4 / 8.5 | 0.0 % | 25.0 / 33.3 / 41.6 | 80.1 % |
| Steady 8,000 px/s, 4 s | 8.3 / 8.4 / 8.5 | 0.0 % | 8.4 / 33.4 / 41.7 | 21.9 % |
| 5 flings (15,000 px/s, decaying) | 8.3 / 8.5 / 8.5 | 0.0 % | 8.4 / 33.3 / 41.7 | 19.6 % |

- Long animation frames: 0 in every scroll phase at both speeds.
- DOM nodes, whole app: at most 1,575 while scrolling; about 33 rows are rendered at once.
- **50 random jumps, jump → rows filled and painted:** 1×: p50 24.6 · p95 33.8 · max 36.6 ms. 4×: p50 110 · p95 132 · max 168 ms, with 48 long frames.

## Sort (click a column header)

| | Worker, cold | Worker, cached | Click → painted, cold | Click → painted, cached |
|---|---|---|---|---|
| 1× | 17–29 ms | 0 ms | 33–44 ms | 14–17 ms |
| 4× | 17–30 ms | 0 ms | 61–160 ms | 17–81 ms |

- Artist ascending was already cached, because it is the default order and was built on first load.
- No target in CLAUDE.md for sorting.

## Generation and memory

- 100,000 rows generated in 38 ms. The collation ranks and folded filter strings take another 95 ms. Both run in the worker.
- Main-thread JS heap: 11 MB.

## Reading the misses

1. **Fetch p95 (5.6 ms) and p99 (12.4 ms) are above 5 ms.** The cost is main-thread scheduling, not data work. It doesn't show up as visible gaps today, thanks to prefetch. Stage 3 changes the backend to Rust over Tauri IPC, so this target has to be measured again there anyway.
2. **At 4× the main thread can't hold 60 fps while scrolling.** Each scroll frame re-renders all about 33 rows, including their icon buttons. The fix I'd propose:
   - memoize the row component, keyed on row, selected, focused and top position, so only rows entering the viewport re-render;
   - keep the per-row DOM lighter by rendering the hover play and ⋯ buttons only on hover or focus.
3. **Keystroke → paint is about 25 ms at 1×,** even though the worker filters in under 13 ms. That's a debounce-free path of message round trip, React commit and paint. The same row memoization should cut it.
