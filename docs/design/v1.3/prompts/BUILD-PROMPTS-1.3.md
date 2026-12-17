# XC-MP 1.3 · build prompts for Claude Code: list system + detail pages

Start after 1.2.0 is tagged (`docs/STATUS.md` › Next actions 1–4). Branch per stage from `main`: `1.3/<stage>`, one PR per stage, builds named **1.3.0-beta.N**.

**Every stage:** read `docs/design/v1.3/README.md`, then `CHANGE-REQUESTS.md` (the CR named) and `FEATURES.md` (the N ids named). Plan first (files, components, Rust queries with their SQL, schema changes, risks, test list) → **wait for "go"** → build → self-check → stop. No new tokens or dependencies without asking. Tokens win over board colours. Every new string goes in `src/i18n` with an Arabic draft. Every new query is timed on the 100k test library and the time noted in `docs/BUILD-NOTES.md`.

---

## Stage 1.3-0 · Setup
```
Copy docs/design/v1.3/ (README, CHANGE-REQUESTS, FEATURES, prompts, ref/, the two .dc.html boards, support.js, uploads/).
Create branch 1.3/setup from main, bump to 1.3.0-beta.0, add the 1.3 package to CLAUDE.md › Design source of truth
(1.3 stacks on 1.2). Update docs/STATUS.md and docs/ROADMAP.md (1.3 = list system + detail pages). No code. Report and stop.
```

## Stage 1.3-L · One list component (CR-22 · N10, N11)
```
Goal: one TrackList with patterns P1–P5 replacing TrackList + SimpleTrackList + page-specific rows, and density = height only.
Reference: docs/design/v1.3/ref/E14-pat.png, E14-states.png, then each E14 page PNG.

1. Inventory every list host (AllMusic, AlbumTracklist, AlbumPreview, AlbumList, ArtistTracks, ArtistPage, PlaylistPage,
   LovedTab, FavoritesPage, HabitsTab, HomePage, RightPanel queue, SearchPalette). For each: today's component, target pattern.
2. Build the pattern prop, shared row anatomy, fixed trailing slots (♥ · plays · time · ⋯), states, C4 click zones,
   one track menu (track-menu.ts), fixed-height virtualisation from the density token.
3. Remove the CR-18 [data-compact] overrides (radius, dividers, 640 cap). Density changes height only: P1/P2 32/36/40,
   P3 44/48/52, P4 40/44/48, P5 48.
4. W1 adaptive columns by container width (760 / 1,100 thresholds per CR-22). Self-labelled cells where there is no header.
5. H1 Hairline header for P1 and the P4 tables only.
6. Browse default columns migration (N11): only users whose saved set equals the old default.
Move hosts one at a time; keep the app working after each. Tests: density switch on every host shows the same row
except height; 100k Browse scroll at 60 fps; keyboard and multi-select everywhere; RTL.
```

## Stage 1.3-D · D1 detail template (CR-23, CR-24 UI part, CR-25)
```
Goal: one DetailBand + stacked sections on Album and Artist. Reference: ref/E17-an.png, E17-al.png, E17-ar.png, E17-ars.png,
E17-alq.png, E17-ald.png. Also look at ref/E17-ref-*.png (screenshots of the built app) to match what exists.

- DetailBand: art 160 (cover, artist circle with initials, glyph tile), type label, title, byline, facts, the built action
  row (Play · Shuffle · Play next · Add to queue · ♥ album/artist only · pin · more).
- Sections with 15/600 headings; Sort/Columns on the first heading only.
- Album: Tracks (P2) → About cards → More by → (Other versions and Files come in stage 1.3-A; leave slots).
- Artist: Top tracks (P3, 5) → Albums + EPs grid → All songs (P2 under album group rows) → About.
- Compact bar on scroll ONLY if Tek confirmed it (README › Open decisions 5). Otherwise skip it and note it.
No backend changes in this stage.
```

## Stage 1.3-A · Album versions + Files (CR-24 · N2, N3)
```
Backend first, then UI. Reference: ref/E17-al.png (Other versions), E17-alf.png (Files).
N2: version key = album artist + title normalised (strip bracketed/dashed suffixes: Deluxe, Remaster(ed), Expanded,
Anniversary, Bonus, Live, Mono, Stereo, Vinyl, 24-bit; case + accent fold). Label = the stripped suffix, else format + year.
Compute at query time; if the album page exceeds 100 ms on 100k, propose albums.vkey (DB v10) + index and STOP for "go".
Unit-test the normaliser with 20+ real-world titles incl. Arabic.
N3: album_files(id) + problems_count in AlbumExtra. Problems: NoGenre, NoTrackNo, NoYear, NoAlbumArtist, MissingArtwork,
Unsupported, Missing. Read-only. "Files 3 !" count in the Files heading. Note row: "Show in Explorer" (library_reveal).
"Fix tags" only if Tek approved it (README › Open decisions 2); otherwise do not render it.
```

## Stage 1.3-F · Favorites redesign (CR-28 · N12)
```
Reference: ref/E17-fvo.png, E17-fvl.png, E17-fvh.png. Compare with the built screenshots ref/E17-ref-fo/fl/fh.png:
the change is removing the playlist-style band and moving to the list system.
- Page header (built) "Favorites" + meta; right: From dropdown (existing PlayFrom) · Shuffle · Play favorites.
  Remove the header mosaic and the "From" row under the actions.
- Overview: Top rated P3 (no header), Recently loved covers, Loved artists circles. Data: favorites_summary (unchanged).
- Loved & rated: P1 + H1 with the Loved-or-rated cell; command bar as built.
- Habits: period switch + date range move into the command bar's right slot; light stat cards; heatmap with square
  cells, 5 grey steps and a less/more key; P5 Top artists / genres; Top albums covers. N12: add album count to TopGenre.
```

## Stage 1.3-P · Playlist pages (CR-26 · N9)
```
Reference: ref/E17-pl.png, E17-ple.png. P3 rows with Album, Added, ♥, Plays, Time; filter + order on the heading;
drag reorder in Playlist order. N9: add most_played (track + plays) and created_at to PlaylistExtra; Stats cards.
Empty playlist state (A5 glyph, "No tracks yet", Browse songs).
```

## Stage 1.3-H · New list pages + Home (CR-29, CR-32 · N4, N5, N8)
```
Backend first. N4 most_played(kind, period, start, n, tz_min) reusing the Habits counting rule; N5 recently_added(days, tz_min)
using home::local_day; N8 HomeData.recent (8 distinct latest plays, removed tracks skipped).
Routes most-played and recently-added (D1 band with glyph tiles); entries from Home › Heavy rotation and Home › New in library
"Show all". Home › Recently played section (P3). Refresh on the existing play-recorded and library-changed events; no polling.
Reference: ref/E17-mp.png, E17-ra.png, E14-home.png.
```

## Stage 1.3-R · Removed page (CR-30 · N6)  ← only after Tek picks option A or B
```
Option A: route "removed" over remove::excluded_list / remove::restore (paged), Restore + Restore all, Removed column from
excluded_at, album grouping via removed_tracks.album_gkey. No purge, no Empty.
Option B: add the start-up purge job (send files older than 30 days to the Windows Recycle Bin via trash::recycle, keep
the excluded row), Empty with confirm, Deleted-in column. Test only on a copy of a library.
Reference: ref/E17-rb.png.
```

## Stage 1.3-S · Smart playlists (CR-27 · N1)  ← only if Tek keeps it in 1.3
```
Plan the rules model and SQL compiler first and STOP for "go" (schema v10, rule field list, indexes, EXPLAIN plans on 100k).
Then: commands (create/update/delete soft + Undo, detail, count, rows_bin, track_ids), detail page (ref/E17-sm.png),
pins kind 'smart', search palette, queue "Then from" label, rule editor dialog using the existing Dialog and controls
(not drawn yet: show Tek a screenshot before merging).
```

## Stage 1.3-O · Folder page (CR-31 · N7)  ← only if Tek moves Folder view into 1.3
```
folder_children(path) and folder_rows_bin(path, sort, start, n) with prefix range queries on tracks.path; route "folder";
Sources rows open it; breadcrumbs in the band. Reference: ref/E17-fo.png.
```

## Stage 1.3-Q · Sweep
```
Queue panel, Albums peek/List/Split, All playlists, Search to the E14 patterns (ref/E14-queue, peek, alist, split, pls, search).
Then: verification checklist docs/verification/1.3/checklist.md (one line per CR), CHANGELOG, 1.3.0-rc.1.
```
