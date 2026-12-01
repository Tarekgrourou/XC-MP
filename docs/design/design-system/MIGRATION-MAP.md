# Migration map

XC-MP Design System 1.0.0-rc.1 · 2026-11-28

> Status: Release candidate · awaiting sign-off · not implemented in the application. Source pages: XC-MP Design System Studio.dc.html.

Every component extracted in Phase 01 maps to one canonical component. The migration has not started; v4.6 is unchanged.

| Existing ID | Existing component | Current location | Canonical component | Required variant | Migration action |
|---|---|---|---|---|---|
| BTN-01 | Primary button · ink | 26 inline copies | XC-Button | primary · sm / md | Consolidate |
| BTN-02 | Primary button · accent | Album Detail, previews | XC-Button | accent (pending INC-01) or primary | Adapt |
| BTN-03 | Secondary outlined button | 65+ copies | XC-Button | secondary · sm / md | Consolidate |
| BTN-04 | Icon button · ghost | Everywhere | XC-IconButton | ghost · xs / sm / md | Consolidate |
| BTN-05 | Icon button · outlined | Artist / Genre headers | XC-IconButton | ghost (outlined retired in headers) | Replace |
| BTN-06 | Cover overlay play | Cards, strips, shelves | XC-IconButton | overlay · md 32 | Consolidate |
| BTN-07 | Danger button | Duplicates, confirms | XC-Button | danger | Tokenize |
| SEG-01 | Panel tabs | Sidebar, right panel | XC-Tabs | panel | Preserve |
| SEG-02 | Compact segment | View mode, density, Info | XC-Tabs | segment | Preserve |
| TAB-01 | Underline tabs | Favorites, Home shelf | XC-Tabs | underline | Preserve |
| TOG-01 | Toggle | Settings | XC-Toggle | — | Tokenize (off track → border.strong) |
| INP-01 | Filter field | Table toolbar | XC-Field | filter | Preserve |
| INP-02 | Text input | Tag editor, Batch tags | XC-Field | default / mono | Tokenize |
| CHK-01 | Checkbox / radio | Dialogs, column menu | XC-Checkbox | checkbox / radio | Tokenize |
| BDG-01 | Format badge on artwork | Cards (6 copies) | XC-Badge + XC-QualityBadge | on-artwork; only when format known | Replace (fix INC-03) |
| BDG-02 | Inline badges | Shelf, V2, Queue N | XC-Badge | neutral / outline | Consolidate |
| FAV-01 | Heart | ≥ 7 surfaces | XC-Favorite | inline / button / chip | Consolidate (one color) |
| EQ-01 | Level bars | Rows, queue | XC-LevelBars | animated / static | Preserve |
| NAV-01 | Sidebar browse list | Sidebar | XC-NavItem | browse | Preserve |
| NAV-02 | Artist tree | Sidebar Artists | XC-TreeNode | artist / album | Preserve |
| NAV-03 | Pinned list | Sidebar | XC-NavItem | pinned | Preserve |
| NAV-04 | A–Z rail | Albums, Artists, All Music | XC-AZRail | letters / decades | Preserve |
| NAV-05 | Title bar | Top | XC-TitleBar | — | Preserve |
| NAV-06 | Icon rail | < 1100 px | XC-NavItem | rail (icon only) | Adapt |
| TRK-01 | Track row (6 copies) | All track lists | XC-TrackRow | by context + density | Consolidate |
| TBL-01 | Track table header | All track lists | XC-TrackTable | by view | Consolidate |
| ALB-01 | Album card · grid | Albums, Favorites, Artist | XC-AlbumCard | grid | Consolidate |
| ALB-02 | Album card · compact shelf | Home | XC-AlbumCard | compact tile | Adapt |
| ALB-03 | Album card · strip | Genre detail | XC-AlbumCard | strip | Consolidate |
| ALB-04 | Album row | Albums list / split | XC-DirectoryRow | album list | Adapt |
| HDR-01 | Album Detail header | Album Detail | XC-AlbumHeader | full | Preserve |
| HDR-02 | Split album header | Albums split | XC-AlbumHeader | compact | Replace |
| HDR-03 | Artist / Genre / Playlist header | Object pages | XC-PageHeader | object (top-aligned, pending INC-05) | Adapt |
| PRV-01 | Expanded album preview (2 copies) | Home, Albums | XC-AlbumPreview | — | Consolidate |
| ART-01 | Artist card / avatar | Artists, Favorites | XC-ArtistCard | card / row / header | Consolidate |
| GEN-01 | Genre directory row | Genres | XC-DirectoryRow | genre | Preserve |
| PB-01 | Playback bar | Bottom | XC-PlayBar | 400 / 480 | Tokenize (favorite color) |
| PB-02 | Quality / output popover | Playback bar | XC-Output | — | Preserve |
| PB-03 | Signal path (2 copies) | Popover, Settings | XC-SignalPath | popover / settings | Consolidate |
| PB-04 | Mini player | Mini window | XC-MiniPlayer | mini | Tokenize (literal colors → DARK tokens) |
| PB-05 | Full-screen player | Full screen | XC-MiniPlayer | full screen | Tokenize |
| PB-06 | Listening modes menu | Playback bar | XC-Menu | grouped | Consolidate |
| QUE-01 | Queue panel | Right panel | XC-RightPanel + XC-QueueRow + XC-NowPlaying | queue tab | Preserve |
| INF-01 | Info panel | Right panel | XC-RightPanel + XC-MetaFacts | info tab | Preserve |
| LYR-01 | Lyrics panel | Right panel | XC-RightPanel | lyrics tab | Preserve |
| KV-01 | Label / value rows (≥ 5) | Info, popovers, settings | XC-MetaFacts | table (104) | Consolidate |
| SET-01 | Settings dialog shell | Settings | XC-Overlay + XC-SettingsGroup | dialog lg | Preserve |
| SET-02 | Settings row | Settings | XC-SettingsGroup | toggle / select / button | Preserve |
| MNU-01 | Menus (4 implementations) | Context, sort, profiles, modes | XC-Menu | context / dropdown / grouped | Consolidate |
| PAL-01 | Command palette | Ctrl K | XC-SearchPalette | — | Preserve (verify behavior) |
| DLG-01 | Dialogs | Confirm, Tag editor, Merge | XC-Overlay | dialog sm / lg | Consolidate |
| TST-01 | Toast | Bottom center | XC-Overlay | toast | Preserve |
| BAN-01 | Banner | Workspace top | XC-Overlay | banner | Preserve |
| EMP-01 | Empty states | Several views | XC-Overlay | empty | Consolidate |
| SKL-01 | Skeleton | Grids, tables | XC-Progress | skeleton (1.4 s) | Tokenize |
| HLT-01 | Library health popover | Title bar | XC-Health | — | Preserve |

Actions: Preserve · Tokenize · Replace · Consolidate · Adapt · Deprecate.

## Deprecated patterns

- 22 px icon buttons (→ control-xs 24)
- Empty white format badge on artwork
- #17171A ink (→ text.on-overlay #202124)
- Label / value columns of 88 and 112 px (→ 104)
- Favorite "on" in accent or ink (→ state.favorite)
- Two shimmer speeds (→ loop-shimmer 1.4 s)
