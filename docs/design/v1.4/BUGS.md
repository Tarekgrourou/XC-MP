# XC-MP 1.4 · Bugs to fix (F-1 to F-5)

Reported by Tek on 1.3.1 with screenshots (`ref/bug1-before` … `bug5-before`). All five were reproduced in a browser with the 1.3.1 UI source, and each fix below was tried there and measured. **They were not tried in the Windows app (WebView2).** Confirm each one there before closing it.

Fix the cause, not the symptom. All five fixes are CSS; F-2 also touches three places where a path is selectable.

---

## F-1 · A vertical line appears in the middle of the window while a side panel is resized
**Repro:** drag the edge of the sidebar or the right panel.
**Cause:** `src/shell/shell.css:227`. While resizing, `.shell[data-resizing] .resize-handle` becomes `inline-size: 100vw; inset-inline: auto`. That hits **both** handles and stretches them over the window. The visible line is the handle's `::after`, drawn at its middle, so it lands mid-window. Measured: both handles 1920 px wide in a 1920 px window.
**Fix:** delete that rule. It was there to keep the resize cursor, but `ResizeHandle.tsx` already captures the pointer, and `.shell[data-resizing]` (line 12) already sets `cursor: col-resize` for the window. If the cursor changes over buttons during a drag, set `cursor: col-resize` on `.shell[data-resizing] *` instead of widening the handle.
**Done when:** during a drag each handle stays 8 px wide, its line moves with the panel edge, no other line shows, and the cursor stays `col-resize` when the pointer runs ahead of the edge. Check both panels, LTR and RTL.

## F-2 · Interface text gets highlighted by dragging or Ctrl A
**Repro:** drag across any page, or press Ctrl A on Home. Ctrl A selected 2,227 characters there.
**Cause:** nothing sets `user-select` for the app. `src/styles/base.css` leaves `body` at the browser default, and only some parts opt out.
**Fix:** in `base.css`:
```css
body { user-select: none; cursor: default; }
input, textarea, [contenteditable="true"] { user-select: text; cursor: text; }
```
Then deal with the three places that opt back in: `src/shell/shell.css:952` (Info path), `src/pages/properties.css:35` (Properties values), `src/settings/settings.css:164` (folder paths). Set them to `none` and give each **path** a Copy button, the one the Info panel already has. Remove the `user-select: none` lines that are now redundant, in the same change.
**Must still work:** Ctrl A selects every row when a track list (`src/ui/tracklist/TrackList.tsx:336` and `:370`) or the Albums page (`src/pages/albums/AlbumsPage.tsx:433`) has focus. Ctrl A, drag and double-click select text inside search, filter, rename and rule fields. Dragging tracks still works.
**Done when:** with no field focused, Ctrl A and a drag across Home, Browse, Album, Queue, Info, Lyrics, Settings and a dialog leave `getSelection().toString()` empty.

## F-3 · The text cursor shows over labels
**Cause and fix:** same as F-2 (`cursor: default` on `body`). Check that buttons, links and sliders keep the cursor they have today, resize edges keep `col-resize`, and fields show the text cursor.
**Done when:** the text cursor appears only over fields where you can type.

## F-4 · Narrow window: the command bar is drawn over the open queue
**Repro:** window 960 × 998, Browse › Artists, open the queue. The filter, Quality and Sort show on top of the drawer (`ref/bug4-before`).
**Cause:** the pinned command bar has `z-index: 3` (`src/ui/command-bar.css:22`), the drawer `.rpanel[data-overlay]` has 2 (`src/shell/shell.css:156`), and `.workspace` (`shell.css:131`) makes no stacking context, so the two compete directly. The detail pages' compact bar (`src/pages/detail/detail.css:205`) and the Albums bars (`src/pages/albums/albums.css:310`, `:342`) have the same problem.
**Fix:** `isolation: isolate` on `.workspace`. Page layers then stay inside the page. Don't raise the drawer's `z-index`.
**Done when:** at 960 px the open drawer covers everything in the page on Browse (all four tabs), Genre, Decade, Albums (Grid, List, Split) and a scrolled Album page. A press beside the drawer still closes it. Menus, dialogs, search and the drag layer still open above everything. See `ref/bug4-after-960`.

## F-5 · Narrow window: the whole app is wider than the window
**Repro:** in Browse › Songs add the Sample rate and Bitrate columns, then shrink the window from 1920 to 960. The title bar buttons, the command bar and the player bar are cut off (`ref/bug5-before`, `bug5-before-960`). It does not happen with the default columns.
**Cause:** `.shell` (`src/shell/shell.css:4`) is a grid with no `grid-template-columns`, so its only column is as wide as its widest content. The Songs table sets that width, then measures the page it just widened, finds room, and never drops a column. Measured: 1094 px of app in a 960 px window.
**Fix:** `grid-template-columns: minmax(0, 1fr)` on `.shell`. The table then measures the real width and drops columns as it was built to.
**Done when:** with every optional column on and custom widths saved, the title bar, page, panel and player bar are exactly as wide as the window at 960, 1100, 1366 and 1920, after shrinking and after growing. The Columns button stays reachable. See `ref/bug5-after-960`.

---

## Regression check for the stage
One script, like the existing gates: open the app at 1920, drag both panel edges, press Ctrl A on the pages above, resize to 960, open the queue on each page listed in F-4, turn on all columns. Assert the numbers above and save screenshots in `docs/verification/1.4-fix/`. No 100k run: nothing here touches data.
