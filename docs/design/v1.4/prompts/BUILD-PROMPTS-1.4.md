# XC-MP 1.4 · build prompts for Claude Code

One stage per session. Branch per stage from `main`: `1.4/<stage>`, one PR per stage, builds named **1.4.0-beta.N**. Stage names A, B and C are taken: 1.4-A, B and C shipped inside 1.3.0.

**Order:** 0 Setup → X Fixes → P Player and shell → Q Queue → L Lists → F Find → R Release. X must be first: F-4 and F-5 change the layout the other stages are checked against. The rest can move, except that Q needs the row change (N14), which is built in Q.

**Every stage:** read `CLAUDE.md`, `docs/STATUS.md`, `docs/design/v1.4/README.md`, then the CR and N ids the prompt names. Plan first (files, components, Rust, strings, risks, test list) → **wait for "go"** → build → check → stop. Look at the named `ref/` images before planning. Never copy code from the review prototype. Anything in `PARKED.md` is out.

**Every check:** light and dark, English and Arabic (RTL), at 1920, 1440, 1366 and 960 px, keyboard only once, console clean, `check:styles` and `check:strings` pass. Targeted tests only. Save screenshots in `docs/verification/1.4-<stage>/` and list tests run, skipped and why.

---

## Stage 1.4-0 · Setup
```
XC-MP 1.4, stage 0: setup. No app code.

The package is in docs/design/v1.4/ (README, BUGS, CHANGE-REQUESTS, FEATURES, STRINGS, PARKED, prompts, ref).
If it isn't there, stop and tell me.

1. Create branch 1.4/setup from main. Commit the package as it is.
2. CLAUDE.md › Design source of truth: 1.4 (CR-33 to CR-49) stacks on 1.3. Add the order of authority from the 1.4 README,
   and one line: "docs/design/v1.4/PARKED.md is not scope."
3. docs/ROADMAP.md: add 1.4 as in progress. In Next, add: Home redesign (customizable), sidebar collapse, album modes,
   Library health, and the six "keep in mind" items, each pointing to PARKED.md. Mark them ◆.
4. docs/STATUS.md: Building next = 1.4, stage X.
5. docs/LAYOUT-RULES.md: add the four exceptions in README › "Rules this package changes".
6. Bump to 1.4.0-beta.0.
7. Check each file and line named in BUGS.md and FEATURES.md against main. List any that are wrong. Don't fix code.
Report and stop.
```

## Stage 1.4-X · Fixes (F-1 to F-5)
```
XC-MP 1.4, stage X: five bugs. Read docs/design/v1.4/BUGS.md.
Look at ref/bug1-before to bug5-before, bug4-after-960, bug5-after-960.

Branch 1.4/fixes. First reproduce all five in the app and write down what you measured. If one doesn't reproduce, or the cause
isn't what BUGS.md says, stop and tell me before changing anything.
Then plan. Wait for "go".

Build F-5 and F-4 first (layout), then F-1, then F-2 with F-3. One commit per bug. Fix the cause. No z-index increases,
no overflow:hidden to hide F-5.
After F-2, check by hand: typing and selecting in search, filters, rename and the rule editor; Ctrl A in Songs, an album,
a playlist and the Albums grid; dragging tracks to the queue and to a playlist; the Copy buttons.
Check every "Done when" in BUGS.md and report each with its number. Add the regression script. Stop.
```

## Stage 1.4-P · Player bar and title bar (CR-33 to CR-36)
```
XC-MP 1.4, stage P. Read CHANGE-REQUESTS.md CR-33, CR-34, CR-35, CR-36 and the "Shell and player bar" strings.
Ref: home-1920, home-1440-repeat-one, player-bar-modes-on, bug4-after-960.

Branch 1.4/player. UI only, no Rust.
In the plan, show the player bar's width budget at 960, 1100, 1280, 1440 and 1920: what each part takes, and the seek bar
that is left, against the table in CR-36. Name what gives way first. Wait for "go".

Build CR-36, CR-35, CR-34, CR-33 in that order.
Watch: removing the title bar queue button and the modes menu leaves dead strings, props and CSS; remove them. The artwork
switch moves to Settings › Window and keeps its saved value. Toggling shuffle or repeat must not move the play button.
Measure the seek bar at the five widths and check that nothing overlaps, in English and Arabic. Stop.
```

## Stage 1.4-Q · Queue, info, lyrics, full screen (CR-37 to CR-40, CR-49 · N14, N15)
```
XC-MP 1.4, stage Q. Read CHANGE-REQUESTS.md CR-37, CR-38, CR-39, CR-40, CR-49, FEATURES.md N14 and N15, and their strings.
Ref: queue-added-by-you, home-1440-repeat-one, track-info, lyrics-states, fullscreen-queue.

Branch 1.4/queue. Plan the Rust part and the UI part separately. Wait for "go".

Part 1, Rust: N14 (disc and track number on Row, encoder and decoder in one commit, round-trip test, 100k scroll fetch once)
and N15 (lyrics result with a kind, unit tests from FEATURES.md). Stop and report.
Part 2, UI, after my "go": CR-37 and CR-38, then CR-49 with the same row component and playUpNext, then CR-39, then CR-40.

Not in scope: reorder, remove or undo in "Up next" (PARKED.md section 5).
Test by hand: a two-disc album; 3 added tracks; shuffle on; a playlist of more than 100; Repeat one on and off; an empty queue.
Lyrics: one file for each state. For the error state, lock a file in another program. Stop.
```

## Stage 1.4-L · Lists and pages (CR-41 to CR-46 · N17)
```
XC-MP 1.4, stage L. Read CHANGE-REQUESTS.md CR-41 to CR-46, FEATURES.md N17, and the "Lists and pages" strings.
Ref: songs-grouped, album-in-player, album-resume-at-track, dark-album, decade, genre, favorites-most-played, playlists,
smart-playlist, ar-playlists.

Branch 1.4/lists. N14 from stage Q must be on main. Plan, and answer these in it: how the album page knows the loaded track was
started from this album; how the action row folds without wrapping. Wait for "go".

Build N17 first with its test (same answer as Home), then CR-43, CR-41 with CR-42, CR-44, CR-45, CR-46.
Watch: hiding the Album column in Grouped must not change the saved columns. Most played is one component in two places.
Habits moves to Ctrl 4.
Test by hand: an album with no track numbers; a two-disc album; an album with mixed formats; an album paused, playing,
half-played and never played. Stop.
```

## Stage 1.4-F · Find (CR-47, CR-48 · N16, N18)
```
XC-MP 1.4, stage F. Read CHANGE-REQUESTS.md CR-47 and CR-48, FEATURES.md N16 and N18, and the "Search" strings.
Ref: search-results, search-recent, ar-search.

Branch 1.4/find. In the plan, say whether the Albums page can take a text filter; if not, there is no "View all" for albums.
Wait for "go".

Build N16 (ranked like the other names, timed once at 100k, target under 15 ms), N18, CR-47, CR-48.
Test by hand: a song inside a long album scrolls into view with its row focused; a song with no album; a genre; accents and
Arabic text; no results; 9 searches leave 8; Delete removes one; everything by keyboard only. Stop.
```

## Stage 1.4-R · Release
```
XC-MP 1.4, release. Branch release/1.4.0.
Run the full regression suite once. Go through every "Done when" in BUGS.md and every CR table on the built installer.
Update CHANGELOG, STATUS, ROADMAP (1.4 shipped; parked items stay in Next), TESTING, and BUILD-NOTES.
List the new Arabic strings for native review. Don't tag. Stop and give me a short checklist to run on my own library.
```
