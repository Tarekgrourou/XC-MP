# Stage 5A gate: All Music finished + global search

Release app (`tauri.bench.conf.json`), throwaway database with the 100k test library (99,946 tracks).
Script: `scripts/stage5a-gate.mjs` → `gate.json` and the screenshots here. Bench: `scripts/bench-webview.mjs --only scroll --tag 5a`.

## Numbers

| Target | Result | |
|---|---|---|
| Search < 15 ms (global, Ctrl K) | Backend (`scanbench search`, 210 queries incl. Arabic, CJK, 1–2 letters): p50 2.5 · **p95 8.7** · max 11.3 ms. Through Tauri IPC from the window: p50 5.4 · **p95 11.1–11.8** · max 12.3 ms | Met |
| Filter (Ctrl F) | FTS p95 4.7 ms · memory path p95 1.6 ms | Met |
| Row fetch < 5 ms | 200 rows by id, p95 0.53 ms (rows now carry 8 more fields) | Met |
| Sort, 15 columns | Cold 8–11 ms per new column (Genre … Size, Library order); cached 0 ms | — |
| Scroll R-01 (4×: ≤ 5 % late frames, no long frames) | 1×: 0.0–0.2 %. 4×: 0.6–2.7 %, 0 long frames (Stage 3: 0.9–3.1 %) | Holds |
| Cold scan < 45 s / incremental < 3 s | Warm cache 3.8 s / 0.48 s. **Cold cache 720 s** (716 s file reads) | See R-04 |

## Checked in the real window
- Columns menu lists # · Title · Artist · Album · Year · Genre · Time · Format · Bitrate · Sample rate · Plays · Date added · Last played · Filename · Path · Size, plus Reset and hints (Rating left out: no data).
- Resize: drag edge, double-click fit, Shift ←/→; move: drag, Ctrl Shift ←/→. Widths, order, sort persist (prefs). Columns drop by priority when narrow ("Columns · N hidden").
- Context menu (README order): Play next · Add to queue · Add to playlist (disabled, 5D) | Go to album · Go to artist (disabled, 5B/5C) | Show in folder · Properties. Opens from right-click, ⋯, Shift F10 / Menu key.
- Properties shows only fields the library has.
- Selection bar replaces the toolbar above 1 selected: "6 tracks selected · Play 6 · Play next · Add to queue · Add to playlist · Add to Favorites"; Esc clears.
- History: Back returns to the same scroll position, filter and focused row.
- Search: groups Top result · Artists · Albums · Tracks · "See all N in All Music"; ↑↓ moves (`aria-activedescendant`); Enter opened All Music filtered to the artist ("Filtered · 220 of 99,946").
- S-06: with 3 files moved out of the test library (restored afterwards) the chip read "3 missing files", the list showed them with Locate…, and the rows showed "File not found".

## Screenshots
02 All Music 1440 / 1100 light, 1440 dark, 1440 RTL (with context menu) · context menu · Properties · selection bar ·
13 search light / dark / RTL / no results · 16 missing row and missing list.
RTL screenshots use the English catalogue with `dir="rtl"` (Arabic copy arrives in 5E), so English counts read reversed by bidi there.
