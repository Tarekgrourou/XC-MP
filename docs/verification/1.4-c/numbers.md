# 1.4-C M3U playlists and .lrc lyrics (2026-12-24)

## Gate (`scripts/m3u-14c-gate.mjs`, own library of 5 silent WAV files, release bench build): 25/25
- **Export** from the playlist's menu and a smart playlist's menu: relative paths, order and repeats kept, names with `#` and `é`.
- **Import** from the Playlists page: a list with every track found; an older Windows-1252 `.m3u` with a missing file and a web stream (2 of 4 found, and the message says so); a list with nothing found (message, no playlist). Nothing is added to the library.
- **Moved library:** the exported list, imported where none of its paths exist: 5 of 5, though two files are both named `01.wav`.
- **Lyrics** from `01.lrc` (the data the panel gets), Favorites with only an album loved, Arabic, no page errors.
- The Windows file dialogs are answered by the script; they were not driven.

Looked at by eye: Playlists page at 1440 and 960 wide, English and Arabic, and the sidebar's Playlists tab.

## Timing (`cargo test --lib m3u_timing -- --ignored`, unoptimised build, 100,000 generated tracks)
| 10,000 entries | Time |
|---|---|
| Export | 193 ms |
| Import, paths unchanged | 483 ms |
| Matching only, every path changed and all file names shared by 10,000 tracks (worst case) | 3.7 s |

A release build is faster; no threshold applies to these.

## Tests
`cargo test --lib`: 107 passed, 8 ignored (timings). New: four in `m3u` (encodings, reading, writing, matching), two in `lyrics` (`.lrc` file, word times). `tsc`, `check:styles`, `check:strings`.

## Skipped
100k scan and search, scroll bench, playback: that code is unchanged.
