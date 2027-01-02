# XC-MP · build notes

Engineering detail per stage, for Claude Code. The overview is `docs/STATUS.md`. Risk detail: `docs/archive/RISKS-detail.md`; summary in `docs/TESTING.md`.

## 1.1 (branch `1.1`)
Updated 2026-12-07: all stages A–H built; **1.1.0-rc.1** built 2026-12-07; superseded by 1.3.0. Plan and gates: `docs/archive/PLAN-1.1.md`; design delta: `docs/design/v1.1/`.

| Stage | What | State |
|---|---|---|
| A | Foundation: sprite, brand, missing cover B, DB v6, rail / artist fallback / quality in Rust | Built, gate in `docs/verification/1.1-a/numbers.md` |
| B | Sidebar + Browse hub (Songs · Artists · Genres · Decades), quality chips, Go to genre, three states | Built, gate in `docs/verification/1.1-b/numbers.md` |
| C | Albums Grid / List / Split (CR-05), Ctrl + scroll 7→3, 512 px thumbnails, CR-12 grid menu, CR-13 empty state, Playlists page (CR-06) | Built, gate in `docs/verification/1.1-c/numbers.md` |
| D | Album, Artist and Playlist pages (CR-09): info column, cards, Plays, sorts, narrow layout | Built, gate in `docs/verification/1.1-d/numbers.md` |
| E | Genre and Decade pages (CR-10): header, Albums / Songs, letter rail, year jump row, genre and decade pins | Built, gate in `docs/verification/1.1-e/numbers.md` |
| F | Home per CR-07 + first run, Rating (CR-08), Favorites Overview · Loved & rated · Habits (CR-17) | Built, gate in `docs/verification/1.1-f/numbers.md` |
| G | Settings › General, tray, close-to-tray, launch at sign-in, sleep timer, media keys + SMTC, taskbar buttons, Open with (CR-14, CR-15) | Built, manual checklist in `docs/verification/1.1-g/checklist.md` |
| H | Strings (CR-16 drafts listed for review), RTL pass on every new screen, CHANGELOG, version 1.1.0-rc.1, installer | Built, gate in `docs/verification/1.1-h/numbers.md` |

Decisions (Tarek, 2026-12-04): scope FULL; Favorites page = CR-17 (G6) in Stage F; media keys + SMTC in Stage G; Edit tags and Duplicates out.

Stage A build notes (for B onwards):
- **DB v6** (`db.rs`): `tracks.rating` (0–5, app DB only), `tracks.release_type / label / comment` (as tagged), `track_genres(track_id, genre_id, pos)` with genre names exactly as tagged (`genres.name` unique; `tracks.genre_id` = first genre, kept for 1.0 queries), `albums.artist_id` (CR-04 fallback, NULL = Unknown artist; refreshed in `repair::cleanup`).
- **One-time tag re-read** (`retag.rs`): job `ScanJob::Retag` after the boot scan, flag `session.retag_v6` (resumable). Silent (no S-02 progress). Real library: 5,423 tracks in 59 s, mostly file reads (R-04 cold reads); at 100k expect minutes in the background.
- **Rules in Rust** (`classify.rs`): `rail_label` / `rail_cmp` (A–Z folded, `#` after Z in Unicode order, `?` last), `quality` + `QUALITY_SQL` (Lossless / Hi-Res / Lossy / none). WavPack and APE get no class (CR-03 names only FLAC, ALAC, WAV, AIFF). Albums and Artists name sorts use `rail_ranks`; All Music sorts are unchanged (Browse › Songs decides in B).
- **Icons:** 1.1 sprite exported as drawn (stroke 1.5); `refresh` → `rescan`. **Missing cover B** in `AlbumArt.tsx` (container query: letter ≥ 96 px, note glyph below); `DiscPlaceholder` is now `CoverPlaceholder`.
- **Brand:** `xcmp.ico` and PNG sizes in `src-tauri/icons/`, NSIS header / sidebar in `icons/nsis/`, tray icons in `icons/tray/` (not wired until G). The unused placeholder files (`Square*Logo.png`, `icon.icns`) went in 1.5-L.

Stage B build notes (for C onwards):
- **Routes:** `browse` is the top page (sidebar Home · Browse · Albums · Favorites). `navigate("all-music")` and `navigate("artists")` redirect to Browse › Songs / Artists (old prefs `openOn` / `lastPage` values map to `browse`).
- **Backend** (`browse.rs`, `library.rs`): per-track album, album artist (CR-04 key), quality class and genre list (CSR) in the index; grouped sorts (Album artist / Album / Year → album → disc → track) cached like other sorts; `Narrow { quality, genre, decade }` applied before the text filter; group starts returned with the view. Groups (artists, genres, decades) are aggregated in memory per (kind, quality) and cached until the next rebuild. Commands: `browse_query`, `browse_summary`, `browse_groups`, `album_heads`, `track_genres`; `player_play_group` / `group_track_ids` take `albumArtist` · `genre` · `decade` plus the chip.
- **Songs** (`AllMusic.tsx`, `songs` prop): album headers are extra height on the first track of each album in the same virtual list (track indices unchanged). Since M16 the list is `TrackList`.
- **Until Stage E:** genre and decade names, "+N more" and Go to genre open Browse › Songs narrowed to that genre / decade, with a removable pill in the toolbar.
- **Build values (no 1.1 tokens):** album header cover `art.sm` (52, G3 draws 48) with `space.150` above and below; strip covers `art.md` (112, G3 104); artist / genre / decade marks `control.lg`; table rows `row.directory`.
- **Mock backend** (browser preview) has no Browse data: groups are empty and Songs is flat.

Stage C build notes (for D onwards):
- **DB v7:** `playlists.played_at`, set when playback starts from a playlist (Play, Shuffle, a row on its page). `playlists_list` returns `mosaic` (first 4 different albums) for every playlist.
- **Albums** (`AlbumsPage.tsx` holds the data, selection and menus; `AlbumList.tsx`, `AlbumSplit.tsx`): one Rust album view feeds all three views. `albums_selection(view_id, positions | null)` returns album and track ids in view order. Prefs: `albumsView`, `albumsAcross` (null = fitted to the width as in 1.0), `albumsTipSeen`, `albumsListCols`; `albumsFormat` is now `all · lossless · hiRes · lossy` (1.0 `"flac"` maps to Lossless). Nav entry `splitId` keeps the Split's current album.
- **Inline preview:** back on the Albums grid since 2026-12-07 (Tarek): a click opens it under the card's row, a double click or Enter opens the album page, and Ctrl / Shift + click selects. Genre and Decade album grids share this. Small grids (Home, Artist) use `AlbumGrid` + `AlbumPreview`.
- **Thumbnails:** 256 · 512 · 600. 512 is made only when a tile is wider than 256 device px.
- **Playlists page:** route `playlists`, "All playlists" row first in the sidebar Playlists tab, pref `playlistsSort`.
- **Build values (no 1.1 tokens):** List / Split covers `art.xs` (32, G3 draws 40); List Time column `col.format-min` (fits "1 h 19 min"); Split list `panel-w` wide, narrow below `panel-w-min`; readout pill in ink (primary-button colours).
- **Known:** right click while a menu is open only closes it (shared Menu behaviour, as in 1.0). 4× scroll at 7 across on a 1920 window is heavy, as it was before C (see numbers).

Stage D build notes (for E onwards):
- **Backend** (`details.rs`, `src/library/details.ts`): `album_extra`, `artist_extra` (discography split Albums / EPs & Singles / Appears on from `release_type`, no tag = Albums), `artist_tracks` (sorted ids), `playlist_extra` (top artists, quality mix), `playlist_order` (sorted positions). Plays come from `play_events`.
- **Shared parts** (`src/pages/detail/DetailParts.tsx`, `detail.css`): `DetailLayout` (info column narrows when the main column would drop below `workspace-w-min`), `DetailCard`, `Facts` (drops empty values), `whenPlayed`, `ordinal`, `RatingValue` (shown only when a track is rated).
- **Playlist:** Sort defaults to Custom order; drag, drop and Alt-move only in Custom order. Remove works on positions, so it is right under any sort.
- **Build values (no 1.1 tokens):** info column `panel-w-min` (G4 300), narrow `art-xl` (232), artist monogram `art-md` (96), song-card cover `art-sm` (48), rows `row-track`. ReplayGain left out.
- **Known:** 4× CPU scroll on the Artist page is paint-bound (tall page with covers); 1× is smooth (see numbers). The 1.0 Favorites page is untouched; Album and Playlist pages opened from it use the new layout.

Stage E build notes (for F onwards):
- **Routes:** `genre` (`entry.genre`, 0 = No genre tag; `narrowName` = name as tagged until loaded) and `decade` (`entry.decade`, first year, -1 = Unknown year). Browse groups, "+N more", Go to genre and the Album page genre (new `genreId` on album detail) open them. The Stage B narrowed-Songs pill is gone.
- **Backend:** `AlbumScope` (all · favorites · genre · decade) on `albums_query` (`scope`); membership = the Browse groups' album lists. Year sort on a decade page returns rail kind `years` (drawn as the year row, not a rail). `browse_group(kind, key)` for the header (tracks, share, albums, artists, year span).
- **Pages** (`src/pages/group/`): Albums is `AlbumsPage` with `GroupGridHooks` (sort, top, view, jump, top-row index); Songs is the Browse › Songs table with `scopeTotal` (counts of the page, no "Filtered"). Memory in Browse prefs: `groupView`, `genreAlbumsSort`, `decadeAlbumsSort`.
- **Pins:** kinds `genre` (ref = folded name, "0" = No genre tag) and `decade` (ref = first year); names come from the UI (`group-name.ts`).
- **Build values (no 1.1 tokens):** header tile `art-md` (G4 96). No heart (approved). Year row stays LTR in RTL.

Stage F build notes (for G onwards):
- **DB v8:** `tracks.rated_at` (ratings from before v8 have none and sort last). Rating stays in the app DB only.
- **Backend:** `home.rs` (`home_data`, Rediscover shuffle per day), `favorites.rs` (`favorites_summary`, `favorites_loved` with chips and `withDates`, `favorites_play_ids`), `habits.rs` (`habits(period, tzMin)`, `habits_forgotten_ids`). Habits counts plays per track first (`PC`), then joins. `home_data`, `habits*`, `favorites_summary` and `favorites_loved` are async commands (off the UI thread).
- **Pages:** `src/pages/favorites/` (`FavoritesPage` Overview, `LovedTab`, `HabitsTab`; Ctrl 1–3). The 1.0 Favorites page is gone; `AllMusic.tsx` stays for Browse › Songs. Prefs: `favFrom`.
- **Crash fix:** Browse genre / rail sorts were not total orders; a panic in a sync command aborts the app through WebView2. Every comparator must be a total order (`browse.rs` test `real_db` runs all sorts on a real-library copy when `XCMP_TEST_DB` is set).
- **Numbers in strings:** digits in Arabic strings are `{n}` placeholders so they follow the Digits setting.

Stage G build notes (for H):
- **Rust:** `desktop.rs` (prefs read at start, tray + menu, Close behaviour, sign-in via autostart, sleep timer), `media.rs` (souvlaki SMTC), `taskbar.rs` (ITaskbarList3 thumb bar, raw vtable), `open.rs` (Open with, M3U). The UI sends prefs and labels with `desktop_config` and the button icons with `taskbar_icons`.
- **Window** starts hidden (`visible: false`). Setup shows it unless Start minimized applies. Window-state does not save visibility.
- **Single instance** is off when `XCMP_DB` is set, so bench and gate apps can run beside the installed app. Those apps also never touch the Run key.
- **Temporary entries:** negative track ids live in the player's memory. They count no plays and take no rating or heart, and the UI hides those controls for `id < 0`.
- **Installer:** `nsis/hooks.nsh` writes only OpenWithProgids, its own classes and `Applications\xcmp.exe` (HKCU), and uninstall removes them. Its names are English (H). One class per type since 1.5-L.

## Layout 1.1.1 (branches `layout` → `remove` → `layout-l2`)
Branch chain: `1.1` → `layout` (L1–L1.3) → `remove` (Stage R, drag-drop) → `layout-l2` (L2–L5); `layout-l2` holds all of it. In `main` up to L4 (PR #3, 2026-12-15); L5 and later go in with the next PR.
Spec and stage prompts: `docs/LAYOUT-RULES.md` (R1–R5); targets in `docs/layout-target/`.

| Stage | What | State |
|---|---|---|
| L1 | R5 rhythm tokens, PageHeader + CommandBar (R1) on Browse, Albums, Playlists, Favorites, Genre, Decade | Done (gate 2026-12-11, `docs/verification/layout-l1/`) |
| L1 fixes | Command bar scrolls away (not sticky); jumps and rails measure the list's real top | Done (2026-12-11) |
| L1.4 | Command bar pinned on Browse only (`sticky`), heads, rails and jumps under it | Done (2026-12-11) |
| L1.2 | PanelTabs (R6, P2) in the sidebar and right panel | Done (gate accepted 2026-12-11) |
| L1.3 | Box interaction (R7, C4 · Two zones): BoxArt / BoxText + useBox on every clickable box | Done (gate accepted 2026-12-12) |
| L1.3 fix 2 | R7 exception 3: album-card click toggles the inline preview (no delay), ▶ plays, double-click opens | Done |
| R1 | Remove from library (tracks and albums), restore in Settings (branch `remove`, `docs/archive/BUILD-PROMPT-REMOVE.md`) | Done (2026-12-14, `docs/verification/remove/`) |
| R2 | Delete file (tracks and albums) to the Windows Recycle Bin, confirm with item count | Done (2026-12-14) |
| Drop | Files and folders dropped on the window join the library and play | Done (2026-12-15, `docs/verification/drop/`) |
| L2 | R2 detail template: DetailHeader band + AboutRow on Album, Playlist, Artist, Genre, Decade, Favorites (branch `layout-l2`, from `remove`) | Done (gate accepted 2026-12-15). Loved & rated shows 8 rows at 1440 (needs 10): left for L3 (48 px rows fit 10) |
| L3 | R3 One TrackList (`src/ui/tracklist/`): Single 36 / Double 48 on the .tm engine, fixed column order, one header and divider style; Album, Artist all tracks + Top tracks (top 5), Playlist, Favorites Top rated, Loved & rated moved; CompactTracks, .fv-top-row, the 56 px Loved table, the artist song cards and the Album page .tl mode retired (preview and Split pane keep compact .tl, decision A) | Done (gate accepted 2026-12-15). Loved & rated shows 10 rows at 1440 |
| L4 | R4 Shelf (`src/ui/Shelf.tsx`): stretching 152 px columns, last column flush with the section action, "+N more" last, short shelves keep card width; Browse groups, More by, Discography, Home rows, Recently loved. Home and Recently loved use 152 (were 140), Recently loved is one row + "+N more" → Loved & rated, Discography wraps (Tarek, 2026-12-15). Browse tiles and Recently loved gain the right-click menu; Recently loved tiles gain double-click | Done (gate accepted 2026-12-15) |
| L5 | Sweep: 17 pages × 1920 queue / 1440 / 1100 / Arabic checked; R5 gaps fixed (header → bar 12, Browse bar, detail sections 32 / 12, Home and Favorites sections); Browse groups no longer overlap after a width change (`useRemeasure`); Genre / Decade count is the scope's; Habits art size restored; zero raw px in page CSS (artwork rules → `src/ui/album-art.css`). Kept: Favorites header without ♥ pin ⋯ (Tarek, 2026-12-15). After shots in `docs/layout-after/` | Done (gate accepted 2026-12-15) |

L1 notes:
- **L1.3 ▶ sizes:** R7's 36 / 30 px play circles map to `control-md` 32 (cards), `control-sm` 28 (tiles, avatars) and `control-xs` 24 (rows, 32 px covers). New token `art-hover-dim` (R7). Album-card inline preview restored in fix 2 (R7 exception 3); Split view keeps "text click shows the album in the pane". Playlist tiles have no playing mark (no signal for it yet).
- **New layout tokens (Tarek, 2026-12-11):** `cmdbar-h` 48 and `cmdbar-filter-w` 200 (R1 sizes with no token). R5 gaps `gap-page`, `gap-header-bar`, `gap-bar-content`, `gap-section`, `gap-section-title` point at space tokens; page CSS uses only these for vertical rhythm.
- **Quality counts and the Loved & rated filter** were left out of L1; built 2026-12-26 (last section). Playlists has no Quality slot (nothing to filter by yet).
- Shrink order (Tarek 2026-12-11): Columns icon → sort value truncates (92) → filter 200 → 140 → tab labels (Browse: together, measured against Songs) → count → Quality / Sort words. `cmdbar-filter-min` and `cmdbar-sort-max` are aliases of existing tokens (`home-card-min` 140, `col-rate-w` 92), no new values.
- **L2 deviation from S6 (Tarek, 2026-12-15):** Genre and Decade pages get the header band but **no About row**. S6 draws In your library / Your listening cards there, but those pages have no such cards or data yet (new queries = a change request).
- **L2 Favorites band:** the header band sits above the tabs on all three tabs (Tarek, 2026-12-15; R2 names only Overview). On Loved & rated its actions are that tab's Play n · Add to queue (current filter) and the From menu is hidden; Overview and Habits show Play favorites · Shuffle · Play next · Add to queue + From. Nothing loved or rated keeps the plain page header.
- **PanelTabs fit width: 300 px literal** in `src/ui/panel-tabs.css` (`@container pt-strip (width < 300px)`): container queries can't read a token. At default widths both strips are below it (sidebar 248 → strip 232, panel 320 → strip 264), so only the active tab shows its label; full labels from sidebar 316 / panel 332. R6's 3 px pad / 30 px tab mapped to `space-050` / `control-sm`.
- **L5 deviation from S7 (Tarek, 2026-12-15):** the Favorites header has no "| ♥ pin ⋯" after the actions (nothing to love or pin) and its button reads "Play favorites".
- **F-FilterBar target superseded** by R1 / T4: Quality is a dropdown (no chips) and the bar pins on Browse only. It has no after shot in `docs/layout-after/`.
- **Open items (layout):**
  - Genre / Decade About row (S6): needs data and queries, so a change request.
  - Recently loved "+N more" counts loved tracks not shown (approximate); Browse Artists keeps "+N more" at column 6 (CR-03 cap).
  - L5 not in `main` yet (next PR from `layout-l2`).
  - Tarek: 1.1.0-rc.1 install and manual checks; open risks R-01, R-03, R-04 and R-07 below.

## 1.0 (branch `main`)
`main` now also holds 1.1 and layout L1–L4 (PR #3, 2026-12-15).
Updated 2026-12-03: Stage 6 (packaging) built. Installer `XC-MP_1.0.0-rc.1_x64-setup.exe` (6.8 MiB). The clean-machine check is waiting for Tarek (Windows Sandbox is not enabled here). Start here in a fresh session.

## Read first
1. `CLAUDE.md`: rules, stack, design authority, v1 scope, build order.
2. `docs/STATUS.md`, then this file.
3. `docs/TESTING.md` and `docs/DECISIONS.md`.
4. `CHANGELOG.md` (token gaps, build values, icon addendum) and `docs/design/CHANGELOG.md` (§ Build corrections).
5. The latest gate: `docs/verification/stage-6/numbers.md`.
6. For the screen you are building: `docs/design/README.md`, then `docs/design/design-system/COMPONENT-REGISTRY.md` (the component sections). Read prototype JS only for values the registry lacks, and never copy its code.

## Stages
| Stage | What | State |
|---|---|---|
| 0 | Scaffold, token build, fonts, icon sprite, theme / accent / density | Done |
| 1 | App shell with mock data, breakpoints, resizable panels | Done |
| 2 | All Music table, virtualized, 100k rows | Done |
| 3 | Rust library: SQLite + FTS5, scanner, states S-01 to S-10 | Done |
| 4 | Playback engine (Symphonia + cpal) and queue | Accepted, pending Tarek's physical unplug test (R-07) |
| 5A | All Music finished (columns, views, sort, selection bar, context menu, Properties, history restore, S-06 Locate) + global search (Ctrl K) | Done, gate accepted 2026-12-01 |
| 5B | Albums grid, expanded preview, Album detail, artwork thumbnails | Done, gate accepted 2026-12-02 |
| 5C | Artists + Artist detail, Home, sidebar Artists tab, Lyrics | Done, gate accepted 2026-12-02 |
| 5D | Favorites, Playlists, Pins, queue moves, drag and drop | Done, gate accepted 2026-12-03 |
| 5E | Settings, full RTL + Arabic pass, Clear artwork cache, Customize Home | Done, gate accepted 2026-12-03. Customize Home cut (needs the v1.1 Settings › Home design) |
| LM | Listening modes: PB-06 menu, full-screen player (PB-05), mini player window 248 × 348 (PB-04) | Done 2026-12-03; R-08 decided and mitigated. No tinted background |
| 6 | Packaging: NSIS installer, app icon, WebView2, logs, crash handling, About, clean-machine check | Built 2026-12-03 (plan approved). Clean-machine check pending (Tarek). Placeholder icon until CR-01 |

Each sub-stage gate needs screenshots (incl. one RTL and one dark) and numbers in `docs/verification/stage-5x/`.

## Open risks (details in `docs/TESTING.md`)
| ID | Risk | State |
|---|---|---|
| R-01 | Scroll under 4× CPU throttle | Open, small: Albums +2 points at 8k from the sidebar tree (5C). 5D playlist table (binary rows) matches All Music in like runs; a fully idle-machine run of both is still owed (see stage-5d/numbers.md) |
| R-02 | Moved or renamed files lose favorites in v1 | Accepted for v1 |
| R-03 | Row fetch under scroll load p95 11 ms (prefetch hides it) | Open; re-open if skeleton rows appear in normal scrolling |
| R-04 | First-open file reads: cold-cache scan of 100k files took 720 s (target 45 s); warm 3.8 s | Open. Don't change the scanner; Tarek is checking drive type and a Defender exclusion |
| R-05 | AAC gapless (Symphonia ignores iTunSMPB) | Accepted for v1 |
| R-06 | Opus is "Can't play" in v1 | Accepted; re-open if a user library has `.opus` |
| R-07 | Physical device loss unverified | Open until Tarek's unplug checklist (`verification/stage-4/numbers.md`) |
| R-08 | Now-playing equalizer bars cost GPU time (whole-window composite at 120 Hz) | Mitigated: bars pause when unfocused or minimized and step at about 13 fps; GPU 7.8 % while playing (was 24 %) |

## Decisions made during the build
- Design (in `CLAUDE.md`): D-01 ink primary, D-03, D-04, D-07, 13 type roles, no high-contrast theme.
- B-01 to B-03 (`docs/DECISIONS.md`): no-album-artist albums group by folder + album + year; undecodable tags read as properties only; missing files are flagged, never deleted.
- Build corrections (`docs/design/CHANGELOG.md`): play bar on `surface.panel` with top border; seek fill always accent; Listening view sorts by last played, newest first; lyrics empty-state copy without the `.lrc` hint.
- Registry wins over the prototype when they conflict: context menu in README order (no Edit tags, no Remove from library); search keys Enter opens / Ctrl Enter plays; selection bar replaces the toolbar.
- Build values with no design source: search palette 640, dialog 520, title-bar search 200, volume slider 120.
- Artwork: folder image first, then embedded cover of the first readable track; shown whole (contain), never cropped (approved 2026-12-02). Albums: Grid only, List / Split hidden; Format filter All · FLAC · Hi-Res · Lossy.
- Listening modes: mini player is a separate always-on-top window, 248 × 348 (prototype card, approved over the registry's 420). M mutes in full screen (registry), so the mini player is Ctrl M. Playback position updates 10 times a second.
- Icon addendum: three density glyphs from the prototype, to merge into the sprite in v1.1.
- Search, "Go to album" and "Go to artist" open the album and artist pages (5B / 5C). Favorites, playlists and pins live in the app database only (5D). Delete playlist = toast with Undo (10 s). Alt ↑ / ↓ move rows in playlists, Up next and Pinned (build value). Drag and drop is pointer-based (WebView2 hands HTML5 drags to the native file-drop handler). Customize Home comes with Settings in 5E.
- From 5A on, every user-facing string goes through `src/i18n` (`t()`); Arabic arrives in 5E.
- Opus not playable in v1 (R-06). `image` crate approved for 5B thumbnails.

## Left before v1 ships
- Clean-machine install check (`verification/stage-6/numbers.md` checklist).
- App icon: the files in `docs/design/v1.5/brand/`, copied as they are (1.5 CR-50; the `icons` script is gone).
- **Unsigned installer:** Windows shows an "unknown publisher" (SmartScreen) warning. Revisit code signing if XC-MP is distributed.
- Open risks above: R-01 idle-machine run, R-04 cold scan, R-07 unplug test.
- Arabic strings: native review of all drafts (including `mini.*`, `fs.*`, `lm.*`).
- Customize Home: waits for the v1.1 Settings › Home design.

## Tarek runs himself
- Real-sample scan (`D:\XCMP-RealSample`, read-only) and a cold-cache scan.
- Physical device unplug test (R-07).
- Drive type / Defender exclusion check (R-04).

## Test hooks
Bench builds (`vite --mode bench`, `tauri.bench.conf.json`) expose `__xcmpRunBench`, `__xcmpNavigate` and `__xcmpSetPrefs` for the gate scripts. **Checked 2026-12-02: none of them, and no bench chunk, is in the normal build** (`npm run build` → `dist/`, which `tauri build` embeds); the same search finds them in a bench-mode build. Re-check with: `npm run build` then search `dist/assets` for `__xcmp`.

## The window while developing (`src-tauri/src/dev_window.rs`)
Debug builds and bench builds only (`dev_window::ON`; the bench config turns on the `dev-window` feature). The installer build opens its window as always.
- Opens on the second monitor, never takes the focus. Place and size are written 0.4 s after the window comes to rest, because `tauri dev` kills the app to restart it. Its own file, `.window-state-dev.json`, next to the installed app's `.window-state.json`.
- `XCMP_BACKGROUND=1` (set by `webview-cdp.mjs` and `bench-webview.mjs`): no window of the app can be activated for the whole run, and the main window opens behind the others. Its place goes to `.window-state-test.json`. The scripts tell WebView2 to go on drawing while covered. New code that brings a window forward goes through `src/modes/raise.ts` or `desktop::show_window`: `SetForegroundWindow` is not stopped by the hook.
- With the installed app open, a dev launch on the real library quits with a message instead of bringing that app forward. Quit it, or set `XCMP_DB` to a copy.

## Useful commands
- Dev UI with mock data: `npm run dev` (port 1420; no backend, so actions are disabled).
- Release app for benches and gates: `npx tauri build --no-bundle --config src-tauri/tauri.bench.conf.json`.
- Build the bench tools first (they are not in the installer): `cargo build --release --features dev-tools --bin scanbench` (in `src-tauri`).
- Installer: `npx tauri build` → `src-tauri/target/release/bundle/nsis/`. Bench and gate builds use `tauri.bench.conf.json` and must not ship.
- Backend bench: `src-tauri/target/release/scanbench.exe cold|incremental|search <lib> <db>` (test library `D:\XCMP-TestLib`, throwaway db in a scratch folder; never the user's database).
- WebView bench: `XCMP_DB=<db> node scripts/bench-webview.mjs --only scroll --rates 1,4 --tag <name> --out <dir>`.
- Cover art for files outside the library: temporary entries ask `xcart` by their negative id (`art.rs` `add_loose`, UI `artIdOf`); same source rule and thumbnail files as albums, nothing in the database. Gate: `XCMP_WORK=<dir> node scripts/open-art-gate.mjs`.
- Remove from library (DB v9): `remove.rs` (`remove_tracks`, `add_path` / `add_paths`, `restore`). A removed track keeps its id, rating, favorite and playlist slots in `excluded` / `excluded_slots`; plays stay; track ids are never reused. Files outside every library folder belong to one hidden source (`sources.kind = 'files'`). Gate: `XCMP_WORK=<dir with a COPY of library.db + prefs> node scripts/remove-gate.mjs`.
- Drop adds to library: `dropped.rs` + `remove::add_paths` (files outside library folders go to the hidden source, kept by `scan_loose` on rescans), `src/shell/FileDrop.tsx` (drop plays; on the queue panel it goes to Up next; first run keeps S-01: folders become library folders). Gate: `XCMP_WORK=<scratch dir> node scripts/drop-gate.mjs`; numbers in `docs/verification/drop/numbers.md`.
- Delete file: `trash.rs` (Recycle Bin only; drive type, bin settings and file size are checked first, read-only files are skipped), `remove.rs` `delete_files`. Gate: `XCMP_WORK=<scratch dir> node scripts/delete-gate.mjs` (makes and removes its own copies in `D:\XCMP-TestLib\delete-gate`).
- Gate driver: `node scripts/stage5a-gate.mjs <db>` (pattern for later gates; uses CDP via `scripts/webview-cdp.mjs`).
- Guards: `node scripts/check-styles.mjs`, `npx tsc --noEmit`.

## 1.3 list system (Stage 1.3-L, CR-22)
One row family on the `.tm` engine (`src/pages/all-music.css`): rows 8 px inset, `--radius-md`, no dividers, hover / selected / playing fills, ♥ · plays · time · ⋯ in fixed trailing slots. Density changes height only. Row heights (no new tokens; aliases in `tracklist.css` point at existing tokens with the same values):

| Pattern | Height C / B / Cf | Source |
|---|---|---|
| P1 table, P2 tracklist | 32 / 36 / 40 | `--row-track` |
| P3 artwork list | 44 / 48 / 52 | `--row-settings-min` (`--tl-h-p3`) |
| P4 entity list | 40 / 44 / 48 | `--row-queue` (`--tl-h-p4`) |
| P5 ranked list | 48 fixed | `--control-lg` + `--space-200` (`--tl-h-p5`) |
| H1 header (P1, P4 tables) | 36 fixed | `--control-md` + `--space-100` |

Built 2026-12-17 (gate `docs/verification/1.3-l/`). No new queries in 1.3-L. Bench: `bench-webview.mjs --settle 8000 --size 1920x1079`; the CDP helpers skip the tray menu page (`?tray`).

Host inventory (today → target). **This stage** moves the TrackList hosts and the `.tm` tables; the rest move in the stage named.

| Host | Today | Target | Stage |
|---|---|---|---|
| All Music / Browse › Songs | own engine, `.tm-row` | P1 + H1 (engine kept) | 1.3-L |
| Albums › List | `.tm-row.al-list-row` | P4 table + H1 | 1.3-L (row style), 1.3-Q |
| Album tracklist (`AlbumTracklist`) | SimpleTrackList single | P2 | 1.3-L |
| Artist › All songs (`ArtistTracks`) | TrackList single | P2 | 1.3-L |
| Artist › Top tracks (`ArtistPage`) | SimpleTrackList double | P3 | 1.3-L |
| Playlist (`PlaylistPage`) | TrackList double | P3 | 1.3-L |
| Favorites › Loved & rated (`LovedTab`) | TrackList double | P1 + H1 | 1.3-L |
| Favorites › Overview top rated (`FavoritesPage`) | SimpleTrackList double | P3 | 1.3-L |
| Favorites › Habits recent (`HabitsTab`) | SimpleTrackList double | P3 | 1.3-L |
| Habits top artists / genres (`fv-line`) | own row | P5 | 1.3-F |
| Home rows (`ho-line`) | own row | P3 / P5 | 1.3-H |
| Album peek, Split (`AlbumPreview`, `AlbumSplit`) | `.tl-row` | P2 / P4 | 1.3-Q |
| Queue (`RightPanel` `queue-row`) | own row | P3 | 1.3-Q |
| Browse Artists / Genres / Decades, All playlists (`ar-row`, `pls-row`, `GroupsTab`) | own rows | P4 | 1.3-Q |
| Search (`SearchPalette`) | own rows | P3 / P4 | 1.3-Q |

## 1.3 detail template (Stage 1.3-D, CR-23 / 24 / 25)
Built 2026-12-17 (gate `scripts/detail-13d-gate.mjs`, results `docs/verification/1.3-d/`). Decided by Tek: compact bar built (README open decision 5); Artist Top tracks returns 10 (`details.rs` LIMIT 6 → 10, the only backend change).
- `pages/detail/DetailParts.tsx`: `DetailHeader` gains `byline` (album artist, `t-body-strong`: no 14/500 role, nearest token) and `bandRef`; new `DetailSection` (15/600 heading, muted meta, controls on the end side), `AboutTiles` (label over value, empty tiles dropped), `CompactBar` (zero-height sticky holder at the top of the page; IntersectionObserver on the band inside the page scroll; 56 = `--control-lg` + `--space-400`; `inert` while hidden). `AboutRow` / `DetailCard` stay for Playlist, Genre, Decade, Favorites until their stages.
- Album: Tracks (P2) → [Other versions, 1.3-A] → About tiles → More by (≤ 6) → [Files, 1.3-A]. Sort runs in the page (all rows are loaded): Track order (disc heads only here), Title, Plays, Rating, Last played. Columns turns Rating / Last played off (`prefs.albumHide`). `TLCol` gains `format`, shown only when the album mixes formats.
- W1: on P2 the 760 px gate adds Rating and Last played only where the host lists them (it used to add them everywhere). `ORDER` puts Rating before Last played (E17).
- Artist: Top tracks (P3, 5, Show 10) → Albums (albums + EPs and singles in one grid; Newest / Oldest / Title; Appears on below) → All songs → About tiles. All songs in Album order, or while filtering, loads every block of 200 up front and draws album group rows (`TrackList groupHeads`, 56 tall); other sorts load as they scroll.
- `TrackList` no longer returns `onRange`'s value from an effect (a `false` there crashed React's cleanup).
- Dropped by the CRs (About tiles replace the cards): Album › In your playlists, average rating, listening progress, date added, folder, comment, footer line; Artist › formats, first added, folder, most-played album, favorites count.

## 1.3 album versions + Files (Stage 1.3-A, CR-24 N2 / N3)
Built 2026-12-17 (gate `scripts/versions-13a-gate.mjs`, results `docs/verification/1.3-a/`). Decided by Tek: "Fix tags" not built (README open decision 2); the Files note row offers Show in Explorer (`library_reveal`).
- `src-tauri/src/versions.rs`: `version_key(title)` strips bracketed `(…) […] {…}` or dashed (` - `, ` – `, ` — `) suffixes, outermost first, when they hold an edition word (deluxe, remaster(ed), expanded, anniversary, bonus, live, mono, stereo, vinyl, edition, reissue, 24-bit; Arabic نسخة, مرممة, مباشر, حية, حفلة, ديلوكس), then folds case and accents (`identity::fold`). The label is the stripped text as written; no label → the UI shows "Vinyl rip" when the album's own folder says vinyl, else format · year. A title made only of a suffix keeps it. 25 real titles in the unit tests, Arabic included.
- Versions are computed at query time in `album_extra`: the album artist's other albums (`albums.artist_id`, indexed), compilations excluded, keys compared in Rust. No stored key, no DB change (DB stays v9).
- `versions::album_files(id)`: one row per track (disc, track no., no-number last), file facts and problems. Track problems: NoGenre (no `track_genres` row), NoTrackNo, NoYear, Unsupported, Missing (missing file or offline source). Album problems apply to every file: NoAlbumArtist (`albums.album_artist_id` NULL), MissingArtwork (`album_art.kind = 'none'`; artwork is only stored per album). `AlbumExtra.problems_count` = files with at least one problem. Read-only.
- 100k timing (`album_page_timing`, ignored test, release, on a copy): artist 335 with 216 albums, `album_extra` (now with versions + problems) mean 0.52 ms, max 1.13 ms; biggest album (41 files) `album_files` 0.11 ms. Far under the 100 ms line, so no `albums.vkey`.
- UI `pages/albums/AlbumFiles.tsx`: Other versions cards (cover `--art-sm` 52, the token nearest the board's 48; label; year · tracks · length; format badge; click opens the version). Files: read-only table, H1 hairline header, rows at `--row-track` (density), virtualised on the page scroll like TrackList; path with the folder elided first and the file name whole (`dir="ltr"`, full path in the tooltip; no mono font is bundled, so the path is Plex Sans); Tags shows "OK" or the first problem badge plus "+N" (all problems in the tooltip and for screen readers). Below 760 px of table width Bitrate and Size step out (W1).

## 1.3 Favorites redesign (Stage 1.3-F, CR-28 · N12)
Built 2026-12-19 (gate `scripts/favorites-13f-gate.mjs`, results `docs/verification/1.3-f/`). Decided by Tek: Loved & rated as drawn (artwork rows + H1 header); "Loved, not played in 90 days" stays as the last Habits section.
- Header: `PageHeader` "Favorites" + "n loved · n rated · length · n artists"; From menu (`PlayFrom`) · Shuffle · Play favorites (primary, ink). No band, mosaic, eyebrow, Play next or Add to queue; Loved & rated adds no play buttons of its own.
- Overview: Top rated is P3 without a header, columns Album · Rating · ♥ · Plays · Time; `TrackList.playsWord` makes the plays cell "70 plays" (headerless lists only, opt-in, so Album and Artist tracklists keep the bare number). Heading notes: "n tracks at 5★" (+ "All 5★"), "n this week" (`FavSummary.loved_week`: loved tracks + hearted albums of the last 7 days, two `COUNT(*)`s), "By loved tracks". Recently loved tiles are two lines (title; artist, or "Album · artist").
- Loved & rated: `TrackList.header` puts the H1 header on artwork rows; with it, artwork rows also get the # cell (lead = num · art). The date cell is "loved yesterday" / "rated Dec 10": `LovedView.dates` is now `(id, date, loved)`, `Entry::dated()` says which of the two dates is the later one (ties go to loved).
- Habits draws its own command bar (like Loved & rated) so the period switch and the range sit in the `view` (end) slot. Stat cards: `--surface-raised`, no border, sentence-case labels in `t-meta`, value `t-title-1`. Heatmap: square cells, 5 steps by quarters of the busiest hour (0 = no plays) on neutral tokens `--surface-raised` → `--border-subtle` → `--border-strong` → `--text-muted` → `--text-secondary`, less / more key. Top artists / genres are P5 rows (`--tl-h-p5`): rank · avatar or tag glyph · name / "n albums" · bar (leader ink, others `--border-strong`) · plays ("76 plays" on the leader only, as drawn). Top albums: 6 covers (`habits(…, 6, 4)`; the UI shows 5 artists and 5 genres). Sections have no cards; headings `t-heading` (15/600; the board's 13/600 is off-scale).
- N12 `TopGenre.albums`: `COUNT(DISTINCT album_id)` per shown genre through `track_genres_genre(genre_id, track_id)` + the tracks rowid. 100k timing (`genre_albums_timing`, ignored test, release; the synthetic library has no genres, so the scratch copy was seeded with 40 skewed genres, one album one genre, 15 % with a second): the five biggest genres (56k · 17k · 8.6k · 4.9k · 3.1k tracks) take 20 ms together, run in the async `habits` command off the UI thread. A real library's top genre is rarely half the library; if Habits ever feels slow, store album counts per genre at scan time.

## 1.3 Playlist pages (Stage 1.3-P, CR-26 · N9)
Built 2026-12-19 (gate `scripts/playlists-13p-gate.mjs`, results `docs/verification/1.3-p/`).
- Band: the mosaic stays. Meta is one line, "Made by you · n tracks · length · edited today" (`updated_at`; empty: "no tracks · created …"). Actions are Play · Shuffle · Play next · Add to queue, then pin and ⋯. The Sort button left the band (`DetailHeader.extra` is unused here).
- Tracks is a `DetailSection` ("Tracks", note "n · length"; filtered: "Filtered · n of m"). Its tools: Sort ("Sort: Playlist order"; Custom order is renamed **Playlist order**) · Columns · Filter (`BarFilter`, 120 ms debounce, kept in the nav entry). Rows are artwork rows with Album · "added today" / "added 30 Nov" (the list's self-labelled date cell) · ♥ · Plays · Time. Columns hides Album / Added / Plays and persists them in prefs `playlistHide`, like Album › Columns. Drag reorder, Alt ↑↓ and drop-to-insert need Playlist order **and** no filter. Otherwise rows drag out as tracks.
- Filter: `playlist_order(id, sort: Option<TrackSort>, dir, filter)` (`None` = Playlist order) returns the positions. Matching runs on the in-memory index (`Library::text_matches`: every folded word in title, artists or album, the same text the All Music filter checks), not FTS. A playlist is small next to the library, and this needs no SQL per word.
- Stats (`AboutTiles` with a title): Most played here (cover, title, "n plays") · Top artist (link, "n tracks") · Quality ("12 lossless · 2 Hi-Res · 2 lossy") · Created. A tile with no value drops out. These replace the About row (Top artists, Quality mix bar, Your listening); Last played and Updated are gone ("edited …" is in the meta). N9 `PlaylistExtra.most_played`: `COUNT(*)` of `play_events` per track `IN` the playlist's tracks, top 1 (ties: latest play), then the row by id. A track listed twice counts once. `created_at` was already on `PlaylistInfo`.
- Empty playlist: a glyph tile (`playlist-new`) instead of the mosaic, and only ⋯ in the action row (no pin). A5 empty state: glyph, "No tracks yet", "Drag songs here, or use Add to playlist from any track menu.", Browse songs (secondary, opens Browse › Songs). The empty state is a `data-drop="playlist:<id>"` target, so a drop adds the tracks through the sidebar's handler.
- 100k timing (`playlist_page_timing`, ignored test, release, scratch copy with a 5,000-track playlist and 20k plays on it, median of 5): `playlist_extra` 13 ms; order in Playlist order 3.5 ms; Title + filter "the" 5.9 ms; Plays + two-word filter 7.6 ms. All of these run once per change, not on the scroll path.

## 1.3 list pages + Home (Stage 1.3-H, CR-29 / CR-32 · N4, N5, N8)
Built 2026-12-20 (gate `scripts/home-13h-gate.mjs`, results `docs/verification/1.3-h/`).
- Most played (`most-played`, `src/pages/lists/MostPlayedPage.tsx`): glyph band (`levels`), "Your music", "Counted from your plays", Play · Shuffle · Play next · Add to queue (no pin: pin kinds don't cover list pages). Tracks (top 100) as P5 ranked rows: the new `ranked` TrackList pattern (rank · cover · title / artist · bar · plays; the leader says "n plays", the rest a bare number; bar width is plays / leader's plays; virtualized). Albums and Artists (top 50 each) reuse the Habits ranked rows, now in `src/ui/Ranked.tsx` + `ranked.css`. Period (All time · This year · 30 days) on the Tracks heading, kept in the nav entry. Refreshes on library changes and on the new `play-recorded` event.
- N4 `most_played(period, tz_min)`: the Habits counting rule (`habits::PC`, `TOP_ALBUMS`, `TOP_ARTISTS`). A removed track drops out of Tracks; its plays still count for its album and artists, as in Habits. Ties go to the latest play. New `Period::Year` = since 1 January, local time (`lists::year_start`, civil-date maths, no chrono).
- Recently added (`recently-added`): glyph band (`plus`), "n tracks in the last 30 days · n albums" (+ "file dates" when the whole library has one scan date). Today · This week · Earlier this month by local day, as P3 artwork rows with "added today / 3 days ago / 30 Nov". Sort (Date added · Oldest first) on the first heading. Empty groups drop out. N5 `recently_added(tz_min)` returns `(id, at)` pairs only. A big import can put the whole library here, so rows load 200 at a time around the visible range (`useIdRows` in `SimpleTrackList`, by id through `tracks_rows_bin`).
- Home: Recently played (N8 `HomeData.recent`, the last 8 different tracks, removed ones skipped, "12 min ago" / "3 h ago" / "yesterday") beside Heavy rotation, two columns of at least 420 px each, stacked when they don't fit. Heavy rotation moved to the ranked list rows; its "See all" opens Most played on 30 days (the only entry point, decision 6). New in library "See all" and its "+ n albums" tile open Recently added (they used to open Albums sorted by date).
- `player_shuffle_ids(ids, name)`: Shuffle for an id list.
- 100k timing (`lists_timing`, ignored test, release, `XCMP_BENCH_DB` scratch copy with 20k plays, median of 5): `most_played` All time 17.8 ms (100 · 50 · 50); This year 1.7 ms and 30 days 1.5 ms (the seeded plays are older, so both return nothing); `recently_added` 46.6 ms in the worst case (99,946 tracks in the window); `home_data` with Recently played 35.6 ms. These run once per change, not while scrolling.

## 1.3 Removed from library page (Stage 1.3-R, CR-30 · N6, option A)
Built 2026-12-20 (gate `scripts/removed-13r-gate.mjs`, two passes on a library copy; results `docs/verification/1.3-r/`).
- Option A (Tek, 20 Dec): a page over `excluded`. Nothing is deleted: the files stay on disk and scans leave them out. No countdown, no Empty, no "Deleted in" column. Route `removed`; Browse stays lit, as drawn in E17 `rb`. Opened from Settings › Library sources (Show, which replaces the 1.0 Excluded files dialog) and from the "View" button on the notice after Remove from library.
- Band: trash glyph tile, eyebrow "Library", "n tracks · the files stay on disk", Restore all (confirm with the count). Tracks: removed files whose album is still in the library (or that had none), keyset pages of 200 (`library_removed_tracks`, Recently removed or Title, `excluded_time` index). Albums: albums whose every track was removed, one row each ("artist · n tracks"); Restore brings every file back (`library_restore_albums`). Sort sits on the first heading and orders both sections.
- Rows are no longer library tracks (they can't play), so the page has its own small virtualized list (`RemovedRows`, P3 height `--tl-h-p3`) instead of TrackList: cover · title / "artist · album" · Removed ("4 days ago") · Restore (in the tab order; shows on hover and focus) · ⋯ (Restore, Show in folder via `library_reveal_removed`, which only opens a path on the removed list). A file Restore can't find stays listed as "File not found" for the session, and the notice says so.
- DB v10: `excluded.album_title` and `album_artist`, filled on removal, because the album row and its cover go once the last track leaves. Files removed before v10 show their folder name. Track rows still show the cover when their album is in the library; albums removed whole use missing cover B.
- 100k timing (`removed_timing`, ignored test, release, a copy of the 100k library with 5,434 removed files and 60 albums removed whole, median of 5): `removed_page` 4.8 ms (Recently removed) and 6.9 ms (Title); a Tracks page of 200: 4.5 / 4.7 ms first / next (Recently removed), 7.7 / 9.0 ms (Title).


## 1.3 Smart playlists (Stage 1.3-S, CR-27 · N1)
Built 2026-12-20 (gate `scripts/smart-13s-gate.mjs` on a library copy; results `docs/verification/1.3-s/`).
- Rules are not compiled to SQL (Tek approved, 20 Dec). The in-memory index already holds genres, quality, year, length, rating, date added and album artist for every track, so `smart.rs` checks each rule there. Three small indexed reads fill in the rest, only when a rule needs them: loved tracks (`favorites`), an artist's credits (`track_artists_artist`), plays and last play per track (`play_events_track`, covering). The index's own play columns are only as new as its last rebuild, so play rules read `play_events` live. Matching positions then go through the existing sort order (`Index::sorted`), so every Sort is the All Music sort. No SQL is ever built from rule text and no new index was needed. A SQL compiler tried first scanned the whole tracks table (genre + Hi-Res + added: 23 ms on 100k).
- v1 fields: Genre is / is not (any of the track's tags) · Artist is (album artist or any credit) · Format Hi-Res / Lossless / Lossy (the Browse quality classes) · Added in the last N days / this year · Year is / between / decade · Rating at least N★ / unrated · Loved yes / no · Plays never / at least / at most · Last played in / not in the last N days (never counts as not) · Length longer / shorter than N min. Match all or any. No rules match nothing.
- DB v11: `smart_playlists(id, name, match_any, rules JSON, sort_key, sort_dir, created_at, updated_at, played_at, deleted_at)`. Results are never stored. Delete is soft with Undo, like playlists, and purged at the next start with its pin. Pins use `kind = 'smart'` (no schema change).
- Commands: `smart_list`, `smart_detail` (facts, chip names, mosaic of the first 4 albums in results order), `smart_count` (the editor's live count), `smart_track_ids`, `smart_set_sort`, `smart_create`, `smart_update`, `smart_rename`, `smart_delete`, `smart_played`. `group_track_ids` and `player_play_group` take kind `smart`, so Play from the page, sidebar, pins, All playlists and Ctrl K all name the queue context "Then from <name>". Commands that carry no time zone (group play) use the last one the UI sent ("Added this year").
- Freshness: the page and lists recompute on `library-changed` (scans, removals), on any smart edit, on a love or rating when a rule reads loves or ratings, and on `play-recorded` when a rule reads plays.
- UI: page `smart` (E17 `sm`): band with the AUTO chip on the mosaic, Rule section (chips, match all / any, Sort, Edit rule), Results ("n · updates live", artwork rows with added · ♥ · plays · time, rows by id in blocks of 200). The rule editor is built from Dialog, Segmented, ToolButton menus and number fields, with a genre / artist search picker (`browse_groups` with a filter, 8 hits). It wasn't drawn. Entry points: "New smart playlist…" in the sidebar Playlists tab and the Playlists page header. Smart playlists also appear in the sidebar list (filter glyph), on the All playlists grid (with a filter mark), in Ctrl K's new Playlists group (which also lists plain playlists), and as pins.
- Not in 1.3-S: a Columns button on Results (the board shows one), text "contains" rules, nested groups, "limit to N tracks", and M3U export.
- 100k timing (`smart_timing`, ignored test, release, a copy of the 100k library with 20k plays, median of 5, matching plus sort): genre + Hi-Res + added this year 1.2 / 1.4 ms (sort Added / Title, max 16 ms on the first, cold sort); lossless, 71k tracks: 1.1 ms; never played + longer than 4 min: 5.9 / 4.8 ms; any of loved / 4★+ / played in 30 days: 5.3 / 7.5 ms; artist + decade: 3.9 / 3.4 ms. The target was 50 ms.

## 1.3 sweep (Stage 1.3-Q, E14)
Built 2026-12-21 (gate `scripts/sweep-13q-gate.mjs` on a read-only copy of the real library, 28/28; results, board pairs and numbers in `docs/verification/1.3-q/`).
- Queue: `LiveNowPlaying` is its own accent card (`--surface-selected-playing`, live bars, position) under a "Now playing" caption. "Then from <name>" is one caption line. In Up next the × and grip replace the time on hover or focus (`:has`). History reads `play_history(50)`: `play_events INDEXED BY play_events_time JOIN tracks` (the JOIN drops removed and recycled tracks), newest first, back-to-back repeats of one track collapsed, real repeats kept.
- Album peek: one header line (cover 64 = `calc(var(--art-xs) * 2)`, no 64 art token; `t-title-2`), P2 rows with plays, 2 columns from 600 px of peek width and 3 from 960. The virtual grid's range store only re-renders when a row enters or leaves, so `AlbumPreview.onResize` re-places the rows below through `virtualizer.resizeItem` (before, the next card row drew over a peek that grew after mount).
- Albums List: Album · Artist · Year · Tracks · Length · Format · Plays. `AlbumRow.hi_res` fills the badge in ink only when the badge names one shared resolution (a bare "FLAC" can mix 16/44.1 and 24/96). Split: track count per left row, compact header, the Album page's `AlbumTracks`. Split's fit effect now falls back to the `.workspace` ancestor: opened straight into Split, the shell scroll ref was still empty at mount, the height stayed 0 and the left list rendered every album.
- All playlists: P4 table (mosaic 32, Playlist · Tracks · Length · Updated, Updated is the new default sort). Smart counts never block: `smart_names` (no rules run) draws first, async `smart_list` fills the counts, cached per library / collections / plays version. `PlaysCache` keeps the plays map per (`MAX(rowid)` of play_events, index Arc), so play rules don't re-read 330k events each time.
- Search: two-line rows, initials for artists, kind or time at the end, "Artist · n albums · n tracks" (`NamedHit.tracks`), the selected row shows its kind and an Enter key, footer "↑↓ move · Enter open · Ctrl Enter play"; the Whole library line and the match underline stay.
- 100k (synthetic 99,946 tracks, 331,805 play events, release): `play_history(50)` 0.91 ms median; `smart_names` (8) 0.13 ms; `smart_list` (8, counted) 32 ms, async; play rules 2–11 ms after the cache (55–65 ms before). Scroll (`bench-webview.mjs --page albums-list|albums-split`): 1× steady 16.7 ms with no long frames on both; under 4× throttle both are heavier than All Music at 1,000–3,000 px/s (p50 33–67 ms), because their rows are not memoized. Not changed by 1.3-Q; a follow-up.

## 1.3 hardening (Stage 1.3-T)
Built 2026-12-21 on `1.3/hardening`; numbers in `docs/verification/1.3-t/numbers.md`.
- **Albums List and Split rows:** a rows layer (`ListRows`, `SplitRows`) is the only part that subscribes to the range store. Rows are `memo` with one stable handler object (refs to the latest props), and the range store chunk is 8 (was 1). Rows sit at `index × rowH`: both lists have one row height. Under 4× throttle at 100k both now hold 16.7 ms like All Music; before, List was 33–67 ms and Split 33–50 ms at 1,000–3,000 px/s.
- **Bench note:** a run started while another app instance is still closing can time out at start, or read slower (Split 33 ms at 3,000 px/s). Pause between runs.

## 1.4 data safety (Stage 1.4-A)
Built 2026-12-21 on `1.4/data`; gate `scripts/data-14a-gate.mjs` (18/18), numbers in `docs/verification/1.4-a/numbers.md`. Change request approved by Tek (21 Dec, "Go as planned"): Settings › Library gets the group "Your data" with Export… and Restore… (existing Settings rows and secondary buttons, the in-app confirm; no new tokens).
- **Daily backup:** `repair::launch_backup`, on its own thread after start-up: `<db folder>/backups/library-<stamp>.db`, the first launch of each day (UTC), last 3 kept, written as `.part` and renamed when complete. A folder of its own so it never prunes the pre-migration / repair `library.db.bak-*` copies. Off for throwaway libraries (`XCMP_DB`) unless `XCMP_BACKUP=1`.
- **Export / restore:** `userdata.rs`. Format `xcmp-userdata` v1: `tracks` (path, title, artist, album, length) and everything else pointing at it by position; playlist and smart pins point at the playlist's position in the file. Restore matches by path, then by folded artist + album + title with a length within 1 s (exactly one candidate, else none). It only adds: favorites and pins `INSERT OR IGNORE`, a rating only where the track has none, a playlist or smart playlist only when none of that name exists (counted as kept), a play only when that track has no play at that moment. Preview runs the same apply in a transaction that is rolled back. After a restore: index rebuild, favorite sets reloaded, smart plays cache cleared, `library-changed` and `collections-changed` with `what: "all"`.
- **Not in the file:** removed files (Removed from library) and plays of files removed for good; queue and window state.
- **Moved / renamed files (R-02):** `scan.rs`, after the A9 folder re-link. Candidates: tracks of the scanned source the walk did not find, and tracks already missing anywhere, by size (minus those A9 took). After reading, a new file takes a candidate only when exactly one has its length and tag key (`userdata::tag_key`); each candidate once per scan; a linked old row is not marked missing. Runs only when a scan finds new files. Stat: `moved`.
- **Gate hooks (bench builds only):** `window.__xcmpGatePick` answers Export / Restore's file dialogs (native dialogs can't be driven; patching `__TAURI_INTERNALS__.invoke` does not take). The helper used to attach to the tray window now and then while it was still at `about:blank` (empty page, start-up timeouts); since 1.4-B it takes only the main window and fills `window.__xcmpErrors`, which the gates read but nothing set before.

## 1.4 hearts survive a retag (Stage 1.4-B, R-02b)
Built 2026-12-22 on `1.4/retag`; gate `scripts/retag-14b-gate.mjs`, numbers in `docs/verification/1.4-b/numbers.md`. No UI, schema or dependency change.
- **Following (`carry.rs`):** album hearts and pins are stored under the grouping key, artist ones under the folded name. `scan::write_track` notes, for every file read again, which album and artists the track left and joined (`Caches.carry`). After `repair::cleanup`, `settle` moves the heart (date kept) and pin (position kept) of an album or artist that is gone to the one that took more than half of the tracks that left it in this scan. Still there, or no majority: nothing moves. The target's own heart or pin wins. Covers folder scans, moved files, dropped files and files added again.
- **Artists** are paired by tag order, only when as many names were gained as lost. An album artist that becomes one of the track's several existing artists ("A / B" to "A") is not a rename.
- **Album text (`refresh_albums`):** an album found by its key kept the title, artist and year of the first file ever read, so a Picard-tagged album never showed a corrected title. The row now takes the new text when more than half of the album's tracks were read again and agree. Runs before cleanup, so an old artist name is freed.
- **In memory:** `Library::rebuild` reloads `FavSets` (hearts, album rating averages). `collections-changed` / `pins` is sent after a scan that read files again.
- **Export:** `albums` lists the tracks of loved and pinned albums (still format v1; older files restore as before). Restore uses the album's key when it exists, else the album holding more than half of its matched tracks. Needed for `fa:` / `dir:` keys, which contain the folder. An album or artist that is not in the library is no longer added or counted. A restore also clears the UI's per-session heart and rating overrides, which could hide what it had just restored.

## 1.4 M3U playlists and .lrc lyrics (Stage 1.4-C)
Built 2026-12-24 on `1.4/m3u-lrc`; gate `scripts/m3u-14c-gate.mjs`, numbers in `docs/verification/1.4-c/numbers.md`. No schema change or new crate (one more `windows-sys` feature, `Win32_Globalization`).
- **Export (`m3u.rs`):** UTF-8 `.m3u8`, `#EXTINF` with length and "Artist - Title". Paths are relative (`/`) on the same drive, absolute otherwise. "Export as M3U…" is in the menus of playlists and smart playlists (sidebar, Playlists page, their own pages); a smart playlist writes the tracks it holds now.
- **Import:** path first, then the longest shared end of the path (`pick`): artist folder + album + name is enough; album + name needs the length to agree or a name that is unique in the library; the name alone needs both. A length off by more than 2 s rules a track out. Two equal candidates match neither. Entries not in the library are skipped and counted; nothing found makes no playlist. A taken name gets a number.
- **Reading** (`decode`, `entries`) is shared with Open with: UTF-8, UTF-16, else the Windows code page; `file://` addresses with any escape; `..` resolved.
- **Lyrics (`lyrics.rs`; the result has a kind since 1.4-Q):** `Song.lrc` next to `Song.flac`. Timed wins over plain; on a tie the tags win. Word times (`<00:12.34>`) are dropped.
- **Favorites:** the "Nothing loved or rated" page shows only when no album or artist is loved either; Loved & rated then says "No loved or rated tracks yet".
- File dialogs go through `src/library/file-dialog.ts` (gates answer them with `__xcmpGatePick`).
- **Toasts:** `pushInfoToast({ failed: true })` shows the warning mark. All failure messages used to show the success check.

## Cleanup phase 1 (data safety, right tracks)
Built 2026-12-25 on `cleanup/1-data`; gate `scripts/select-c1-gate.mjs`, numbers in `docs/verification/cleanup-1/numbers.md`. No schema change or new dependency.
- **Selection (`src/ui/tracklist/selection.ts`, pure):** `TrackList` takes `keys` (one per row, loaded or not) instead of a count: the track id, or in a playlist the item position, together with `content` (track ids by position). `reconcile` runs while rendering. A page that moves its own items calls `api.place(content, keys, row)` before the change arrives.
- **Songs (`AllMusic.tsx`)** selects by id; the focused row and the Shift anchor are found again in the next view with `library_follow`. Since M16 the list does this (see M16 below).
- **Targets of an action (`src/library/track-state.ts`):** `targetStates` uses the rows when all are loaded, else `track_states` (one byte per id). Never filter a selection by loaded rows.
- **Views hold track ids,** not index positions (`library.rs`, `albums.rs`, `artists.rs`), about 0.8 MB per 100k view, 4 views at most. A row that is gone comes as id 0 and is `undefined` in the frontend.
- **Smart rules** carry `name`; the id is looked up again on each index. **Upgrades:** `db::STEPS`, one transaction per step.
- **Scan:** `root_problem` before and after the walk; tracks under an unread folder are left as they are.

## Cleanup phase 2 (2026-12-25)
- **Loads are numbered** (`audio/engine.rs`): every play, seek and stop gets a number and the decoder's markers carry it. The control thread drops the markers of an earlier load, so a late "end" can't stop a track that has just started. `Event::Ended` also names the play it follows.
- **Paused output** (`audio/output.rs`): a flush is taken over and `played` stored while paused; no sample is used up.
- **One writer** (`player.rs`, `xcmp-player-saver`): counted plays, the queue (only when `queue_dirty`) and the position go through one thread and one connection. A busy library is tried again; quitting waits up to 8 s (`save_session`). Closing to the tray does not wait.
- **Open with** (`open.rs`): `play_opened` starts the file, `fill_opened` reads the rest on the same thread and drops it when the context has changed (`Queue::is_context`). Next, or the end of a short file, before the list is in waits for it.
- **Multi-channel check** (`channels.rs`): once per source, session key `channels:<source id>` (`done`, or the last track id checked), after the boot scan and the tag re-read. Reads audio properties only, skips MP3, resumes, waits while scanning is paused. A source that is offline is checked at a later start. Sources added now are marked done when added.
- **Seek bar** (`library/seek.ts` rules, `library/use-seek.ts` hook): used by all four bars. `player.seek` holds the shown position until the engine confirms it, 3 s at most.
- Gate: `node scripts/cleanup-2-gate.mjs <fixtures>`; numbers in `docs/verification/cleanup-2/numbers.md`.

## Cleanup phase 3 (2026-12-26)
- **Lanes (`lanes.rs`):** every command has one. Window: calls that need the window thread. Player and Write: first in, first out, one thread each. Pool: reads, side by side. A new command must be given a lane there.
- **Late replies:** pages use `src/library/latest.ts` so a reply to an older request is ignored.
- **Writes:** `db::open` waits up to 30 s for the lock and transactions start as Immediate. Lock order: `user_data`, then `writer`, then `favs` / `reader`.
- **Rebuilds (`library.rs`):** one runs, requests made meanwhile share the next one.
- **Quiet scans:** `ScanStats.changed` decides whether an index is built and `library-changed` is sent. `scan-ended` is always sent; covers refused during the scan ask again then.
- **Player and engine:** `asked_for()` is the track of the last command, which may not sound yet; act on that one. `queue_view` copies the ids under the lock and reads the rows after it.
- **At rest (`audio/engine.rs`):** the control thread sleeps up to 1 s and the decoder up to 250 ms; a command wakes both. A new flag that a callback sets must be bearable that late, or keep the engine awake.
- **Up next** over 80 rows is virtual (`src/shell/up-next.ts`); the focused row is always drawn.
- Gate: `node scripts/cleanup-3-gate.mjs <db copy>`; numbers: `scripts/cleanup-3-measure.mjs` and `docs/verification/cleanup-3/numbers.md`.

## Cleanup phase 4 (2026-12-26)
- **Open drawers (`src/shell/drawer.ts`):** one per page and grid, by album id, in memory. A grid takes part when it gets a `drawer` key; its last height holds the place until the album has loaded. "More by" on the album page has none.
- **Lit sidebar item:** `navSection(page)` in `src/shell/nav-section.ts`, for the sidebar and the narrow rail.
- **Failed loads and actions (`src/library/loads.ts`):** lists load blocks through `BlockLoads` (each block once, three retries, then the next scroll asks). A command the user asked for goes through `act` (`player.ts`): a failure shows the toast and is still thrown, so a success message after it does not run. Seek and volume are left out. Actions with their own error message don't use it.
- **Covers offline (`art.rs`):** when the album's folder can't be reached, the thumbnail is served under the size and date it was recorded with, and "no cover" is never recorded.
- **Browser preview (`npm run dev`):** only the generated library (`worker.ts`, `generate.ts`) is left. Nothing plays there.
- **Saved views of Songs:** their menu left the screen in 1.1 and its code is gone now. Views already saved stay in the prefs file, unused.
- **Pausing a scan** had no button left; the command is gone. `scan_source` still takes the flag.
- **`XCMP_TEST_PANIC`** works in debug builds only: `stage6-gate` needs `XCMP_EXE` set to one for its panic check.
- Gate: `node scripts/cleanup-4-gate.mjs <db copy>` (bench build).

## M16 · Songs on the shared list (2026-12-26)
- **`TrackList` with `big`** is for lists whose page can't hold every id (Songs): a row count, a lookup of ids by row, and the selection as "these" or "all except these" (`selection.ts`, `all`). The page owns that state. `onMenu` and `onDragStart` then get no ids; the page works them out.
- **Columns (`ui/tracklist/columns.tsx`):** a list draws a `ColumnSet`. The other lists pick from the table there; Songs brings its own (`pages/songs-columns.tsx`) with sort, resize, fit and move in the head. The saved format in `prefs.allMusic` is unchanged (`scripts/tests/songs-config.test.mjs`).
- **Album heads (`groups`)** are drawn on demand; a row's place is found by binary search over the album starts.
- **`version`:** Songs passes its view. A new sort with the same row count redraws only through it.
- **Keys and buttons in a list:** a button in the Tab order keeps its Enter and Space; buttons inside rows have `tabIndex={-1}` and leave the keys to the row.
- **Loading rows** of a big list carry `data-row`, so a gate can tell a row that is loading from one that is missing.

## Quality counts and the Loved & rated filter (2026-12-26)
- **Counts** are `[all, lossless, hi-res, lossy]`, from the in-memory index: `AlbumViewInfo.quality_counts` (albums, within scope and source), `GroupPage.quality_counts` (tracks, for Songs), `LovedView.quality_counts`. Unknown formats are only in "all"; a mixed album is in every class it has a track of, so album classes can add up to more than "all".
- **`favorites_loved` takes `quality`** (0 to 3). `counts` (Show) is under the active quality, `quality_counts` under the active chip, and `all` is every loved or rated track (the N of "n of N").
- **Memory:** `NavEntry.lovedQuality`, per history entry, like `chip`. Browse, Genre and Decade share their own quality in `browse-state`.
- Gate: `XCMP_WORK=<folder with a library.db copy> node scripts/quality-gate.mjs` (bench build, about 40 s); results in `docs/verification/quality-counts/`.

## 1.3.1 release tests (2026-12-27)
- **Browser menu:** `src/browserMenu.ts` stops WebView2's own right-click menu everywhere except text fields. Anything with its own menu still handles `contextmenu` itself.
- **A page that reloads by itself:** `Page.frameRequestedNavigation` comes only from the page (`location.reload()`). A reload with only `Page.frameStartedNavigating` was started by the browser. `Tracing.start` over CDP with `navigation,ui,toplevel,content` shows the Windows message it ran in.
- **Restore and names:** `userdata.rs` `same_name` pairs each playlist in the file with at most one here: same name and creation date first, then the oldest of that name.
- **Gate data made from Claude Code:** copy `library.db` alone, with XC-MP closed. The Claude app can show an old private `library.db-wal` over the real file, which looks like a damaged database.
- **Gates side by side:** give each its own `XCMP_PORT`, 10 apart (some gates use the next port too).

## 1.4-X fixes (2027-01-01)
- **Selection is off for the whole app** (`base.css`, `body`); only `input`, `textarea` and `[contenteditable="true"]` take text. Don't add `user-select` per component. Something worth copying gets a button: `ui/CopyPath.tsx` (`PathWithCopy`, `CopyPathButton`).
- **`.workspace` is its own stacking context** (`isolation: isolate`): a `z-index` in page CSS only orders things inside the page. Drawers, menus and dialogs are always above it.
- **`.shell` has one column, `minmax(0, 1fr)`:** content can never widen the app, so tables measure the real width and drop columns.
- **Resize handles** keep their 8 px during a drag; the handle holds the pointer, `:active` draws its line, `.shell[data-resizing] *` sets the cursor.
- Gate: `XCMP_WORK=<folder with a library.db copy> node scripts/fixes-14x-gate.mjs` (about 50 s; `XCMP_ONLY=layout` or `text` for half). Made for the bench build, so far run only on a debug build with the dev server (`XCMP_EXE`): start the server after the last edit, because an edited module is served under a second address and the script would drive the wrong copy.

## 1.4-P player bar and title bar (2027-01-01)
- **The player bar is one flex row.** `.pb-right` is `display: contents`, so its controls are items of the row. The seek bar has a least width per window width (`--seek-min` from `data-seek`, steps in `breakpoints.ts`). When it gets there, `.pb-volume` shrinks first (factor 1000), then `.pb-now`. `.pb-volume` needs its explicit minimum: the browser otherwise counts the slider's full length and Now playing shrinks first.
- **Shuffle and repeat** (`ModeButton`): hidden pills with every word hold the slot's width, so nothing moves when the state changes. No `aria-pressed`: the name says the state.
- **Queue button:** pressed only while the panel is open on the Queue tab (`queueShown` in `Shell.tsx`).
- **No token for 320:** the search field is 8 × `space-1000`, down to 5 ×.
- Gate: `XCMP_WORK=<folder with a library.db copy> node scripts/player-14p-gate.mjs` (about 40 s; `XCMP_ONLY=widths` or `use` for half). Same two ways to run it as the 1.4-X gate.

## 1.4-Q queue, info, lyrics (2027-01-02)
- **Row format:** each row ends in u16 disc · u16 track number (0 = none). Encoder `encode_rows` (`library.rs`), decoder `src/library/rows.ts`, and `scripts/tests/fixtures/rows.hex`, which the tests of both sides read: change all three in one commit. After a change the failing Rust test prints the new bytes.
- **`Row` has the numbers**, so `AlbumTrack` in Rust is gone: a flattened row with its own `disc` would write the key twice.
- **`track_lyrics` gives a kind** (`lyrics::Found`): `lyrics` with the data, `instrumental`, `none`, `error`. Lyrics in one place win over trouble in the other. A file that is gone is an `error`; a track that is not in the library is `none`. Tags get the scanner's second, more forgiving try, so a playable song with odd tags is not an error.
- **lofty has two lyrics keys:** Vorbis and MP4 lyrics are `Lyrics`, ID3 `USLT` only `UnsyncLyrics`. Ask for both.
- **UI (part 2):** `src/shell/queue-parts.tsx` is shared by the panel and `src/modes/FsQueue.tsx`: `RepeatOneNotice`, `playUpNext`, and `useRowKeys` (rows marked `data-q`, one tab stop, the focus goes to the first row after a play redraws the list).
- **Full screen: the keys work only while the focus is inside the dialog.** Anything that removes a focused element there must put the focus somewhere. React sends no blur for an element it removes, which is how the code can tell.
- **Synced lyrics** stop following only on the user's own input (wheel, touch, scroll bar, keys), never on a scroll event: the app's own scrolling sends those too.
- **Info › Position** waits for the album head, so it does not change from "Track 1" to "Disc 2, track 1".
- Gate: `node scripts/queue-14q-gate.mjs` (about a minute; `XCMP_ONLY=queue|lyrics|looks`).
- `scanbench search` times `rows_bin` (rows and their binary form) since this stage; before, only the rows.

## 1.4-L lists and pages (2027-01-02)
- **Resume (N17):** `resume_at` in `home.rs` is the one rule for Home and the album page (`album_resume`). It gives the track's id; always play by id, the place in the album is only for the words.
- **Main button:** `src/pages/albums/album-play.ts` (pure). "In the player" = the loaded track's album, in a list named like the album, because the queue keeps only a name. So a playlist named exactly like the album counts as the album, and after a retag of the title a playing album shows Play until it is started again.
- **One-line rows:** `src/pages/detail/use-fold.ts` says how many buttons go into ⋯. Its `key` must change with everything that changes the buttons' text.
- **Grouped Songs:** the Album column is left out on screen only (`useSongColumns(cfg, grouped)`); `cfg.cols` keeps it. Moving a column steps over hidden ones. Disc count and heading format come from `albumHeads`, so numbers wait for the head.
- **Most played** is one component (`MostPlayedLists`) in the page and the Favorites tab. Its period is `NavEntry.period`, no longer `tab`.
- Gate: `node scripts/lists-14l-gate.mjs` (about a minute; `XCMP_ONLY=album|lists|light|dark`). `favorites-13f` and `home-13h` take `XCMP_EXE` too; with a debug build start Vite with `VITE_BENCH=1`, they need its hooks.

## 1.4-F find (2027-01-02)
- **Open an album at a song (N18):** `navigate("album", { albumId, focusTrack })`. The list shows it once (`TrackListApi.show`) and forgets it, so Back returns to where the page was left.
- **Genres in the search (N16):** `genre_hits` counts only the matching genres. Don't use `groups_of` there: its cache goes with the index, so the first search after every scan would group the whole library.
- **Words the trigram index can't answer** go to memory (`in_memory_only` in `library.rs`): CJK, Hebrew and Arabic. SQLite keeps Arabic vowel marks in the index, `fold` drops them.
- **Text rules** of the palette are in `src/shell/search-text.ts` (pure): folding, ranking as Rust does it, recent searches (`recentSearches` in the preferences, not in Export).
- **The pointer selects a row only when it moves.** Rows also pass under a still pointer while the arrows scroll the list.
- **With the dev server, Back to an album starts at the top:** React StrictMode mounts twice and the list then resets the scroll. Builds restore it. Check scroll positions on a build.
- Gate: `node scripts/find-14f-gate.mjs` (about a minute; `XCMP_ONLY=results|recent|light|dark`). `sweep-13q` and `smart-13s` take `XCMP_EXE` too (Vite with `VITE_BENCH=1`); side by side, give each its own `XCMP_PORT`.

## 1.4.0 release tests (2027-01-02)
- **Testing the installer's own app:** it has no test hooks. `XCMP_RELEASE=1` makes `webview-cdp.mjs` find `setPrefs`, `navigate` and `openSettings` in the page's code through the debugger and give them the bench names. They are found by their shape, so a rewrite of one of the three stops with "release hooks not found": update `FIND`. `__xcmpT` and `__xcmpFormatDate` are not there.
- **The exe in the installer is not `target/release/xcmp.exe`:** the bundler changes a few bytes. Unpack the setup file with 7-Zip into a scratch folder and test that one. Don't run the setup: it replaces the installed app.
- **Every app gate takes `XCMP_EXE`**; `csp`, `modes` and `stage6` take `XCMP_WORK` (the folder with `d5.db`).
- **`stage6` needs a debug exe and `npx vite --mode bench`**, by itself: a cold dev server beside another gate is too slow for it.
- **Test windows open at full size since PR 53**, so the queue panel is docked and may be open already. A script that wants it open must look at `aria-pressed` first.
- **`scanbench` paths:** pass the source folder as the database has it (`D:/XCMP-TestLib/Music`, forward slashes). Another spelling is a second library and reads every file. For `cold` followed by `verify` use `D:\XCMP-TestLib`: with forward slashes `verify` matches no path and compares no tags (`checked: 0`). `playtest` wants the folder above: `D:\XCMP-Fixtures`.
- **Lines no stage gate covers:** `node scripts/rest-14r-gate.mjs` (about 20 s).

## 1.5-L logo and file icons (2027-01-02)
- **Icons** are byte copies of `docs/design/v1.5/brand/`. About imports its two PNG files from `src/assets/brand/`; the 256 px one loads only above 200 %.
- **Check:** `scripts/about-15l-gate.mjs` (real app, empty library).
- **File icons** are bundle resources: `icons/file-types/*.ico` → `$INSTDIR\file-icons\`. Tauri's template copies them before `NSIS_HOOK_POSTINSTALL` and deletes them and the folder on uninstall.
- **`XCMP.Audio` / `XCMP.Playlist`, never remove:** the class must stay registered, and stay on the type's "Open with" list where `UserChoice` names it. Without the list entry Windows drops the choice and asks again. `hooks.nsh` only reads `UserChoice`.
- **Check after any change to `hooks.nsh`:** run "File types check" by hand in GitHub Actions. It installs for real and refuses to run anywhere else. Windows hides its "Select a default app" window from automation, so the script finds the button by its pixels (1024 × 768, 100 %); the screenshots are kept as `screens`.

## 1.5-P player bar and pins (2027-01-02)
- **Bar widths:** `--seek-min` and `--vol-w` per width on `.shell[data-seek]` in `shell.css`. Now playing shrinks first (`flex-shrink: 1000`), then the volume. `--lost-room` is the width of "No output", set by `PlayBar.tsx`.
- **The times** hold an invisible copy of the whole length (`.pb-time-room`), so the seek bar never changes while time passes.
- **Output types:** cpal says "unknown" for HDMI and digital outputs, so `output.rs` reads the form factor from `HKLM\…\MMDevices\Audio\Render\{guid}\Properties` (read only). Ids look like `wasapi:{0.0.0.00000000}.{guid}`. `player_outputs(chosen)` puts a chosen device that isn't connected first, `missing: true`.
- **The open picker asks Windows once a second.** What a row shows is in `src/library/devices.ts` (pure, tested).
- **Playing marker:** `<BoxArt now>` or `<ArtBars>`. The parent must be `position: relative`, or the veil covers the page.
- **Device icons** go into the sprite from `docs/design/v1.5/brand/device-icons/` (`npm run gen`).
- **Gate:** `XCMP_WORK=<folder with library.db and library.art> node scripts/player-15p-gate.mjs` (debug build and dev server, about a minute; `XCMP_ONLY=picker-en,pins-5`). Its run folders go to the temp folder and are deleted. Don't copy `library.art` per run: thousands of small files. Scripts must load modules by the address the page used (`performance.getEntriesByType("resource")`): after an edit Vite serves a second copy.

## 1.5-M Ambient (2027-01-02)
- **State:** `fs.amb` in `modes.ts` holds where Ambient goes back to (`"fs"` or `"app"`). `openAmbient(true)` is the start by itself: it doesn't change the last mode used.
- **Leaving:** `ambient-input.ts` listens on `window` in the capture phase and stops what it uses, so nothing reaches the page behind. It leaves on the click, not the press, and swallows the rest of a held key or a wheel turn. A modifier leaves when let go: Shift F11 is one key.
- **Ground:** `ambient-ground.ts` draws the cover into a 192 x 108 canvas, blurs it once per song, and adds a dark layer as strong as the lightest pixel needs for the weakest text (`text-secondary`, 4.5:1 with some room). The page only scales the canvas. The cover is read with `crossOrigin` from its own address (`&amb=1`): an answer cached without CORS can't be read.
- **End of the queue:** the engine has no track then; Ambient keeps the last song itself and closes only when nothing can play.
- **N23:** `ambient.rs` holds one power request for the process. The page says what it wants (`ambient-host.ts`, `useAwake`); Rust holds the request only while the main window is shown and not minimized (`refresh`). WebView2 doesn't tell the page when its window goes to the tray: `visibilityState` stays "visible". A lost output counts as not playing, also where the engine still says "playing" (a missing output chosen while music plays).
- **A Latin title in Arabic:** Chromium puts the "…" of a clamped, right-aligned line past the edge; the box has room there (`ambient.css`).
- **Hidden players stand still:** `useSeek(ms, still)` for the play bar and the full-screen player while Ambient is over them.
- **Gates:** `XCMP_WORK=<folder> node scripts/ambient-15m-gate.mjs` (about a minute), `scripts/ambient-hour.mjs` (70 minutes; `XCMP_MINUTES=1` to try it). Don't edit `src/` while the hour runs: the page would reload.
