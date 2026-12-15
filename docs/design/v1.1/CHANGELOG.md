# Changelog · XC-MP desktop handoff 1.1

## 1.1 · 2026-12-04 · design freeze

Delta on top of `design_handoff_xcmp_desktop_v1/` (v1.0, 2026-12-01). Desktop only.

### Included
- Gate 2 (G2, 6 screens): Home and Rating. Sidebar on these frames is superseded by G3.
- Gate 3 (G3, 18 screens): new sidebar, Browse hub, Albums page with Grid/List/Split and Ctrl + scroll, Playlists page.
- Gate 4 (G4, 10 screens): Album, Artist, Playlist, Genre and Decade pages. Screen 10 is a rejected test.
- Gate 5 (G5, 8 screens): letter rail end groups, Cover size and Go to genre menus, three states, Settings › General, Windows integration.
- CR-02 to CR-16 in `CHANGE-REQUESTS.md`.
- After the freeze (2026-12-04): Gate 6 (G6, 7 screens) Favorites page, CR-17. Identity: R3 Module disc on a white tile; files in `brand/`, `icons/`, `graphics/`.

### Token changes
- None.

### Decisions
- Habits (Favorites) covers all listening, totals only; History stays in 1.2.
- Missing cover: title letter from 96 px up, note glyph below.
- Albums leaves Browse and is its own page; Playlists stay out of Browse.
- Song cards only for Artist › Top tracks; Browse › Songs stays a table.
- No rating in the play bar.
- Non-Latin names go under `#` after Z; no Arabic letter group.
- Opus is not registered for Open with until it plays.

### Open
- Arabic copy for the new strings.
