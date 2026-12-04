# Stage 5C gate: Artists, Artist detail, Home, sidebar Artists tab, Lyrics

Release app (`tauri.bench.conf.json`) on a throwaway database: the 100k test library (99,946 tracks, 9,257 albums,
1,957 album artists) plus 566 seeded play events (`scanbench seed-history`, which refuses the app's real database and
any database outside a temp / scratch folder; tested). Script: `scripts/stage5c-gate.mjs` → `gate.json` + screenshots.

## Numbers

| | Result |
|---|---|
| Artists query (Name, cold / cached) | 0.82 / 0.77 ms; Plays, Recently played, Date added ≤ 0.09 ms cold |
| Artists filter ("har", 132 matches) | 0.6 ms |
| Artist detail (100 artists) | p50 0.46 · p95 0.65 ms; through IPC p50 2.2 ms |
| Artist albums (tree children) | IPC p50 1.6 ms |
| Home (all sections) | backend p50 20 · p95 27 ms; through IPC p50 27 ms |
| Lyrics read (20 fixtures) | p50 0.13 · max 3.5 ms; **20 / 20** read as expected (timed / plain / none); missing file → none |
| Global search / row fetch (unchanged) | p95 8.8 ms / p95 1.05 ms |
| Artists list scroll, 1× | 0.0 % late frames in all four phases |
| Artists list scroll, 4× CPU | 0.4 / 0.6 / 1.3 / 0.7 % late frames, 0 long frames, ≤ 903 DOM nodes |
| Scan, files in cache (before → after 5C) | full 3.4 → 3.9 s · boot 0.47 → 0.47 s (scanner unchanged; lyrics are read on demand) |
| Scan, files out of cache | 815 s (R-04: file reads; same cause as 5A / 5B) |

## Checked in the real window
- **Home:** Pick up where you left off (resume at track 3 of 14, progress strip), Also unfinished this week, Heavy rotation
  (ranked), Artists you came back to, New in your library, Rediscover, Your whole library. From your Favorites is
  skipped while there are no favorites (5D). Each album appears in one section only.
- **Artists:** 1,957 album artists, monogram avatars, counts, A–Z rail. Keyboard: ↓, typing "m" jumped to Maya Adler,
  Enter opened the artist.
- **Artist page:** bottom-aligned header (D-03), 11 albums in 11 year sections, "Top tracks" (7, by plays).
  Featured-only artist (The Night Orchards): no discography section, "0 albums · 10 tracks", "Tracks" list.
- **Sidebar tree:** virtualized (23 rows in the DOM for 55k px of tree), → expands then enters the first album, ← goes
  back to the artist, Enter opens, A–Z rail jumps.
- **Lyrics:** timed lyrics follow playback (at 0:15.5 the active line is "we kept the radio low"; past lines muted,
  upcoming secondary, caption "Synced lyrics · {title}"); a track without lyrics shows "No lyrics for this track".
- **Go to artist** opens the artist page from All Music, album tracklists, album cards, the album header and search.

## Fixed during the gate
- Pages started before the first index was built (Home is the start page) showed an empty library and missed the
  change event: the UI now waits for `library_ready` before its first query.
- A page opened from a scrolled page kept that scroll position: each history entry now gets its own workspace element
  (Back still restores the saved position).
- The shared range store returned a new snapshot on every scroll callback, which looped when the store's reader also
  drives the virtualizer (the tree): it now keeps the snapshot until the rendered range changes.

## Screenshots
01 Home 1440 / 1100 light, 1440 dark · 06 Artists · 07 Artist 1440 light, featured-only, 1440 RTL ·
sidebar Artists tree · Lyrics timed / none. RTL uses the English catalogue (Arabic in 5E).
