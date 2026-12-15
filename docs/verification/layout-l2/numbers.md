# L2 gate (R2 detail template) — 2026-12-15

Release bench build, copy of the real library (5,423 tracks). Sizes: 1920×1080 queue open, 1440×900, 1100×800, Arabic 1440×900.
Items: Album "Shut Down, Volume 2" (12 tracks, with More by), Artist with 65 tracks, Playlist with 14 tracks, top genre, top decade, Favorites Overview.

| Check | Result |
|---|---|
| Header band full width, art slot 160, text bottom-aligned (delta 0) | 24 / 24 page × size |
| Every block spans the content width; nothing beside another; no `.dt-info` / `.ar-side` left | 24 / 24 |
| About cards in one row equal height | all rows (Album 2, Artist 2, Playlist 3 cards; 2 rows at 1100) |
| Page height = content height (no empty run below the last block) | 24 / 24 (0 px) |
| Favorites band above the tabs on Overview, Loved & rated, Habits | 3 / 3 |
| **1440 Loved & rated: ≥ 10 rows without scrolling** | **8 rows — fails** (56 px rows, first row 288 px below the workspace top, 772 px viewport) |

At 1100 the art stays 160: the narrow rule is "< 1100" (window 1100 is the drawer mode, not the rail).
With L3's 48 px Double rows the same page fits floor((772 − 288) / 48) = 10 rows.
Full table: `gate.json`. Screenshots: `<size>-<page>-top.png` / `-bottom.png`, `1440-loved-rated.png`.

Decision (Tarek, 2026-12-15): the 8-row result stays; L3 fixes it with 48 px rows.

Click check (Tarek, before acceptance): album cards on Album More by and Artist Discography (`album-cards-check.json`, from `layout-l1-3-fix2-gate.mjs` with XCMP_ONLY), right-click menus and playlist band editors (`click-check.json`, `layout-l2-click-check.mjs`): all pass after one fix (Edit description from the ⋯ menu closed at once: the menu took focus back after the field got it; the field now focuses after the menu fade).
