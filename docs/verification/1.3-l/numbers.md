# 1.3-L gate · one list system (CR-22, N10, N11) · 2026-12-17

Release bench build (`tauri.bench.conf.json`), real WebView2 over CDP.

## Lists (`gate.json`, 116 / 116 checks)
`XCMP_WORK=<copy> node scripts/lists-13l-gate.mjs` on a copy of the real library (5,423 tracks, the app's 15 Dec backup; the live database was open in the installed app). 1440 × 900, light.

- Seven hosts × Compact / Balanced / Comfortable: row heights P1 / P2 32 · 36 · 40 and P3 44 · 48 · 52; at every density the same row otherwise (inset 8, radius 6, no divider, same cells, no width cap). `list-<id>-<density>.png`.
- H1 header only on P1 (Loved & rated, All Music): 36 px, 12 / 500 sentence case, 1 px line, sticky. P2 / P3 have no header row.
- W1: Album (P2) shows Rating + Last played at 1,124 px list width (8 cells) and drops them at 732 (6 cells); Playlist (P3) shows Added at 1,124 (9 cells) and not at 912 (8). Self-labelled cells: "played 13 days ago", "added 4 Dec 2026". `w1-*.png`.
- Keyboard and mouse on every host as in L3 (↓, Shift ↓, Enter plays, Menu key, click / Ctrl-click / double-click, number or art plays, right-click menu); Playlist Custom order drag.
- N11: fresh prefs show # · Title · Artist · Album · Format · Plays · Time, no Year.
- RTL: `rtl-al-tracks.png`, `rtl-pl.png` (rows mirror; times stay LTR).

## Scroll at 100k (99,946 tracks, `scanbench cold D:\XCMP-TestLib`), 1920 × 1079, balanced
`XCMP_DB=<db> node scripts/bench-webview.mjs --only scroll --rates 1,4 --settle 8000 --size 1920x1079 --page songs-flat|songs-grouped`. `main` (30016b5 frontend) and 1.3-L built and run back to back on the same machine and database. Frame p95 ms · share of frames over 16.7 ms; this display ran at 60 Hz, so 16.8 ms is one vsync and the "over" share is timer jitter (1× mean 16.67 ms, max ≤ 17.1, no long animation frames). The 1.1-B baseline (5.7 ms p95) was taken at about 175 Hz and is not comparable.

| Run (main → 1.3-L) | 1,000 px/s | 3,000 px/s | 8,000 px/s | 5 flings | Open ms | DOM nodes |
|---|---|---|---|---|---|---|
| 1× · Flat | 16.8 · 41.3 % → 16.8 · 37.5 % | 16.8 · 43.3 % → 16.8 · 46.7 % | 16.8 · 55.4 % → 16.8 · 55.0 % | 16.8 · 50.3 % → 16.8 · 54.5 % | 59.3 → 61 | 1928 → 1928 |
| 1× · Grouped | 16.8 · 38.3 % → 16.8 · 40.8 % | 16.8 · 49.6 % → 16.8 · 49.2 % | 16.8 · 48.8 % → 16.8 · 46.3 % | 16.8 · 50.3 % → 16.8 · 49.4 % | 76.7 → 65.6 | 1880 → 1880 |
| 4× · Flat | 16.8 · 43.3 % → 16.8 · 42.1 % | 16.8 · 44.9 % → 16.8 · 50.0 % | 33.4 · 60.2 % → 16.8 · 53.3 % | 33.3 · 53.0 % → 16.8 · 51.1 % | 187.7 → 180.5 | 1928 → 1928 |
| 4× · Grouped | 16.8 · 41.4 % → 16.8 · 43.5 % | 33.4 · 55.9 % → 16.8 · 44.9 % | 50 · 59.0 % → 16.8 · 58.1 % | 33.4 · 54.2 % → 16.8 · 52.0 % | 321.5 → 182.9 | 1880 → 1883 |

Open (1×, Flat) repeated three times on 1.3-L: 71.7 / 70.1 / 68.9 ms. Raw: `bench-*-songs-*.json` (1.3-L) and `bench-*-songs-*-main.json`.

## Bench fixes found on the way
- `bench-webview.mjs` and `webview-cdp.mjs` attached to the first WebView2 page, which since 1.2 can be the tray Controls menu (`index.html?tray`): the bench timed out. Both now pick the main window.
- `bench-webview.mjs --size WxH` pins the viewport over CDP.

## Not run
- Unit tests: the frontend has no test runner (adding one needs a dependency). `pickCols` and `migrateCols` are pure functions; the gate checks their results in the app.
- Albums List / Split, queue, search, Home, Habits ranked lists: they move in 1.3-Q, 1.3-H and 1.3-F.
