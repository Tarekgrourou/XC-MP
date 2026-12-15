# Handoff: XC-MP desktop music player · 1.1

**Design freeze · 1.1 · 2026-12-04**

This package is the 1.1 design update to the frozen v1.0 UI. In the repo, v1.0 lives in `docs/design/` and this package in `docs/design/v1.1/`; read `design_handoff_xcmp_desktop_v1/` below as `docs/design/`. It is a **delta**: everything not named here stays as `design_handoff_xcmp_desktop_v1/` specifies it. Build 1.1 as an update after 1.0.0 ships. Every change to the v1.0 build is listed as a numbered change request in `CHANGE-REQUESTS.md`.

## Can still change during the build
- **Arabic copy** for the new strings (list in `CHANGE-REQUESTS.md`, CR-16). Draft only.
- **Identity assets:** done after the freeze. App icon, tray and installer images in `brand/` (see its README), UI icon sprite in `icons/`, graphics rules (missing cover, states, badges, file icons) in `graphics/GRAPHICS.md`.
- **Favorites page:** drawn and approved after the freeze as Gate 6 (G6, CR-17).

Out of scope for 1.1: History page (1.2), playlist folders, tag editor, visualizer, mobile. See `PARKED-1.2.md`.

## About the design files
Same as v1.0: the `.dc.html` files are HTML design references, not production code. Open one in a browser. Each needs `support.js` and the `uploads/` folder next to it, both included, so this folder works on its own.

Each viewer page shows one screen at a time. Use the **Screen** menu at the top, plus **Fit**, **Light/Dark** and **Accent**. Captions under or beside a frame are part of the spec.

## Fidelity
High fidelity, on the v1.0 tokens. **No new tokens were added in 1.1.** Where a screen and `design_handoff_xcmp_desktop_v1/design-system/tokens.json` disagree, the tokens win.

## Source of truth, in order
1. `CHANGE-REQUESTS.md`: what changes in the v1.0 build, with rules.
2. The viewer pages below. Later gates win over earlier ones where they overlap.
3. `design_handoff_xcmp_desktop_v1/`: everything 1.1 does not touch (tokens, components, interaction patterns, states S-01 to S-10, RTL).

| File | Gate | Screens | Notes |
|---|---|---|---|
| `XC-MP 1.1 - G2 Screens.dc.html` | 2 | 6 | Home (queue docked, Info panel, 1100, first run) and the Rating component. Drawn on the v1.0 sidebar: **the sidebar is superseded by G3**; Home content and Rating rules stand. |
| `XC-MP 1.1 - G3 Screens.dc.html` | 3 | 18 | New sidebar, Home hero states, Browse hub (Songs, Artists, Genres, Decades), Albums page (Grid, List, Split, Ctrl + scroll), Playlists page, 1100 frames. |
| `XC-MP 1.1 - G4 Screens.dc.html` | 4 | 10 | Album, Artist, Playlist, Genre and Decade pages, wide and with queue. **Screen 10 (song cards on Browse › Songs) is a rejected test**, kept for the record. Songs stays a table. |
| `XC-MP 1.1 - G5 Screens.dc.html` | 5 | 8 | Letter rail `#` group, Cover size menu, Go to genre, three empty/partial states, Settings › General rows, Windows integration (taskbar, tray, Open with). |
| `XC-MP 1.1 - G6 Screens.dc.html` | 6 | 7 | Favorites page: Overview, Loved & rated, Habits at 1440 and 1100, plus the empty state. Added after the freeze (CR-17). |

## Shell layout (changes only)
| Region | 1.1 |
|---|---|
| Sidebar | Nav: **Home · Browse · Albums · Favorites**, then Manage (Duplicates), Pinned, then the **Artists · Playlists · Sources** tree tabs. All Music and the Artists directory leave the nav: their jobs move to Browse › Songs and Browse › Artists. Playlists tab gets an "All playlists" first row. |
| Workspace | Detail pages with a list (Album, Playlist) use a left info column, **300 px**, or **232 px** when the queue is open or the window is 1100 wide. The list fills the rest. |
| Everything else | Unchanged from v1.0: title bar, right panel, playback bar, breakpoints, minimum window. |

## Screens added or changed
| Screen | Viewer | Replaces in v1.0 |
|---|---|---|
| Home (Resume + Also unfinished, New in library, Rediscover, Heavy rotation; first run) | G2 01–05, G3 01–02 | 01 Home |
| Rating component and placements | G2 06 | (new) |
| Browse › Songs · Grouped (default) / Flat | G3 03–04, 15 | 02 All Music |
| Browse › Artists · Grouped (default) / Table | G3 05–06, 17 | 06 Artists |
| Browse › Genres · Grouped (default) / Table | G3 07–08, 16 | (new) |
| Browse › Decades · Grouped | G3 09 | (new) |
| Albums · Grid / List / Split, Ctrl + scroll | G3 10–13, 18 | 03 Albums grid, 04 expanded preview |
| Playlists page | G3 14 | (new) |
| Album page | G4 01–03 | 05 Album detail |
| Artist page | G4 04–05 | 07 Artist detail |
| Playlist page | G4 06–07 | 09 Playlist detail |
| Genre page, Decade page | G4 08–09 | (new) |
| Letter rail end, Cover size menu, Go to genre | G5 01–03 | (rules added to existing screens) |
| States: Quality filter empty, Artists Table before plays, Browse during first scan | G5 04–06 | Adds to S-05 and S-02 |
| Settings › General | G5 07 | 12 Settings (General page only) |
| Windows integration board | G5 08 | (new) |

## Interactions (changes only)
- **Context menu order everywhere:** Play next · Add to queue · Add to playlist | Go to album · Go to artist · **Go to genre ›** | Show in folder · Edit tags | Properties. Go to genre is a submenu of the track's genre tags; with one tag it is a plain item, with none it is hidden.
- **Albums grid right-click (empty area or cover):** Cover size › 7 · 6 · 5 · 4 · 3 across, Bigger (Ctrl + scroll ↑), Smaller (Ctrl + scroll ↓) | Sort by › | View › | Select all | Refresh artwork.
- **Keys:** Browse tabs Ctrl 1–4. Albums views Ctrl 1–3 when Albums has focus. Rating keys 1–5 on a focused row. Ctrl + wheel or touchpad pinch resizes the Albums grid; webview zoom is disabled on that view.
- **Memory:** Browse remembers its last tab, and each tab its view, scroll, filter and sort. Albums remembers view and column count.
- **Honest data (D-04) still applies:** no "Format unknown", no empty badges, unknown values hidden.

## Assets
- **Thumbnails:** the Albums grid needs **256 px and 512 px** cached thumbnails (512 for 3–4 across on large windows). Artwork is still shown with `contain` and never cropped.
- **App icon:** direction "Disc, resolved" (closes CR-01). Final art pending from the identity round.
- **Tray icon:** monochrome app symbol, white or black to match the taskbar theme, 16–32 px. Pending identity round.
- **File-type icons:** pending identity round. Until then Windows shows the app icon for registered types.
- **Icon sprite:** Browse uses the existing grid icon. The Albums nav icon is drawn as a framed disc; use the sprite's album icon if it has one.

## Files
- `README.md`: this file.
- `CHANGE-REQUESTS.md`: CR-02 to CR-16 against the v1.0 build.
- `CHANGELOG.md`: release history of this package.
- `PARKED-1.2.md`: ideas decided against or deferred.
- `XC-MP 1.1 - G2/G3/G4/G5 Screens.dc.html`: viewer pages.
- `support.js`, `uploads/album-library-with-covers/`: runtime and sample covers for the viewers. The covers are sample art from a test library and do not ship.
