# Change requests · 1.3: list system and detail pages

Base: 1.2 (`docs/design/v1.2/`, CR-18–CR-21) on 1.1 on v1.0. **No new tokens.** Colours, radii, type and icons come from `tokens.json` and the 1.1 sprite. Where a board's colour differs from a token (the boards are drawn in Claude Design), **the token wins**. The `FEATURES.md` ids (N1…) say which CRs need backend work.

Boards: `XC-MP 1.3 - E14 List System.dc.html` (19 screens, file names `ref/E14-*.png`) and `XC-MP 1.3 - E17 D1 Detail Pages.dc.html` (19 screens + 5 built-app screenshots, `ref/E17-*.png`). **Where E14 and E17 draw the same page, E17 wins.** That covers Album, Artist, Playlist, Favorites, Genre and Decade. E14 owns the list rules and the pages E17 doesn't draw: Browse, Albums List / Split / peek, Home, Queue, All playlists, Search, States.

---

## CR-22 · One list system: patterns P1–P5 (N10, N11)
**Where:** E14 `pat`, `states`, and every list screen.
- **P1 Metadata table:** Browse › Songs (flat and grouped), Genre and Decade Songs, Favorites › Loved & rated, Folder files. One line, H1 Hairline header (sentence case 12/500, sorted column ink 600 + arrow, one 1 px line under it, sticky).
- **P2 Tracklist:** Album page, album peek, Split right, Artist › All songs under album group rows. # · Title (artist only on compilations) · ♥ · Plays · Time. No header row (H4).
- **P3 Artwork list:** Playlist, Queue, Favorites › Overview, Home › Recently played, Search tracks, Artist › Top tracks, Recently added. Art 32 r4 + title / artist lines.
- **P4 Entity list:** Albums List, Split left, Browse Artists / Genres / Decades tables, All playlists, Search entities.
- **P5 Ranked list:** Habits Top artists / genres, Home › Heavy rotation, Most played. Rank · art · two lines · plays bar · count. The first row says "N plays".
- **Shared rules:**
  - Rows sit 8 px inset with radius 6 and no separators. Groups are split by 16 px of space plus a group row.
  - Density changes row height only, in −4 / +4 steps. Heights C/B/Cf: P1 and P2 32/36/40, P3 44/48/52, P4 40/44/48, P5 48 fixed.
  - Hover fill. Number or art turns into ▶. ♥ and ⋯ sit in fixed trailing slots, so columns never shift.
  - Selected and playing states as built (accent title 500 + live bars).
  - Click zones C4 unchanged. One track menu.
  - Self-labelled cells where there is no header.
  - Fixed-height virtualisation.
- **W1 adaptive columns:**
  - P2 adds Rating and Last played at ≥ 760 px.
  - P3 adds Album at ≥ 760 and Added or Last played at ≥ 1,100.
  - P1 drops columns from the right when narrow.
- **Browse defaults (N11):** # · Title · Artist · Album · Format · Plays · Time. Corrected against the code: the old default is Artist · Album · Year · Format, so Year moves to Columns and Plays joins. Migrate only users whose saved set equals the old default.
- **Bug fixed by this CR:** Compact density built as `[data-compact]` overrides (radius, dividers, 640 cap). Remove them: density = height only.

## CR-23 · D1 detail template on every detail page (N13)
**Where:** E17 `an` (anatomy), `al`, `ar`, `pl`, `sm`, `ra`, `rb`, `fo`, `mp`.
- **Band:**
  - Art 160: a square cover; a circle with initials for artists (A5 rule); a glyph tile (RAISED fill, 32 px glyph) for app lists.
  - Type label (caps 11/600 muted), title 28/600, byline 14/500 (album only), facts 12.5 secondary with the quality badge.
  - Action row **as built**: Play (primary ink) · Shuffle · Play next · Add to queue (outlined) · ♥ (album and artist only) · pin · more.
- **Sections:** stacked in a fixed order, each with a 15/600 heading and muted meta. No section tabs. Sort and Columns sit on the right of the **first** section heading and act on that list; later sections carry their own controls.
- **Compact bar (DECIDE, see README):** when the band scrolls out, a 56 px bar pins to the top with cover 32, title and Play. The command bar rule L1.1 (not sticky) is unchanged.
- **Pages that are built with views keep the built command bar with segment tabs:** Favorites, Genre, Decade.
- No empty side space and no width cap. Lists fill the workspace (W1).

## CR-24 · Album page (N2, N3)
**Where:** E17 `al`, `alf`, `alq`, `ald`.
- **Order:** Tracks (P2, disc headings, Format column only if the album mixes formats) → Other versions → About cards (Released, Label, Size · format, Plays · last played) → More by {artist} (≤ 6 covers) → Files.
- **Other versions (N2):** compact cards: cover 48, label, "year · N tracks · length", format badge. Hidden when there are none.
- **Files (N3):**
  - Read-only table: # · Title · Format badge · Bitrate · Size · File (path, middle-ellipsis, mono) · Tags (✓ OK or a warning badge: No genre, Missing artwork, Track no. missing…).
  - The heading meta reads "10 · 412 MB · 3 need attention".
  - A warning note row shows under the table when problems exist.
  - "Fix tags" only if Tek approves (DECIDE). Otherwise the note row offers "Show in Explorer".

## CR-25 · Artist page
**Where:** E17 `ar`, `ars`.
- **Top tracks:** P3, 5 rows, "Show 10".
- **Albums:** a grid of 4 albums and 2 EPs and singles, with Newest first.
- **All songs:** P2 under album group rows (cover 40, album, "year · N tracks · length", format badge, ▶ on hover), with its own filter and Album order sort.
- **About cards:** Active years, Genres, Total time, Plays.

## CR-26 · Playlist pages (N9)
**Where:** E17 `pl`, `ple`.
- **Tracks:** P3 with Album, Added, ♥, Plays and Time; filter and order on the heading; drag reorder in Playlist order.
- **Stats:** Most played here, Top artist, Quality (12 lossless · 2 Hi-Res · 2 lossy), Created.
- **Empty playlist:** glyph tile 160, only More in the action row, and the A5 empty state "No tracks yet" with a hint and Browse songs.

## CR-27 · Smart playlist (N1) · DECIDE scope
**Where:** E17 `sm`.
- **Band:** mosaic 160 with the AUTO chip; facts read "86 tracks · 7 h 12 min".
- **Rule:** the conditions as chips plus "match all/any", with Edit rule.
- **Results:** P3 rows that update live, with Sort.
- **Editor:** a dialog (not drawn yet). It follows the existing Dialog and controls, with one row per condition (field · operator · value) and a live count. If Tek wants it drawn first, stop after the backend stage.

## CR-28 · Favorites redesign (17 Dec 2026)
**Where:** E17 `fvo`, `fvl`, `fvh`. Replaces the 1.1 Favorites header (G6) and the "From 5★ only" row under the actions.
- **Header:**
  - Favorites is **not a playlist**: no cover mosaic and no band.
  - Built page header: "Favorites" 22/600 + meta "32 loved · 29 rated · 2 h 59 min · 21 artists".
  - On the right: From dropdown (Loved · Loved + 4★ · 5★ only, the existing `PlayFrom`) · Shuffle · Play favorites.
- **Command bar (built):** segment tabs Overview · Loved & rated (count) · Habits.
- **Overview:**
  - Top rated: P3, 5 rows, no header row. Album · ★★★★★ · ♥ · "70 plays" · time.
  - Recently loved: 8 covers.
  - Loved artists: 8 circles with "N loved".
- **Loved & rated:**
  - P1 + H1: # · art · Title / artist · Album · Loved or rated ("loved yesterday", "rated Dec 10") · Rating · ♥ · Plays · Time.
  - Command bar: filter, "37 tracks", Show (chips), Sort, Columns. Unrated rows show "rate" on hover.
- **Habits:**
  - **The period switch and the date range sit in the command bar's right slot.** No loose row under the bar.
  - Four light stat cards (RAISED fill, no border).
  - When you listen: a 7×24 heatmap with square cells, 5 greyscale steps and a less/more key.
  - Top artists and Top genres: P5. Top albums: 6 covers. Greyscale only, no accent.

## CR-29 · Most played, Recently added (N4, N5)
**Where:** E17 `mp`, `ra`. New routes.
- **Most played:** glyph tile with three rising bars. Sections Tracks (top 100) · Albums (50) · Artists (50), all P5. The Period dropdown (All time · This year · 30 days) sits on the first heading.
- **Recently added:** glyph tile (+). Sections Today · This week · Earlier this month, P3 with "added …" cells, Sort Date added.

## CR-30 · Removed / Recycle Bin page (N6) · DECIDE model
**Where:** E17 `rb`.
- Glyph tile (trash). Actions Restore all (primary) and Empty (only with option B). Sections Tracks and Albums.
- Columns: art · Title / artist · Removed ("4 days ago") · Deleted in (option B only; warn colour at ≤ 3 days) · Restore button on hover · ⋯.
- Option A (recommended): the title is "Removed from library", with no Deleted-in column and no Empty.

## CR-31 · Folder page (N7) · DECIDE 1.3 or later
**Where:** E17 `fo`.
- Glyph tile, title = folder name, facts = path · watched.
- Subfolder chips (name + count). Files is P1 with a filter and File name sort.

## CR-32 · Home › Recently played (N8)
**Where:** E14 `home`. A new section with 8 P3 rows and self-labelled times. It sits beside Heavy rotation (P5).
