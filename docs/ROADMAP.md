# XC-MP · Roadmap

Updated 2026-12-04 (rev 3: 1.0 = rc.2 as built; the polish round moved to 1.1 and starts in Claude Design; visualizer cut).
The single list of what's shipped, what's left and what comes next.
`docs/STATUS.md` holds build detail, `docs/ISSUES.md` holds bugs, and this file holds versions and ideas.

---

## 0 · Where things live

| Place | Its job | Source of truth for |
|---|---|---|
| **Repo `D:\Projects\XC-MP` + Claude Code** | Building | What exists, what's left (this file, STATUS, ISSUES, RISKS, CHANGELOG) |
| **Claude Design** | Exploring UI | Nothing after a freeze. It produces a frozen package that goes into `docs/design/` |
| **Claude chat project "XC-MP"** | Thinking: research (R1–R6), decisions, prompts for Design and Code | Nothing. Decisions made in chat are written into this repo |

**Flow for any new idea:** Inbox (bottom of this file) → triage into a version → if it changes the UI: Claude Design → frozen package in `docs/design/` → Claude Code builds it. If it doesn't change the UI, Claude Code builds it directly.

### One version number
The app version is the only version.

| Old label | What it really is |
|---|---|
| Claude Design "v1 … v5.0" | Exploration drafts. v5.0 became the 1.0 design |
| "UI freeze v1.0" / handoff package | **Design for app 1.0** (frozen 2026-12-01) |
| **Design 1.1** (next) | The new frozen package for the polish round: Home, Browse, Favorites, Rating, plus design debt. Starts in Claude Design (§2) |
| Design system "v1.1 RC" (`design-system/v1.1/REFINEMENT.md`) | Already merged into the 1.0 design. A different thing from "Design 1.1" above |
| "V1 / V2 screens" (Oct–Nov Claude Design rounds) | V1 = app 1.0. V2 = the Library Manager screens, see §3 |
| Original build "Phase 0–7" (Oct 24 plan) | Mapped in the table below |
| `1.0.0-rc.1` | App release candidate (Dec 3) |

### The original plan (Oct 24) vs. what exists

| Original phase | Planned | Now |
|---|---|---|
| 0 | Spec, CLAUDE.md, tokens | Done |
| 1 | Headless engine | Done (Opus and AAC-gapless are known gaps) |
| 2 | Scanner + DB, 100k tracks | Done (cold-cache scan risk R-04 open) |
| 3 | Player UI on real data | Done. Rework planned in 1.1 |
| 4 | History, favorites, playlists, **stats**. The v1 cut line | Done except the stats page. Stats move into Favorites › Habits (§2) |
| 5 | Visualizers + mini-player | Mini-player done. **Visualizers cut 2026-12-04** (GPU cost, R-08) |
| 6 | Manager: tag editing, artwork, organization | On hold until after 1.0 (§3) |
| 7 | Polish, installer | Installer done. Polish round is 1.1 (§2) |

---

## 1 · Version 1.0 · Player core (rc.2 as built)

### Built and gated
- Stages 0–4: tokens and theming, shell, 100k virtualized table, Rust library (SQLite + FTS5, scanner, states S-01–S-10), playback engine (Symphonia + cpal, gapless FLAC, queue)
- Stage 5A–5E: All Music, Ctrl K search, Albums + Album detail, Artists + Artist detail, Home, Lyrics (embedded), Favorites, Playlists, Pins, drag and drop, Settings, full Arabic / RTL
- Listening modes: full-screen player, mini player (248 × 348)
- Stage 6: NSIS installer (per-user, unsigned, WebView2 embedded), logs, crash handling, About
- rc.1 real-library fixes, committed and gated 2026-12-04: A1–A9, B1–B9, C1

### Left before tagging 1.0.0
| # | Task | Who |
|---|---|---|
| 1 | Export the **rc.2** installer (version bump only, no new features) | Claude Code |
| 2 | Install rc.2, retest on the real library, log anything new in ISSUES.md | Tarek |
| 3 | A5 leftover: exact steps if the queue keyboard move or "Then from" duplicates still happen | Tarek |
| 4 | Physical output-device unplug test (R-07, `verification/stage-4/numbers.md`) | Tarek |
| 5 | Cold-cache scan on real files + drive type / Defender exclusion check (R-04) | Tarek |
| 6 | App icon: 1024 × 1024 PNG → `src-tauri/icons/source.png` → `npm run icons` (CR-01) | Tarek |
| 7 | Clean-machine install check (`verification/stage-6/numbers.md`) | Tarek |
| 8 | Arabic strings review for the existing screens, including `mini.*`, `fs.*`, `lm.*` | Tarek |
| 9 | R-01 idle-machine scroll run (small, optional) | Claude Code |
| 10 | Bump to 1.0.0, build, tag | Claude Code |

**Rule:** 1.0 is what is built today plus the rc.2 fixes. No new features. The polish round and everything in §2 starts in Claude Design, not in code.

---

## 2 · Version 1.1 · Polish round + design debt (design first)

> **Status 2026-12-07:** built as **1.1.0-rc.1** on branch `1.1`, Stages A–H, from Design freeze 1.1 (2026-12-04). The rest of this section is the plan as written before the freeze.
>
> **Not in 1.1:**
> - Taskbar progress bar and the selection-footer totals: CR-15 and the 1.1 screens do not include them.
> - Everything in `docs/design/v1.1/PARKED-1.2.md`.

**Order of work. Nothing is built before step 3:**
1. **Claude Design exploration:** Home, Browse hub, Favorites as taste, the Rating component, and the Settings rows for tray, launch at sign-in and sleep timer. Use the library facts below.
2. Review together and settle the open questions (Browse hub replacing the four sidebar entries; Moods).
3. Freeze as **Design 1.1** in `docs/design/`, together with the design-package housekeeping (§2c).
4. Decide the build scope from the frozen design and stage it. Suggested order: rating + data → Browse → Home → Favorites / Habits → Windows integration. Claude Code builds in gated stages with a plan first.

### Library facts (data check, 2026-12-04, read-only copy of the real library)
| Check | Result |
|---|---|
| Tracks | 5,423, none marked missing |
| Genre | 4,007 (73.9 %), 151 genres, the biggest is Rock at 6.8 %. Next: Pop, Alternative, Hypnagogic Pop, Folk, Indie, IDM |
| Year | 5,243 valid (96.7 %); 12 impossible (up to 2810). Decades: 2010s 34.3 %, 2020s 18.3 %, 2000s 16.7 %, 1990s 10.7 %, 1960s 7.5 %, 1980s 5.0 %, 1970s 4.2 % |
| Album artist | 4,693 (86.5 %), so about 730 tracks have none |
| Play history | 83 plays since 2026-12-03, all testing. 14 favorites |
| MOOD / rating tags | **Not checked.** The scanner does not store them. A read-only `lofty` tool behind `dev-tools` would count them; skipped for now |

**What this means for the design:**
- Genres needs an "Untagged" bucket (26 %) and a top-N plus A–Z layout. No merging of near-duplicate genres.
- Decades needs an "Unknown" bucket and must ignore impossible years.
- The Artists page may hide the artists of those ~730 tracks (the directory lists album artists only). Unverified.
- Every taste and habits view must work with almost no history.

### Polish round (decided 2026-12-04, moved to 1.1)
**Goal:** every page has one job. No page is just a list of the same tracks seen from another angle.

**Diagnosis (observed in the current build, rc.1):**
- Home is five stacked sections of the same visual weight (one resume card, then lists). It only reflects recent listening; nothing helps you rediscover music.
- Favorites is a list of hearted items. It says nothing about taste or habits.
- All Music, Albums and Artists are three views of the same library. The Artists directory shows a name and an album count, with a monogram.
- The sidebar Artists tree duplicates the Artists page. Favorites show on both Home and Favorites.

**Proposed page jobs (pending approval):**

| Page | Job | Contents | Data it needs |
|---|---|---|---|
| **Home** | "What should I play now?" | Resume hero · quick starts (Shuffle library, Play favorites, Rediscover, Recently added, Never played) · Rediscover shelf · New in library · compact Heavy rotation. Cover shelves for albums, lists only for tracks. Max 4–5 sections, each answers a different question and has a play action | Play history (have), date added (have), rating (new) |
| **Browse** (hub, replaces the All Music / Albums / Artists / Genres sidebar entries) | "Find music by how I think about it" | Tabs: Songs (today's All Music table) · Albums · Artists · Genres · Decades · Folders · Collections · Quality. Each tab shows live counts and a preview, not just a link | Genre and year tag coverage in the real library (**unchecked**), format / bitrate (have), playlists and saved views (have) |
| **Favorites** | "Who am I as a listener?" | Tabs: Overview (taste summary, on repeat, forgotten favorites) · Loved (songs / albums / artists) · Rated (by stars) · Habits (top tracks / albums / artists by period, listening by hour and day, totals) | Hearts (have), rating (new), play history (have) |
| **Rating** | A quality judgement, separate from the heart | 1–5 whole stars, 0 = unrated. Heart = "keep this". Rating = "how good". Shown as a column, in the context menu, in the Info panel and the play bar; keys 1–5 and 0. Album rating = shown average, never stored. Stored in the app database only (same rule as favorites) | New `rating` field, DB migration with backup |

**Limits, stated up front:**
- **Moods have no data.** Files carry no mood unless they have a MOOD tag, and automatic mood detection needs audio analysis, which is out of reach. Options: show Moods only if the real library has MOOD tags, or let users create their own labels (stored in the app database), or drop it.
- **"Discovery" means rediscovery.** There is no recommendation engine for a local library. Everything is derived: not played in 90 days, loved but forgotten, never played, new in library.
- **Habits data is thin and starts at install.** History records plays that crossed 50 % or 4 minutes. Skips are not stored. "Hours listened" is therefore approximate. The page must look good with 40 plays, not only with 4,000. (Option: start recording skips now; the data only accrues forward.)
- **All user data lives in the app database** (favorites, ratings, playlists, history). A moved file loses it (R-02). That raises the value of a user-facing export and restore (below).

---

## 2b · Feature gaps vs. other players (triaged 2026-12-04)
Source: your two AIMP screenshots (observed) plus what players commonly offer. "Cost" is my estimate, not measured. New dependencies need your approval (CLAUDE.md).

### Seen in your AIMP screenshots
| What you showed | Status here | Verdict |
|---|---|---|
| Taskbar thumbnail with previous / play / next buttons | Absent | **1.1.** No Tauri API: needs raw Windows calls, moderate risk. Show the cover art, not a logo |
| Tray icon showing paused state | Absent (tray was left out of v1) | **1.1.** Tauri has tray support built in. Low cost. Make it a Settings option |
| Taskbar tooltip "Artist - Title [Paused]" | Absent | **1.1**, comes with tray and Windows media overlay |
| Star ratings on album cards and track rows | Absent (no ratings in v1) | **1.1**, part of the polish round |
| Selection footer "3 / 1:03:29 / 267 MB" | Unknown whether the selection bar shows duration and size | **1.1** if missing. Low cost |
| Album group headers in the queue with count and total time | Partly ("Then from <album>") | 1.2 |
| Format line under each queue row ("FLAC :: 44 kHz, 641 kbps") | Format badge in All Music only | 1.2, as a row-detail option |
| Missing-file marker "< not found >" | Have (S-06) | Done |
| Quick filter per list | Have ("Filter this list", Ctrl F) | Done |

### Windows integration
| Feature | Status | Cost | Verdict |
|---|---|---|---|
| **Media keys** (play / pause / next / previous) | Absent (left out of v1, CHANGELOG) | Low | **1.1**, the biggest gap |
| **Windows media overlay** (volume flyout and lock screen: title, artist, cover, controls) | Absent | Low–medium. The Rust crate `souvlaki` was in your October research | **1.1** |
| Taskbar progress bar | Absent | Low (built into Tauri) | **1.1** |
| Open with / file association (double-click a FLAC, it plays) | Absent | Medium. Needs single-instance, file-association in the installer, and playing a file that is not in the library | 1.1 first pass; later if library-less playback complicates it |
| Drag a file from Explorer onto the window to play | Absent | Medium | 1.2 |
| Minimize to tray, launch at sign-in | Absent | Low | **1.1** (Settings rows, tiny design) |
| Global hotkeys | Absent | Low | 1.2 (media keys cover most of it) |
| Jump list (recent playlists, controls) | Absent | Medium, low value | Later |
| Track-change toast (opt-in) | Absent | Low | Later |

### Playback
| Feature | Status | Cost | Verdict |
|---|---|---|---|
| Sleep timer | Absent | Low | **1.1** (small popover) |
| Stop after current track | Absent | Low | **1.1** |
| Smart playlists (rules: played > 5 times AND added in 30 days) | Absent | Medium, maps to SQLite | 1.2 |
| Crossfade, waveform seek bar | Absent | High (R1: bug-prone) | Later |
| Equalizer | Absent | Medium–high | Candidate after 1.1 (§3) |
| Gapless, ReplayGain, output device, signal path | Have | | Done |
| Playback speed, A–B repeat | Absent | Low | Skip (rare for music) |

### Library, data and taste
| Feature | Status | Cost | Verdict |
|---|---|---|---|
| Ratings | Absent | Medium (migration, column, keys, i18n) | **1.1** |
| Listening stats / habits | Absent (history is recorded) | Medium | **1.1**, inside Favorites › Habits |
| Rediscover (loved or rated but not played in 90 days; albums not played in months) | Absent | Low (SQL) | **1.1**, on Home |
| Genres, Decades, Quality collections | Genres hidden in v1; the rest absent | Low–medium, depends on tag coverage | **1.1** if the data check supports it |
| **Export and restore user data** (favorites, ratings, playlists, history as JSON) | Absent. Boot repair keeps 3 database backups, but nothing user-facing | Low | **1.1**, since the database is the only copy |
| M3U import / export | Absent | Low | 1.2 |
| Live file watching | Unverified in the build | Medium | Check first |
| Scrobbling (Last.fm / ListenBrainz) | Absent | Medium, needs network and keys | Later |
| Auto-update | Absent | Needs code signing | Later |

### Customization
| Feature | Status | Cost | Verdict |
|---|---|---|---|
| Theme, accent presets, density, columns | Have | | Done |
| Customize Home | Cut in 5E | Decide inside the Home redesign | **1.1**, decided inside the Home redesign |
| Keyboard shortcut editor, Layout settings | Deferred | Medium | 1.2 |
| UI scale / font size | Unknown | Low–medium (token scale) | 1.2 |
| Album grid size slider | Absent | Low | 1.2 |
| Hide / show sidebar sections (Genres and History are hidden today) | Absent | Low | 1.2 |

---

## 2c · Design package housekeeping (part of Design 1.1) + deferred to 1.2
◆ = needs design.

**Design package housekeeping (◆, no new features)**
- Merge the build corrections from `docs/design/CHANGELOG.md` into the registry
- Move token gaps into `tokens.json` (`layout.tokens.json` shell sizes, palette 640, dialog 520, title-bar search 200, volume slider 120)
- Add density glyphs and the app icon to the sprite
- Finish the off-scale radius and font mapping (`v5.0/TOKEN-AUDIT.md`)

**Deferred to 1.2**
- ◆ Settings › Layout & Workspace, Settings › Keyboard
- ◆ History page (may be replaced by Favorites › Habits)
- ◆ Artist discography: one album per year row (C3); "Appears on" section
- ◆ Sidebar tabs icon-only at the narrowest width (B5)
- Sidecar `.lrc` lyrics (C2)
- Albums List / Split views; Artists Grid / List / Split
- Playlist folders; M3U import / export; smart playlists
- Drag a file from Explorer to play; global hotkeys
- Queue album group headers and row detail line; UI scale; album grid size
- Favorites survive a retag (R-02b); relink single moved files (R-02)

---

## 3 · After 1.0 · candidates (undecided; evaluate once 1.0 is tagged)

### Equalizer (proposed scope, not committed)
- Up to ~10 parametric bands (peak and shelf; frequency, gain, Q), auto-preamp to prevent clipping, frequency-response graph, presets, per-output-device profiles, import of AutoEQ / Equalizer APO profiles
- Bypass is exact pass-through (bit-perfect stays intact when off); EQ appears in the signal-path popover; parameter changes never lock the audio thread
- Out for now: room correction, convolution, VST

### Library Manager (the "V2" plan): on hold
Tag editing is **not cut**, but nothing starts before the 1.0 evaluation. If it comes back, start small: single-track and album tag fix only. The rest (batch tagging, duplicates, file organization, enrichment) needs a separate decision.

Nothing in the app writes to files today. The V2 screens predate the v5 design system and would need redoing.

**Decisions already made (Nov 21 round, can be overridden)**
- The metadata editor docks in the right pane
- Every tag write goes through a before / after diff review
- Duplicate removal defaults to library-only; Recycle Bin is separate and confirmed
- Artist merge is non-destructive, with Unmerge

**Engineering rules already written down (R4, R6)**
- Atomic writes: copy to `.tmp` → lofty writes the tag → fsync → atomic rename
- A write to the playing file must fail cleanly with "file in use", never crash playback
- Every file-changing action has an explicit confirm with item count
- Multi-value artists split into arrays; handle names like "AC/DC"
- No bulk calls to MusicBrainz / AcoustID / Discogs (1 req/s limit, commercial terms). Enrichment is manual per album, or the user's own API key
- Undo for every batch edit

Performance note: tag writes are rare and on demand, so they do not affect scrolling or playback. The risks are data safety and disk reads (a cold read of 100k files took 720 s on your machine, R-04).

### Other candidates
- Folder view as a browsing fallback (the Sources tree may cover part of it: unverified)
- Scrobbling, auto-update (needs code signing), jump list, track-change toast
- Custom accent colour beyond presets

---

## 4 · Cut
- **Audio visualizers** (cut 2026-12-04, Tarek). The equalizer bars alone took the GPU from 4 % to 24 % of a core until they were throttled to 7.8 % (R-08). A real FFT canvas would cost more. Reopen only with a measured GPU budget.

## 5 · Later · Audio engine (only if a real need appears)
- Opus playback (`symphonia-opus`): reopen if your library has `.opus` (R-06)
- AAC gapless via iTunSMPB (R-05)
- CUE sheets, DSD
- WASAPI exclusive mode
- Multi-channel output (5.1 → stereo downmix)
- High-contrast theme
- Mobile app: separate project, design already exists

---

## 6 · Inbox · unsorted ideas
Add one line per idea: date · idea · UI change? (yes / no). Triage into a version later, not while writing it down.

-
