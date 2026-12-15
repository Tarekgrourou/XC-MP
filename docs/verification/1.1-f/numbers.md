# 1.1 Stage F gate: Home, Rating, Favorites (CR-07, CR-08, CR-17 · G2 01–06, G3 01–02, G6 01–07)

Run 2026-12-07 on branch `1.1`, release bench build (`tauri.bench.conf.json`), WebView2, 12 threads, 1440 × 900 viewport, balanced density.

## Benches (100k library copy)
The 100k bench copy (99,946 tracks) was seeded with:
- 10,000 loved tracks.
- 20,000 rated tracks, with dates spread over 500 days.
- 100,000 play events over 420 days, 70 % of them on 3,000 "favourite" tracks.

Loved ∪ rated is 28,012 tracks.

- Script: `scripts/stage-f-bench.mjs`
- Raw data: `bench-100k.json`

**IPC** (p50 / p95, Rust time in brackets)

| Command | Round trip |
|---|---|
| `favorites_summary` (Overview) | 73 / 84 ms |
| `home_data` | 80 / 81 ms (75) |
| `habits` 7 days · 30 days | 70 · 89 ms (66 · 84) |
| `habits` 12 months · All time | 140 · 136 ms (136 · 133) |
| `habits_forgotten_ids` (8,822 ids) | 33 ms |
| `favorites_loved`: any chip, sort or filter | 27–35 ms (22–29), p95 ≤ 47 ms |
| `favorites_loved` with the dates (28k pairs, only after a heart or rating change) | 86 ms |

**UI**, from the action to the second painted frame after the answer

| Action | 1× | 4× CPU |
|---|---|---|
| Open Home | 119 ms | 222 ms |
| Open Favorites (Overview) | 127 ms | 197 ms |
| Open Loved & rated | 95 ms | 230 ms |
| Sort (8 keys) | 49–63 ms | 62–109 ms |
| Chip (6) | 46–75 ms | 72–175 ms |
| Filter, per key (includes the 120 ms typing debounce) | 156–177 ms | 195–220 ms |
| Open Habits | 141 ms | 245 ms |
| Habits period (4) | 98–170 ms | 160–246 ms |

**Loved & rated scroll** (28,012 rows): frames over 16.7 ms, at 1,000 · 3,000 · 8,000 px/s.
- 1×: 0 · 0 · 0 % (p95 9–10 ms).
- 4×: 4.5 · 33.6 · 23.4 %. That is the same shared table as Songs; 4× is paint-bound, as in earlier stages.

**Fixed during the gate:**

| What | Before | After | How |
|---|---|---|---|
| Habits, 12 months / All time | ~520 ms | ~135 ms | It joined every play to its track. Now it counts plays per track first, over the (track, time) index. |
| Loved & rated, sort click to paint | ~270 ms | ~55 ms | A 200 ms pause meant to batch rating keys also delayed sort, chip and filter. Each query also re-sent 28k dates. |
| Favorites summary | ~130 ms | 73 ms | Five scans of all tracks became one read of the loved and rated rows. |

The summary change also fixed a crash path: a track with no length failed the summary. There is now a test for it.

`home_data`, `habits*`, `favorites_summary` and `favorites_loved` are async commands now, so a slow query can no longer hold the UI thread.

## Interaction checks
Run on the gate test library (5,423 tracks), with tracks loved and rated in F2–F5.

- **Rating (F2):**
  - Songs Rating column.
  - Rate row in the context menu, in its own group after "Add to playlist".
  - Keys 1–5 and 0.
  - Album average ★ 3.7.
  - Info panel row.
- **Loved & rated (F5):**
  - Removing a rating takes the row out (39 → 38), and Undo puts it back (39).
  - Ctrl 1–3 switch tabs.
  - At 1100 the table goes narrow and shows "Filtered · n of N · chip".
  - A filter with no match shows its line.
- **Habits (F6):** the same figures before and after the query rewrite: 135 plays, 40 tracks, 73 % from favorites, John Maus 34 plays.
- **Real-library copy (rules checked against real play history):**
  - Resume: "Lift Your Skinny Fists…", stopped in track 3, 2 of 4 played.
  - Also unfinished: approximate.
  - New in library: 475 albums in 30 days.
  - Rediscover: never-played albums.
  - Heavy rotation: 205 plays in 30 days, "Sensitive Recollections" first.
  - Screens: `real-home*.png`.
- **First run** (copy with no plays, hearts or ratings): Home shows "5,423 tracks, ready to play", then New in library and Rediscover. Favorites shows the empty state (G6 07).
- **Browse crash** (found by Tarek, fixed in `d893559`):
  - Genre and letter-rail sorts were not total orders. The resulting panic aborted the app through WebView2.
  - `browse.rs` test `real_db` runs every kind × sort × direction × quality (168) on a real-library copy (`XCMP_TEST_DB`).
- **RTL (F7):** `01r`, `03r`, `05r`, `g-home-rtl`.
  - Stars, the heat grid, times and transport stay LTR. Chevrons mirror.
  - Weekday names fit.
  - Numbers in the new strings follow the Digits setting (`{n}` placeholders).
- `cargo test --release --lib`: 58 passed. TS, style and string checks pass.

## Flag for Tarek
- **"Album" tiles in Recently loved** (`01-overview-1440-light.png`, first tile "Neo Seven · Album · Loved today"): a hearted album shows as a tile labelled "Album", next to the track tiles. Approved in the plan, shown here for a look.

## Screenshots
| File | Design |
|---|---|
| `01-overview-1440-{light,dark}`, `02-overview-1100-light`, `01r-overview-rtl` | G6 01–02 |
| `03-loved-1440-{light,dark}`, `04-loved-1100-light`, `03r-loved-rtl` | G6 03–04 |
| `05-habits-1440-{light,dark}`, `05b-…-bottom`, `06-habits-1100-light`, `05r-habits-rtl` | G6 05–06 |
| `empty-favorites-empty`, `empty-habits-empty` | G6 07 |
| `g-home-{light,dark,rtl}`, `real-home*.png`, `empty-home-first-run` | G2 01–06, G3 01–02 (Home and first run) |
