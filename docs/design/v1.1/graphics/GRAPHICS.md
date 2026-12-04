# XC-MP 1.1 · Graphics rules

Source board: Claude Design `XC-MP 1.1 - A2 Graphics`. Colours are design-system tokens (tokens.json); hex values on the board are for preview only.

## Missing cover · **B, title letter** (picked Dec 4)
- Tile: `surface-raised`, radius 3 px up to 56 px, 6 px above. No border.
- **96 px and up:** first letter of the album title, uppercase, weight 500, size = 34 % of tile, `text-muted`, centred. Skip leading articles (The, A, An; Arabic «ال» kept as part of the word). Non-Latin titles use their first character. No title → note glyph.
- **Below 96 px, track rows, play bar:** note glyph (`i-note`), `text-muted`. Glyph 16 px for tiles ≤ 48, 24 for ≤ 96, line stays 1–1.5 px.
- Never a disc (the disc is the logo's territory).

## Playlist tile
- 0 tracks: `surface-raised` tile + `i-playlists` 32 px, `text-muted`.
- 1–3 distinct albums: first album's cover, full tile.
- 4+ albums: 2 × 2 mosaic of the four most-used albums, 2 px gap; a missing cover in a quarter uses the note glyph.

## Empty-state glyphs
- UI icon object + one status badge bottom-right (circle r 4.6 at 18,18 on the 24 grid), cut out of the object with a 1.6-unit gap. 48 px in state frames, 24 px inline; line 1.5 px at both sizes; colour `text-muted`.
- Badges: + add · ? not found · × can't · / gone · lock blocked · clock later · spinning arc scanning (1.4 s per turn).
- S-01 folder-open + · S-02 folder + arc · S-03 note ? · S-04 none (skeleton) · S-05 search with dash, no badge · S-06 dashed file ? · S-07 file × · S-08 folder lock · S-09 drive / · S-10 speaker / · Quality filter empty: filter × · Artists before plays: user clock · Browse during first scan: three squares + arc · Favorites empty: heart · Playlist empty: lines +.

## Quality badges
- Hi-Res (lossless above 16-bit or above 48 kHz): filled, `text-primary` background, `surface-panel` text.
- Lossless (FLAC / ALAC / WAV / AIFF at 16-bit, 44.1 or 48 kHz): 1 px `border-strong` outline, `text-secondary` text.
- Lossy: no badge.
- Compact 16 px tall (rows, tiles), standard 20 px (headers, play bar). 600 weight, uppercase, 0.06 em tracking. Never the accent colour. Plain text, not the licensed Hi-Res Audio logo.

## Taskbar thumbnail buttons
- Previous · Play/Pause (swaps) · Next · Favorite (outline / filled). White glyphs from the 1.1 sprite; 16/20 px need hand-snapped exports, 24/32 from vector.

## File-type icons
- Page + label band. Solid band: FLAC, WAV, AIFF. Outline band: MP3, AAC, OGG, **M4A** (can hold ALAC or AAC). Grey band + list lines: M3U/M3U8, CUE. R3 mark above the band at 256 and 48; band only at 32 and 16. `.opus` not registered until it plays.
