# Issues · 1.0.0-rc.1 real-library testing

Source: Tarek's testing of the 1.0.0-rc.1 installer on his own library (2026-12-04), plus a page-by-page comparison
against the v5.0 prototype at 1440 and 1100 (B6 onward).

- **A · Functional bugs.** Fix in code.
- **B · Does not match the frozen v5.0 design.** Fix in code; no design change.
- **C · Design changes and features.** Do not fix; v1.1 unless marked otherwise.

Each item: what is seen, where, steps, screenshot (when given), cause, fix plan. A fix plan waits for approval before code.

---

## A · Functional bugs

### A1 · Overlapping sources never finish scanning
- **Seen:** adding a folder that overlaps an existing source leaves the new source on "Scanning · 0 tracks" forever.
- **Where:** sidebar › Sources, Settings › Library › Sources.
- **Steps:** add `E:\v31`. When it is done, add `E:\v31\1986 - Ballad of the Band` (or add the parent after the child).
- **Screenshot:** none.
- **Cause:** a file path can exist only once in the library (`tracks.path` is UNIQUE). The second scan tries to insert files the first source already owns, and the insert fails. `scan_source` returns the error. The scan worker logs it but never resets the source's status, so it stays `scanning` with 0 tracks. Tarek's library has two such sources (a child of `E:\v31` and a child of `…-B-FLAC1`). Both directions fail: a child under an existing parent, and a parent over an existing child.
- **Fix plan:**
  1. Merge, don't refuse.
     - **Child inside an existing source:** the child is already covered. Don't add it; show a message: "This folder is already in your library, inside <parent>."
     - **Parent over existing sources:** absorb the children. Re-point their tracks to the parent (track ids, favorites and playlists kept), delete the child rows, then scan the parent.
  2. Never leave a source on `scanning`: when a scan fails, the source gets `cant_read` with the error as its issue.
  3. On boot, repair the two stuck sources in Tarek's database: the child source that has 0 tracks is removed.
  4. Tests: child added under a parent; parent added over a child (ids kept); a failed scan sets a status.

### A2 · Sources have no Rescan, Remove or Change location while online
- **Seen:** online sources only have "Add folder". Offline sources show Locate and Remove.
- **Where:** Settings › Library › Sources and sidebar › Sources.
- **Steps:** open Settings › Library and look at any source that is up to date.
- **Cause:** the Sources list shows buttons only when a source has a problem (`cant_read` or `offline`). The backend already has Remove (with count confirm) and relocate. Rescan exists only for all sources at once (`rescan`); there is no per-source rescan.
- **Fix plan:**
  1. Add a `source_rescan(id)` command.
  2. Each source row gets an overflow button (XC-IconButton "more") that opens an XC-Menu with:
     - Rescan
     - Change location…
     - Remove… (the existing confirm with the track count)
  3. Problem rows keep their visible Locate or Grant access button.
  4. Same in the sidebar Sources tab and in Settings.
  5. Existing components only; the registry doesn't draw this menu, so this is the proposed layout.

### A3 · A renamed or moved folder says "until the drive is reconnected"
- **Seen:** after renaming or moving a source folder on a connected drive, the source says the albums are unavailable "until the drive is reconnected".
- **Where:** sidebar › Sources, the S-09 banner, Albums.
- **Steps:** rename a source folder in Explorer, then restart the app or rescan.
- **Cause:** `scan_source` marks the source `offline` for any error opening the folder. The UI has only the "drive" wording for `offline`. Tarek's `E:\v3\…` source is in this state, and `E:\v31` looks like its new name.
- **Fix plan:**
  1. When the folder can't be opened, check whether its drive root exists.
     - **Drive present:** new status `not_found`. Message: "Folder not found. It may have been renamed or moved." Same Locate… and Remove actions as S-09.
     - **Drive absent:** keep `offline` and the current wording.
  2. English copy, plus an Arabic draft for native review.

### A4 · Health chip says "Library up to date" while sources are scanning
- **Seen:** the title bar chip reads "Library up to date" while sources show Scanning.
- **Where:** title bar, Sources.
- **Cause:** the chip is driven only by `scan-progress` events, not by source status. A source stuck on `scanning` (A1) never sends progress, so the chip says up to date. A queued source that hasn't started yet does the same.
- **Fix plan:**
  1. The chip is "Scanning" when there is scan progress or any source is `scanning`.
  2. After the A1 fix, a source can't stay `scanning` once its scan has ended.

### A5 · Queue reorder duplicates a track; "Then from" lists tracks twice
- **Seen:** reordering a track in Up next (drag, Alt ↑ / ↓) adds a copy instead of moving it. "Then from <album>" lists every track twice.
- **Where:** right panel › Queue.
- **Cause (drag, confirmed in code):**
  - The whole queue panel is a drop target (`data-drop="queue"`, Add to queue). It wraps the Up next list.
  - `drag.ts` checks whole-element targets before list targets, and a dragged queue row also carries track ids.
  - So dropping a row inside Up next runs Add to queue: the track is appended again and the original stays.
- **Not reproduced (keyboard and "Then from"):** on the test library (release build, throwaway DB):
  - Alt ↓ moved the entry correctly (`[10, 11, 12]` → `[11, 10, 12]`, no copy).
  - "Then from" listed each of 11 tracks once.
  - The queue model and `rows_by_ids` keep one entry per position.
  - Tarek's saved queue has no duplicate ids.
  - Likely explanations:
    - The copies came from earlier drags.
    - The album was also added to Up next ("Play next" or "Add to queue" on the album that is playing), so each track shows in both Up next and Then from.
  - **Need:** the exact steps for the keyboard case and for "Then from".
- **Fix plan:**
  1. In `drag.ts`, a row drag (`kind: "rows"`) resolves its own list before any whole-element target.
  2. Tests:
     - Unit test in `drag.ts` for the hit order.
     - Rust test: `move_up_next` never changes the length.
     - Gate step: drag a row in Up next, check the length is unchanged and the order is right.
  3. Once the steps are known: fix the keyboard and "Then from" cases.

### A6 · Artwork missing in the queue panel and Ctrl K results
- **Seen:** the disc placeholder shows in the Now Playing card, Up next, Then from and Ctrl K results, for albums that have art elsewhere.
- **Where:** right panel › Queue; search palette.
- **Cause:**
  - In `RightPanel.tsx`, the Now Playing card and `LiveRow` always render `ArtPlaceholder`. They never use the album id that queue rows already carry.
  - Search palette rows render an icon (note or disc) for tracks and albums.
- **Fix plan:**
  1. Use `AlbumArtLive` (the `xcart://` URL, lazy, small size) by `albumId` in the Now Playing card and in queue rows.
  2. Use it in search rows for tracks and albums. Artists keep the monogram.
  3. The placeholder stays for albums with no art.
  4. Same as B2.

### A7 · Home "From your Favorites" count doesn't match the list
- **Seen:** the note said 6 tracks; the list showed 5.
- **Where:** Home.
- **Cause:**
  - The list is capped at 5, as in the prototype. The note is the total number of favorites.
  - The prototype pairs that total with a "See all" button that opens Favorites › Tracks. The build has no "See all", so the number reads as a mismatch.
- **Fix plan:** add "See all" (XC-Section action) to open Favorites › Tracks. Keep the 5-row cap and the total. Same as B6.

### A8 · Play bar: output device name overlaps the queue and volume icons at about 1,280 px
- **Seen:** at about 1,280 px wide, the device name runs over the queue and volume icons.
- **Where:** play bar, right cluster.
- **Cause:**
  - `.pb-output` is a button inside a block wrapper.
  - The button sizes to its content, which can't shrink below the unbroken device name. Its text spans have `nowrap` and only ellipsize inside a constrained box.
  - The wrapper has `min-inline-size: 0` but doesn't constrain the button, so the text overflows onto the icons.
- **Fix plan:**
  1. Make `.pb-output-wrap` a flex item that can shrink (`flex: 0 1 auto; min-inline-size: 0`).
  2. Give `.pb-output` `max-inline-size: 100%` so the name ellipsizes.
  3. Check at 1100, 1280, 1340 and 1440, in English and Arabic, with a long device name.

---

## B · Doesn't match the frozen v5.0 design

### B1 · Seek bar must grow with the window
- **Seen:** the build's seek bar is a fixed 195 px, at 1440 and at 1920.
- **Prototype:**
  - 1100: 222 px.
  - 1440: 364 px.
  - 1920: 844 px.
  - Transport plus seek fill the center column; the registry says "Seek fills center column".
- **Where:** play bar.
- **Cause:** `.pb-center` is fixed to `--transport-w` (480, or 400 when narrow), and the seek shares that width with the transport.
- **Note:** the registry text "center 400 / 480" is the transport cluster, not the whole center.
- **Fix:** the center column grows (`minmax(--transport-w, 1fr)` in the play bar grid), and the seek takes what is left after the transport. The side columns keep their minimums.

### B2 · Queue panel and Now Playing card show album artwork
- See A6. Same fix.

### B3 · Sidebar Artists tree: albums under an expanded artist show a thumbnail and year
- **Seen:** expanding an artist shows album rows without a thumbnail.
- **Prototype:** album name with a small cover and the year aligned to the end.
- **Fix:** album rows in the tree get `AlbumArtLive` (xs) and the year (`t-tech`, end-aligned, `dir="ltr"`). Rows stay virtualized.

### B4 · Workspace doesn't fill to the right panel
- **Seen:** Home and the artist page stop at about 1,520 px, with the panel open or closed.
- **Where:** Home, artist page; check every page.
- **Fix:** remove the content max-width on those pages. Shelves and grids fill the workspace, as in the prototype. Check at 1920 with the panel open and closed.

### B5 · Sidebar tabs Artists / Playlists / Sources collide with their icons at narrow sidebar widths
- **Where:** sidebar bottom tabs, at the narrow end of the sidebar resize range.
- **Fix:** labels shrink and ellipsize (`min-inline-size: 0`) instead of overlapping the icon. Check in English and Arabic.
- **Ask first:** an icon-only tab at the narrowest widths would be a design choice, so it needs a change request.

### B6 · Home sections are missing "See all"
- **Seen:** "From your Favorites" and "New in your library" have no "See all". The prototype has one on both (XC-Section optional action).
- **Fix:**
  - From your Favorites: See all opens Favorites › Tracks (fixes A7).
  - New in your library: See all opens Albums sorted by date added.

### B7 · Home "From your Favorites" is missing Play favorites / Shuffle and per-row artwork
- **Seen:** the prototype has:
  - rows with a cover thumbnail, a play button and a heart;
  - "Play favorites" and "Shuffle" buttons below the list.

  The build shows numbered rows with no cover and no buttons below. The strings `home.favorites.play` exist but aren't used.
- **Fix:** match the prototype row and add the two buttons. Play and shuffle all favorites, not just the 5 shown.

### B8 · Info panel is a flat list
- **Seen:** the prototype groups the Info tab as Track · Source audio · File · Output, each a collapsible group:
  - Track: title, artist, album, track number, duration, year, genre, label, released.
  - Source audio: format.
  - File: path, with copy.
  - Output: device.

  The build shows one flat list (title, artist, album, year, duration, format, output), with no track number, genre, path or groups.
- **Fix:**
  - Rebuild the live Info tab with the four groups, showing only the fields the library has.
  - The path is `dir="ltr"` and selectable, with a copy button.
  - Data for genre and track number is already in the track row or properties.

### B9 · Extra space above the first Home section
- **Seen:** at 1100 and 1440 there is a large empty gap between the Home header and "From your Favorites". The prototype has the standard section gap.
- **Fix:** find the empty block (likely an empty "Continue listening" container that renders with no content). Render nothing when it is empty.

Compared and matching closely enough (layout, structure): All Music, Albums grid, Album detail, Settings, search palette (structure), title bar, sidebar Browse and Pinned.

Not B items, decided earlier:
- Genres and History are hidden in v1 (CHANGELOG 2026-12-03).
- Customize Home is cut (STATUS, 5E).
- The artist page groups by year, because the library has no release types (registry XC-Discography).

---

## C · Design changes and features (don't fix)

### C1 · Mouse wheel on the volume slider · approved for v1, build with A
- Wheel over the volume slider changes the volume.
  - Step 5 % per notch, or 1 % with Shift.
  - Clamped to 0–100.
  - Unmutes on wheel up.
- Not on the seek bar.
- `dir="ltr"` as the rest of the transport. Works with precision touchpads (accumulate `deltaY`).

### C2 · Sidecar .lrc lyrics · v1.1

### C3 · Artist discography layout (one album per year row) · v1.1, via Claude Design
