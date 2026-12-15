# XC-MP 1.1.0-rc.2 — fix prompts for Claude Code

Sequence (agreed Dec 15 2026): fix → test → build 1.1.0-rc.2 → use for a few days → tag 1.1.0 → start 1.2.
Scope rule: **fixes only**. No new features, no visual redesign. Reuse existing components, tokens and states. If a fix seems to need a new visual, stop and ask.

Run each stage in your own Claude Code window, plan first, wait for "go".
Copy `rc2-1-number-cell.png` and `rc2-2-habits.png` into `docs/bugs/` first; the prompts point there.

---

## Stage RC2-0 · Branch

```
Create branch fix/rc2 from main (main = ac10601 or later). Do not change any file yet.
Confirm: current version string in package.json / tauri.conf.json / Cargo.toml, and that the working tree is clean.
Report and stop.
```

---

## Stage RC2-1 · Selected row + hover: white box on the number cell

```
Bug (1.1, TrackList):
When a track row is selected (e.g. row 1 after a click) and the pointer hovers another row (e.g. row 2),
the selected row's number cell shows a white box / white background. Seen on Favorites › Overview › Top rated
(screenshot: docs/bugs/rc2-1-number-cell.png, red box). It must look like the rest of the selected row.

Expected:
- Selected row: one continuous selected fill across the whole row, number cell included.
- Hover on another row: only that row gets the hover fill; the number cell there shows the play glyph as today.
- Keyboard focus, playing and selected+hover keep their current look.

Do:
1. Find where the number cell gets its own background, border or focus style (likely a hover/focus rule
   on the number/play button, or a :focus-visible ring left on the button after the click).
2. Plan the smallest fix in the shared TrackList (layout rule R3), so every page gets it.
3. Check all TrackList hosts: Album, Playlist, Artist top tracks, Favorites (Top rated, Loved & rated),
   Browse › Songs, search results, inline expand. Light and dark, LTR and Arabic.
Plan first, wait for "go". After the fix, list each host you checked.
```

---

## Stage RC2-2 · Habits page: missing hover and play

```
Bug (1.1, Favorites › Habits):
Top albums cards and the "Loved, not played in 90 days" track rows have no hover and no play affordance.

Screenshot: docs/bugs/rc2-2-habits.png (red boxes).
Expected: the SAME interaction as elsewhere, no new design:
- Top albums cards = the existing album card (as on Albums / Home shelves / Favorites › Recently loved):
  same hover fill/lift, the centred ▶ appears on hover and plays the album, click behaviour as the card
  has today (layout rule R7 / L1.3: click toggles inline preview where that exists, double-click opens the album).
  If the Habits card is a separate component, replace it with the shared album card; keep the "67 plays" caption.
- "Loved, not played" rows = the shared TrackList row (hover fill, play glyph in the number/cover cell,
  ⋯ menu, double-click plays). If it is a custom row today, swap it for TrackList.
- Top artists / Top genres rows: hover fill + click opens the artist / genre page, if they are links today.
  Do not add play buttons there.

Plan first: list which components Habits uses now and what you will swap. Wait for "go".
Check light/dark, Arabic, and keyboard (Tab reaches the play button; Enter plays).
```

---

## Stage RC2-3 · Drag-and-drop: source folder not in the folder list

**Waiting on Tek's decision** (see thread). Options:
- (a) Recommended: dropped files that are outside every library folder appear under a visible **"Dropped files"** source in Sidebar › Sources (count, "Up to date", ⋯ menu with "Remove from library"). No folder is watched.
- (b) Dropping a **folder** adds it as a library folder (watched, like Add folder). Dropping loose files → (a).
- (c) Always add the parent folder of the dropped files as a library folder. Risk: one file from Downloads makes all of Downloads scanned and watched.

Prompt (filled in after the decision):

```
Bug (1.1, Stage D drag-and-drop):
Dropped files are added to the library, but nothing appears in Sidebar › Sources.
Decision: <a | b | c>.
1. Read the Stage D and Stage R code paths (drop handler, library source table, "Dropped files" source if it exists,
   excluded table from Remove from library).
2. Plan: where the source row is created, how its count updates, what Remove from library / rescan do with it,
   and what happens when a dropped file's folder is later added as a real library folder (no duplicates).
3. Tests: drop 1 file, 20 files, a folder, a file already in the library, a file in an excluded list, an Opus file.
Plan first, wait for "go".
```

---

## Stage RC2-4 · Test pass + build

```
1. Run the full test suite and the type check. Report failures only.
2. Walk docs/1.1.0-rc.1 manual checklist (still open) and the Arabic review; add the three fixes above as new lines.
3. Bump version to 1.1.0-rc.2 (all version files), update CHANGELOG (Fixed: the three issues).
4. Build the installer. Report path, size, version shown in Settings › About.
Stop. Do not tag or merge until Tek has used rc.2.
```

After a few days on the real library with nothing new: merge fix/rc2 → main, tag **v1.1.0**, build 1.1.0. Then 1.2 starts from that tag (see BUILD-PROMPTS-1.2.md).
