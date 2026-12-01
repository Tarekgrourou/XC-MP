# Handoff: XC-MP desktop music player · v1

**UI freeze · v1.0 · 2026-12-01**

This package is the frozen v1.0 UI. Build from it as it is. Anything not on the list under "Can still change during the build" needs a design change request. The sidebar ships as in v5.0.

## Can still change during the build
- **Arabic copy:** all Arabic strings on the States and RTL boards are drafts pending native-speaker review. Layout and RTL rules are frozen; only wording may change.
- **Off-scale radius and font sizes:** desktop v5.0 has a few values off the token scale (radius 1, 5, 12; font 9, 10, 14, 17, 19). Map them to the nearest token as listed in `design-system/v5.0/TOKEN-AUDIT.md`. Visual difference is ≤ 1–2 px.

Out of scope for v1.0: native mobile, high-contrast theme.

## Overview
XC-MP is a desktop player for a local music library: the user points it at folders, it reads the tags, and the user browses and plays albums, artists, playlists and favorites. v1 target: **desktop app on Electron or Tauri**, light and dark themes, four accents, **English and Arabic (RTL)**. Native mobile is out of scope for v1.

## About the design files
The files in this bundle are **design references built in HTML**. They are prototypes that show the intended look and behavior. They are not production code to copy. Recreate them in the app's own stack. No codebase exists yet, so choose one: a React or Svelte renderer inside Tauri (preferred for size) or Electron. Audio decode, file scanning and tag reading belong in the native or main process. The prototype simulates them.

Open any `.dc.html` file in a browser to view it. They need the sibling `.js` files in this folder.

## Fidelity
**High fidelity.** Colors, type, spacing, radius, states and motion are final. Recreate them pixel for pixel, using `design-system/tokens.json` as the single source of values. Where the prototype and the tokens disagree, the tokens win (see `design-system/v5.0/TOKEN-AUDIT.md`).

## Source of truth, in order
1. `design-system/tokens.json`: every color, size, radius, type role, elevation, density step and motion value.
2. `design-system/COMPONENT-REGISTRY.md` + `components.json`: every component, its variants, states and dimensions.
3. `design-system/INTERACTION-PATTERNS.md`: shell layout, breakpoints, selection, drag and drop, menus, feedback, motion.
4. `Desktop Music Player - XC-MP v5.0.dc.html`: working prototype of all screens and interactions.
5. `XC-MP v5.0 - States Board.dc.html`: empty, loading and error states S-01 to S-10.
6. `XC-MP v5.0 - RTL Board.dc.html`: mirroring rules and Arabic versions R-01 to R-03.
7. `design-system/v1.1/REFINEMENT.md`, `MIGRATION-MAP.md`, `v5.0/MIGRATION-REGISTER.md`: why decisions were made. Read these when something looks inconsistent.

## Shell layout
| Region | Spec |
|---|---|
| Title bar | 44 px. Back / forward, breadcrumb, global search (Ctrl K), library status chip, queue toggle, window controls |
| Sidebar | 248 px default, resizable 200–360. Library / Artists / Sources tabs, Pinned section |
| Workspace | Fills the rest, never under 560 px, 16 px gutter, own scroll, sticky table headers, virtualize lists over 80 rows |
| Right panel | 320 px default, resizable 280–440. Queue / Info / Lyrics tabs |
| Playback bar | Full width, always visible. Center transport column 480 px at ≥ 1280, else 400 |
| Gaps | 8 px between panels; panels are `surface.panel` with radius 10 on `surface.window` |

Breakpoints: **≥ 1440** dock both panels · **1100–1439** right panel becomes an overlay drawer · **< 1100** sidebar becomes a 56 px icon rail. Minimum window 960 × 600. When space is short, the right panel shrinks first, then the sidebar, then the layout mode changes. Panel widths persist as preferences.

## Screens
The v5.0 prototype has a review menu (presets 50a–50p). Each preset opens one screen:

| # | Screen | Purpose |
|---|---|---|
| 01 | Home | Continue listening, recently added, shelves |
| 02 | All Music | Full track table with columns, sort, filter |
| 03 | Albums grid | Album cards; density and artwork radius preferences |
| 04 | Albums · expanded preview | Inline album preview under the clicked card (one at a time) |
| 05 | Album detail | Album header (display type), action group, tracklist with disc headings |
| 06 | Artists | Directory list |
| 07 | Artist detail | Artist header, discography by year, top tracks |
| 08 | Favorites | Underline tabs: Overview · Tracks · Albums · Artists |
| 09 | Playlist detail | Mosaic header, editable name, reorderable table |
| 10 | Queue + Now Playing | Right panel queue: now playing, Up next, history |
| 11 | Info panel | Technical metadata for the current track |
| 12 | Settings | Dialog shell: category list + grouped rows |
| 13 | Global search | Command-palette search across the library |
| 14 | Dark theme | Same screens, dark tokens |
| 15 | Compact workspace | 1100 × 700, compact density |
| 16 | Missing file | Inline file-not-found row state |

Each component on these screens is specified in `COMPONENT-REGISTRY.md` (size, padding, color per state, type role). Don't take measurements from screenshots. Use the registry and tokens.

### Added since v5.0 (boards)
- **States S-01 to S-10:** first run, first scan (library usable while scanning), no music found, loading skeleton (only after 300 ms), no results, missing file, unsupported format, folder permission denied, source disconnected, output device lost. Each frame lists its trigger, behavior and actions underneath. General rule: a state replaces the content area only. It has one heading, one sentence and at most one primary action, and it never hides the header or toolbar that can fix it.
- **R-03 Settings · Language & region:** new for v1. Language, layout direction (Follow language / LTR / RTL), digits (Western / Arabic-Indic), date format, and a toggle for detecting text direction in metadata.

## RTL (in scope for v1)
- Set `dir="rtl"` and `lang="ar"` on the app root when the interface language is Arabic. Build all layout with logical properties (`margin-inline-start`, `inset-inline-end`, `padding-inline`, `border-inline-end`) so one stylesheet serves both directions.
- **Mirror:** panel and sidebar order, column order, back / forward, chevrons, Play next, Add to queue, queue toggle, panel collapse icons, menu and submenu opening side, drawer direction, resize handles, scan progress.
- **Do not mirror:** the transport cluster and playback progress bar, elapsed and remaining time, volume slider, play / pause / prev / next / shuffle / repeat, search, clock and history, check, warning and info icons, keyboard shortcuts, file paths, format strings. Wrap the transport in `dir="ltr"`.
- **Metadata:** every title and name field keeps `dir="auto"` and is never translated. Align it to the **interface** edge: left in LTR and right in RTL, set explicitly from the root direction (e.g. `:dir(rtl) .meta { text-align: right }`). Don't use `text-align: start`, because on a `dir="auto"` element it follows the text instead of the interface. Don't use `match-parent` either: Chromium, and so Electron, drops it.
- **Type:** IBM Plex Sans Arabic at the same sizes as Plex Sans. English captions use uppercase with 0.04em tracking. Arabic captions use no transform and 0 tracking.
- **Digits:** Western by default. Arabic-Indic is a setting. Times, file sizes and technical values stay Western in both modes.
- The Arabic copy on the boards is a draft and needs a native-speaker review before release.

## Interactions and behavior
Full tables are in `INTERACTION-PATTERNS.md`. Key rules:
- **Selection:** click selects; Ctrl/⌘-click toggles; Shift-click extends; Ctrl A selects all in the list; Esc clears. Selection is per list and clears on navigation. Selection, focus, playing, favorite and queued are separate visual layers that can combine.
- **Play:** double-click or Enter plays a track in its list context. Play and Shuffle skip missing or unsupported files.
- **Context menu order everywhere:** Play next · Add to queue · Add to playlist | Go to album · Go to artist | Show in folder · Edit tags | Properties. Destructive items go last, in `status.error`.
- **Drag and drop:** tracks and albums can be dragged to the queue, a playlist or sidebar pins. Rows reorder inside playlists and the queue. A 2 px accent line marks the drop point, and the source dims to 50 %. Esc cancels.
- **History:** back and forward (Alt ← →, mouse buttons) restore the page, scroll position, filter and sort. Opening a preview does not add a history entry.
- **Feedback:** reversible changes show a toast with Undo. File-changing or irreversible actions open a confirm dialog with the item count and a danger button.
- **Motion:** menus 150 ms enter / 100 ms exit; drawers 180 ms; page change fades opacity .55 → 1 over 150 ms; hover 100 ms; selection is instant; seek, volume and resize follow the pointer with no easing. Reduce motion makes all of these instant.
- **Honest data:** show only metadata the library has. Drop missing fields; never show "Format unknown". Take the format from the file extension when tags lack it, or hide the quality badge.

## State
- **Persisted preferences:** theme, accent, density (compact / balanced / comfortable), artwork radius (0 / 4 / 6 / 8), panel widths, open right-panel tab, language, layout direction, digits, date format. The prototype uses `localStorage` keys `xc-mp-v50` and `xc-mp-v50-prefs`; use the app's own settings store.
- **Session:** current page and history stack, queue (now playing, Up next, history), position. On restore, playback is paused.
- **Library (native side):** sources with status (scanning / up to date / can't read / offline), tracks with tags and file path, albums, artists, playlists, favorites, missing-file list. Rescan on folder change events.
- **Playback (native side):** output device, play state, position, volume. If the output device is lost, pause and never switch devices automatically.

## Design tokens
**One file: `design-system/tokens.json`** (W3C design-tokens JSON, 230 tokens). It holds primitives (color, accents, space, radius, border width, size, opacity, duration, easing, font weight), semantic light and dark themes, component tokens, density steps, customization options, 13 type roles and elevation. Generate the app's CSS variables from it at build time; don't hand-copy values. Summary:
- **Font:** IBM Plex Sans; IBM Plex Sans Arabic for RTL.
- **Type roles:** display 28/34 · title-1 22/28 · title-2 20/26 · heading 15/20 · body 13/18 · body-strong 13/18 500 · label 12/16 500 · meta 12/16 · tech 12/16 tabular · caption 11/14 600 · badge 11/16 600 · np-title 30/36 · np-hero 36/42 (full-screen player only).
- **Spacing:** 0 · 2 · 4 · 6 · 8 · 10 · 12 · 16 · 20 · 24 · 32 · 40.
- **Radius:** 2 · 4 · 6 · 8 · 10 · full. Elements sized as circles use `full`.
- **Controls:** 24 · 28 · 32 · 40. **Icons:** 12 · 14 · 16 · 18 · 24.
- **Light theme:** window #ECECEF · panel #FFFFFF · raised #F6F6F8 · hover #F1F1F4 · pressed #E6E7EB · border #E3E3E8 / #D0D0D7 / strong #8A8E97 · text #202124 / #555B66 / #646A74 / disabled #A2A6AD · warning #A35407 · error #C42B1C · success #27794A · favorite #D23F5B.
- **Dark theme:** window #0F0F11 · panel #19191C · raised #202024 · hover #26262B · pressed #2D2D33 · border #2A2A30 / #3B3B43 / #6B6B75 · text #F3F3F5 / #ADADB7 / #93939D / #5F6069 · warning #F0A44B · error #FF7A6B · success #4CC27F · favorite #F2788F.
- **Accents (light / dark):** cobalt #315BD6 / #86A0F5 (default) · ember #BF5219 / #F2935B · jade #0F7F69 / #4CC7A7 · violet #6B47C6 / #AC93F5. Selected fill = mix(accent, panel, .89 light / .80 dark).
- **Elevation:** menus `0 12px 32px rgba(20,20,30,.16), 0 0 0 1px rgba(0,0,0,.05)` (dark: `elev-3-dark`); dialogs elev-4; artwork edge `inset 0 0 0 1px rgba(0,0,0,.06)`.

## Assets
- **Icons:** the XC-MP icon set is a 24 × 24 SVG sprite with outline strokes (normalize them to one width as REFINEMENT.md A-16 says), embedded in the v5.0 prototype and in `ds-sprite.js`. Export it to the app's icon system.
- **Artwork:** comes from the user's files only (embedded or folder art). When an album has none, show a neutral placeholder: a disc icon on `surface.raised`. Never generate art. Colored squares in the prototypes are placeholders.
- **Fonts:** IBM Plex Sans and IBM Plex Sans Arabic (Google Fonts, OFL). Bundle them with the app; don't load them from the web.

## Files
- `Desktop Music Player - XC-MP v5.0.dc.html` + `dmp50-*.js`, `xcmp-library.js`, `support.js`: main prototype. `dmp50-logic.js` holds the theme tables and layout math; `dmp50-data.js` and `xcmp-library.js` hold the demo library.
- `XC-MP v5.0 - States Board.dc.html`: states. Tweaks: direction, theme.
- `XC-MP v5.0 - RTL Board.dc.html`: RTL rules and screens. Tweaks: theme, digits.
- `ds-sprite.js`: icon sprite used by the boards.
- `design-system/`: tokens, component registry, patterns, refinement and migration notes, token audit.
- `CHANGELOG.md`: release history of this package.

The package covers the desktop app only. Mobile files are not included.
