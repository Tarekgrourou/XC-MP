# 1.1 Stage C gate · Albums + Playlists · 2026-12-05

Release bench build (`tauri.bench.conf.json`), real Tauri WebView2 over CDP, balanced density.
Benches: the generated 100k database (99,946 tracks, **9,257 albums**), window 1920×1079, panel open, scroll phases
only (as the 1.0 Albums bench). Screenshots: copy of the real library (475 albums) plus 7 sample playlists the gate
script adds. Raw files: `bench-{1x,4x}-albums-*.json`, `gate.json`.

## Albums grid scroll at 100k albums (frame p95 ms · share of frames over 16.7 ms)

| Run | 1,000 px/s | 3,000 px/s | 8,000 px/s | 5 flings |
|---|---|---|---|---|
| 1× · 1.0 (Stage 5b, 1440×900) | 8.5 · 0 % | 8.5 · 0 % | 8.5 · 0 % | 8.5 · 0 % |
| 1× · Stage B build, 1920 (7 across, fitted) | 8.5 · 0 % | 8.5 · 0 % | 8.5 · 0 % | 8.5 · 0 % |
| 1× · Stage C, fitted (7 across) | 8.5 · 0 % | 8.5 · 0 % | 8.5 · 0 % | 8.5 · 0 % |
| 1× · Stage C, 7 across picked | 8.5 · 0 % | 8.5 · 0 % | 8.5 · 0 % | 8.5 · 0.2 % |
| 1× · Stage C, 3 across | 8.5 · 0 % | 8.4 · 0 % | 8.5 · 0 % | 8.5 · 0.1 % |
| 4× · 1.0 (Stage 5b, 1440×900) | 8.5 · 0.2 % | 8.5 · 0.4 % | 16.7 · 5.6 % | 8.5 · 2.0 % |
| 4× · Stage B build, 1920 (median of 3) | 16.7 · 6.7 % | 33.3 · 44.6 % | 66.6 · 16.3 % | 33.3 · 9.1 % |
| 4× · Stage C fitted, 1920 (median of 3) | 24.9 · 9.7 % | 33.3 · 57.6 % | 66.7 · 15.7 % | 33.3 · 9.2 % |
| 4× · Stage C 7 across (median of 3) | 25.0 · 13.4 % | 33.3 · 53.0 % | 74.9 · 15.1 % | 33.4 · 9.5 % |
| 4× · Stage C 3 across | 8.5 · 1.7 % | 16.6 · 4.0 % | 16.7 · 7.0 % | 8.5 · 2.3 % |

- At 1× every size is level with 1.0: no slow frames, no long animation frames.
- The 1.0 number was taken at 1440×900 (4–5 covers across). At 1920 with 7 across, 4× was already heavy before
  Stage C: the Stage B build (same layout as 1.0) shows 35–55 % slow frames at 3,000 px/s.
- Stage C at 4× is a little worse than Stage B on the same layout (medians +3 to +13 points at 1,000 and 3,000 px/s),
  inside the run-to-run spread (Stage C fitted: 47 / 79 / 58 %; Stage B: 35 / 55 / 45 %).
- 3 across at 4× is better than 1.0.
- DOM nodes: about 1,350 at 7 across, about 1,060 at 3 across (Stage B: 1,342).

## Thumbnail cache (real library)

Grid scrolled end to end at 1920 / 3 across (tiles 517 px, so 512 px thumbnails are asked for), then at the default
size. 172 albums have artwork.

| Size | Files | Total | Average |
|---|---|---|---|
| 256 | 172 | 3.1 MB | 18 KB |
| 512 (only when asked) | 152 | 8.6 MB | 57 KB |
| 600 | 172 | 12.5 MB | 74 KB |
| All | | 25.4 MB | |

512 px thumbnails are made only when a tile is wider than 256 device pixels. None were made at 1440 or 1100 with the
panel open, even at 3 across. Per album with art: 92 KB without 512, 149 KB with it. Projection at 9,257 albums, all
with art and all opened large: about 1.35 GB (0.85 GB without the 512 size).

## Interaction checks (`gate.json`)

- **Ctrl + scroll:**
  - 5 notches from 4 across stop at 3. The readout shows "3 across 7·6·5·4·3".
  - The webview zoom stays at 1. The size is remembered (`albumsAcross` 3).
- **Selection:**
  - Ctrl click on two covers shows "2 albums selected". Hover shows Play + More.
  - Right click on a selected cover opens Play · Play next · Add to queue · Add to playlist.
- **Grid menu (CR-12):** right click on the grid opens Cover size › · Sort by › · View › · Select all (Ctrl A) ·
  Refresh artwork.
- **Split:** ↓ ×3 moves the current album to Super Trouper. The detail follows.
- **At 1100:** the list is 320 px wide, so cover + title + meta stay. The narrow mode starts below `panel-w-min`
  (280).
- **Quality:** Hi-Res shows "Filtered · 79 of 475 albums · Hi-Res". The CR-13 empty state is forced with Hi-Res plus
  a source with no albums (`10g`): "No Hi-Res albums", the rule in one line, and "Show all albums", which resets
  Quality to All.

## Screenshots

| Screen | Shots |
|---|---|
| G3 10 Grid | `10` light, dark, 1100 and RTL · `10b` 7 across · `10c` selection · `10d` selection menu · `10e` grid menu · `10f` Hi-Res · `10g` Quality empty state |
| G3 11 Ctrl + scroll | `11` with the readout |
| G3 12 List | light and dark |
| G3 13 Split | light, dark and RTL |
| G3 14 Split at 1100 | panel closed |
| G3 18 Playlists | light, dark and RTL |

The one-time tip shows in `10-albums-grid-light` (first visit).

Not captured: the Playing / In queue marks. Starting playback in the gate would play audio on this machine.

## Unit tests

`cargo test`: 49 passed.

New in Stage C:
- `requested_sizes_map_to_cached_ones` (art sizes 256 · 512 · 600)
- `quality_classes_and_list_fields` (CR-03 classes; List format / genre only when shared; the 1.0 `"flac"` pref
  still parses)
- the v7 migration (`playlists.played_at`)

There is no frontend test runner in the project.
