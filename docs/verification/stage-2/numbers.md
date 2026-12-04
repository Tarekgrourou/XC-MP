# Stage 2 · All Music at 100,000 rows · bench numbers

**Runs:** 2026-12-01 · release bench build (`vite build --mode bench` + `tauri build --no-bundle`) · real Tauri WebView2 window, driven over CDP by `scripts/bench-webview.mjs`.
**Machine:** Intel Core i5-11500 (6 cores / 12 threads) · 32 GB · WebView2 158 · window 1440 × 900 · DPR 1 · balanced density (row 36 px). Measured frame interval 8.3 ms (the display ran at ≈ 120 Hz).
**Raw data (run 3):** [`bench-1x.json`](bench-1x.json), [`bench-4x.json`](bench-4x.json). 4× = `Emulation.setCPUThrottlingRate(4)` (main thread only; the worker is not throttled).

**Runs:**
- **Run 1:** first build.
- **Run 2:** memoized rows; the hover play button, ⋯ button and off-state heart are mounted only on the hovered or focused row.
- **Run 3 (current):** the worker sends the rows at the scroll position together with the view reply, so a new sort or filter needs one round trip, not two. Scrolling no longer re-renders the page component. A quiet TanStack `Virtualizer` reports ranges to a small store, and only the rows layer re-renders, when the range crosses an 8-row chunk. Fetching starts straight from the virtualizer callback.

## Targets (CLAUDE.md)

| Target | 1×, run 3 | 4×, run 3 | Verdict |
|---|---|---|---|
| Virtualized scroll fetch < 5 ms | round trip p50 3.5 · **p95 4.9** · p99 10.3 · max 11.5 ms | p50 19.2 · p95 27.9 ms | **Met at p95 at 1×**; p99 over. The worker builds a block in ≤ 0.1 ms; the rest is main-thread scheduling. Re-measure in Stage 3 over Tauri IPC. |
| Search < 15 ms | filter in worker 6.0–10.2 ms · keystroke → painted 16–26 ms | worker 6.0–9.9 · keystroke → painted 20–55 ms | **Worker within target.** End-to-end is 2–3 frames at 1×; see "Still open". |
| Smooth scroll at 100k | 0 % of frames over 16.7 ms · no long frames | **2–28 % of frames over 16.7 ms** | **1× smooth. 4× misses at 3,000 and 8,000 px/s.** |

## Scroll: % of frames over 16.7 ms

| Phase | 1× (all runs) | 4× run 1 | 4× run 2 | 4× run 3 |
|---|---|---|---|---|
| Steady 1,000 px/s, 4 s | 0.0 % | 49.1 % | 2.0 % | 2.3 % |
| Steady 3,000 px/s, 4 s | 0.0 % | 80.1 % | 29.2 % | **28.4 %** |
| Steady 8,000 px/s, 4 s | 0.0 % | 21.9 % | 17.3 % | **15.6 %** |
| 5 flings (15,000 px/s, decaying) | 0.0 % | 19.6 % | 9.0 % | 9.7 % |

- **Run 3 frame times (p50 / p95 / p99):** 1×: 8.3 / 8.5 / 8.5 ms in every phase. 4× at 3,000 px/s: 8.5 / 25 / 33 ms.
- **Long animation frames while scrolling:** 0 in every run.
- **DOM nodes, whole app:** at most 1,322. That's 56 rows (chunk plus overscan), up from 33.

## Other measures (1× / 4×)

| | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| Fetch round trip p95 | 5.6 / 33.6 ms | 4.8 / 32.3 ms | 4.9 / 27.9 ms |
| Random jump → rows painted, p50 | 24.6 / 110 ms | 24.9 / 94 ms | 24.9 / 81 ms |
| Long frames during 50 jumps | 0 / 48 | 0 / 31 | 0 / 6 |
| Keystroke → painted | ≈ 25 / 31–155 ms | ≈ 25 / 65–137 ms | 16–26 / 20–55 ms |
| Sort, cold: click → painted | 33–44 / 61–160 ms | 33–46 / 51–98 ms | 25–42 / 35–60 ms |
| Sort, cached: click → painted | 14–17 / 17–81 ms | 13–19 / 16–93 ms | 15–18 / 11–41 ms |
| Sort in worker, cold | 17–29 ms | 17–27 ms | 16–27 ms |

- Generation: 100,000 rows in 36 ms, plus 91 ms for collation ranks and folded filter strings, all in the worker.
- Main-thread JS heap: about 11 MB.
- No target in CLAUDE.md for sorting.

## Still open

1. **4× scroll at 3,000 and 8,000 px/s: 16–28 % of frames late.**
   - The page component no longer re-renders while scrolling, and that barely changed these two numbers. So the cost is in mounting new rows and in style, layout and paint, which the throttle also slows.
   - The p50 stays at 8.4 ms and p95 is 25 ms. That pattern points to periodic spikes when a chunk of rows mounts.
   - Untested ideas: CSS containment on rows and the list, fewer elements per row, smaller chunks so rows mount one or two at a time.
2. **Keystroke → painted is 2–3 frames at 1×** (16–26 ms), against a worker time of 6–10 ms. What's left is one frame for React to commit the input, the worker round trip, and one frame to paint. That's close to the floor for an off-main-thread design.

## Containment check (after the gate, kept)

One capped change: `contain: content` on the row layer (`.tm-list`) and on each row (`.tm-row`). No visual change; I checked the focus ring, hover buttons, heart and badges. Only the 4× scroll test was re-run (single run, [`bench-4x-contain.json`](bench-4x-contain.json)).

| Phase (4×) | Run 3: % > 16.7 ms · p95 | With containment: % > 16.7 ms · p95 |
|---|---|---|
| Steady 1,000 px/s | 2.3 % · 16.6 ms | 1.7 % · 8.5 ms |
| Steady 3,000 px/s | 28.4 % · 25.0 ms | **2.4 % · 16.6 ms** |
| Steady 8,000 px/s | 15.6 % · 25.0 ms | **2.2 % · 16.6 ms** |
| 5 flings | 9.7 % · 16.8 ms | 2.5 % · 8.5 ms |

No long animation frames. Kept. This is one run on mock data, so it stays a tracked risk: see [`docs/RISKS.md`](../../RISKS.md) R-01.
