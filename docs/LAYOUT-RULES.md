# XC-MP · Layout system (1.1.1) · Spec + build prompts for Claude Code

Source: layout board https://claude.ai/artifact/UwvPEFxZhxbYZfCSvX2rd9 (Audit + Rules, Target screens, Tab directions). Decisions (Tek, 10 Dec 2026): detail pages use **A · header band + full width**; tabs and filters use **T4 · command bar**.

Same routine as 1.1: one stage per session, plan first, "go", gate, "gate accepted, commit", new session.

## Before you start (once) — done by Claude on 10 Dec 2026, except the branch
1. This file is in the repo as `docs/LAYOUT-RULES.md` (the spec part below is what Claude Code reads).
2. Target screens are in `docs/layout-target/` (PNG, 1380 px workspace = 1920 window with sidebar and queue open): S1 Browse Genres, S2 Browse Decades, S3 Album, S4 Artist, S5 Playlist, S6 Genre (the Decade page uses the same layout), S7 Favorites Overview, S8 Track list sheet, T4 Command bar, F filter bar states. Every gate compares the app against these. Covers and play counts are sample data; layout, sizes and spacing are the spec. Source board: Target screens + Tab directions pages.
3. Branch `layout` from the current 1.1 branch; commit `docs/LAYOUT-RULES.md` and `docs/layout-target/` as the first commit. Commit after each accepted gate.

---

## Spec (docs/LAYOUT-RULES.md)

Tokens only. No new raw values. If a size has no token, use the nearest and note it in STATUS (same rule as 1.1).

### R1 · Page header and command bar (decision T4, 10 Dec 2026)
Two rows on every list or tabbed page (Browse ×4, Albums, Artists, Playlists, Favorites, All Music, Genre and Decade pages):
1. **Header** – h1 + muted meta; page actions pushed right. Min height `--titlebar-h`. On detail pages this is the R2 header band.
2. **Command bar** – one strip, `--surface-raised` background, `--radius-lg`, 48 px tall. It scrolls away with the page on every page except **Browse** (Tek, 11 Dec 2026) and **Genre and Decade pages** (Albums and Songs tabs; Tek, cleanup phase 4, T8b), where it stays pinned under the title bar, with a 1 px rule once pinned. There, table heads, the letter rail and the year strip stay with it, and jumps stop below it. Fixed slot order:
   `[tabs] | [filter] [count] [Quality ▾] [page extras] ……… [Grouped | Table] [Sort ▾]`
   - **Tabs**: segment buttons with 14 px icon + label + count (11 px). Active = ink fill, white text. Overview-type tabs show no count. Pages without tabs start at the filter.
   - **Filter** 200 px. **Count** muted ("199 genres").
   - **Quality** is a dropdown (All, Lossless, Hi-Res, Lossy, each with its count). The coverage note ("73.9 % of tracks have a genre tag") lives at the bottom of this dropdown. Active non-All quality shows its name in the button and a clear ×.
   - **Page extras** sit after Quality (e.g. year jumps on Genre and Decade pages).
   - **View** switch and **Sort** always pinned right.
   - A slot a page or tab doesn't need collapses; the others keep their order. Nothing wraps to a second line. When the bar itself is too narrow for the labels (about 1100 px of bar width; with the queue open that is a 1440 window), tab labels hide (icons + counts stay, label in tooltip). If it still doesn't fit: filter shrinks, then the count hides, then the words "Quality" and "Sort".
   - Favorites: Overview and Habits show tabs only; Loved & rated adds filter, a "Show" dropdown (All, Loved, Rated, 4+, 5) in the extras slot, Quality and sort.
- Genre page: tabs are Albums / Songs; year jumps only on Decade pages.
- Quality counts come from the backend on every page with the dropdown (Browse, Albums, Genre, Decade, Loved & rated; since 2026-12-26). They count what the tab lists, tracks or albums, and ignore the text filter. On Loved & rated, Quality and Show each count under the other's choice.
- Retire the separate tab row, `.tm-toolbar`, `.bz-chips` and `.bz-note` rows.
- Decades gets the Grouped / Table switch with the same table columns as Genres.

### R2 · Detail template (Album, Playlist, Artist, Genre, Decade, Favorites Overview)
- **Header band**, full width: art slot `--art-lg` (160) · eyebrow · title (`t-display`, 2 lines max) · meta line · actions row (Play, Shuffle, Play next, Add to queue | ♥ pin ⋯). Bottom-aligned to the art. Art slot holds: album cover, playlist mosaic, artist monogram or the picture the person set (circle; 1.5 CR-55, stage A), genre tag tile, decade tile, Favorites mosaic.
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

### R6 · Panel tabs (decision P2, 11 Dec 2026)
Applies to the sidebar library tabs (Artists, Playlists, Sources) and the right panel tabs (Queue, Info, Lyrics).
- One shared `PanelTabs` component. Strip: `--surface-hover` background, `--radius-md`, 3 px padding, tabs 30 px tall, 12 px text. Active tab = ink fill + white text.
- **Fit rule by the strip's own width** (CSS container query, no JS): at 300 px or wider every tab shows icon + label (+ count). Below 300 px only the active tab shows icon + label (+ count); the others are icon-only with a tooltip and `aria-label`. Counts (Queue 19) always show.
- A label is never truncated with an ellipsis. It shows whole or not at all.
- The right panel's close ✕ sits outside the strip and is not counted in its width.
- Icons from the 1.1 icon set (artists = user, playlists = playlist, sources = drive, queue = list, info, lyrics = speech bubble). Don't draw new ones unless one is missing; then add it to the sprite in the same style.

### R7 · Box interaction (decision C4 · Two zones, 11 Dec 2026)
Every "box" works the same: album cards and tiles (Albums, Browse shelves, More by, Discography, Recently loved, Home), artist cards, playlist tiles, Top rated and Loved rows, track rows (single and double), queue rows, Artist song cards (if any remain). Each box has two zones:
- **Art / number zone** (the cover, or the # slot on rows without art). Hover: art dims and a centred ▶ circle shows (36 px on cards, 30 px on tiles and artist circles; on rows the ▶ replaces the number, or sits on the 32 px art). **Click = play.** Track: play it in its list. Album or playlist: play from the first track. Artist: play their tracks in album order.
- **Text zone** (title and sub-line). Hover: title underlines. **Click on an album, artist or playlist = open its page.** Click on a track = select it (the whole row tints with `--surface-selected`, number cell included; rc2). Ctrl / Shift-click adds to the selection.
- **Double-click applies to track rows only** (anywhere on the row): play. On albums, artists and playlists a click on the text opens straight away, so there is no double-click step.
- **Playing** = accent title + eq bars next to it, on top of any other state. Bars on a picture: white on a dark veil (1.5 CR-60, stage P; see Exceptions from 1.5). **Selected** = tint on the whole row (track rows, number cell included; rc2) or on the text zone (cards and tiles).
- Enter on a focused box does its primary action (track: play, others: open). Arrow keys move focus; the focus ring goes round the whole box. Space is global play/pause. Right-click menu has the same items on every box.
- No box may both highlight and play on one click, and none may need two clicks to play. The art zone always plays in one click.
- Build it once: a shared `BoxArt` and `BoxText` pair of hit zones, hover dim as a token (`--art-hover-dim`), and one interaction hook. Remove the per-page click and double-click handlers they replace.
**Exceptions** (Tek, 12 Dec 2026):
1. **Split view** (Albums): a click on a row's text shows that album in the pane instead of opening its page; the cover plays, Enter opens.
2. **Strip tiles** (Browse group shelves): small tiles where the ▶ shows only on the hovered tile; the cover plays, the text opens, Enter opens. The group header is not a box.
3. **Album-card preview** (Albums grid, Home shelves, Artist discography, Album "More by", Genre / Decade Albums): a single click anywhere on the art or the text toggles the inline preview (track list under the card's row) at once, with no delay. Only the centred ▶ circle plays, and it never toggles the preview. Double-click, or "Open album" in the preview, opens the album page. Enter toggles, Ctrl + Enter opens, Esc or the preview's ✕ closes it. Ctrl / Shift-click on the text still selects (Albums page). Accepted trade-off (Tek, 12 Dec 2026): on a double-click the preview shows for the time between the two presses (about 120 ms at a normal speed) before the album page opens; no hold delay is added.
Known trade-off: on the smallest tiles (about 100 px) the text zone is small. Keep the whole text block, including the sub-line, as the hit area and give it a 32 px minimum height.

### Exceptions from 1.4 (Tek, 1 Jan 2027)
From `docs/design/v1.4/README.md` › Rules this package changes. Each applies once its stage is built; the details are in `docs/design/v1.4/CHANGE-REQUESTS.md`.
| Existing rule | Change | Where |
|---|---|---|
| R4: "+N more" is the last column of a shelf | Not on the two Home shelves. Browse, Artist and Album shelves keep it | CR-33 (stage P) |
| PB-06: one Listening modes menu in the player bar | Replaced by two buttons. Its setting moves to Settings. **Reversed by 1.5 CR-56 and CR-58, below** | CR-36 (stage P) |
| 1.3 decision of 20 Dec: Most played is reached from Home only | It is also a tab in Favorites. The Home entry stays | CR-45 (stage L) |
| R2: detail page actions wrap when narrow | On the album page with Resume showing, actions fold into ⋯ first | CR-43 (stage L) |

### Exceptions from 1.5 (Tek, 2 Jan 2027)
From `docs/design/v1.5/README.md` › Rules this package changes. Each applies once its stage is built; the details are in `docs/design/v1.5/CHANGE-REQUESTS.md`. The two rules that aren't about layout (artist pictures, file types) are in `docs/DECISIONS.md` B-09 and B-10.
| Existing rule | Change | Where |
|---|---|---|
| CR-36 (1.4): two mode buttons, artwork switch in Settings | One Listening modes menu again, with Ambient. The switch moves back into it | CR-56 (stage P), CR-58 (stages P and M) |
| CR-36 (1.4): Queue button with a word | Icon and count, no word at any width | CR-56 (stage P) |
| v1.0: output name and quality in the player bar | In the picker and the tooltip. Words only when the output is lost ("No output") | CR-56, CR-57 (stage P) |
| 1.3: round accent badge on a playing pin | White bars on a dark veil, the same on every picture. Rows without a picture keep the accent bars | CR-60 (stage P) |

---

## Stage L1 · Rhythm + header/toolbar (S)
```
XC-MP layout, Stage L1 (R5 + R1). Read CLAUDE.md, docs/STATUS.md, docs/LAYOUT-RULES.md (R1, R5). Targets: docs/layout-target/ S1, S2.

Build: R5 layout tokens in layout.tokens.json + tokens.css. Shared PageHeader and CommandBar components (slots: tabs, filter, count, Quality dropdown with coverage note, extras, view, sort; sticky only on Browse). Move Browse (all 4 tabs, incl. Decades view switch), Albums, Artists, Playlists, Favorites tabs, All Music, Genre and Decade pages onto them. Delete the old tab row, toolbar, chip row and note row and the per-page margins they used (bz-header, bz-tabs, bz-chips, bz-note, fv-tabs, tm-toolbar, gp-bar).

Plan first, wait for my go. No new dependencies.
Gate: screenshots of the 4 Browse tabs side by side at 1440: header and command bar identical in position and height on every tab; bar scrolls away with the page and table heads stay pinned at the top of the workspace; at 1100 tab labels collapse to icons and nothing wraps. Light, dark, one Arabic. 100k Songs scroll numbers unchanged.
```

## Stage L1.1 · Two fixes (sticky bar off, Decade year highlight)
```
XC-MP layout, L1 fixes (two bugs). Read CLAUDE.md, docs/STATUS.md, docs/LAYOUT-RULES.md (R1).

Fix 4 first: the command bar must NOT be sticky (Tek's decision, 11 Dec 2026). It scrolls away with the page.
- Remove the sticky/pinned behaviour and the 1 px rule shown once pinned from CommandBar. Keep everything else (slots, shrink order, tab labels).
- On virtualised pages (Browse Songs and Artists tables, Albums grid) the bar has to live inside the scrolling content so it scrolls away, not sit above the scroller.
- Table heads stay sticky, now at the top of the workspace (top: 0). Same for letter rails. Remove every offset that allowed for the bar's height (scroll-to-row, jumps, sticky tops). Keep --cmdbar-h only for the bar's own height.
- Make docs/LAYOUT-RULES.md match: R1's sticky wording and the Stage L1 build line and gate are already updated; check nothing else says sticky.

Then fix 3: on a Decade page (Albums tab, sort Year), pressing a year in the year strip scrolls the list but highlights the year BEFORE the one pressed. Example: pressed '13, the view shows the start of 2013, but '12 is highlighted. Reproduce it first, then find the root cause in the active-year detection and the jump. Likely the first row at the top of the view belongs to the previous year (the jump leaves a partial row, or an offset still allows for the old sticky bar). Fix so that:
- pressing a year puts that year's first row at the top and highlights that year immediately;
- the highlight holds until the user scrolls by hand, then follows the year of the row at the top of the viewport (no flicker back to the previous year after a jump);
- check the letter rail on Albums and Artists, and the year jump on Songs, for the same off-by-one.
If the year-to-row mapping is a pure function, add a unit test for it.

Gate: on a Decade page press every year of the decade: each highlights itself and its first row sits at the top; scroll by hand up and down: the highlight follows. The bar scrolls away on Browse (4 tabs), Albums, Playlists, Favorites, Genre and Decade pages; table heads stay pinned at the top. 100k Songs scroll numbers unchanged. Report in 2–3 lines. Don't commit until I say "gate accepted".
```

## Stage L1.4 · Sticky command bar on Browse only (S)
```
XC-MP layout, L1.4. Read CLAUDE.md, docs/STATUS.md, docs/LAYOUT-RULES.md (R1).

Tek's decision (11 Dec 2026): the command bar scrolls away everywhere (done in L1.1) EXCEPT on Browse, where it stays pinned under the title bar again, all four tabs (Songs, Artists, Genres, Decades).
- Give CommandBar a `sticky` prop, off by default, on only in BrowsePage. When pinned: top 0 of the workspace, above the table head, with the 1 px rule shown once pinned.
- On Browse only, table heads, letter rails and group headers stick BELOW the bar (top = --cmdbar-h), and scroll-to-row and jump offsets allow for the bar's height. On every other page the offsets stay at 0 as L1.1 left them.
- Re-check the off-by-one class of bug (the Decade year highlight): on Browse, every letter-rail jump and "jump to group" lands with the target row fully visible under the bar and the right letter highlighted.

Gate: Browse, all 4 tabs: scroll 2,000 px, the bar stays pinned and the table head sits right under it; every letter jump lands correctly. All other pages: the bar still scrolls away. 100k Songs scroll numbers unchanged. Report in 2–3 lines. Don't commit until I say "gate accepted".
```

## Stage L1.2 · Panel tabs (S)
```
XC-MP layout, Stage L1.2 (R6, panel tabs P2). Read CLAUDE.md, docs/STATUS.md, docs/LAYOUT-RULES.md (R6). Target: the P2 board (Panel tab strips page of the layout board); there is no PNG, so build from R6.

Build: one shared PanelTabs component used by the sidebar (Artists / Playlists / Sources) and the right panel (Queue / Info / Lyrics). Fit rule by the strip's own width with a CSS container query: 300 px or wider = every tab icon + label + count; narrower = only the active tab shows its label, the others are icon-only with tooltip and aria-label. Counts always show. No ellipsis on any tab label, ever. The ✕ stays outside the strip. Use existing icons; add one to the sprite only if missing. Replace the current strips in Sidebar.tsx and RightPanel.tsx and delete their old tab CSS. Log the 300 px constant in STATUS (container queries can't read a token).

Plan first, wait for my go. No new dependencies.
Gate: screenshots of both panels at their narrowest, default and widest widths, light, dark, Arabic (RTL order and icons mirror correctly); keyboard: arrows move between tabs, Enter or Space selects, tooltip text is the full name; nothing is truncated at any width; Queue's count shows in every state.
```

## Stage L1.3 · Box interaction (M)
```
XC-MP layout, Stage L1.3 (R7, box interaction C4 · Two zones). Read CLAUDE.md, docs/STATUS.md, docs/LAYOUT-RULES.md (R7). Target: board C4 on the layout board (Box states, Two zones).

First, before any change, list every box that is clickable today (album cards and tiles, artist cards, playlist tiles, Top rated and Loved rows, track rows in all tables and lists, queue rows, Home cards, search results) with what a single click, a double click and a hover do on each. Show it as a table in the plan.

Build: shared BoxArt and BoxText hit zones plus one interaction hook, as R7 says. Art/number zone: hover dims the art (new token --art-hover-dim) with a centred ▶; click plays. Text zone: hover underlines the title; click opens albums, artists and playlists, selects tracks; Ctrl/Shift-click multi-selects. Double-click plays track rows only. Enter = primary action; focus ring around the whole box; right-click menu unchanged. Selected = --surface-selected tint on the text zone only (track rows: the whole row, rc2); playing = accent title + eq bars. Remove the per-page click and double-click handlers these replace, and any single-click-plays code that conflicts.

Plan first (the table above plus the files you'll touch), wait for my go. No new dependencies.
Gate: a click test table, box type by zone by action (single click, double click, Ctrl-click, Enter), run in the app on every box type; no box where one click both highlights and plays, none that needs two clicks to play. Screenshots of each box type in rest, hover, selected and playing matching board C4, light, dark, Arabic. 100k Songs scroll numbers unchanged. Report in 2–3 lines. Don't commit until I say "gate accepted".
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
