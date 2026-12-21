# 1.3 release gate: manual checklist (1.3.0-rc.1)

Built 2026-12-21 on branch `1.3/sweep` from `main` (1.3-0 #17, 1.3-L #18, 1.3-D #19, 1.3-A #20, 1.3-F #21, 1.3-P #22, 1.3-H #23, 1.3-R #24, 1.3-S #25, plus 1.3-Q). Install `XC-MP_1.3.0-rc.1_x64-setup.exe` over 1.2 (close XC-MP first; back up `%APPDATA%\com.xcmp.desktop`: the first start migrates the database to v11) and tick each line.

## Checked here (automatically)
- Test suite: `numbers.md` in this folder.
- Stage gates on copies of the real library, all passing: 1.3-L 116/116, 1.3-D 37/37, 1.3-A 30/30, 1.3-F 36/36, 1.3-P 24/24, 1.3-H 19/19, 1.3-R 20/20, 1.3-S 24/24, 1.3-Q 28/28 (`docs/verification/1.3-*/gate.json`).

## Manual checklist (Tarek's machine), one line per change request
- [ ] **CR-22 One list system:** every list uses its pattern (P1 table, P2 tracklist, P3 artwork list, P4 entity list, P5 ranked), rows inset with no separators, and Compact / Balanced / Comfortable only change the row height (Browse › Songs, an Album page, Queue, Albums › List, Habits).
- [ ] **CR-23 D1 detail template:** Album, Artist, Playlist, Smart playlist, Most played, Recently added and Removed pages show the band (art 160, type label, title, facts, action row) and stacked sections; the compact bar with cover, title and Play pins when the band scrolls away.
- [ ] **CR-24 Album page:** Tracks → Other versions (only when there are some) → About cards → More by → Files; Files shows format, bitrate, size, path and tag warnings, and the note row offers Show in Explorer (no Fix tags).
- [ ] **CR-25 Artist page:** Top tracks (5, Show 10), Albums grid with EPs and singles, All songs under album group rows with its own filter and sort, About cards.
- [ ] **CR-26 Playlist pages:** Tracks with Album, Added, ♥, Plays, Time and drag reorder in Playlist order; Stats (Most played here, Top artist, Quality, Created); an empty playlist shows "No tracks yet" with Browse songs.
- [ ] **CR-27 Smart playlist:** New smart playlist… opens the editor with a live count; Create opens the page (AUTO chip, rule chips, match all / any, Edit rule); Results update live after a rating or a play; it shows in All playlists, Ctrl K and Pinned.
- [ ] **CR-28 Favorites:** plain header with From · Shuffle · Play favorites; Overview (Top rated, Recently loved, Loved artists), Loved & rated table, Habits with the period switch in the bar, heatmap and greyscale ranks.
- [ ] **CR-29 Most played, Recently added:** Most played has Tracks / Albums / Artists with the Period dropdown; Recently added groups Today · This week · Earlier this month.
- [ ] **CR-30 Removed from library (option A):** Remove from library → the notice's View opens the page; Restore brings the track back after a scan; nothing is deleted from disk; Settings › Library sources › Show opens the same page.
- [ ] **CR-31 Folder page:** not in 1.3 (Later, decided by Tek). Nothing to check: no Folder route or menu entry appears.
- [ ] **CR-32 Home › Recently played:** 8 rows with "played …" times beside Heavy rotation; playing a track moves it to the top.

**1.3-Q sweep (E14, part of CR-22)**
- [ ] Queue: Now playing card with accent fill and live bars; "Then from" on one line; hover swaps the time for × and the grip; History shows your last plays (no track twice in a row).
- [ ] Albums grid peek: cover 64, Play · Open album › · ×, 3 columns wide and 2 at 1100; nothing draws over it.
- [ ] Albums › List: Format badge filled in ink for hi-res (e.g. FLAC 24/96); Albums › Split: track counts on the left, Play · Open album, the Tracks section.
- [ ] All playlists: table with 32 px mosaics, smart counts appear just after the rows; Search (Ctrl K): "Artist · n albums · n tracks", the selected row shows its kind and Enter.
- [ ] Arabic: the screens above in Arabic read right to left, numbers and times stay left to right.
