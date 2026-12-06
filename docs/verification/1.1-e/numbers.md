# 1.1 Stage E gate: Genre and Decade pages (CR-10, G4 08–09)

Run 2026-12-06 on branch `1.1`, release bench build (`tauri.bench.conf.json`), WebView2 158, 12 threads, 1920×1079 window, balanced density.

## Benches (100k library copy)
The 100k bench library had no genre tags, so the copy used here adds synthetic genres:
- 30 genres.
- "Rock" on about 30 % of albums (2,777 of 9,257).
- Every tenth track has a second genre (109,940 track–genre rows).

Decade: the 2000s, the largest decade (16,108 tracks, 1,579 albums). Raw data: `bench-{1x,4x}-*.json`.

Frames over 16.7 ms, for each phase in order: steady 1,000 · 3,000 · 8,000 px/s · 5 flings.

| Page | Open 1× / 4× | 1× | 4× CPU |
|---|---|---|---|
| Genre Rock, Albums (2,777 albums) | 64 / 191 ms | 0.2 · 0.0 · 0.0 · 0.0 % (p95 8.5 ms) | 3.7 · 9.4 · 22.3 · 10.8 % |
| Genre Rock, Songs (grouped) | 68 / 286 ms | 0.0 · 0.0 · 0.0 · 0.0 % (p95 8.5 ms) | 5.2 · 33.6 · 16.3 · 7.1 % |
| Decade 2000s, Albums | 68 / 241 ms | 0.0 · 0.0 · 0.0 · 0.0 % | 10.5 · 60.5 · 14.2 · 9.1 % |

**Year jump row** (2000s, clicking each year from '09 down to '00; click → that year marked and its row's covers painted):
- 1×: 13–32 ms.
- 4×: 100–194 ms.

**What the 4× numbers mean:** the 4× Albums numbers are the Stage C Albums grid with a narrower album set, and they vary run to run (see the Stage C and D notes). 1× is smooth.

## Interaction checks (`scripts/stage-e-gate.mjs` → `gate.json`, real-library copy, 5,423 tracks)
**Genre Rock**
- Header: GENRE · Rock · "694 tracks · 12.8 % · 55 albums · 36 artists · 1964–2024".
- Albums sorted by artist, with the A–Z rail.
- Songs: grouped table narrowed to the genre. The count reads "694 tracks", not "Filtered" (the genre is the page, not a filter).

**Decade 2010s**
- Header: "1,861 tracks · 34.3 % · 169 albums · 88 artists".
- Year row: '10 … '19, and the year at the top is marked.
- Clicking '19 marks '19. The marked year is the latest in the top row, so a year that starts mid-row is marked too.
- Title sort hides the year row and shows the letter rail.

**Pins:** pinning both pages adds "Rock · Genre" and "2010s · Decade" to the sidebar Pinned list (tag mark and "10s" mark).

**No genre tag and Unknown year:** each opens its page:
- No genre tag: dashed tile, "1,416 tracks · 26.1 % · 144 albums".
- Unknown year: no year row, 22 albums.

**Narrow (queue open):** the grid fits 4 across, and the year row keeps its line.

**Routes** (open the genre or decade page):
- Browse › Genres and Decades rows and "+N more".
- Go to genre in track menus.
- The genre on the Album page (a link when every track shares it).

The narrowed-Songs pill from Stage B is gone.

**`cargo test --release --lib`:** 52 passed. New assertions:
- Genre scope albums.
- Years rail.
- Group page header.
- Genre and decade pins.

## Screenshots
| G4 | Files |
|---|---|
| 08 Genre | `08-genre-{light,dark,rtl}`, `08-genre-queue-light`, `08-genre-1100-light`, `08b-genre-songs-light`, `08c-no-genre-light` |
| 09 Decade | `09-decade-{light,dark,rtl}`, `09-decade-queue-light`, `09-decade-1100-light`, `09b-decade-jump-light`, `09c-decade-pinned-light` |

## Build values and choices (no 1.1 tokens)
**Header tile:** 96 in G4 → `--art-md` (112), as for the artist monogram. Genre: tag icon. Decade: "10s". No genre tag / Unknown year: dashed.

**Choices not drawn in G4:**
- **Heart:** left out (approved default 1). Genres and decades can't be favorites.
- **Pin:** pins genres and decades (approved default 2).
- **Year row:** stays left-to-right in RTL, like other timelines.
- **Songs:** uses the Browse › Songs table and its Grouped / Flat setting.
- **Albums | Songs:** the choice is remembered for both page kinds, and each kind keeps its own album sort.
