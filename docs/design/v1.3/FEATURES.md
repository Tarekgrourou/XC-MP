# XC-MP 1.3 · Feature inventory: what needs real development

Checked against `main` at **30016b5** (17 Dec 2026). For every section on the two boards, this says what already exists in the code, what is UI work only, and what needs **backend, data, logic or integration** work. Rust paths are under `src-tauri/src/`, frontend paths under `src/`.

**Legend**
- **UI**: frontend only. The data and commands already exist.
- **BE**: new or changed Rust: a query, a command, a field.
- **DB**: schema change (needs a `SCHEMA_VERSION` bump in `db.rs` and a migration).
- **JOB**: background work: a scan hook, a purge or a recompute.
- **DECIDE**: Tek has to decide before it is built (see README › Open decisions).
- **S / M / L**: rough build size.

## 1 · Summary: the work that is not just UI

| # | Feature | Where | Type | Size | Notes |
|---|---|---|---|---|---|
| N1 | **Smart playlists** (rules, live results, AUTO chip, rule editor) | E17 Smart playlist | **DB · BE · JOB · UI** · DECIDE | L | All new. A rules model, rules compiled to SQL, results kept current after scans and rating or love changes, and a rule editor dialog. ROADMAP lists it under "Next" with a ◆. |
| N2 | **Album › Other versions** (Deluxe, Vinyl rip, Remaster…) | E17 Album | **BE** (+ optional DB) | M | Nothing groups versions today. Needs a version key (normalised title + album artist), a query, and a label from the title or folder suffix. |
| N3 | **Album › Files section** (path, format, bitrate, size, tag problems) | E17 Album · scrolled to Files | **BE · UI** · DECIDE (Fix tags) | M | The file facts exist in `tracks`. The tag-problem rules are new: no genre, no track number, no year, missing artwork, no album artist. "Fix tags" needs a tag editor, which is on hold. |
| N4 | **Most played page** (Tracks · Albums · Artists, period dropdown) | E17 Most played | **BE · UI** + new route | M | `habits.rs` already counts plays per period for artists, albums and genres. This adds top tracks and a paged query for a full page (top 100 / 50 / 50). |
| N5 | **Recently added page** (Today · This week · Earlier) | E17 Recently added | **BE · UI** + new route | S | A track query on `tracks.added_at`, grouped by local day with the `tz_min` logic from `home.rs`. Home only has albums today. |
| N6 | **Recycle Bin page** (Restore all, Empty, "deleted in N days") | E17 Recycle Bin | Option A: **UI** + new route · Option B: **BE · JOB** · DECIDE | S / M | This conflicts with today's model. Remove from library puts tracks in `excluded` for good, and `remove::excluded_list` and `remove::restore` already exist for Settings; Delete file uses the Windows Recycle Bin. A 30-day countdown needs a new purge job. My recommendation is a "Removed" page over `excluded`, with no countdown. |
| N7 | **Folder page** (subfolders, files, "watched") | E17 Folder | **BE · UI** + new route · DECIDE | M | New. Builds a folder tree from `tracks.path` under each source. The ROADMAP lists "Folder view" under Later. |
| N8 | **Home › Recently played** (8 rows, "12 min ago") | E14 Home | **BE · UI** | S | `HomeData` has no recent plays. Needs the last 8 distinct tracks from `play_events` (removed tracks skipped). |
| N9 | **Playlist › Stats** (Most played here, Top artist, Quality, Created) | E17 Playlist | **BE (small) · UI** | S | `PlaylistExtra` already has `top_artists` and the hires, lossless and lossy counts. It needs `most_played` (track and plays) and `created_at`, which is in `playlists`. |
| N10 | **One list component: patterns P1–P5** | E14 all | **UI refactor** + prefs migration | L | Merges `TrackList` and `SimpleTrackList` with the per-page rows. Density becomes height only, which fixes the CR-18 `[data-compact]` override bug. Includes the W1 adaptive columns. |
| N11 | **Browse default columns** (default becomes # · Title · Artist · Album · Format · Plays · Time) | E14 Browse | **Prefs migration** | S | Code check (Claude Code, 17 Dec): today's default is Artist · Album · Year · Format. So Year leaves the defaults (stays in Columns) and Plays joins. Migrate only users whose saved set still equals the old default. |
| N12 | **Habits › Top genres second line** ("19 albums") | E17 Habits | **BE (small)** | S | `TopGenre` has no album count. Top artists already carry album counts in `ArtistRow`. Check before adding. |
| N13 | **Compact bar on scroll** (cover 32, title, Play) | E17 every detail page | **UI** · DECIDE | S | Layout rule L1.1 says the command bar is not sticky. This is a different element and needs Tek's confirmation. |

Everything else on the boards is UI on data that already exists (section 3).

## 2 · Backend and data detail for the new work

### N1 · Smart playlists
- **DB (v10):** `smart_playlists(id, name, match TEXT 'all'|'any', rules TEXT /*JSON*/, sort TEXT, limit_n INTEGER NULL, created_at, updated_at, played_at, deleted_at)`. Keep them apart from `playlists`: their items are never stored. Pins: add `kind='smart'` to `pins`.
- **Rule fields (v1, DECIDE the list):** genre is or is not · format, sample rate or bit depth (Hi-Res, lossless, lossy) · added within N days · year or decade range · rating ≥ N · loved · plays (= 0, ≥ N) · last played before or after · artist or album artist is · duration range. Each field compiles to a parameterised SQL fragment over `tracks`, joined with `track_genres`, `favorites` and `play_events` aggregates. Never build SQL from strings.
- **Commands:** `smart_create`, `smart_update`, `smart_delete` (soft, Undo like playlists), `smart_detail`, `smart_count` (live count while editing), `smart_rows_bin(id, start, n)` (keyset paged like `playlist_rows_bin`), `smart_track_ids` (Play, Shuffle, Add to queue).
- **JOB:** results are not cached. They run on open and refresh when the library-changed event fires (scan end, rating, love, remove). Check a 100k-track library stays under about 50 ms per page. Add indexes if `EXPLAIN` shows scans: `tracks(added_at)`, `tracks(rating)`.
- **UI:** detail page (D1 band: mosaic with AUTO chip, sections Rule · Results), rule editor dialog, "New smart playlist" in the Playlists page header and the sidebar Playlists tab. No drag reorder; the Sort menu only.
- **Integrations:** the queue context label "Then from Drone, 24-bit"; the taskbar and SMTC need nothing new. Do not export them to M3U in 1.3.

### N2 · Album versions
- **Rule:** two albums are versions when their album artist matches and their titles match after normalising. Normalising strips bracketed or dashed suffixes such as *Deluxe, Remaster(ed), Expanded, Anniversary, Bonus, Live, Mono, Stereo, Vinyl, 24-bit*, then applies the case and accent fold. The version label is the stripped suffix, else the format plus year ("Vinyl rip" comes from a folder named "…[Vinyl]").
- **BE:** `album_versions(id) -> Vec<AlbumRow + label>`, or add `versions` to `AlbumExtra` in `details.rs`. Compute at query time. If it is slow at 100k, add `albums.vkey TEXT` (DB) filled by the scanner, with an index.
- **UI:** compact version cards (cover 48, label, "year · N tracks · length", format badge). Click opens that album. Hide the section when there are none.

### N3 · Album Files section
- **BE:** `album_files(id) -> Vec<{track_id, path, codec, sample_rate, bit_depth, bitrate, size, problems: Vec<Problem>}>` and `problems_count` in `AlbumExtra`, used by the "Files 3 !" count.
- **Problem rules (v1):** `NoGenre` (no `track_genres` row) · `NoTrackNo` · `NoYear` · `NoAlbumArtist` · `MissingArtwork` (no embedded art and no `album_art` row) · `Unsupported` · `Missing` (file offline). Pure reads: never write to the files.
- **Show in Explorer:** reuse `library_reveal`.
- **DECIDE:** "Fix tags" opens a tag editor, which is out of scope ("Later" in the ROADMAP). My recommendation is to ship Files read-only with the problem badges and "Show in Explorer", and hide Fix tags until the editor exists.

### N4 · Most played
- **BE:** `most_played(kind: Track|Album|Artist, period: habits::Period, start, n, tz_min)`, from `play_events` with the same counting rule as Habits (a play counts after the threshold already in the code). Removed tracks are excluded through `removed_tracks`.
- **Route:** `most-played`. Entry points: Home › Heavy rotation "Show all", and Browse or the sidebar (DECIDE where; my recommendation is Home's link only).

### N5 · Recently added
- **BE:** `recently_added(days: 30, tz_min) -> {today, week, earlier}` track ids plus totals, using `home::local_day`. When `HomeData.added_file_date` is true (one scan date for the whole library), say so the same way Home does.
- **Route:** `recently-added`. Entry: Home › New in library "Show all".

### N6 · Recycle Bin / Removed
- **Today:** `remove.rs` excludes paths (`excluded`, `excluded_slots`, `removed_tracks`). Restore lives in Settings › Library sources › Excluded files. Delete file goes to the Windows Recycle Bin (`trash.rs`), and the app cannot restore from there.
- **Option A (recommended):** a **Removed** page that lists `excluded` rows with Restore and Restore all, and the Removed column taken from `excluded.excluded_at`. No countdown and no Empty, because nothing is deleted. BE: none beyond exposing `remove::excluded_list` (keyset paged) and `remove::restore(paths)` to this page; check they are already Tauri commands for Settings. Grouping by album uses `removed_tracks.album_gkey`.
- **Option B:** a real 30-day bin. A JOB at start-up sends files whose `excluded_at` is older than 30 days to the Windows Recycle Bin (`trash::recycle`, fixed drives only, as Delete file does), and keeps the `excluded` row so the scan does not bring them back. "Empty" does the same now, with a confirm. The "deleted in N days" column = 30 − age. **Risk:** the app deletes files on its own schedule. That is new behaviour, and I don't recommend it.

### N7 · Folder page
- **BE:** `folder_children(path) -> {folders: [{name, path, tracks}], tracks: count}` from `tracks.path` prefixes under `sources.path`, and `folder_rows_bin(path, sort, start, n)`. Use a prefix range query on `path` (`path >= p AND path < p||char(0x10FFFF)`) so it stays fast at 100k.
- **Entry:** sidebar Sources tab rows open the folder page. Breadcrumbs in the band.

### N8 · Home › Recently played
- **BE:** add `recent: Vec<{row, at}>` (8) to `HomeData`. Use distinct tracks by the latest play, and skip removed tracks.
- **UI:** P3 rows with self-labelled time ("12 min ago", "yesterday"). It refreshes on the play-recorded event the player already emits.

### N10 · One list component
- **Target:** one `TrackList` with `pattern: "table" | "tracklist" | "artwork" | "entity" | "ranked"`, shared row anatomy, fixed trailing slots (♥ · plays · time · ⋯), one menu (`track-menu.ts`, already shared), and virtualisation at a fixed height from the density token.
- **Density = height only:** Compact −4 px, Comfortable +4 px. Remove the `[data-compact]` overrides added for CR-18, so Compact stops changing radius, dividers and width.
- **W1 adaptive columns:** use a container query or ResizeObserver on the list. P2 shows Rating and Last played from 760 px; P1 shows Format from 1,100 px. Columns hide from the right.
- **Self-labelled cells:** no header row on detail pages (H4), so a cell carries its unit: "played 2 days ago", "added Nov 30", "70 plays" on the first ranked row. Strings go in `src/i18n` (en + ar drafts).
- **Prefs:** migrate the density value. Keep each user's column choices.

## 3 · UI only (data already exists)

| Area | Existing source | What changes |
|---|---|---|
| D1 band on every detail page (art 160, type label, title, byline, facts, built action row Play · Shuffle · Play next · Add to queue · pin · more) | `AlbumHeader.tsx`, `DetailParts.tsx` | One shared `DetailBand`. Heart only on album and artist. Recycle and Removed use Restore all. An empty playlist shows only More. |
| Album sections stacked: Tracks (P2) · Other versions · About cards · More by artist · Files | `albums.rs`, `AlbumExtra` (label, size, plays, rank, `more`) | New order, section headings 15/600, Sort and Columns on the first heading. |
| Artist: Top tracks (P3) · Albums + EPs grid · All songs (P2 under album group rows with format badge and play) · About | `ArtistExtra` (top, albums, eps, formats, genres…), `artist_tracks_sorted` | Group rows instead of a flat list. |
| Playlist: P3 rows with Album, Added, ♥, Plays, Time; filter and order on the section heading | `collections.rs` playlist rows (+ `added_at`) | Stats section (needs N9). |
| Empty playlist (A5 empty-state glyph, "Browse songs") | | New empty state. |
| **Favorites** (redesigned 17 Dec): page header, not a playlist band; tabs Overview · Loved & rated · Habits | `favorites.rs` `favorites_summary`, `loved_query` (chips, sort, filter, dates), `habits.rs` | Overview: Top rated P3 rows (no header), Recently loved covers, Loved artists circles. Loved & rated: P1 + H1, "loved yesterday" / "rated Dec 10" cell. Habits: period switch + date range in the command bar's right slot, stat cards, heatmap + less/more key, P5 Top artists and genres, Top albums covers. "From" dropdown = the existing `PlayFrom` (Loved · Loved + 4★ · 5★ only). |
| Genre / Decade (kept as built) | `GroupPage.tsx`, `years.ts` | Built action row only. |
| Queue panel P3 rows, Albums peek P2 in columns, Albums List and Split P4, All playlists P4, Search P3 and P4 | E14 | Restyle to the patterns. |
| Panel tabs P2 (sidebar, queue) | `panel-tabs.css` | Already built (L1.2). Use as is. |

## 4 · Integrations and cross-cutting checks
- **Events:** smart playlists, Home › Recently played, Most played and Favorites must refresh on the existing library-changed and play-recorded events. Don't add polling.
- **Queue context label** ("Then from …") for the new sources: smart playlist, Most played, Recently added, Folder.
- **Pins:** smart playlist and folder pins (a new `kind`; the sidebar pinned grid tile is a glyph tile).
- **Search palette:** smart playlists appear with playlists.
- **i18n + RTL:** every new string in `src/i18n` with an Arabic draft (native review later). Bands and rows mirror.
- **Performance gates (CLAUDE.md priority 3):** test each new query on the 100k test library. Page open under 100 ms, paged rows under 16 ms per page.
- **No file writes:** nothing in 1.3 writes tags. The Files section is read-only.
