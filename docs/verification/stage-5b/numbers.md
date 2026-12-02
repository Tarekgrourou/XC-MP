# Stage 5B gate: Albums grid, preview, album page, artwork

Release app (`tauri.bench.conf.json`) on a throwaway database with the 100k test library (99,946 tracks, 9,257 albums)
after artwork fixtures were added. Scripts: `scripts/stage5b-gate.mjs` → `gate.json` + screenshots;
`scanbench art` → `art-bench.json`; `bench-webview.mjs --page albums` → `bench-*x-albums.json`.

## Scan time before / after (scanner unchanged)

| | Before 5B (5A gate) | After 5B (with artwork in the library) |
|---|---|---|
| Full scan, files in cache | 3.8 s | 3.4 s (3,429 / 3,439 ms, two runs) |
| Boot scan, no changes | 0.48 s | 0.47–0.53 s |
| Boot scan after 1,346 files gained embedded art | — | 2.66 s (1,346 re-read) |
| Full scan, files out of cache | 720 s | 527 s (R-04, same cause: file reads) |

The scanner still reads tags without cover art; artwork is only read when a thumbnail is made.

## Artwork (`art-bench.json`, every album through the real thumbnail service, 2 threads)

| | Result |
|---|---|
| Manifest check | **9,147 / 9,147 match**, 0 wrong (110 albums share a folder and are left out by design) |
| Edge cases | corrupt → none · corrupt folder + embedded → embedded · non-square 1200×700 → thumbnail · progressive JPEG → thumbnail · 1 px → none · 9000 px → none (decode limit) · 3000 px ×12 → thumbnail · WebP → thumbnail |
| Truncated JPEG | decodes the readable part (lenient decoder), no panic (unit test) |
| Per album, both sizes | p50 18 ms · p95 35 ms · max 92 ms (3000 px sources) |
| Throughput | 70 albums/s on 2 threads |
| Cache hit | p50 0.63 ms · p95 0.91 ms |
| **Cache size** | **107 MB** for 5,039 albums with art (256 + 600 px JPEG), about 21 KB per album; albums without art cost nothing |
| During a scan | 40 requests: 26 "later", 14 already known as no art, **0 made, cache untouched** |

Lazy in the real app (`gate.json`, empty cache): first screen made 14 thumbnails, a jump to the middle made 10 more,
25 for the whole gate run, out of 9,257 albums. Requests during the boot scan answered "later" and were served after it.

## Albums queries (`scanbench search`)

| | Result |
|---|---|
| Query per sort (cold / cached) | ≤ 3.3 ms; Year, Added, Last played, Plays ≤ 1.4 ms cold, 0.01 ms cached |
| Format filters | FLAC 2.4 ms · Lossy 2.4 ms · Hi-Res 0.01 ms (no hi-res files in the test library) |
| 60 album rows | p95 0.01 ms |
| Album detail | p95 0.16 ms |

## Albums grid scroll (WebView2, release)

| | 1× | 4× CPU throttle (R-01: ≤ 5 % late, no long frames) |
|---|---|---|
| % frames > 16.7 ms (1k / 3k / 8k px/s / flings) | 0.0 in all | committed run 0.2 / 0.4 / 5.6 / 2.0 · repeats 0.0 / 0.4 / 1.3 / 3.1 and 0.0 / 0.0 / 2.0 / 5.7 |
| Long frames | 0 | 0 in all three runs |
| DOM nodes | ≤ 760 | ≤ 760 |

Got there in four steps (each measured): per-row memo + containment (little), no flushSync (little), shared quiet
virtualizer from All Music (3k: 8.5 → 4.4 %), play overlay only on the hovered / focused card (8k: 20 → 10 %), lighter
artwork component (8k: 10 → 1.3–5.6 %). Blocking artwork entirely gave 16 % at 8k before these, so the cost was rows,
not images.

**All Music re-check at 4× (after moving its virtualizer helper):** 2.9 / 8.7 / 17.5 / 6.1 %, then 1.5 / 4.6 / 3.2 / 3.6 %
and 2.4 / 4.4 / 4.4 / 4.0 % (one run with 3 long frames). 5A measured 0.6–2.7 %. The machine was busier this time;
an idle-machine A/B against the 5A build is needed before calling it a regression (see RISKS R-01).

## Memory (XC-MP process tree only)
296–312 MB at start, 362–374 MB after the gate run (grid, previews, album pages, dark, RTL).

## Checked in the real window
- Grid: fluid columns (min 152), A–Z rail with unavailable letters disabled, hidden below 1100, decades for Year.
- Card: art (contain), title, artist · year, play overlay on hover / focus, offline dimmed, context menu.
- Keyboard: arrows (mirrored in RTL), Home / End, Enter preview, Ctrl Enter open, Esc collapses and returns focus,
  typing a letter jumps (focus follows once the card renders).
- Preview: region named after the album, aria-expanded on the card, focus on the first track, Open album, collapse;
  two columns at ≥ 760 wide (the gate window gives 750, so one column in the screenshots).
- Album page: full header, disc headings with counts and lengths, format column only when formats differ, footer;
  Favorite and Pin disabled with the "later update" hint; Back restores scroll.
- Go to album (All Music context menu) and Enter on an album in search open the album page.

## Screenshots
03 Albums 1440 / 1100 light, 1440 dark · 04 preview 1440 light, 1440 RTL · 05 album page 1440 light / dark.
RTL uses the English catalogue (Arabic arrives in 5E), so English facts read reversed there.
