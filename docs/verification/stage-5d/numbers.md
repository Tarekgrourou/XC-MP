# Stage 5D gate: Favorites, Playlists, Pins, queue moves, drag and drop

Release app (`tauri.bench.conf.json`) on a throwaway database: the 100k test library with seeded play history plus
`scanbench collections` data (5,000 favorite tracks, 200 albums, 50 artists, a 12,000-track playlist "Bench 10k", a
30-track playlist, three pins). `scanbench collections` refuses the app's real database and any database outside a
temp / scratch folder. Scripts: `scanbench collections` → `collections.json`, `scripts/stage5d-gate.mjs` → `gate.json` +
screenshots, IPC timings → `ipc.json`.

## Backend (scanbench collections, 15 / 15 checks pass)

| | Result |
|---|---|
| Favorite toggle (one track, on + off) | p50 0.04 · p95 0.08 ms |
| Add 5,000 favorites at once | 5.4 ms |
| Favorites overview (header + four shelves) | p50 4.5 · p95 5.8 ms |
| Favorites → Tracks view (5,000 of 100k, sorted) | p50 1.9 · p95 11.2 ms (first sort of a key) |
| Favorites → Albums / Artists | p50 0.3 ms / p50 16.7 ms |
| Create a 10,000-track playlist | 8.4 ms |
| Playlist rows, 60 from any position (keyset) | p50 0.5 · p95 0.6 ms |
| Add 1,000 at the end / at the top of a 11,000-track playlist | 1.2 ms / 12.0 ms |
| Move a row 9,000 places and back | p50 16.7 ms (Alt ↑ / ↓ moves only two rows) |
| Remove 100 rows / Undo | 14.9 ms / 14.2 ms, order restored exactly |
| Checks | Undo keeps a favorite's date · counts · mosaic · Alt ↓ / ↑ round trip · positions stay 0..n−1 · delete hides, Undo restores · pins order and reorder |

## Through IPC (ipc.json)
Measured while the throwaway library's boot scan was still running (the scanner holds the write lock in bursts),
so writes read high: favorite on + off p50 68 ms, a playlist step move p50 14 ms. Reads: overview p50 15.5 ms,
Favorites → Tracks query p50 6.6 ms, playlist rows (200) p50 3.9 ms, playlists list p50 4.2 ms, all 12,000 ids p50 3.5 ms.

## Checked in the real window (gate.json)
- **Favorite control:** F on a focused All Music row turns it on (heart, "Added to Favorites" toast), Undo turns it
  off. Album header heart pressed for a favorite album. Hearts in tracklists, Home, Favorites, the playlist table and
  the play bar follow changes made anywhere.
- **Favorites (08):** collection header (mosaic, "Collection" eyebrow, counts), underline tabs with counts (selected
  tab has the accent indicator), Overview: Recently favorited · Most played favorites · Albums · Artists; Tracks /
  Albums / Artists tabs list the scoped library pages.
- **Playlist (09):** header facts, Alt ↓ swaps rows 1 and 2, Alt ↑ restores, Delete removes with "Removed from Bench
  10k" + Undo (exact order back). Sidebar Playlists lists both playlists; New playlist… creates and opens the name field.
- **Queue:** Alt ↓ on the first Up next entry moves it; focus follows it.
- **Pins:** the album header pin adds the album to Pinned; Alt ↓ reorders the Pinned section.
- **Drag and drop (real mouse input):** an All Music row dropped on a sidebar playlist adds it (chip, target ring,
  source at 50 %); Esc during a drag cancels (nothing added); a playlist row dragged two rows down shows the 2 px accent
  line and moves.

## Scroll (4× CPU throttle)


| 4× CPU, % frames > 16.7 ms (1k / 3k / 8k px/s / flings) | Result |
|---|---|
| Playlist "Bench 10k" (12,000 rows), after the boot scan | 4.4 / 14.6 / 16.4 / 7.1 · 4.1 / 12.6 / 15.6 / 7.0 (4 long frames over 8 phases) |
| Albums, 5C build vs 5D build, interleaved (`ab-5c-5d/`) | 5C: 2.0 / 6.2 / 19.6 / 6.6 · 0.9 / 9.1 / 18.3 / 6.3 · 0.2 / 1.3 / 14.0 / 2.9 |
| | 5D: 0.4 / 9.3 / 19.3 / 7.0 · 1.3 / 12.1 / 16.7 / 6.1 · 0.2 / 0.6 / 7.2 / 2.2 |
| 1× | playlist 0.0 % in every phase |

Background CPU was 14–23 % during these runs (other apps), so every number sits well above the idle-machine runs.
**5D matches 5C on Albums within noise** (no regression from the favorite chip or the drag handlers). The playlist
table cannot be judged against R-01 under this load: it needs an idle-machine run next to All Music. Playlist rows
are memoized like All Music rows (one render per row entering the range).

## Choices made without a design source (need an OK)
- Favorites header eyebrow reads "Collection" (INTERACTION-PATTERNS gives the collection header a caption eyebrow
  but no text).
- Playlist table columns: handle + position · Title · Artist · Album · ♥ · Time · ⋯ (the registry names "handle +
  position" only).
- Empty-state copy follows the prototype with US spelling ("favorite"), and the albums text drops "on an album card"
  (cards carry a read-only chip, no favorite button, per XC-AlbumCard).
- Favorites → Albums has no sort / format controls (it uses the Albums page sort); the sidebar lists playlists by name.

## Not verified here
- All Music column reorder still uses HTML5 drag (5A). WebView2 can route HTML5 drags to the native file-drop
  handler; it was not re-checked in this gate.

## Re-run after closing apps (`idle/`, interleaved, after the boot scan; background CPU 12–20 %, one 82 % spike)

| 4× CPU (1k / 3k / 8k / flings) | Run 1 (bg 16–20 %) | Run 2 (bg 13 %) | Run 3 (bg 14 % / 82 % spike) |
|---|---|---|---|
| Playlist, 12,000 rows | 2.7 / 11.8 / 12.1 / 5.8 · 8 long frames | 0.9 / 2.6 / 6.6 / 3.9 · 0 long | 7.3 / 17.5 / 7.1 / 9.9 · 49 long |
| All Music, 100k rows | 0.4 / 3.5 / 10.4 / 4.5 · 0 long | 0.6 / 3.0 / 9.1 / 4.6 · 0 long | 1.5 / 7.4 / 16.1 / 6.8 · 5 long |

In the quietest run the playlist matches All Music. In run 1 the playlist had long frames where All Music had none: a
possible cost in loading row blocks (playlist rows come as JSON, All Music rows as compact binary). Not proven.

## After the fix: playlist rows in the compact binary format (`binary/`, interleaved, after the boot scan)

| 4× CPU (1k / 3k / 8k / flings) | Pair 1 (bg 20 / 31 %) | Pair 2 (bg 15 / 18 %) | Pair 3 (bg 19 / 30 %) |
|---|---|---|---|
| Playlist, 12,000 rows | 0.6 / 2.8 / 7.1 / 3.5 · 0 long | 3.0 / 12.7 / 14.2 / 6.5 · 6 long | 38.3 / 51.8 / 19.8 / 10.6 · 3 long |
| All Music, 100k rows | 2.0 / 3.2 / 9.0 / 4.5 · 0 long | 4.0 / 15.0 / 14.2 / 6.3 · 6 long | 1.5 / 3.7 / 11.2 / 5.1 · 0 long |

In pairs 1 and 2 the playlist now matches All Music phase for phase (pair 1 is the best playlist run so far). Pair 3's
playlist run is an outlier (51.8 % at 3k is far beyond any earlier run of either list). Background CPU was 15–31 %, so
none of these runs is on an idle machine; the R-01 verdict for both lists still needs one.
