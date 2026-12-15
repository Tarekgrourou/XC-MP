# 1.1 Stage D gate: Album, Artist and Playlist pages (CR-09, G4 01–07)

Run 2026-12-06 on branch `1.1`, release bench build (`tauri.bench.conf.json`), WebView2 158, 12 threads, 1920×1079 window, balanced density (rows 36 px).

## Benches (100k library copy, v7)
- Playlist "Bench 5000": 5,000 items, 30,000 play events in the database.
- Artist 21: the largest artist at 100k, with 559 tracks.
- Raw data: `bench-{1x,4x}-playlist5000.json`, `bench-{1x,4x}-artist21.json`.

Frames over 16.7 ms, for each phase in order: steady 1,000 · 3,000 · 8,000 px/s · 5 flings.

| Page | 1× | 4× CPU |
|---|---|---|
| Playlist, 5,000 tracks | 0.2 · 0.0 · 0.0 · 0.0 % (p95 8.5 ms) | 52.8 · 93.4 · 14.0 · 14.2 %; A/B rerun 4.6 · 19.0 · 15.4 · 8.0 % |
| Artist 21, All tracks | 0.0 · 0.4 · 0.2 · 0.0 % | 31.9 · 81.6 · 12.3 · 12.0 %; A/B rerun 30.2 · 83.3 · 12.2 · 10.9 % |
| Browse › Songs (same build) | n/a | 4.5 · 20.1 · 16.9 · 7.5 % |

**Open, then click → first sorted row painted:**

| Page | Open 1× | Open 4× | Sorts 1× | Sorts 4× |
|---|---|---|---|---|
| Playlist | 445 ms | 239 ms | 32–75 ms | 147–227 ms |
| Artist | 147 ms | 1,111 ms | 21–33 ms | 148–317 ms |

**What the 4× numbers mean:**
- **Playlist:** 4× results vary a lot from run to run. The second run matched Browse › Songs.
- **Artist:** the page is tall (discography covers, then 559 rows), and a 4× trace is paint-bound. Paint takes about 1.6 s of a 3 s scroll, against 0.5 s for Songs.
- **Tried with no steady gain:**
  - Hiding the info column or row covers.
  - A static header.
  - `content-visibility: auto` on sections.
  - `will-change: scroll-position`.
  - Hiding the cover images.
- **Known issue,** like the Stage C 4× note. 1× is smooth.

## Interaction checks (`scripts/stage-d-gate.mjs` → `gate.json`, real-library copy)
**Album page**
- Cards: Details and In your playlists. Your listening is hidden with no plays.
- Columns: # · Title · ♥ · Plays · Time · More.
- Footer: "Released 2023 · 2hollis" with "11 tracks · 33:53".
- More by: one row. The info column is 280 wide.

**Sticky track header:** after a 200 px scroll it sits at the top of the workspace (offset 0).

**Artist page**
- The meta line drops missing fields.
- Discography sections are split by release type.
- Top tracks are hidden with no play history (approved default 4).
- The All tracks Sort menu lists Album, Title, Plays, Date added and Time.

**Playlist page**
- Sort: Title removes the drag handle, and rows run A→Z. Drag only works in Custom order.

**Queue open:**
- Album and Playlist info columns narrow to 200.
- The playlist drops the Album and Added columns and shows two-line rows.
- Artist song cards follow the narrow layout.

**`cargo test --release --lib`:** 52 passed.

## Screenshots
| G4 | Files |
|---|---|
| 01 Album | `01-album-{light,dark,rtl}` |
| 02 Album, queue open | `02-album-queue-light` |
| 03 Album at 1100 | `03-album-1100-light` |
| 04 Artist | `04-artist-{light,dark,rtl}`, `04-artist-1100-light` |
| 05 Artist, queue open | `05-artist-queue-light` |
| 06 Playlist | `06-playlist-{light,dark,rtl}`, `06-playlist-1100-light`, `06b-playlist-sorted-title-light` |
| 07 Playlist, queue open | `07-playlist-queue-light` |

The gate doesn't start playback (it would play audio on this machine), so now-playing marks on these pages aren't captured.

## Build values (no 1.1 tokens)
| G4 draws | Built with |
|---|---|
| Info column 300 | `--panel-w-min` (280) |
| Narrow info column 232 | `--art-xl` (200) |
| Artist monogram 96 | `--art-md` (112) |
| Song-card cover 48 | `--art-sm` (52) |
| Track rows | `--row-track` |

ReplayGain is left out of Details (approved default 1).
