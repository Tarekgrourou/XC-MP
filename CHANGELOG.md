# Changelog

## 1.5.0 · in progress

- **New logo:** app, taskbar, tray and installer icons, and the app tile in Settings › About.
- **File icons:** FLAC, WAV, AIFF, MP3, M4A, AAC, OGG, M3U and M3U8 each have their own icon and name in Windows, for the types you choose XC-MP for. XC-MP still takes over no type by itself. Types you chose it for in 1.4 keep opening in it, with the app icon.

## 1.4.0 · 2027-01-02

A clearer player, queue and lists (design freeze 1.4, CR-33 to CR-49), and five fixes. The database is unchanged (v11).

### Player bar and title bar
- **One Queue button, in the player bar**, with the number of tracks still to come. It opens the queue, switches to it from Info or Lyrics, and closes it. The button in the title bar is gone.
- **Mini player and Full screen have their own buttons** in place of the Listening modes menu. "Clicking the artwork opens the last mode used" is now in Settings › General › Window.
- **Shuffle and repeat say their state:** a filled pill with On, All or One. In windows under 1400 px the word is hidden.
- **Search sits at the start of the title bar**, wider, and says it searches the whole library.

### Queue, info and lyrics
- **The queue has two named parts:** Added by you, which plays first, and Up next, which says where it comes from. Albums with more than one disc show disc headings, and each part shows its number of tracks and its length.
- **Repeat one is explained** in the queue, with a Turn off button.
- **The full-screen queue shows the same parts,** and every row plays when pressed, added tracks included.
- **Track info is in five groups:** Track, Album, Audio, File and Listening stats. It shows the disc and track number, and the file's name, folder and size, with Copy and Show in folder.
- **Lyrics say what they are:** synced, plain text, instrumental, none, or could not be read (with Try again). Press a synced line to go there. Scrolling stops following the song until you press Back to current line.

### Lists and pages
- **An album's main button says what it will do:** Pause while the album plays, Resume with the song when it is paused, Resume at track N when you left it unfinished, and Play otherwise. Play from beginning stands next to the first three.
- **The album's buttons stay on one line.** In a narrow window Add to queue, Play next and then Shuffle move into ⋯.
- **Songs, Grouped, shows track numbers** from the tags ("2.1" on an album with more than one disc) instead of counting rows. It no longer repeats what the album heading says: the Album column is off, and a format shows only where it differs. Flat is unchanged, and so are your saved columns.
- **Genre and decade pages say what puts a track there.**
- **Most played is a tab in Favorites**, also when nothing is loved or rated. Habits is now Ctrl 4.
- **Playlists has the tabs All, Made by hand and Smart.** Smart playlists carry a label, and their page says that they fill themselves.

### Search
- **A song opens its album at that song,** with its row selected, instead of a filtered list.
- **Genres are in the results,** after songs, artists, albums and playlists. "View all" shows every matching song or artist.
- **Play and Open stand on the selected row,** and the keys are listed at the bottom. Clear empties the field.
- **The last 8 searches** show while the field is empty: run one again, remove it, or clear them all. Only searches that led somewhere are kept.
- **Arabic songs are found whether or not their titles have vowel marks,** and playlists are found without accents.

### Home
- **New in library and Rediscover end in an album** instead of a "+N more" tile. New in library says "View all" with the total.

### Fixed
- **Full-screen player:** closing Lyrics or Queue from the keyboard no longer leaves its shortcuts dead.
- **Lyrics inside MP3 files show.** The app only looked for them where FLAC and M4A files keep theirs, so an MP3's own lyrics were never found.
- **A very long album title no longer pushes the queue panel out of the window** in Albums › Split. The title is cut with an ellipsis, as everywhere else.
- **No stray line in the middle of the window** while the sidebar or the right panel is resized. Only the edge you drag shows its line.
- **Interface text no longer gets highlighted** by dragging or Ctrl A, and the text cursor shows only over fields. Paths in Properties and Settings › About have a Copy button instead.
- **In a narrow window the open queue covers the page.** The command bar was drawn over it.
- **The app is never wider than its window**, whatever columns are on in Songs.

## 1.3.1 · 2026-12-27

A small release on top of 1.3.0: Songs moves to the shared list code, the Quality dropdown gets its counts, and Loved & rated gets a Quality filter. The database is unchanged (v11).

### Songs on the shared list (M16)
- **Songs in Browse, Genre and Decade pages now use the same list code as every other track list.** Look, keys and saved columns are unchanged; a list fix is now made once.
- A double-click on the heart, the stars or another button in a Songs row no longer plays the track, and dragging does not start from a button.
- A Shift selection over rows still loading no longer overrides a newer click.

### Quality counts and filter
- **The Quality dropdown shows counts** on Albums, Genre and Decade pages, as in Browse. Albums count within the chosen source; an album counts in every quality it has a track in.
- **Loved & rated has a Quality filter.** It works together with Show, and each menu counts under the other's choice. Back and Forward keep it; Browse's own Quality stays separate.

### Fixed
- **The browser's own right-click menu no longer appears.** Right-clicking an empty area opened a menu with Back, Refresh and Print; Refresh reloaded the window and went to Home. Text fields keep their Cut, Copy and Paste menu.
- **Restore brings back every playlist when several have the same name.** Only the first came back, so two smart playlists left at the default name "Smart playlist" became one. Exported files were always complete: restoring an older one again adds what was missing.
- **Enter and Space work on a focused column head in Songs, and on an album title in an artist's "All songs".** They sort, or open the album; they used to play or select a row instead.

## 1.3.0 · 2026-12-26

The final 1.3.0: the same app as 1.3.0-rc.3 with a new version number, after all 15 checks passed. New since 1.2: one list system, detail pages, album versions, the Favorites redesign, playlist pages, Most played, Recently added, smart playlists, the Removed page, export and restore, favorites that follow moved and retagged files, M3U playlists and `.lrc` lyrics, and the five cleanup phases. The details are under the 1.3.0-rc entries below.

## 1.3.0-rc.3 · 2026-12-26

Cleanup phases 3, 4 and 5. Release candidate: 1.3.0 follows after the checks in `docs/verification/1.3.0/checklist.md`. Back up `%APPDATA%\com.xcmp.desktop` before installing.

### Cleanup phase 5 (docs, repository, release)
- **Delete and Remove dialogs opened from a menu take the keyboard again.** The menu took the focus back while it faded out, so Esc did not close the dialog and Enter went to the list behind it instead of Cancel.
- Every pull request is built and tested on GitHub. Screenshots of old checks, finished gates and finished prompts left the working tree.

### Cleanup phase 4 (consistency and dead code)
- **An open album drawer stays open (T2)** when you leave Home, Albums, an artist, a genre or a decade and come back, for as long as the app runs.
- **Browse stays lit (T8a)** in the sidebar on artist, genre and decade pages.
- **Genre and Decade pages keep their command bar in view (T8b)** while you scroll, as in Browse.
- **Lists load again after an error (M13).** Rows that failed to load stayed blank; now they are asked for again.
- **A failed action says so (M13):** playing, queue, favorites, ratings, playlists, pins and music folders show a message instead of nothing.
- **Covers stay while a drive is offline (M14).** Such an album could also be remembered as having no cover.
- **Smart playlists: "Lossless" now includes Hi-Res (M18).** The label says so. **Existing smart playlists that use it can grow.**
- **Queue panel (M15):** "Save as playlist" and "…" are gone; neither did anything. Screen readers no longer read the running time aloud.
- **Undo after Add to playlist** takes out only the tracks it added, also when the playlist was changed in between.
- **Top rated:** a row that scrolls under a still pointer keeps its own stars. It could show 4 stars for a track rated 5.
- **Loved artists:** long names stay inside their cell. Row numbers in Songs follow the digits setting.
- About 1,600 lines of unused code, 131 unused texts and 10 unused commands were removed (M17).

### Cleanup phase 3 (speed and freezes)
- **The window no longer waits for the library (H11).** Searching, opening pages, rating and playlist changes run beside it, also during a full rescan. A change made while a scan writes waits its turn; it used to fail with "database is locked" and get lost.
- **Next, then seek (H11):** a seek or a queue change right after Next acts on the new track, not on the one still sounding.
- **One index rebuild at a time (M9).** A rating or edit made during a rebuild can no longer be undone by an older one that ends later.
- **A rescan that finds nothing new (M8)** refreshes no page. The folder watchers restart only when the folders change.
- **Long queues (M10):** Up next draws only the rows in view above 80, and a long run of tracks that can't play is passed over at once.
- **Deleting many files (M11)** tidies the library up once, at the end.
- **Less work at rest (M12):** the audio threads sleep while nothing plays. A lost output device is then noticed within 10 s; while music plays it stays 2 s.
- **Fewer redraws (M6, M7):** Albums while music plays, and Songs under the moving pointer.

## 1.3.0-rc.2 · 2026-12-25

Cleanup phases 1 and 2 (`docs/archive/BUILD-PROMPTS-CLEANUP.md`), on top of the merged 1.4-A, 1.4-B and 1.4-C work (export and restore of user data, relinking moved files, favorites that survive a retag, M3U playlists and `.lrc` lyrics). Back up `%APPDATA%\com.xcmp.desktop` before installing.

### Cleanup phase 2 (playback and daily bugs)
- **Taskbar and Alt+Tab (T1, T3)** show Windows' own preview of the window again. The drawn player card is gone; the Previous, Play / Pause, Next and Love buttons, the badge and the window title stay.
- **Mini player (T7)** has no taskbar button of its own. Ctrl M or the play bar brings it back to the front.
- **Seek bar (T5).** A seek while paused stays where you put it, also after a restart. Dragging moves only the thumb and the time and seeks once, on release. The mouse wheel over the bar seeks 5 s a notch, 1 s with Shift. The same in the play bar, mini player, full-screen player and tray menu.
- **"Then from" rows (T4)** can be played: hover button or double-click. Up next stays, and the list goes on from there.
- **Open with (T6)** plays the chosen file at once and reads the rest of its folder afterwards. Previous then goes to the file before it in the folder.
- **Play after the queue ended** starts the same list again from its first track.
- **Shuffle (H8)** is different in every session; after a restart it used to keep the original order.
- **Files that can't be opened (H9)** are passed over; the player no longer shows "Playing" in silence, also with repeat on.
- **Counted plays (M3)** are no longer lost while a scan is writing to the library. A track of unknown length no longer counts as played at once.
- **Queue time (M4)** covers every track to come, not only the first 100.
- **Files with more than two channels (M5)** are marked "can't play" instead of failing when played. Files already in the library are checked once, in the background, after the first start.
- **Less disk writing (H10):** the queue is saved when it changed, not every 3 seconds.

### Cleanup phase 1 (protect data, stop wrong-track actions)
- **Selections follow the track (H1).** Sorting, filtering or a rescan keeps the same tracks selected, and focused, in every list; a track that left the list is no longer selected. In a playlist, a new order or a change clears the selection; rows you moved yourself stay selected. An open menu acts on the tracks it was opened on.
- **Actions reach every selected track (H2).** Add to queue, Add to playlist, rating, drag and Remove from library used to skip rows that had not been scrolled into view.
- **Add to / Remove from Favorites (H3)** in Songs goes by the real state of all selected tracks. Tracks not scrolled into view counted as loved, so "love all" could remove them.
- **Smart playlists (H4)** keep their genre and artist rules by name. A rescan or a restore could point them at another genre or artist.
- **Export (H5)** is written in full before it replaces an older file; a failed export leaves the old one alone.
- **Database upgrades (H6)** are all or nothing per step. A library made by a newer XC-MP is refused with a message and not touched.
- **Open lists (H7)** keep their own tracks when the library changes under them.
- **Scans (M1):** a folder that can't be read, or a drive lost during the scan, no longer marks its tracks missing.
- **Relink (M2)** keeps the rating, matches whole folder names, and the repair at start-up never merges tracks of an offline drive.

## Notes for the design system

### Design-token gaps (merge into `tokens.json` in design v1.1)
- `src/styles/layout.tokens.json` holds the shell dimensions that the frozen v1.0 `tokens.json` lacks: title bar and playback bar height, transport column widths, sidebar / rail / right-panel widths with their min and max, and the workspace minimum. Each value cites its source in the README, `COMPONENT-REGISTRY.md` or `INTERACTION-PATTERNS.md`. They are a gap in `tokens.json`, not new design values, and should move there in v1.1.
- Stage 5A added to `layout.tokens.json`: `menu-w-min` 200 (registry XC-Menu), the All Music column widths for Genre, Bitrate, Sample rate, Plays, Date added, Last played, Filename, Path, Size and the Year / Time / Format minimums (all from `dmp50-logic.js` COLS). `palette-w` 640 (search palette) and `dialog-w` 520 are **build values with no design source** (kept, decided 2026-12-01); v1.1 should specify them.
- Breakpoints (1440, 1280, 1100, minimum window 960 × 600) are defined once in `src/shell/breakpoints.ts`, because `var()` cannot be used in media queries.

### Values without a spec
- Center column 480 / 400 is confirmed by `dmp50-logic.js` (`barW`); the build applies it to transport + seek together.
- Title-bar search field width (200 = 5 × `space-1000`) and volume slider width (120 = 3 × `space-1000`) are in neither the registry nor `dmp50-logic.js`. Placeholders until v1.1 specifies them.
- In RTL the window controls mirror to the left edge (decided 2026-12-01).

### Icon addendum (accepted 2026-12-01; merge into the design system's sprite in v1.1)
- Three density glyphs (`dens-compact`, `dens-balanced`, `dens-comfortable`) are added by `scripts/export-icons.mjs`. The prototype draws them inline in the All Music density segment (`dmp50-workspace.js`); they are not in `ds-sprite.js`. Same paths, sprite stroke rules.

### Change requests (open)
- **CR-01 App icon (logged 2026-12-03).** The frozen v1.0 package has no app icon, so the Windows installer, taskbar and Start menu use a plain placeholder: `src-tauri/icons/placeholder.svg`, the disc from the sprite on a flat square, ink on the light surface. Tarek is making the real icon. To swap it in, save a 1024 × 1024 PNG as `src-tauri/icons/source.png` and run `npm run icons`, which regenerates every size. The design package should add the icon in v1.1.

## 1.3.0-rc.1 · 2026-12-21

Design freeze 1.3 (`docs/design/v1.3/`, CR-22 to CR-32). Built in stages 1.3-L, D, A, F, P, H, R, S and Q, merged into `main` as [#17](https://github.com/Tarekgrourou/XC-MP/pull/17) to [#25](https://github.com/Tarekgrourou/XC-MP/pull/25) plus the 1.3-Q sweep. Manual checks: `docs/verification/1.3/checklist.md`. The first start migrates the database to v11 (back up `%APPDATA%\com.xcmp.desktop` first).

**New**
- **One list system (CR-22).** Every list is one of five patterns: table, tracklist, artwork list, entity list or ranked list. Rows sit inset with no separators, ♥ · plays · time keep fixed slots, columns appear as the list widens, and density changes row height only.
- **Detail pages (CR-23 to CR-25).** Album, Artist and Playlist pages share one band (art, type label, title, facts, actions) with stacked sections, and a compact bar with cover, title and Play pins when the band scrolls away. Album pages add Other versions (deluxe, remaster, live…) and a read-only Files table with tag warnings and Show in Explorer.
- **Playlist pages (CR-26).** Tracks with Album, Added, ♥, Plays and Time; filter and order on the heading (Custom order is now Playlist order); Stats cards; an empty playlist shows "No tracks yet".
- **Smart playlists (CR-27).** Build a playlist from rules (genre, artist, format, added, year, rating, loved, plays, last played), match all or any, with a live count. Results update as the library, ratings and plays change. They sit in All playlists, Ctrl K and Pinned.
- **Favorites redesign (CR-28).** A plain header with From · Shuffle · Play favorites; Overview, Loved & rated and Habits (period switch in the bar, square heatmap, greyscale ranks).
- **Most played and Recently added (CR-29),** each a page of its own; **Home › Recently played (CR-32)** beside Heavy rotation.
- **Removed from library (CR-30, option A).** One page lists the files you removed, with Restore and Restore all. Nothing is deleted from disk. It replaces the Excluded files dialog.
- **Sweep to the list system (1.3-Q).** Queue panel (Now playing card, "Then from" line, History from your last 50 plays), album peek (one-line header, 3 columns), Albums List (Format and Plays columns, hi-res badge filled) and Split (track counts, the Album page's Tracks section), All playlists as a table with 32 px mosaics, and the Ctrl K palette (two-line rows, Songs group, kind or time at the end).

**Fixed**
- The album peek no longer has the next row of covers drawn over it when it grows (album loaded, window resized).
- Albums › Split, opened straight into Split, rendered every album on a large library (9,257 rows at 100k); its list is bounded again.
- Smart playlist counts no longer hold up All playlists or the sidebar: names show at once, counts follow.

**Not in 1.3**
- Folder page (CR-31): Later. "Fix tags" on Album › Files: hidden until a tag editor exists.

## 1.2.0-rc.1 · 2026-12-16

Design freeze 1.2 (`docs/design/v1.2/`, CR-18 to CR-21). Merged into `dev-1.2` as [#7](https://github.com/Tarekgrourou/XC-MP/pull/7), [#8](https://github.com/Tarekgrourou/XC-MP/pull/8), [#9](https://github.com/Tarekgrourou/XC-MP/pull/9) and [#11](https://github.com/Tarekgrourou/XC-MP/pull/11). Manual checks: `docs/verification/1.2/checklist.md`.

**New**
- **Pinned grid (CR-19, P2).** The sidebar Pinned list is a grid of cover tiles with no titles: the name and type are in the tooltip. Two rows show, "+N" expands in place, and the header ⋯ switches between Show all and Show two rows (remembered). Albums are square, playlists a 2 × 2 mosaic, artists a round monogram. Drag to reorder; right-click for Play, Play next, Add to queue, Move to top and Unpin. Arrows move, Enter opens, Space plays.
- **Tray Controls menu (CR-20, M3).** Right-clicking the tray icon opens a 288 px menu built like the app: cover, title and artist, love, a seekable progress bar, Shuffle / Previous / Play / Next / Repeat, app volume, Up next, Sleep timer (time left, Add 15 min, Cancel, presets, End of track / album / queue), Show XC-MP and Quit. Playback clicks keep it open. It opens toward the screen for every taskbar position, DPI and monitor. Left-click still shows or hides the window.
- **Compact density (CR-18, L1).** Settings › Appearance › Row density › Compact makes album pages, mixed lists and the inline expand 32 px rows with fixed columns, at most 640 px wide. Under 480 px Plays drops first, then the artist column.
- **Taskbar Now playing card (CR-21, T2).** The taskbar preview shows a card with cover, state, title, artist, progress and times, in light or dark to match the Windows taskbar. It is drawn at the size Windows shows it, so it stays sharp. The buttons are Previous, Play/Pause, Next and Love; they follow the taskbar theme. A badge shows on the taskbar icon only when paused or when a track can't play. The window title is "Title · Artist" (Settings › General › Show track in window title, on by default).

**Not in 1.2**
- The card's "Loading next" state is drawn but never shown: the player has no loading state yet.

**Design-token gaps** (in `src/styles/layout.tokens.json`; no new values)
- `tray-menu-w` 288 px: the CR-20 menu width.
- `tracklist-max`: alias of `palette-w` (640 px), the CR-18 list maximum.

**Strings:** 28 new keys and 1 changed. The Arabic drafts are listed for native review in `docs/i18n/ar-1.2-review.md`.

## 1.1.0-rc.2 · 2026-12-15

Fixes from rc.1 testing ([#5](https://github.com/Tarekgrourou/XC-MP/pull/5)). Manual checks: `docs/verification/1.1-g/checklist.md`, section "rc.2 fixes".

**Fixed**
- Selected track rows: the number cell showed a white box next to the selected fill. The fill now runs across the whole row on every track list, album inline expand included. `LAYOUT-RULES.md` R7 updated.
- Favorites › Habits: Top albums had no hover or play, and "Loved, not played in 90 days" rows had no hover, play or menu. Top albums now behave like the other album tiles (▶ plays; title, double-click and Enter open the album; album menu). The list is the shared track list, with Last played as a column.
- Dropped files were added to the library but never shown in Sources. They now appear as a "Dropped files" row in Sidebar › Sources and Settings › Library sources, with Rescan and Remove… (count confirm). Adding their folder as a library folder still moves them there, with no duplicates.

**Strings:** two new Arabic drafts (`src.dropped`, `src.dropped.note`), listed for review in `docs/i18n/ar-1.1-review.md`.

## 1.1.0-rc.1 · 2026-12-07

Built from Design freeze 1.1 (2026-12-04; CR-02 to CR-17) on branch `1.1`. Gates are in `docs/verification/1.1-a` to `1.1-h`.

**Library and data**
- The database moves to v8 on first start (a one-time tag re-read runs in the background). It adds:
  - ratings (app database only);
  - multiple genres per track;
  - release type, label and comment;
  - the album artist fallback;
  - when a playlist was last played;
  - when a track was rated.
- The migration first saves a backup of the old database file.
- Going back to 1.0 on a v8 library is not supported: 1.0 does not check the version and would write to it as if it were v5.

**Browsing**
- New sidebar: Home · Browse · Albums · Favorites.
- Browse hub: Songs, Artists, Genres and Decades, grouped or flat, with quality chips (Lossless · Hi-Res · Lossy) and an A–Z rail.
- Albums: Grid, List and Split. Ctrl + scroll sets 7 to 3 covers across. In the grid, a click opens the inline preview and a double click opens the album page.
- New Playlists page.
- Album, Artist and Playlist pages have an info column and cards. Genre and Decade pages have Albums and Songs views and a year jump row.
- Missing covers show the album's first letter.

**Home, rating and Favorites**
- Home has four sections: Resume, New in library, Rediscover and Heavy rotation. It also has a first-run state.
- Tracks can be rated with 1 to 5 stars: from the Rating column, the context menu, keys 1–5 (0 clears) and the info panel.
- The Favorites page has three tabs: Overview, Loved & rated, and Habits (your listening).

**Windows**
- Settings › General has Close button, tray icon, taskbar thumbnail controls, launch at sign-in, start minimized and sleep timer settings.
- Tray icon with a menu: now playing, Pause, Next, Previous, Sleep timer, Show and Quit.
- Close can minimize to the tray.
- Sleep timer that fades out the last 10 s.
- Media keys and the Windows media overlay.
- Taskbar thumbnail buttons: Previous, Play/Pause, Next.
- Open with: XC-MP is offered for audio files and M3U playlists, but never made the default. An opened file plays and the rest of its folder is queued. Files outside the library play without being added to it.

**Strings:** the new Arabic strings are drafts pending native review (`docs/i18n/ar-1.1-review.md`).

## 1.0.0-rc.2 · 2026-12-04

Fixes from rc.1 real-library testing (`docs/archive/ISSUES-1.0-rc1.md`): A bugs, B design mismatches, C1 approved for v1. No new features, no design changes.

- A1, A3, A4, A9: Sources re-link renamed or moved folders, merge nested sources and show "folder not found".
- A2: Rescan, Change location and Remove on every source; the remove confirm shows the item count.
- A4: A scan reports progress as soon as it starts, so the health chip never says "up to date" mid-scan.
- A5: Dragging a row inside Up next reorders it instead of adding a copy.
- A6, B2: The queue panel and Ctrl K show album artwork.
- A7, B6, B7: Home has See all on Favorites and New, Play favorites / Shuffle, and covers in favorite rows.
- A8, B1, B4, B5: The play bar seek grows with the window and the device name ellipsizes; Home fills the workspace; tab labels ellipsize.
- B3: Sidebar Artists tree album rows show the cover before title and year.
- B8: Info panel groups are Track, Source audio, File and Output.
- B9: Home has no doubled gap above the first section.
- C1: The mouse wheel over the volume control changes the volume.
- Also: Settings menus open above the dialog and every option can be clicked; the play bar seek group fits its column at the minimum width; Sidebar A–Z scrolls the letter heading to the top of the artist list; Albums restore the open preview and viewport when you come back.
