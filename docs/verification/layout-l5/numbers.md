# L5 · Sweep: gate numbers

Release build, 5,423-track library copy. `XCMP_WORK=<copy> XCMP_OUT=docs/verification/layout-l5/audit node scripts/layout-l5-audit.mjs`: 17 pages × 1920 queue open · 1440 · 1100 (queue closed) · Arabic 1440 = 68 shots + `audit/audit.json`. `docs/layout-after/`: the 1920 shot per target and a target | app pair (`python scripts/layout-after-sheets.py docs/verification/layout-l5/audit`).

## R5 rhythm, measured (px; same at all four sizes, no horizontal overflow anywhere)

| Gap | Token | Before | After |
|---|---|---|---|
| Header → command bar (Albums, Playlists) | `--gap-header-bar` 12 | 16 | 12 |
| Header → bar (Browse, pinned bar) | 12 | 24 | 12 |
| Bar → content (Browse groups) | `--gap-bar-content` 24 | 40 | 24 |
| Bar → content (other pages) | 24 | 24 | 24 |
| Section → section (Album, Artist, Playlist) | `--gap-section` 32 | ≈52 | 32 |
| Section title → content (detail pages) | `--gap-section-title` 12 | 10 | 12 |
| Section → section (Home) | 32 | 24 | 32 |
| Section title → content (Home, Favorites Overview) | 12 | 16 | 12 |
| Header → first section (Home, no bar) | 24 | 24 | 24 |

## Other fixes

- Browse groups overlapped after a width change (302 px groups laid out 277 apart at 1440): `useRemeasure` (quiet-virtual.ts) re-renders in the same frame it re-measures; Browse groups, Albums grid, Playlists.
- Genre / Decade bar count read "55 of 475 albums" (library total): now the scope count, "55 albums" (S6).
- Habits › Forgotten favorites art had lost its 32 px size with the L3 removal of `.fv-top-art`: `.hb-f-art`.
- Zero raw px in page CSS: the artwork and missing cover B rules (container-query thresholds 48 / 96 from GRAPHICS.md) moved from `albums.css` to `src/ui/album-art.css`. Left in shared UI CSS: those two and the R6 300 px panel-tab query.
- Retired component CSS (`.tm-toolbar`, `.bz-chips`, `.bz-note`, `.dt` grid, `.ar-body/.ar-side`, `.fv-table`, `.bz-more`, `.fv-top-*`) already gone; none left.

## Re-checks

L4 shelf gate on this build (`shelf/gate.json`): every edge 0 px, More by with 4 keeps the card width, clicks pass on all three shelf types.

100k Songs scroll (k100, release, 3 runs each), frame p95 ms / long animation frames:

| Page | Rate | Pattern | l4 | l5 |
|---|---|---|---|---|
| songs-flat | 1× | 5 flings (15,000 px/s, decaying) | 16.8/0 · 16.8/2 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-flat | 1× | steady 1,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/2 |
| songs-flat | 1× | steady 3,000 px/s | 16.8/0 · 16.8/0 · 16.8/1 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-flat | 1× | steady 8,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-flat | 4× | 5 flings (15,000 px/s, decaying) | 33.3/0 · 33.3/0 · 33.3/0 | 33.3/1 · 33.3/1 · 33.3/1 |
| songs-flat | 4× | steady 1,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-flat | 4× | steady 3,000 px/s | 33.3/1 · 16.9/1 · 16.9/1 | 33.3/1 · 33.3/1 · 33.4/1 |
| songs-flat | 4× | steady 8,000 px/s | 33.4/0 · 33.4/1 · 33.5/0 | 49.9/0 · 33.4/0 · 33.4/0 |
| songs-grouped | 1× | 5 flings (15,000 px/s, decaying) | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/1 · 16.8/0 |
| songs-grouped | 1× | steady 1,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-grouped | 1× | steady 3,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-grouped | 1× | steady 8,000 px/s | 16.8/0 · 16.8/0 · 16.8/0 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-grouped | 4× | 5 flings (15,000 px/s, decaying) | 33.4/2 · 33.4/3 · 33.4/3 | 33.4/2 · 33.4/2 · 33.4/3 |
| songs-grouped | 4× | steady 1,000 px/s | 16.8/0 · 16.8/0 · 16.9/5 | 16.8/0 · 16.8/0 · 16.8/0 |
| songs-grouped | 4× | steady 3,000 px/s | 33.3/1 · 33.4/2 · 33.4/2 | 33.3/1 · 33.3/1 · 33.4/1 |
| songs-grouped | 4× | steady 8,000 px/s | 50/2 · 50/3 · 50/0 | 50/1 · 50/2 · 50.1/4 |

Unchanged within run-to-run noise.

## Known differences from the targets (kept)

- S7 Favorites: no "| ♥ pin ⋯" after the actions and the button reads "Play favorites" (nothing to love or pin; Tarek, L5 plan).
- S6 Genre: no About row (L2 deviation), no ♥ (genres can't be loved), no view switch (L1), default sort Album artist.
- F-FilterBar: superseded by R1 / T4 (Quality dropdown, bar pinned on Browse only); no after shot.
