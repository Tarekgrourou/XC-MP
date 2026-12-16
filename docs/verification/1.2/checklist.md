# 1.2 release gate: manual checklist (1.2.0-rc.1)

Built 2026-12-16 on branch `1.2/final` from `dev-1.2` (P2 #7, M3 #8, L1 #9, T2 #11). Install `XC-MP_1.2.0-rc.1_x64-setup.exe` over 1.1 (close XC-MP first) and tick each line.

## Checked here (automatically)
- Test suite: see `numbers.md` in this folder (Rust release tests, playback gate tests, TS, style and string checks, frontend build).
- Merged `dev-1.2` dev build, run on the real library (5,425 tracks): it starts, Home, the sidebar Pinned grid and the inline album expand render, and the playback bar works.
- Taskbar card on the real taskbar (100 %, light taskbar): Windows asks for 200 × 113 and shows about 195 × 110. The card is drawn at the shown size; a 1 px stripe test picture is shown 1 : 1 and the card is sharp.

## Manual checklist (Tarek's machine)

**Pinned grid (CR-19, P2)**
- [ ] Tiles have no titles; hover and keyboard focus show the name and type in the tooltip.
- [ ] Two rows show; "+N" expands in place; ⋯ › Show all / Show two rows is remembered after a restart.
- [ ] Album square, playlist 2 × 2 mosaic, artist round monogram; a missing cover shows the letter tile.
- [ ] Playing badge on the tile of what plays. Hover ▶ plays, a click on the tile opens.
- [ ] Drag to reorder shows the accent insertion bar. Right-click: Play, Play next, Add to queue, Move to top, Unpin.
- [ ] Arrows move, Enter opens, Space plays. With nothing pinned: one dashed tile and the hint.
- [ ] Sidebar at its narrowest and widest: tiles grow from about 60 to 84 px.

**Tray Controls menu (CR-20, M3)**
- [ ] Right-click the tray icon: the menu opens toward the screen with the taskbar at the bottom, top, left and right.
- [ ] Same at 100, 150 and 200 % scaling, and on the second monitor.
- [ ] Playback clicks (Play, Next, love, seek, volume) keep it open; Show XC-MP and Up next items close it. Esc, a click outside and focus loss close it.
- [ ] Time and track update live while the menu is open.
- [ ] Sleep timer: End of track, End of album and End of queue each stop playback at the right place. Add 15 min and Cancel work while it runs.
- [ ] Nothing playing: "Resume queue". Muted shows "Muted". Light and dark. Arabic: the menu mirrors, transport and times stay LTR.
- [ ] Left-click still shows or hides the window.

**Compact density (CR-18, L1)**
- [ ] Settings › Appearance › Row density › Compact: album page, playlist page, Favorites › Loved and the artist page use 32 px rows.
- [ ] Columns: #, title, artist (mixed lists only), ♥, plays, time, ⋯. The ⋯ and ghost ♥ show on hover or focus only.
- [ ] The list stops at 640 px wide. Narrow the window: Plays drops first, then the artist column.
- [ ] Playing, paused, selected, focus and can't-play rows look as in the design (R3).

**Taskbar card and buttons (CR-21, T2)**
- [ ] Light taskbar: white card, ink buttons. Switch Windows to dark mode while the app runs: dark card, white buttons.
- [ ] 150 and 200 % scaling: the card stays sharp (no soft text).
- [ ] Previous, Play/Pause, Next, Love work; Love's tooltip switches to "Remove from loved". With nothing queued the buttons are disabled, not hidden.
- [ ] Paused: badge on the taskbar icon. Playing: no badge.
- [ ] Window title is "Title · Artist"; with Settings › General › Show track in window title off it is "XC-MP". Alt+Tab shows the same.
- [ ] Minimised: the card still shows. Track change: the card updates. Paused and idle: XC-MP uses no CPU in Task Manager.
- [ ] Aero Peek: hovering the card still shows the real window behind it. (Not checked here.)

**Install**
- [ ] The installer runs over 1.1 and the app opens on the real library with no rescan.
- [ ] About shows 1.2.0-rc.1.

## Decided for 1.2 (2026-12-16)
- `tray-menu-w` and `tracklist-max` stay in `layout.tokens.json` (no new values) and are listed in the CHANGELOG.
- "Loading next" on the card stays out of 1.2: the player has no loading state.

## Still open
- Native review of the Arabic drafts: `docs/i18n/ar-1.2-review.md`.
