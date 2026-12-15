# XC-MP 1.1 · Build steps and prompts for Claude Code

Use with `docs/PLAN-1.1.md` (stage table, conflicts). One stage per session. Paste the stage prompt, approve its plan, let it build, check the gate, then start a fresh session for the next stage.

## Before you start (once)
1. Decisions are filled in below and in the prompts. Paste as is.
2. Commit the untracked files on `main`: `docs/design/v1.1/`, `docs/ROADMAP.md`, `docs/DESIGN-1.1-BRIEF.md`, `docs/PLAN-1.1.md`, this file.
3. Each stage is one session. Start with `/clear` or a new session, so credits aren't spent on old context.

### Decisions (fill in)
- **Scope:** **FULL** (decided 2026-12-04). Cheap cut, for reference = skip Stage E, Albums List + Split (C), detail side cards (D), Artists/Genres Table views (B), taskbar buttons + Open with (G).
- **Favorites tabs:** **BUILD CR-17** in Stage F (screens approved 2026-12-04, G6).
- **Media keys + Windows media overlay:** **IN, Stage G** (decided 2026-12-04).

### How to run each stage
1. Paste the prompt.
2. Claude writes a short plan and stops. Read it, answer, say "go".
3. At the gate, Claude reports in 2–3 lines with numbers and screenshots. Check them in the app.
4. If it passes, say "gate accepted, commit". Then start a new session for the next stage.

---

## Stage A · Foundation (required)
```
Start XC-MP 1.1, Stage A (Foundation). Read docs/PLAN-1.1.md and docs/design/v1.1/README.md and CHANGE-REQUESTS.md (CR-04, CR-08 data part, CR-11). Read only what this stage needs.

Decisions (Tarek):
- Scope: FULL
- Favorites tabs: build CR-17 (G6) in Stage F
- Media keys + Windows media overlay: IN (Stage G)
- Edit tags and Duplicates stay out. Build on a new branch `1.1` from main.

Do:
1. Update CLAUDE.md for 1.1: design source = docs/design/v1.1 as a delta on docs/design (README order of authority), the decisions above, 1.1 build order = stages A–H from PLAN-1.1.md. Update docs/STATUS.md.
2. Import the 1.1 sprite (docs/design/v1.1/icons/), i-refresh renamed i-rescan; fix every use.
3. Brand assets from docs/design/v1.1/brand/README.md: xcmp.ico as app/installer icon, NSIS header + sidebar BMPs (check tauri.conf first). Tray icons are copied in but wired in Stage G.
4. Missing cover rule B from docs/design/v1.1/graphics/GRAPHICS.md (title letter ≥ 96 px, note glyph below, never a disc).
5. DB migration with backup: track rating (0–5, app DB only), multi-genre per track (keep genre names exactly as tagged), release type, label, comment. One-time forced tag re-read so existing libraries get the new fields; don't change the scanner's normal logic (R-04).
6. In Rust: artist fallback (album artist → track artist → Unknown artist, Unknown last under ?), letter-rail grouping (A–Z with accents folded, everything else under # after Z, ? last), quality class (Lossless / Hi-Res / Lossy / unknown = none) per CR-03 rules.

Write the plan first and wait for my go. Ask before any new dependency.
Gate: migration run on a COPY of the real library (D:\XCMP-RealSample) with backup made; 100k scan and scroll numbers unchanged vs 1.0; unit tests for rail sort and quality classes. Report in 2–3 lines.
```

## Stage B · Sidebar + Browse (required)
```
XC-MP 1.1, Stage B (Sidebar + Browse). Read CLAUDE.md, docs/STATUS.md, then CR-02, CR-03, CR-12, CR-13 and docs/design/v1.1/XC-MP 1.1 - G3 Screens.dc.html screens 03–09, 15–17 and G5 01–06. Prototype files are references only; rebuild in React with tokens.

Build: new sidebar (no Duplicates). Browse hub with Ctrl 1–4: Songs (Grouped by album as 64 px header rows inside the same virtual list + Flat; non-album sort switches to Flat), Artists, Genres, Decades. Quality chips on every tab. Browse remembers tab, view, scroll, filter, sort. Context menu order + Go to genre (no Edit tags). The three new states.
If scope is CHEAP CUT: Artists and Genres are Grouped only, no Table view.

Plan first, wait for my go.
Gate: 100k rows: grouped scroll, sort and filter numbers vs 1.0 targets; screenshots matching G3 03–09 in light, dark and one RTL.
```

## Stage C · Albums + Playlists pages (required, part can be cut)
```
XC-MP 1.1, Stage C (Albums + Playlists pages). Read CLAUDE.md, docs/STATUS.md, CR-05, CR-06, CR-12 (Albums grid menu), G3 10–14 and 18, G5 02 and 04.

Build: Albums page with Grid (fluid covers, Ctrl + scroll / pinch 7→3 across, snapped, "N across" readout, remembered, one-time tip, webview zoom off on this view), A–Z rail, Sort / Quality / Source dropdowns, hover Play + More, Playing and In queue marks. 256 and 512 px thumbnail cache. Cover size menu. Playlists page (All playlists row, mosaic tiles, sort, New playlist).
If scope is FULL: also List and Split views (Ctrl 1–3). If CHEAP CUT: Grid only.

Plan first, wait for my go.
Gate: grid scroll at 3 and 7 across on 8k albums, thumbnail cache size on the real library, screenshots vs G3 10–14.
```

## Stage D · Album, Artist, Playlist pages (required, cards can be cut)
```
XC-MP 1.1, Stage D (detail pages). Read CLAUDE.md, docs/STATUS.md, CR-09, G4 01–07.

Build: Album and Playlist pages with the left info column (300 px; 232 px with queue open or at 1100), row rules (40/56 px, fixed right cluster, sticky header, tabular numbers), Album footer from tags, More by artist. Artist page: header, 96 px monogram, Top tracks as 6 song cards, Discography split by release type (none → Albums), All tracks. Playlist page: description, Sort (Custom order default), drag only in Custom order, two-line rows under ~700 px.
If scope is FULL: also the side cards (Details, Your listening, In your playlists, Top artists, Quality mix). If CHEAP CUT: Details card only.

Plan first, wait for my go.
Gate: screenshots at wide, queue open and 1100 vs G4 01–07, one RTL; playlist of 5k tracks scrolls smoothly.
```

## Stage E · Genre + Decade pages (CUT in cheap scope)
```
XC-MP 1.1, Stage E (Genre and Decade pages). Read CLAUDE.md, docs/STATUS.md, CR-10, G4 08–09.

Build: shared header like Artist, Albums | Songs switch, Albums as Grid. Genre sorts by artist with the letter rail. Decade sorts by year with the year jump row. Wire Browse strips and Go to genre to these pages.

Plan first, wait for my go.
Gate: screenshots vs G4 08–09; "No genre tag" and Unknown year pages work.
```
If cut: in Stage B, Browse genre/decade names open Songs filtered to that genre or decade instead.

## Stage F · Home + Rating + Favorites (required)
```
XC-MP 1.1, Stage F (Home + Rating + Favorites). Read CLAUDE.md, docs/STATUS.md, CR-07, CR-08, CR-17, G2 01–06, G3 01–02, G6 01–07.

Build: Home with Resume (+ Also unfinished), New in library, Rediscover (daily seed, Refresh), Heavy rotation, first-run card, each with the exact rules in CR-07. Rating: Info panel, context menu, keys 1–5 on a focused row (0 clears), Rating column off by default + one-time toast. Not in the play bar.
Favorites (CR-17, replaces the 1.0 page): tabs Overview · Loved & rated · Habits (Ctrl 1–3), with the membership rules, Undo toast, Habits periods and 7 × 24 grid, empty state and new strings exactly as CR-17 says. Habits is totals only, no per-play list (History is 1.2).
If CHEAP CUT: skip Also unfinished.

Plan first, wait for my go.
Gate: Home and Favorites on the real library and on an empty-history copy (first run); rating survives restart; Habits query time on 100k tracks with a generated year of plays; screenshots vs G2, G3 01–02 and G6 01–07 (one RTL).
```

## Stage G · Windows integration (required, part can be cut)
```
XC-MP 1.1, Stage G (Windows integration). Read CLAUDE.md, docs/STATUS.md, CR-14, CR-15, G5 07–08, docs/design/v1.1/brand/README.md (tray icons).

Build: Settings › General rows. Tray (black/white icon by taskbar theme, left-click show/hide, menu per CR-15, tooltip ≤ 127 chars), Close = Minimize to tray / Quit, launch at sign-in, start minimized, sleep timer (default 30 min, 10 s fade then pause).
If scope is FULL: also taskbar thumbnail buttons (Previous / Play-Pause / Next) and Open with (single instance, registered types per CR-15, no Opus, never take over defaults).
Media keys + Windows media overlay: IN, build them here.

New dependencies need my approval first: list each (likely tauri-plugin-autostart, tauri-plugin-single-instance, Tauri tray-icon feature, windows-sys features, souvlaki if media keys are IN) with why.
Plan first, wait for my go.
Gate: a manual checklist I run on my machine (tray, close, sign-in, sleep timer, and whichever extras are in).
```

## Stage H · Strings, RTL, release (required)
```
XC-MP 1.1, Stage H (strings + release). Read CLAUDE.md, docs/STATUS.md, CR-16.

Do: check every new string exists in English and Arabic (Arabic marked draft for native review). RTL pass on every new screen (logical properties, transport/progress/times stay LTR, metadata dir="auto"). Update CHANGELOG, ROADMAP, STATUS. Bump to 1.1.0-rc.1, build the installer.

Plan first, wait for my go.
Gate: one RTL screenshot per new screen; installer installs and the app opens on the real library.
```

---

## When something goes wrong
- **A design gap** (something the screens don't show): Claude must stop and write a one-paragraph change request, not improvise.
- **Credits running low mid-stage:** say "stop, commit what works, write where you are in docs/STATUS.md". The next session picks up from STATUS.
