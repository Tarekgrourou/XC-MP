# Interaction, feedback and layout patterns

XC-MP Design System 1.0.0-rc.1 · 2026-11-28

> Status: Release candidate · awaiting sign-off · not implemented in the application. Source pages: XC-MP Design System Studio.dc.html.

## Layout · shell

| Region | Spec | Scrolling |
|---|---|---|
| Title bar | h 44 · full width · back / forward · global search · library health · queue toggle · window controls | none |
| Sidebar | 248 default · 200–360 · resizable edge · Library / Artists / Sources tabs | own vertical scroll |
| Workspace | fills remaining width · minimum 560 · 16 px gutter | own vertical scroll; sticky table header; virtualized lists > 80 rows |
| Right panel | 320 default · 280–440 · Queue / Info / Lyrics | own vertical scroll per tab |
| Playback bar | h 76 · full width · center column 480 (≥ 1280) or 400 | none · always visible |
| Panel gaps | 8 px between panels; window color shows through | — |

| Mode | Window width | Sidebar | Right panel |
|---|---|---|---|
| Dock | ≥ 1440 | sidebar docked | right panel docked (if open) |
| Drawer | 1100 – 1439 | sidebar docked | right panel opens as an overlay drawer |
| Rail | < 1100 | 56 px icon rail; sidebar opens as overlay | drawer |

| Rule | Detail | Evidence |
|---|---|---|
| Minimum window | 960 × 600. Below this the frame scales rather than reflows. | S |
| Width priority | The workspace keeps at least 560 px: the right panel gives up width first (to 280), then the sidebar (to 200), then the mode changes. | S |
| Remembered widths | Panel widths are saved as preferences; the effective width may be smaller while the window is narrow and returns when there is room. | S |
| Resize | Drag the panel edge (1 px line, 8 px hit area). Double-click the edge to reset to the default width. | P |
| Collapse | Right panel: queue toggle in the title bar (keyboard shortcut to be verified). Sidebar: becomes the rail below 1100; manual collapse is a workspace-profile option. | S / P |
| Workspace expansion | Closing the right panel gives its width to the workspace immediately (no animation over 180 ms). | P |
| Scrolling | Only the three columns scroll. Title bar and playback bar never scroll. Page headers scroll with content; table headers stick to the top of the workspace. | S |
| Breakpoints follow the window | Breakpoints use the real window width. Content inside the workspace reflows on its own width (e.g. two-column preview at ≥ 760). | S |

## Layout · page templates

- **Home & discovery.** Page header (directory) → shelves. Each shelf: section header + tabs, card grid, inline preview opens below its card row.
- **Track library view (All Music, Genre tracks).** Directory header → table toolbar (filter, density, view, sort) → sticky table header → virtualized rows. Selection bar replaces the toolbar while > 1 track is selected.
- **Album grid browsing.** Directory header with view switch (grid / list / split) → A–Z rail on the right edge → card grid (min 152) → inline preview spans the full row under the clicked card.
- **Artist browsing.** Grid of artist cards or split list; split shows the artist detail on the right of a 320 px list.
- **Album Detail.** Album header (full) → album tracklist. No toolbar, no library columns. Disc headings when > 1 disc.
- **Artist Detail.** Artist header → discography (grouped by year; by release type only when tagged) → top tracks table.
- **Favorites.** Directory header → underline tabs (Overview · Tracks · Albums · Artists) → overview shelves or the tab's list. Empty tab shows a scoped empty state.
- **Playlist Detail.** Playlist header (mosaic, name editable, description) → playlist table with drag handles and positions. Reordering changes the playlist only.
- **Settings.** Dialog shell: category list (left) + scrolling groups (right). Groups use section headers; rows are label + help + control.
- **Library management (Sources, Duplicates, Batch tags).** Directory header → task area (scan status, review list) → explicit Review / Apply step before any file is changed.
- **Empty & error states.** Replaces the content area only. Title (heading) + one sentence + at most one primary action. Never hides the page header or toolbar that could resolve it (e.g. a filter).

## Headers

| Header | Title | Metadata | Actions | Artwork | Used in |
|---|---|---|---|---|---|
| Standard / directory | title-1 22 | count beside title (meta 12) | right-aligned on the title row | none | All Music, Albums, Artists, Genres, History, Sources |
| Collection (Genre, Favorites) | title-1 22 + caption eyebrow | one line under title | under meta, left-aligned | mosaic 160 (2 × 2) | Genre detail, Favorites |
| Album | display 28 · max 2 lines | genre eyebrow · artist link · facts line · audio notice | bottom of the art column, left-aligned | 200 · top-aligned | Album Detail; compact 112 for split detail / preview |
| Artist | title-1 22 + "Artist" eyebrow | album / track counts | under meta | avatar 128 circle or monogram | Artist Detail |
| Playlist | title-1 22 · editable | description · n tracks · length | under meta | mosaic 160 | Playlist Detail |
| Section | heading 15 | optional note (meta 12 · muted) | "See all" right-aligned | none | Shelves, discography groups, Settings groups |
| Settings | title-2 20 (dialog) · heading 15 (group) | help text per row | per row; dialog has no global Save (changes apply live) | none | Settings dialog |

- Object headers (album, artist, playlist, collection) all use top alignment: artwork and title start on the same line, and actions sit at the bottom of the artwork column. This resolves INC-05 (artist, genre and playlist are bottom-aligned today). Requires approval.
- Only the album header uses display size. Every other object header uses title-1, so the album page reads as the listening destination.
- Actions use the XC-ActionGroup order everywhere: Play · Shuffle | Play next · Add to queue | Favorite · Pin · More.
- Metadata comes from the library only. When a value is missing, the field is dropped; nothing is filled in.

## Music lists

| Context | Priority | Lead (# / play) | Art | Title | Artist | Album | Year | Time | Format | Date added | Played at | Handle | Remove |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Advanced table · All Music | Library management | ○ | — | ● | ● | ● | ○ | ● | data | ○ | — | — | — |
| Album tracklist | Sequence and listening | ● | — | ● | comp | — | — | ● | mixed | — | — | — | — |
| Playlist tracks | Order the user controls | ● pos | — | ● | ● | ● | — | ● | — | ○ | — | ● | — |
| Queue items | What plays next | — | ● | ● + artist | — | — | — | ● | — | — | — | ● | ● |
| History | What was played | — | — | ● | ● | ● | — | ● | — | — | ● | — | — |
| Search results | Find and jump | — | ● | ● + type | ● | ○ | — | ○ | — | — | — | — | — |
| Compact list (preview, artist top tracks) | Quick play in context | ● | — | ● | — | ○ | — | ● | — | — | — | — | — |

● always · ○ optional (column chooser) · — never · comp = only when track artist differs from album artist · data = only when at least one track has the value · mixed = only when tracks in the album differ

- All lists use XC-TrackRow and share the same state layers and keyboard model; only the columns change.
- A column with no data anywhere in the current list is hidden automatically (today: Format).
- Album tracklists keep album order. They are not sortable, and the track number is always the first column.
- Sorting a library table never changes album or playlist order elsewhere.

## Interaction

| Input | Rule | Resolves |
|---|---|---|
| Single-click | Selects (rows) or previews (album / artist cards). Never plays, never navigates away. | INC-19: both are "select"; a card shows its selection as the inline preview |
| Double-click / Enter | Primary action: tracks play from that position in the current list; collections open. | — |
| Ctrl Enter | Opens the collection page from a card or preview. | — |
| Right-click / Shift F10 / ⋯ | Context menu for the item. If the item is not selected, it becomes the only selection first. ⋯ on rows opens the same menu. | — |
| Hover | Reveals row play button, favorite and ⋯ in reserved space (no layout shift). Hover is never required: the same controls appear on keyboard focus. | INC-18 |
| Multi-selection | Ctrl / ⌘-click toggles, Shift-click extends from the anchor, Ctrl A selects all in the list. Esc clears. Selection is per list and is cleared on navigation. | — |
| Drag and drop | Drag tracks / albums to the queue, a playlist or the sidebar pins. Reorder inside playlists and the queue. Drop targets show a 2 px accent line; the drag source dims to 50 %. Esc cancels. | — |
| Contextual actions | Same order in every menu: Play next · Add to queue · Add to playlist \| Go to album / artist \| Show in folder · Edit tags \| Properties. Destructive items last, in status.error. | MNU-01 duplicates |
| Expand / collapse | One inline preview at a time; opening another closes the first. Esc collapses and returns focus to the card. Tree nodes: → expand, ← collapse. | — |
| Navigation history | Back / forward (Alt ← →, mouse buttons) restore the page, scroll position, filter and sort. Opening a preview does not create a history entry. | — |
| Search | Ctrl K opens global search over tracks, albums and artists. Results are grouped by type. Enter opens the result, Ctrl Enter plays it. | — |
| Filtering | Ctrl F focuses the list filter. It filters only the current view, shows "Filtered · n of N" in accent and offers to search the whole library when nothing matches. Esc clears. | — |
| Sorting | Click a column header: ascending, descending, then back to default. The Sort menu shows the same state. Album and playlist order cannot be sorted. | — |
| Grouping | Group headings (letter, disc, release type, year) are non-interactive row headers. They are offered only when the metadata exists. | — |
| Playback actions | Space play / pause · Ctrl ← → previous / next · Play replaces the context and keeps Up next · Play next inserts at the top of Up next · Add to queue appends. | — |
| Favorite actions | Heart toggles immediately, F on a focused row, works on multi-selection ("Add 5 to Favorites"), confirms with a toast that has Undo. It is the same control and color on every surface. | INC-02 |

## Playback continuity

| State | Owns | Never |
|---|---|---|
| Browsing | Current page, scroll, filter, sort, open preview | Changes what is playing |
| Selection | Highlighted items in one list (fill + aria-selected) | Starts playback; is never shown with the playing color |
| Playback | Current track, position, play / pause, playing context (the list it started from) | Follows the user while they browse; does not reset when the page changes |
| Queue | Up next (user-added) + rest of context; shuffle and repeat | Writes to audio files or tags. Removing a queue item never removes it from the library |
| Favorites | Track, album and artist favorites in the app library | Writes to file tags; changes selection or playback |
| File operations | Edit tags, rename, remove duplicates | Happen without an explicit review step and a summary of affected files |

- Double-click on a row sets the playing context to that list, in its current sort and filter order. The context name appears in the queue ("From Bright Future").
- Playing an album or playlist keeps Up next entries; they play first (current Play tooltip).
- The playing track keeps its marker in every list where it appears, whether or not that list is the context.
- Editing, filtering or re-sorting the list that is playing does not change the queue already built.

## Feedback

Choose the lightest channel that works: contextual control → inline message → toast → banner (persistent, affects the whole view) → dialog (needs a decision).

| Situation | Pattern | Example | When |
|---|---|---|---|
| Successful action | Toast (bottom center, 5 s) | "Added to Favorites" | Result not visible where the user is |
| Reversible change | Toast with Undo | Remove from queue, unfavorite, remove from playlist | Always for removals |
| Destructive action | Dialog with count + danger button | Remove duplicates, write tags to 37 files | Affects files or cannot be undone |
| Loading | Skeleton in place (lists, grids); inline progress for scans | Library scan | > 300 ms |
| Empty results | Inline empty state in the content area | "No tracks match 'xyz'" + Search whole library | Filter, search, empty tab |
| Missing artwork | Neutral placeholder (disc icon on surface.raised); no generated art | Album with no cover | Always |
| Missing files | Inline on the row: warn icon + "File not found" + Locate…; health popover counts them | Moved file | Per track |
| Disconnected source | Banner at the top of the workspace + offline items at 50 % | External drive unplugged | While the source is offline |
| Unavailable audio device | Toast + playback bar output button in warning state; playback pauses | USB DAC removed | On loss |
| Disabled action | Control at opacity-disabled with tooltip explaining why | Play on an offline album | Only when the reason is clear |

## Motion

| Element | Behavior |
|---|---|
| Menus & popovers | Enter: xc-pop, duration-std 150, ease-enter (fade + 3 px). Exit: duration-fast 100, ease-exit. |
| Dialogs | Scrim fade 150; dialog xc-pop 150. No scale bounce. |
| Panel transitions | Drawers and rail overlay slide over duration-panel 180, ease-std. Docked panels change width without animation. |
| Page navigation | Content fades .55 → 1 over 150 (xc-page). No slide; header and toolbar do not move. |
| Hover | Background and color change over duration-fast 100. Revealed actions fade (opacity 100). |
| Selection | Instant; no transition on selection fill. |
| Direct manipulation | Seek, volume and resize follow the pointer with no easing. |
| Drag and drop | Ghost follows the pointer; drop indicator appears instantly; items settle over duration-std after drop. |
| Reduced motion | All of the above become instant; level bars become static; shimmer stops. |
