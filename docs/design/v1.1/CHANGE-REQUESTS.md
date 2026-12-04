# Change requests · 1.1 against the v1.0 build

Each CR changes something the v1.0 freeze fixed. CR-01 (app icon) was the 1.0.0 blocker and is closed by direction "Disc, resolved". Numbers continue from there. "Where" points to the viewer and screen number.

| CR | Area | Size |
|---|---|---|
| 02 | Sidebar nav | S |
| 03 | Browse hub | L |
| 04 | Artist name fallback | S |
| 05 | Albums page | M |
| 06 | Playlists page | S |
| 07 | Home | M |
| 08 | Rating | M |
| 09 | Album, Artist, Playlist pages | L |
| 10 | Genre and Decade pages | M |
| 11 | Letter rail `#` and `?` groups | S |
| 12 | Context menus | S |
| 13 | States | S |
| 14 | Settings › General | S |
| 15 | Windows integration | M |
| 16 | New strings | S |
| 17 | Favorites page | M |

Size is a design guess at build effort (S under a day, M a few days, L a week or more). The build plan decides.

---

## CR-02 · Sidebar nav
**Where:** G3, any screen.
**Was:** Library / Artists / Sources tabs with All Music, Albums, Artists, Favorites.
**Now:** Home · Browse · Albums · Favorites | Manage: Duplicates | Pinned | tree tabs Artists · Playlists · Sources. The sidebar Artists tree stays as the quick text jump. The Playlists tab gets "All playlists" as its first row.

## CR-03 · Browse hub
**Where:** G3 03–09, 15–17.
One page, four tabs, Ctrl 1–4: **Songs · Artists · Genres · Decades**. Quality chips (All · Lossless · Hi-Res · Lossy) apply to every tab and stay on when switching tabs, with a check mark on the active chip.
- **Quality rules:** Lossless = FLAC, ALAC, WAV, AIFF at ≤ 16 bit and ≤ 48 kHz. Hi-Res = lossless above 16 bit or above 48 kHz. Lossy = MP3, AAC, OGG Vorbis, Opus. Unknown format gets no chip and no badge; such tracks show only under All.
- **Songs:** the v1.0 All Music table, virtualized. Grouped by album (default): one 64 px header row (48 px cover, title, artist · year · tracks · length, format badge, Play album) above its tracks, in the same virtual list so the 100k target holds. Flat = v1.0 table. Sorting by a non-album column (Title, Time, Date added) switches to Flat.
- **Artists:** Grouped (default): 48 px header (monogram, name → artist page, albums · tracks · length, Play all) over a strip of 104 px covers, newest first; more than 6 albums → 5 covers + "+N more albums" tile. Table: Artist · Albums · Tracks · Length · Plays · Last played, all sortable, default Plays. Letter index in Grouped, and in Table when sorted by name.
- **Genres:** Grouped (default) by track count, biggest first: tag mark, name → genre page, tracks · share · albums · artists, Shuffle, strip of your most-played albums in it. "No genre tag" pinned last with a dashed mark; its strip is a to-fix list. Table: Genre · Tracks · Share · Albums · Artists · Plays · Last played. Names exactly as tagged, no merging. An album shows under every genre any of its tracks carries.
- **Decades:** Grouped only, newest first, strip of most-played albums; "+N more" opens the decade page. Unknown year (none, or later than next year) goes last.
- Browse remembers its last tab and each tab's view, scroll, filter and sort.

## CR-04 · Artist name fallback
**Was:** album artists only.
**Now:** album artist → track artist → "Unknown artist". Only Unknown is labelled. Unknown sorts last, under `?`, with a dashed `?` tile.

## CR-05 · Albums page
**Where:** G3 10–13, 18; G5 02, 04.
**Was:** Grid only (List and Split hidden in the build).
**Now:** its own sidebar page with the v1.0 design restored: Grid (default) · List · Split, Ctrl 1–3; Sort · Quality · Source dropdowns ("Format" renamed Quality, same rules as CR-03); A–Z rail in Grid and List.
- **Grid:** covers fluid; column count **7 → 3** with Ctrl + scroll or touchpad pinch, snapped steps, short "N across" readout, remembered, one-time tip. Disable webview zoom on this view. Needs 256 and 512 px thumbnails. Hover shows Play and More; Playing and In queue marks; no section headers.
- **List:** Format as plain text, empty when unknown (D-04); tracks as a number; Plays, Added, Genre, Source in the column chooser.
- **Split:** ↑ ↓ update the detail, Enter plays, "Open album page ›"; the list drops to cover + title below 280 px. Remove the "playback is simulated" line.
- The inline expanded preview (v1.0 screen 04) is dropped.

## CR-06 · Playlists page
**Where:** G3 14.
Opens from Playlists tab › All playlists. Tiles: 2×2 of the first 4 different album covers, else the first cover, empty = playlist icon. Name (pin mark if pinned), tracks · length, last played. Sort: Last played (default), Name, Date created. "New playlist" button. Folders stay out.

## CR-07 · Home
**Where:** G2 01–05, G3 01–02.
Four sections, each answering one question: **Resume** (+ **Also unfinished**), **New in library**, **Rediscover**, **Heavy rotation**.
- A counted play = 50 % or 4 min heard.
- Also unfinished: albums with ≥ 1 counted play but not every track, last 30 days, max 3, labelled "approx.". None → hidden, hero goes full width.
- New in library: last 30 days; under 5 albums → newest 20. If all albums share one scan date (first scan), use file date and say so.
- Rediscover: under 6 months of history → never played; after → not played in 6 months. Order shuffled daily (seed = date + library id); Refresh re-seeds for the day.
- Heavy rotation: tracks by plays in the last 30 days; shown at ≥ 20 plays, else hidden with no placeholder.
- First run (0 plays): library card with Shuffle library (primary) and Play newest album.

## CR-08 · Rating
**Where:** G2 02, 06.
1–5 stars per track, in addition to Favorite. Rate from the Info panel, the context menu, or keys 1–5 on a focused row. **Not in the play bar.** Rating column off by default, in the column chooser; a "Show Rating column" toast once, after the first rating ever.

## CR-09 · Album, Artist and Playlist pages
**Where:** G4 01–07.
- **Album and Playlist:** info column on the left (300 px; 232 px with the queue open or at 1100): art, title, link, meta, badge, Play · Shuffle / Play next · Add to queue as two equal rows, icons, then cards. The list takes the rest.
- **Rows:** 40 px (56 px two-line with a 40 px cover), 1 px dividers, no rounded row fills, tabular numbers for #, plays and time; right cluster Heart · Plays · Time · More in fixed columns; heart shows when favorite or on hover, More on hover; sticky column header.
- **Album:** meta artist · year · label · genre · tracks · length + badge. Columns # · Title · Plays · Time. Footer from tags (release, label, comment). Cards: Details (format, bit depth, rate, size, folder + Open folder, added, ReplayGain), Your listening, In your playlists. Below the list: More by artist.
- **Artist:** header on top, 96 px monogram, meta albums · EPs · tracks · length · years · top 3 genres · plays. **Top tracks: 6 song cards** by your plays (3 across wide, 2 narrow). Discography split Albums / EPs & Singles / Appears on by release-type tag (no tag → all under Albums). All tracks in place.
- **Playlist:** description, created · updated, Sort (Custom order default). Columns drag (Custom order only) · # · cover + Title · Artist · Album · Added · Plays · Time. Two-line rows when the list is under ~700 px. Cards: Top artists, Quality mix, Your listening.
- Every page ends with a local section instead of white space.

## CR-10 · Genre and Decade pages
**Where:** G4 08–09.
Same header as Artist, Albums | Songs switch, Albums as Grid. Genre sorts by artist with the letter rail. Decade sorts by year with a year jump row ('10 … '19).

## CR-11 · Letter rail end groups
**Where:** G5 01.
Names starting with A–Z sort under their letter, accents folded (Ólafur → O). Everything else (digits, symbols, non-Latin scripts) goes under **`#` after Z**, in Unicode order. Unknown artist stays last under **`?`**. Same rule in the sidebar tree and the Albums rails. No separate Arabic letter group.

## CR-12 · Context menus
**Where:** G5 02–03.
- Order: Play next · Add to queue · Add to playlist | Go to album · Go to artist · **Go to genre** | Show in folder · Edit tags | Properties.
- Go to genre: submenu listing the track's genre tags, "From the track's genre tag". One tag → plain item. No tag → hidden.
- Albums grid menu: **Cover size ›** 7–3 across, Bigger (Ctrl + scroll ↑), Smaller (Ctrl + scroll ↓) | Sort by › | View › | Select all | Refresh artwork.

## CR-13 · States
**Where:** G5 04–06. Follows the v1.0 state rule (one heading, one sentence, at most one action; never hide the toolbar that can fix it).
- **Filter with no results:** "No Hi-Res albums" + the rule in one line + "Show all albums". Toolbar shows "Filtered · 0 of 412 albums · Hi-Res".
- **Artists Table before any plays:** sorts by Artist; Plays shows "–", Last played "Never"; a note says it switches to Plays after 20 counted plays.
- **Browse during the first scan:** status banner under the tabs ("Scanning your library · n of about N files", progress bar). Tab counts and chip counts are partial and grow; everything listed can play.

## CR-14 · Settings › General
**Where:** G5 07. Only this page changes.
- Window: **Close button** (Minimize to tray / Quit), **Show tray icon**, **Taskbar thumbnail controls**.
- Startup: **Launch at sign-in**, **Start minimized** (opens to the tray).
- Sleep timer: **Default length** (30 min), **At the end**: fade out over the last 10 seconds, then pause.

## CR-15 · Windows integration
**Where:** G5 08.
- **Taskbar thumbnail toolbar:** Previous · Play/Pause · Next, 16 px white icons from the sprite; Play/Pause swaps icon and tooltip; off when the setting is off.
- **Tray:** left-click shows or hides the window. Right-click menu: now-playing line (hidden when nothing is loaded) | Pause (Space) · Next · Previous | Sleep timer › | Show XC-MP | Quit XC-MP. Quit is the only exit when Close = Minimize to tray. Tooltip "XC-MP · Playing/Paused · title – artist", cut at 127 characters.
- **Open with:** register for FLAC, ALAC/M4A, WAV, AIFF, MP3, AAC, OGG, M3U/M3U8, CUE. **Opus only once it plays.** Opening a file plays it and queues the rest of its folder. Never take over existing defaults unless the user picks XC-MP in Windows.

## CR-16 · New strings (Arabic draft, native review)
Browse · Songs · Grouped · Flat · Table · Play all · Play album · "+N more albums" · All playlists · New playlist · Decades · Quality · Lossless · Hi-Res · Lossy · Untagged / No genre tag · Unknown year · Unknown artist · "Filtered · n of N" · "N across" · Cover size · Bigger · Smaller · Go to genre · Resume · Also unfinished · approx. · New in library · Rediscover · Heavy rotation · Shuffle library · Show Rating column · Top tracks · EPs & Singles · Appears on · More by · Your listening · In your playlists · Details · Open folder · Scanning your library · No Hi-Res albums · Show all albums · Close button · Minimize to tray · Quit · Show tray icon · Taskbar thumbnail controls · Launch at sign-in · Start minimized · Sleep timer · Default length · Show XC-MP · Quit XC-MP.

## CR-17 · Favorites page
**Where:** G6 01–07 (`XC-MP 1.1 - G6 Screens.dc.html`). Approved 2026-12-04. Replaces the v1.0 Favorites page. Sidebar label stays **Favorites**.
- **Tabs:** Overview · Loved & rated · Habits (Ctrl 1–3 while the page has focus). Header: "Favorites" + "n loved · n rated". Loved & rated tab shows its count.
- **Overview:** Play favorites block (2 × 2 cover mosaic, totals, **Play favorites**, Shuffle, **From** menu: All loved · Loved + 4★ and up · 5★ only; the choice is remembered; default All loved, shuffled). Then **Top rated** (5★ tracks, 48 px rows with cover, stars, plays, time; "All 5★ · n" opens Loved & rated filtered to 5★), **Recently loved** (cover tiles, "Loved <date>"), **Loved artists** (monograms, "n loved", sorted by loved tracks). At 1100 the hero sits above Top rated instead of beside it.
- **Loved & rated:** one table = loved ∪ rated tracks. Filter chips with counts: All · Loved · 5★ · 4★ and up · Rated · Not rated (loved, no rating). Filter field (Ctrl F). Sort default **Loved or rated, newest first**. "Play n" and Add to queue act on the current filter. A chip other than All shows "Filtered · n of N · <chip>". Rows 56 px, G4 list style (cover + title / artist, dividers, tabular numbers). Columns 1440: # · Title · Album · Rating · Heart · Loved/rated date · Plays · Time · More; 1100: # · Title (artist · album) · Rating · Heart · Plays · Time · More.
- **Rating column is always on in this tab** (the global default stays off). Hover a row: stars preview to the pointer; keys 1–5 rate, 0 clears.
- **Membership rules:** un-loving a rated track keeps it; clearing the rating of a track that is not loved removes it from the list, with an Undo toast (10 s, same as playlist delete).
- **Habits:** all listening, not only favorites. Period: 7 days · 30 days (default) · 12 months · All time, with the date range on the right. Totals: Listening time (with change vs the previous period), Plays, Different tracks (n new), From favorites (% of plays from loved tracks; hidden at 1100). **When you listen:** 7 × 24 grid, ink opacity by plays, one summary sentence. **Top artists**, **Top genres** (bars), **Top albums** (covers), **Loved, not played in 90 days** with Play all / Add to queue.
- **Counting:** a play counts after 50 % or 4 min (same rule as Home). Habits shows totals only; no per-play list (that is History, 1.2). All local, nothing leaves the PC.
- **Empty (nothing loved or rated):** heart glyph, "Nothing loved or rated yet", one sentence, "Go to Browse". Habits still works from plays alone.
- **Ratings** are 1–5 stars per track (0 = unrated), stored in the app database only, never in file tags.
- **New strings:** Overview · Loved & rated · Habits · Play favorites · From · All loved · Loved + 4★ and up · 5★ only · Your favorites · Top rated · Recently loved · Loved artists · "Loved <date>" · "n loved" · Not rated · Loved or rated · Filter favorites · Listening time · Plays · Different tracks · From favorites · When you listen · Top artists · Top albums · Top genres · "Loved, not played in 90 days" · 7 days · 30 days · 12 months · All time · Nothing loved or rated yet · Go to Browse.
