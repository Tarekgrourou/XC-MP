# XC-MP 1.4 · Parked items

> **Claude Code: build nothing on this page.** It is here so these ideas aren't lost and aren't built by accident. Each one needs its own design round and Tek's word first. If a 1.4 change seems to need something here, stop and ask.

Numbers are from the review prototype. Tek's triage, 1 Jan 2027. In the repo they belong in `docs/ROADMAP.md` › Next (stage 1.4-0 adds them).

---

## 1 · Home redesign: Tek designs it later, and it will be customizable
Covers 1, 2 and 6.

**Problems the redesign has to solve**
- Home's Resume can offer a different album from the song in the player. Pressing the biggest button on the page can replace the track you paused. This is the one to solve first.
- The other unfinished albums show "~3 of 12" and a bare play icon. You can't see where you stopped or what plays next.
- The order of the sections is fixed. People who never use one still scroll past it.

**Starting points from the prototype:** lead with the current session, unfinished albums below as cards with the last and next track, and a Customize mode to reorder and hide sections.

**To settle in the design**
1. Which sections exist, which are on by default, and can any not be hidden?
2. Reorder and hide only, or also section size and number of rows? Start with reorder and hide.
3. Is customizing done on the page itself or in Settings?
4. What does Home show with an empty library, and when every section is off?
5. Where does Shuffle library go? Moving it to the title bar was dropped (3), so Home is its only place.

**What 1.4 leaves ready:** CR-43 moves "where you stopped" into its own command (N17), with the exact next track. The new cards can use it. CR-33 is a small interim fix on today's Home and may be replaced.
**Data:** section order and visibility are a pref, no schema change.

---

## 2 · To develop in a better way
Tek wants the goal, not the prototype's solution. Each goes through a design round.

### 10 · Collapse the sidebar
- **Problem:** the sidebar can't be hidden at desktop width. At 1366 px three panels leave a narrow page.
- **Prototype:** a title bar button and Ctrl B fold it to a labeled icon rail. About 170 px more for the page.
- **Why it isn't enough yet:** it adds a third sidebar state without saying how the three relate. The app already has an icon rail below 1100 px that opens the sidebar as a drawer.
- **To settle:** one rail or two (labels or not); does it fold by itself on a narrow window, and does your own choice win after that; where do pins and the artist tree go when it's folded; remembered between runs or not.
- **Design it together with 7 and 9.** All three are about what the sidebar is for.

### 26 · Album modes
- **Problem:** Grid, List and Split are three small icons, and switching loses the album you were on.
- **Prototype:** four named modes, Grid, List, Split and Preview, with the album kept.
- **What changed:** Preview (29) and the resizable Split (30) were dropped, so the four-mode idea is gone. What's left is naming three modes and keeping your place.
- **To settle:** "keep the album" means the selected one, or the first one in view when nothing is selected; what happens when a filter hides it; names beside icons or names only, given the command bar's width.
- **Smallest useful version:** keep the place, leave the icons.

### 48 · Library health
- **Problem:** scan results, missing files, duplicates and removed tracks are spread over Settings, a popover and a page. "10 files skipped" has no detail.
- **Prototype:** one page with folders, last scan, skipped, missing, duplicates, covers and removed tracks, each with an action.
- **Blockers:** the app doesn't store why a file was skipped, so the page can't explain the one number people ask about. That needs Rust and a schema change first. Duplicates is on the "Don't build without Tarek's word" list in CLAUDE.md.
- **To settle:** page or dialog; does it replace the popover and Settings › Library or link to them; is Duplicates in or out; which problems get an action and which only a list.
- **Suggested order:** store skip reasons, then design the page with real data.

---

## 3 · Keep in mind
Good problems, not scheduled. Look at them when you design near them.

| No. | Idea | The problem | Watch out for |
|---|---|---|---|
| 7 | Playlists in the main navigation | Playlists is only an icon in the library tabs | Design with 10. A fifth entry takes space from pins and the tree |
| 9 | Library explorer: foldable, text tabs, a find field | The artist tree always fills half the sidebar, and two of its tabs are icons | Design with 10. Text tabs conflict with the panel tabs rule (R6) at this width |
| 15 | Title, artist and artwork in the player bar are links | Getting to the playing album takes a search | Small and useful. Artwork already opens a mode, so only title and artist are new. A song without an album or artist gets plain text |
| 19 | Panel tabs always show their names | Info and Lyrics are icons until selected | Reverses R6: below 300 px only the active tab has a label. Arabic labels are longer, so measure at the minimum panel width |
| 22 | Browse tabs named at every width | Four numbers don't say what they count | Reverses R1's shrink order, where tab labels hide first. Something else has to give way: the filter, the count, or a second row |
| 35 | Loved is not Rated | 31 loved and 25 rated show as 38, with no reason given | The sum is right (18 are both), it just isn't explained. One line may be enough |

**19 and 22 are the same question:** may icons stand alone as labels when space is short? Decide it once, for both.

---

## 4 · Dropped
Not in 1.4 and not on the roadmap. Don't add any of these while building something nearby.

3 Shuffle library in the title bar · 5 Scope on Play buttons · 8 Names on pinned items · 12 Status text with skipped files · 13 Player bar in three zones · 25 Saved views · 27 Two-line album titles · 28 Cover sizes · 29 Preview beside the grid · 30 Resizable Split view · 32 Track list column names and states · 33 Artist artwork from covers · 37 Interactive heatmap · 38 Same-name playlist warning · 40 Live counts in the rule editor · 41 Why these match · 42 Empty rule explanation · 46 Appearance preview · 47 Remove or delete text in Settings

## 5 · Left out of an approved change
Shown in the prototype under 17, but not part of the text Tek approved, and each needs new queue commands: reorder and remove in the rest of an album or playlist, and Undo after Clear or Remove.
