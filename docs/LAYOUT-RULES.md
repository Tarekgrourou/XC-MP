# XC-MP · Layout system (1.1.1) · Spec + build prompts for Claude Code

Source: layout board https://claude.ai/artifact/UwvPEFxZhxbYZfCSvX2rd9 (Audit + Rules, Target screens, Tab directions). Decisions (Tek, 10 Dec 2026): detail pages use **A · header band + full width**; tabs and filters use **T4 · command bar**.

Same routine as 1.1: one stage per session, plan first, "go", gate, "gate accepted, commit", new session.

## Before you start (once)
1. Copy this file to `docs/LAYOUT-RULES.md` in the repo (the spec part below is what Claude Code reads).
2. Branch `layout` from the current 1.1 branch. Commit after each accepted gate.
3. Target screens are drawn on the board's **Target screens** page (S1–S8, workspace at 1920 with queue open = 1380 px): S1 Browse Genres, S2 Browse Decades, S3 Album, S4 Artist, S5 Playlist, S6 Genre (the Decade page uses the same layout), S7 Favorites Overview, S8 Track list sheet. Export them as PNG into `docs/layout-target/` (Share › Export on the board). Every gate compares the app against these. Covers and play counts are sample data; layout, sizes and spacing are the spec.
4. Optional: screenshot the app as it is now into `docs/layout-before/` so the L5 sweep can show before and after.

---

## Spec (docs/LAYOUT-RULES.md)

Tokens only. No new raw values. If a size has no token, use the nearest and note it in STATUS (same rule as 1.1).

### R1 · Page header and command bar (decision T4, 10 Dec 2026)
Two rows on every list or tabbed page (Browse ×4, Albums, Artists, Playlists, Favorites, All Music, Genre and Decade pages):
1. **Header** – h1 + muted meta; page actions pushed right. Min height `--titlebar-h`. On detail pages this is the R2 header band.
2. **Command bar** – one strip, `--surface-raised` background, `--radius-lg`, 48 px tall, sticky under the title bar on scroll. Fixed slot order:
   `[tabs] | [filter] [count] [Quality ▾] [page extras] ……… [Grouped | Table] [Sort ▾]`
   - **Tabs**: segment buttons with 14 px icon + label + count (11 px). Active = ink fill, white text. Overview-type tabs show no count. Pages without tabs start at the filter.
   - **Filter** 200 px. **Count** muted ("199 genres").
   - **Quality** is a dropdown (All, Lossless, Hi-Res, Lossy, each with its count). The coverage note ("73.9 % of tracks have a genre tag") lives at the bottom of this dropdown. Active non-All quality shows its name in the button and a clear ×.
   - **Page extras** sit after Quality (e.g. year jumps on Genre and Decade pages).
   - **View** switch and **Sort** always pinned right.
   - A slot a page or tab doesn't need collapses; the others keep their order. Nothing wraps to a second line. Under 1100 px workspace, tab labels hide (icons + counts stay, label in tooltip) before anything else shrinks.
   - Favorites: Overview and Habits show tabs only; Loved & rated adds filter, Quality and sort.
- Retire the separate tab row, `.tm-toolbar`, `.bz-chips` and `.bz-note` rows.
- Decades gets the Grouped / Table switch with the same table columns as Genres.

### R2 · Detail template (Album, Playlist, Artist, Genre, Decade, Favorites Overview)
- **Header band**, full width: art slot `--art-lg` (160) · eyebrow · title (`t-display`, 2 lines max) · meta line · actions row (Play, Shuffle, Play next, Add to queue | ♥ pin ⋯). Bottom-aligned to the art. Art slot holds: album cover, playlist mosaic, artist monogram (circle), genre tag tile, decade tile, Favorites mosaic.
- **Body**, full width, in this order: tracks (R3) → shelves (More by, Discography; R4) → **About row**.
- **About row**: section title "About"; fact cards in `repeat(auto-fit, minmax(var(--panel-w-min), 1fr))`. Cards: Details, Your listening, In your library, In your playlists, Top artists, Quality mix (whichever the page has). Cards in one row stretch to equal height.
- Delete the left info column (`.dt` grid) and the artist right column (`.ar-body` / `.ar-side`). No fixed column beside content of unknown length anywhere.
- Album footer (released, label, tag comment) stays directly under the tracklist.
- Favorites Overview: the hero becomes this header band (mosaic in the art slot, "23 loved tracks · 28 rated" as title, "From All loved" picker in the actions row). Top rated goes full width under it as a Double list (R3). Then Recently loved, Loved artists.
- Narrow (< 1100 workspace): art slot drops to `--art-md`, actions wrap; nothing else changes.

### R3 · One TrackList
One component on the library table engine (`.tm`, virtualised). Retire `.tl` (AlbumTracklist), `CompactTracks`, `.fv-top-row`, the 56 px `.fv-table` row and the artist song cards.
- **Single** – `--row-track` (36 default; follows density). No art. Use where the artist is the same on every row: Album, Artist all tracks, All Music / Browse Songs (keeps user columns and density).
- **Double** – 48 px (`--art-xs` + `--space-400`). 32 px art, title over artist. Use where artists mix: Playlist, Favorites Top rated + Loved & rated, Artist Top tracks (top 5), History, search results.
- **Column order is fixed:** `# · art · title(+artist) · album · context (Added | Rating | Year) · ♥ · plays · time · ⋯`. A page may drop columns, never reorder. Title `minmax(--col-title-min, 3fr)`, album `minmax(--col-album-min, 2fr)`, the rest fixed `--col-*` widths.
- Header: caption caps, `--text-muted`, sticky, 1 px `--border-strong` under. Rows: 1 px `--border-subtle` divider on every list, hover `--surface-hover`, playing row = accent title + eq bars in the # slot. ⋯ shows on hover/focus.
- Behaviour stays per page: drag only in playlist Custom order, ratings editable in Favorites, keyboard and multi-select the same everywhere.

### R4 · Fill width
- **Shelves stretch**: columns = as many `--album-card-min` (152) cards as fit with the gap; cards `1fr`. The last card's end edge lines up with the section action (Shuffle, Open artist, See all). "+N more" is the last column. One shared Shelf component for Browse groups, More by, Discography, Recently loved, Home rows.
- **Short shelves don't stretch**: fewer items than columns keeps the computed card width and leaves the gap.
- **Side by side** blocks stretch to the taller one or stack. Never a fixed column beside a list.
- Lists, tables and shelves use the full workspace. Only running text (descriptions, comments) caps at 72ch.

### R5 · Vertical rhythm
| Gap | Token |
|---|---|
| Page padding | `--space-400` |
| Header → command bar | `--space-300` |
| Command bar → content | `--space-600` |
| Section → section | `--space-800` |
| Section title → content | `--space-300` |
Put these in `layout.tokens.json` as named layout tokens (`--gap-header-tabs` etc.) and use only those in page CSS.

---

## Stage L1 · Rhythm + header/toolbar (S)
```
XC-MP layout, Stage L1 (R5 + R1). Read CLAUDE.md, docs/STATUS.md, docs/LAYOUT-RULES.md (R1, R5). Targets: docs/layout-target/ S1, S2.

Build: R5 layout tokens in layout.tokens.json + tokens.css. Shared PageHeader and CommandBar components (slots: tabs, filter, count, Quality dropdown with coverage note, extras, view, sort; sticky). Move Browse (all 4 tabs, incl. Decades view switch), Albums, Artists, Playlists, Favorites tabs, All Music, Genre and Decade pages onto them. Delete the old tab row, toolbar, chip row and note row and the per-page margins they used (bz-header, bz-tabs, bz-chips, bz-note, fv-tabs, tm-toolbar, gp-bar).

Plan first, wait for my go. No new dependencies.
Gate: screenshots of the 4 Browse tabs side by side at 1440: header and command bar identical in position and height on every tab; bar stays sticky while scrolling; at 1100 tab labels collapse to icons and nothing wraps. Light, dark, one Arabic. 100k Songs scroll numbers unchanged.
```

## Stage L2 · Detail template (M)
```
XC-MP layout, Stage L2 (R2, decision A: header band + full width). Read CLAUDE.md, docs/STATUS.md, docs/LAYOUT-RULES.md (R2, R4 side-by-side rule). Targets: docs/layout-target/ S3–S7.

Build: DetailHeader (art slot 160, eyebrow, title, meta, actions) and AboutRow (auto-fit fact cards, equal height). Move Album, Playlist, Artist, Genre, Decade pages and Favorites Overview onto them. Remove the .dt left column and .ar-body/.ar-side right column. Existing side cards move into AboutRow unchanged in content. Keep current track lists for now (L3 replaces them).

Plan first, wait for my go.
Gate: screenshots at 1920 queue open, 1440, 1100 and Arabic for Album (12 tracks), Artist (65 tracks), Playlist (14 tracks), Genre, Favorites Overview. No column ends while the page continues; no block beside another leaves a hole. Page height = content height.
```

## Stage L3 · One TrackList (M, highest risk)
```
XC-MP layout, Stage L3 (R3). Read CLAUDE.md, docs/STATUS.md, docs/LAYOUT-RULES.md (R3). Target: docs/layout-target/ S8.

Build: TrackList on the .tm table engine with size Single / Double and the fixed column order. Replace AlbumTracklist (.tl), CompactTracks, Favorites Top rated rows, the Loved & rated 56 px table and the Artist top-track cards (→ Double list, top 5). Keep each page's behaviour: playlist drag in Custom order only, rating edit in Favorites, focus, multi-select, playing state, context menu.

Plan first and list every place that renders a track row today before changing any; wait for my go.
Gate: one screenshot sheet of every track list in the app at 1440 showing identical header style, dividers and row heights (36 / 48). Keyboard: arrow, Enter, Shift-select, Menu key work on each. Playlist of 5k tracks and All Music 100k scroll numbers unchanged vs L2.
```

## Stage L4 · Shelves (S)
```
XC-MP layout, Stage L4 (R4). Read CLAUDE.md, docs/STATUS.md, docs/LAYOUT-RULES.md (R4).

Build: one Shelf component (stretching columns, flush end edge aligned with the section action, "+N more" as last column, short shelves keep card width). Use it for Browse groups, More by, Discography, Recently loved and Home rows.

Plan first, wait for my go.
Gate: Browse Decades/Genres at 1920 queue open, 1440, 1100: last card's end edge = Shuffle button's end edge (±1 px). More by with 4 albums keeps normal card size.
```

## Stage L5 · Sweep (S)
```
XC-MP layout, Stage L5 (sweep). Read CLAUDE.md, docs/STATUS.md, docs/LAYOUT-RULES.md.

Check every page against R1–R5 at 1920 queue open, 1440, 1100, queue closed, and Arabic. List deviations first, then fix them. Grep page CSS for raw px and old margins replaced by layout tokens; remove dead CSS from the retired components.

Plan (the deviation list) first, wait for my go.
Gate: after-screenshots in docs/layout-after/ matching docs/layout-target/ page for page; STATUS.md updated; zero raw px in page CSS.
```
