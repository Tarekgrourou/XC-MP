# XC-MP v5.0 — Migration register (Stages 1–3)

Source of truth: Design System v1.1 RC plus the approvals given on 2026-11-28.
v4.4, v4.5 and v4.6 (and the v4.6 backup) are untouched. v5.0 uses its own files (`dmp50-*.js`) and its own storage keys (`xc-mp-v50*`).

## Approvals applied
- D-01 ink primary everywhere · D-13 Option A header · D-14 Pin inside More · D-07 mini/full follow theme (Stage 6)
- Objective fixes A-01–A-05, A-08, A-12–A-17
- D-15 heart beside title · D-17 checkbox column · A-09 album tracklist · A-10 artist in primary text · A-15 density table · D-16 featured + ranked cards (Stage 5)

## Register

| Component ID | Existing implementation | Canonical | Variant | Status | Verification | Remaining issue |
|---|---|---|---|---|---|---|
| Tokens | LIGHT/DARK maps → CSS vars (dmp50-logic) | v1.1 semantic tokens | light / dark × 4 accents | Migrated | Rendered | Short var names kept (`--t1`, `--accbg`…); mapping below |
| surface.hover-raised / pressed-raised | — | `--hover2` / `--press2` | — | Migrated (new) | Used by preview rows | Other raised surfaces in Stage 4–6 |
| surface.selected-playing | 22 % accent mix in trackRow | removed → `--accbg` | — | Migrated | Rendered (album, multi-select) | — |
| Icon stroke | sprite 1.6 / 1.7 / 1.8 | 1.7 | — | Migrated | Source check | — |
| XC-Button primary | accent Play (album header, preview ×2) | ink primary | md 32 / sm 28 | Migrated | Rendered | Other pages' primaries checked in Stage 5 |
| XC-Checkbox row-select | check replaced the track number | own 20 px column while >1 selected | — | Migrated | Rendered | Keyboard behaviour unchanged, needs testing |
| XC-TrackRow | one shared `trackRow()` + `cell()` | XC-TrackRow | library · album · playlist · history · folder · preview | Consolidated (already shared) | Rendered | Queue rows stay separate until Stage 6 |
| Row state precedence | partial | v1.1 precedence | — | Migrated | Rendered | — |
| Muted text on selected | `--t3` | promoted to `--t2` | — | Migrated | Source check | — |
| Favorite in row | heart pushed to right edge | beside title; queue badge and Locate after it | — | Migrated | Rendered | — |
| Density | 2 steps, one height for every list | 3 steps, per component (library 32/36/40, album 36/40/44, preview 30/32/36) | default Balanced | Migrated | Rendered (Balanced) | Queue and navigation rows in Stage 4/6 |
| XC-AlbumTracklist | library row with fewer columns | album variant: inset dividers, disc captions, release footer | single / multi-disc | Migrated | Rendered | — |
| XC-AlbumHeader full | Option A layout, accent artist, accent Play, Pin visible | Option A | full | Migrated | Rendered | Cover-tinted band setting kept (off by default) |
| XC-AlbumHeader compact (preview) | accent artist, accent Play | Option A compact | compact | Migrated | Source check | Preview hover-raised rows |
| XC-AlbumCard | — | standard / compact / list / featured / ranked | — | Preserved + Adapted (Stage 5) | Rendered | — |

## Stage 4 — shell and navigation

| Component ID | Existing implementation | Canonical | Variant | Status | Verification | Remaining issue |
|---|---|---|---|---|---|---|
| XC-NavItem (browse, pinned) | fixed 30 px | nav row 26 / 28 / 32 by density | browse · pinned | Migrated | Rendered (Balanced) | — |
| XC-TreeNode | artist 30 px, album 32 px | nav row; album child +4 (30 / 32 / 36) | artist · album · playlist · folder | Migrated | Rendered | — |
| XC-Disclosure | tree + Pinned chevrons, 150 ms, hover on border colour | 12 px chevron, 100 ms, hover-raised | — | Migrated | Source check | — |
| XC-ResizeHandle | sidebar and queue edges invisible; split view 1 px hit area | 8–9 px hit area, 1 px line, stronger line on hover | vertical | Migrated | Source check | Drag behaviour unchanged, needs hands-on test |
| XC-Tabs · panel switching | Artists / Playlists / Sources and Queue / Info / Lyrics | hover-raised on the raised track | — | Migrated | Rendered | — |
| XC-Tabs · content navigation | Favorites 34 px, Discover shelf 28 px with hover fill and offset bar | one spec: 36 px, 2 px bar on the baseline, hover changes text colour | — | Consolidated | Rendered | — |
| XC-AZRail | — | — | letters | Preserved | — | — |
| XC-TitleBar, Back / Forward, search entry | — | — | — | Preserved | — | — |
| XC-Breadcrumb | title-bar crumbs | — | — | Preserved | — | v1.1 registry lists it as "not in v4.6"; it exists. Registry correction proposed, not applied |

## Stage 5 — composite components and pages

| Component ID | Existing implementation | Canonical | Variant | Status | Verification | Remaining issue |
|---|---|---|---|---|---|---|
| Heavy Rotation (Home) | grid of large cards with a rank chip on the cover | XC-AlbumCard ranked: list item, rank number, 40 px art, hover play / queue / more in reserved space | ranked | Adapted (D-16) | Source check | — |
| Continue Listening (Home) | 160 px art on raised band | XC-AlbumCard featured | featured | Preserved | Rendered | Already matched |
| Favorite on artwork | dark heart on white chip | state.favorite on white chip | — | Migrated | Source check | — |
| Favorite in lists (Home favorites, Favorites preview, playback-bar data) | accent colour | state.favorite | — | Migrated | Source check | — |
| Artist favorite | accent colour | state.favorite | — | Migrated | Rendered | — |
| XC-ActionGroup · artist | outlined icon buttons, Pin visible, no Play next | Play · Shuffle · Play next · Add to queue · Favorite · More (Pin inside) | full | Consolidated | Rendered | — |
| XC-ActionGroup · playlist | outlined buttons | same pattern; Edit / duplicate / export / delete stay in More | full | Consolidated | Source check | — |
| XC-ActionGroup · genre | Play without hover state | Play · Shuffle | full | Migrated | Source check | — |
| XC-ActionGroup · compact (preview) | 30 px buttons | 28 px (control-sm) | compact | Migrated | Source check | — |
| Folder actions | Play folder without hover state | sm 28 directory toolbar | — | Migrated | Source check | — |
| border.strong | — | `--strong` (light #8A8E97 · dark #6B6B75) for toggle off and unchecked boxes | — | Migrated (token added) | Source check | Wider audit of 1.5 px control outlines in Stage 7 |
| XC-PageHeader directory / object | — | — | — | Preserved | — | D-03 (object headers top-aligned) still unapproved; artist header stays bottom-aligned |
| Favorites, All Music, Albums, Genres, History, Duplicates, Sources, Settings | — | built on the shared row, card and tab components above | — | Preserved | Spot-checked | Full page pass in Stage 7 |

## Stage 6 — playback and feedback

| Component ID | Existing implementation | Canonical | Variant | Status | Verification | Remaining issue |
|---|---|---|---|---|---|---|
| XC-NowPlaying (A-12) | panel-level card; Info repeats identity only for a different selected track | single instance | panel | Preserved | Rendered | Already met A-12; no duplicate row in Queue |
| XC-MetaFacts · Info (A-13) | "Audio" group, plain values | Source audio / File / Output groups with Unknown and Simulated chips | property list | Migrated | Rendered | — |
| Info · file path | generated path shown as fact | marked Simulated | — | Migrated | Rendered | Path is built from library folders, not read from disk |
| Info · Output | "Bit-perfect" status on simulated output | summary "Simulated", every row marked | — | Migrated | Rendered | — |
| XC-SignalPath verdict | Bit-perfect in accent | status.success | — | Migrated | Source check | Simulated library always shows "Simulated playback" |
| XC-QueueRow | fixed 44 px; selected hover used a second accent mix | 40 / 44 / 48 by density; selected hover = selected | up next · from | Migrated | Source check | — |
| XC-MiniPlayer · full screen (D-07) | literal dark palette | theme tokens; artwork tint mixes into surface.window | full | Migrated | Rendered (light) | Artwork-card mini player keeps white-on-artwork overlays by design |
| XC-PlayBar | — | — | — | Preserved | Rendered | Favorite colour fixed in Stage 5 |
| XC-Transport, XC-Slider, XC-Output | — | — | — | Preserved | Rendered | — |
| Lyrics, empty / error states, toasts, banners | — | — | — | Preserved | Spot-checked | Already on tokens; "No lyrics" is the only reachable lyrics state |

## Token mapping (v1.1 → implementation var)
surface.window `--window` · surface.panel `--panel` · surface.raised `--raised` · surface.hover `--hover` · surface.hover-raised `--hover2` · surface.pressed `--press` · surface.pressed-raised `--press2` · surface.selected `--accbg` · border.subtle `--border` · border.default `--border2` · border.strong `--strong` · text.primary `--t1` · text.secondary `--t2` · text.muted `--t3` · text.disabled `--dis` · accent `--acc` · on-accent `--onacc` · state.favorite `--fav` · status.warning `--warn` · status.error `--danger` · status.success `--ok`

## Stage 7 — validation

### Review frames (presets 50a–50p in the frame picker; same app, staged state)
01 Home · 02 All Music · 03 Albums grid · 04 Albums expanded preview · 05 Album detail · 06 Artists · 07 Artist detail · 08 Favorites tracks · 09 Playlist detail · 10 Queue + Now Playing · 11 Info panel · 12 Settings · 13 Global search · 14 Dark album detail · 15 Compact workspace 1100×700 · 16 Album with a missing file

### Checks actually run
| Check | Scope | Result |
|---|---|---|
| Console errors | all 16 review frames | none |
| Light surfaces leaking into dark theme | dark frames | none inside the app (5 hits are the review toolbar outside the window) |
| Horizontal overflow / clipped controls | 1050×700, 1100×700, 1280×800, 1440×900, 1920×1080, right panel closed, compact | none |
| Undersized targets | all frames | none at 1:1; flagged sizes were the frame scaled to fit the preview |
| Selected + playing row contrast | dark cobalt compact, dark ember comfortable, light jade balanced, light violet compact | title 11.0–13.9:1, track number on selected 5.5–5.9:1 |
| Density heights | album rows | 36 / 40 / 44 as specified; checkbox column 20 px while 2+ rows selected |
| Hard-coded colours | all v5.0 files | remaining literals are documented exceptions below; one stray panel colour on accent swatches fixed |
| Previous versions | v4.4, v4.5, v4.6, v4.6 backup | not edited; v4.6 still loads dmp46-* and its own storage keys |

### Documented exceptions
- White chips and play buttons on artwork keep white with #17171A text in both themes: they sit on the cover, not on a theme surface.
- Windows close-button hover #C42B1C follows the native title-bar convention.
- Settings theme thumbnails use literal colours because they preview themes other than the active one.
- Review toolbar above the window is prototype chrome, not app UI.
- Component sheet (frame 01) mixes the dark selected swatch from a literal; documentation only.

### Not verified
Pointer dragging of resize handles, keyboard shortcuts end to end, screen readers, native text scaling, real audio output, calibrated-display colour.

## Final register summary
- Migrated: tokens (+ hover2, press2, strong), icon stroke, primary buttons, checkbox, track-row precedence, album tracklist, album headers, action groups (album, artist, playlist, genre, preview), nav rows, disclosure, resize handles, tabs, ranked cards, favorite colour, Info value states, signal-path verdict, queue rows, full-screen player theme.
- Consolidated: track rows (one builder for 8 table contexts), content tabs (one spec), action groups (one order).
- Preserved: A–Z rail, title bar, search, playback bar, transport, output, lyrics, feedback states, Continue Listening card.
- Deferred / requires approval: D-03 top-aligned object headers (artist header unchanged), D-05 tooltip, D-06 queue sharing full track-row states, D-08 collapsing long preview tracklists, D-10 shortcut verification, D-11 drawer motion.
- Experimental, excluded: none added.

## v4.6 → v5.0 comparison
- Album presentation: album pages read as records (inset dividers, disc captions, release footer, quieter header). Compromise: rows are 4 px taller at Balanced, so fewer tracks fit.
- Button hierarchy: one ink Play everywhere; accent now only means playback, selection and focus.
- Interaction states: selected + playing no longer drops contrast; checkbox column keeps track numbers visible in multi-select.
- Favorites: one pink everywhere (was accent in four places, dark in one).
- Technical metadata: Unknown and Simulated are labelled; the prototype no longer reports "Bit-perfect".
- Navigation: denser by default (28 px vs 30 px rows). Possible regression for users who liked the old spacing; Comfortable restores 32 px.
- Theme: full-screen player follows light theme; it was always dark.
- Maintainability: three tokens added, roughly 40 literal colours removed, one tab spec and one action-group order instead of three each.
