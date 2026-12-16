# XC-MP | Project review and proposed direction

7 December 2026 · Tarek’s decision draft · Baseline: local branch `1.1`, commit `e18e549`

## What is worth building?

**Proposed promise:** Open your music collection, find an album you want to hear, and pick up exactly where you left off. XC-MP should make that feel natural with 500 albums and stay responsive with 100,000 tracks.

The best demonstration already exists. In the real-library Home capture, XC-MP remembers that *Lift Your Skinny Fists Like Antennas to Heaven* stopped in track three at 10:59. One Resume button brings back that listening session. Below it are albums the listener owns and has never played in the app. That sequence ties together local ownership, album identity, playback and rediscovery. It gives the project a clearer purpose than a longer list of supported features.

That promise is a proposal. The strongest evidence is from Tarek’s collection and the project’s own tests. Broader demand, a paying audience and a preferred distribution channel are open questions. The first decision is whose listening session the next version must improve.

## What exists today

| Area | Current experience | Implication for a rethink |
|---|---|---|
| First use and library | Add local folders, read tags, watch or rescan sources, browse during indexing and locate a moved source. Missing files retain a database record. | Time to the first playable album and confidence that a scan is progressing matter as much as total scan time. |
| Home | Resume, approximate unfinished albums, new additions, rediscovery and heavy rotation. Sparse-history and first-run states exist. | Judge Home once on first use and again after several days of listening. Each state knows different things. |
| Find and browse | Global Ctrl+K search. Browse offers Songs, Artists, Genres and Decades, with grouping, filters and detail views. The sidebar also exposes artists, playlists, sources and pins. | Test where someone goes for a known song versus an album they have forgotten. Extra routes earn their space if they help a different task. |
| Album listening | Albums has Grid, List and Split views, cover sizing, a letter rail and album detail. Album, artist and playlist pages use the same collection data. | Preserve a listener’s position when they inspect an album and go back. Decide how prominent each view should be after observing use. |
| Playback and queue | Gapless FLAC, seek, shuffle, repeat, ReplayGain, output selection, mini and full-screen players. The queue has a current track, explicit Up next entries and a snapshot of the original playing context. Restart restores the session paused. Embedded lyrics can be plain or time-synced. | The revealing queue test is “play this next, then go back to my album.” A user should be able to predict both upcoming tracks. |
| Personal collection | Hearts, ratings, playlists, pins, play events and Favorites with Overview, Loved & rated, and Habits. A play counts after half the track or four minutes, whichever comes first. | These represent time invested by the listener. Losing a playlist position or a rating after moving music costs more than losing a cached cover. |
| Windows | Per-user NSIS installer, tray, media keys and Windows media overlay, taskbar buttons, sleep timer, launch at sign-in, single instance, and Open with for supported files and M3U/M3U8. Files outside the library can play temporarily. | Opening a playlist file and saving/importing a managed playlist are different promises. Explorer multi-select currently leaves the last hand-off active. |
| Visual system and access | Custom window, theme/accent/density controls, bundled IBM Plex Sans and Arabic, local artwork, shared tokens and icons, keyboard paths, focus and reduced-motion rules. Arabic UI mirrors navigation while transport and times retain their direction. | A visual revision can reuse the components and tokens. Check mixed-script metadata, keyboard use and narrow layouts on the same listening tasks. |

Design authority is the [1.1 handoff](design/v1.1/README.md) and its change requests, layered on the [1.0 design](design/README.md). The G2 sidebar was superseded by G3, and the G4 song-card experiment was rejected. G6 Favorites was approved. Screens from these packages should be interpreted with those decisions in mind. The [real Home capture](verification/1.1-f/real-home.png) and [Favorites capture](verification/1.1-f/01-overview-1440-dark.png) show the implemented experience.

## Engineering and data worth preserving

| Part | How it works | Where to start |
|---|---|---|
| Desktop and UI | Tauri 2 hosts React 19, TypeScript and Vite in WebView2. React displays state and sends commands. Large lists use virtualization. Browser preview has mock data and cannot validate desktop behavior. | [Shell](../src/shell/Shell.tsx), [navigation](../src/shell/nav.ts), [desktop configuration](../src-tauri/tauri.conf.json) |
| Catalogue and search | Rust scans files and reads tags with lofty. SQLite stores the catalogue and listening data. FTS5 trigram and an in-memory index support search and browsing. Folder fallback helps group albums with incomplete tags. Artwork thumbnails are built on demand from the user’s collection. | [Scanner](../src-tauri/src/scan.rs), [album identity](../src-tauri/src/identity.rs), [database](../src-tauri/src/db.rs), [artwork](../src-tauri/src/art.rs) |
| Library continuity | The current schema is v8. Earlier upgrades added ratings, multiple genres and playlist/listening fields. Migrations and duplicate repair have backup paths. A moved source can often be relinked. An individually moved track can still acquire a new ID. Album and artist favorites can lose their match after a retag. | [Repair](../src-tauri/src/repair.rs), [migration evidence](verification/1.1-a/numbers.md), [risk register](RISKS.md) |
| Sound | Symphonia decodes in Rust. The converter handles channels, gain and rate conversion. A ring buffer feeds cpal over Windows shared audio. Rust owns queue order. Device loss should pause and require the listener to resume. | [Audio engine](../src-tauri/src/audio/engine.rs), [queue](../src-tauri/src/queue.rs), [playback verification](verification/stage-4/numbers.md) |
| Delivery and diagnosis | Separate benchmark builds, generated fixtures, a real WebView harness, screenshots, local logs and Rust tests already exist. The installer embeds the WebView2 bootstrapper. | [Build settings](../package.json), [release checks](verification/stage-6/numbers.md), [Windows checklist](verification/1.1-g/checklist.md) |

The six [research reports](research/) cover market positioning, interaction design, playback, library architecture and distribution. They disagree on the cost of owning a native audio engine. Since those reports were written, the project has demonstrated gapless FLAC on real output and sample-exact seeking in its FLAC fixture. Reopen the engine choice if a reproducible listening problem warrants it. The current evidence supports investing the next design effort elsewhere.

## What the evidence supports

| Question | Recorded observations | What remains to learn |
|---|---|---|
| Does it handle a real collection? | A saved snapshot contained 5,423 tracks, 475 albums and seven sources. The v5→v6 migration preserved the checked row counts and passed integrity checks. About 26% of tracks had no genre tag. | Check a current upgrade on a copy, including playlist order, ratings, pins and resume position. Test missing metadata throughout any new design. [Migration](verification/1.1-a/numbers.md) · [Real-library run](verification/windows-real/windows-real.json) |
| Does it scale? | At roughly 100k tracks, Stage A measured a 0.50 s incremental scan and ~6 ms p95 FTS filtering. Stage B measured a grouped filter keystroke to paint at 25.4 ms on the unthrottled system. | Search-engine time, painted UI time and first scan time answer different questions. One cold-cache 100k scan took 720 s against the 45 s target. Recheck the storage and cache conditions on representative music. [Stage A](verification/1.1-a/numbers.md) · [Stage B](verification/1.1-b/numbers.md) · [Cold-read risk](RISKS.md) |
| Does the UI hold up under load? | The 100k Stage F run opened Home in 119 ms and Favorites in 127 ms at normal CPU speed. Loved & rated scrolling recorded 0% frames over 16.7 ms at normal speed. At 4× CPU throttle and 3,000 px/s it reached 33.6%. | Set expectations for the Windows hardware you intend to support. Repeat slow-machine measurements on the same view before spending time on a redesign for performance. [Stage F](verification/1.1-f/numbers.md) |
| Can a listener trust playback? | Real-device FLAC loopback recorded zero gaps of at least 2 ms and zero engine underruns in the test. An injected device failure paused playback. AAC gapless and Opus playback have documented limits. | Confirm a physical headset disconnect and reconnect, including silence on other devices. Exercise queue edits and restart during ordinary listening. [Playback](verification/stage-4/numbers.md) · [Risks](RISKS.md) |
| Is 1.1 ready to distribute? | A–F have recorded verification. G has implementation, a built installer and partial automatic checks. Its report records 62 passing Rust library tests. H, the Arabic/RTL and release pass, is marked unstarted. Both package manifests still say `1.0.0-rc.2`. | Complete G on Windows, native Arabic review, clean-machine install/upgrade and release labeling. An installer carrying the rc.2 filename can contain 1.1 work. Identify the build by branch and commit during evaluation. [Status](STATUS.md) · [Windows checks](verification/1.1-g/checklist.md) |

These are historical project measurements. This review inspected repository contents and existing captures. It did not run a new benchmark, install a build or open the live music database.

## Three directions Tarek could choose

| Direction | The user who benefits | First experiment | Cost or dependency |
|---|---|---|---|
| **Album-first daily player** · recommended starting point | Someone who owns an album collection, listens across sessions and wants to rediscover it | Observe three real sessions, beginning with resume, a known album and “I don’t know what to play.” Record which entry points lead to listening. | Most of the experience is built. Design time goes into the few interactions that cause hesitation. |
| **Library organizer** | Someone whose recurring problem is moved files, messy tags, duplicates or broken playlists | On a disposable collection, move a rated track, rename an album and reconnect a source. Record what survives and where the user expects a repair action. | Stable identity and recovery come first. File editing adds previews, safe writes and recovery work. Historic manager mockups predate the current system. |
| **Listening history and rediscovery** | Someone who frequently asks what they used to play or which records they have overlooked | Use Home and Habits with actual listening history for a week. Record whether a suggestion starts a session and which questions the listener still cannot answer. | Cold-start behavior and limited history matter. A standalone History page needs a distinct use case beyond Habits. |

The first direction is the lowest-cost way to learn because the existing build can demonstrate it today. Public release is a separate audience decision for any of the three directions. If this is primarily Tarek’s own player, use return visits and friction on his collection as the measure. If it is for other collectors, observe first-run use on unfamiliar collections before broadening the scope.

## Proposed sequence

| Order | Work and owner | Completion evidence |
|---|---|---|
| 1 · Choose the promise | Tarek chooses the primary listener, the task XC-MP should do exceptionally well, and a recent moment when it fell short. Use one of the directions above or replace it. | A one-sentence brief, one concrete example, and up to three priorities. The existing priority order is UX and motion, reliable FLAC-first playback, then 100k performance. |
| 2 · Observe the current desktop build | On a copy of the collection, walk through first folder → first album, known-track search → play next → return to album, and close → reopen → resume. Repeat at 1100 px and with a mix of Arabic and Latin names. Add the chosen direction’s experiment. | For each task, record the expected result, where the user hesitated, and whether the right music played. Rank the three most consequential problems. |
| 3 · Resolve release and data risks | For a release, finish the Windows checklist, physical device test, Arabic review, clean install and upgrade checks. Measure a cold first scan separately from incremental startup. Reproduce single-file move and retag behavior before designing a repair. | A build identifier, measured values with machine conditions, a short list of accepted limits, and a decision on any issue that risks losing listening data. |
| 4 · Design one improvement | Tarek selects the highest-impact observed problem. Claude Design explores that journey with real titles, missing fields, keyboard navigation and RTL. Compare it with the existing interaction. | A revised flow that demonstrably removes the observed problem, with an approved change request if it changes frozen UI. If the existing flow wins, retain it. |
| 5 · Implement and decide the release | Once approved, Claude Code implements one bounded change and runs the relevant existing tests and benchmarks. Tarek repeats the original task. Decide whether to tag 1.0 separately or make the verified 1.1 build the next release. | The original task passes, the affected data survives upgrade, and the installer reports the intended version. Then choose the next problem from observed use. |

**Scope held for a later decision.** Tag editing, duplicate management, smart playlists, playlist folders, sidecar lyrics, EQ, exclusive output, CUE/DSD and mobile all answer different needs. The roadmap records a later explicit cut for the visualizer. Album List/Split, Genre/Decade details, Favorites Habits and Windows media integration already exist on this branch. Scheduling those again would duplicate completed work.

**Working agreement.** Tarek owns product decisions. Use chat for discussion, Claude Design for UI exploration, and Claude Code for approved implementation in small verified steps. This proposal has no dates, credit estimates or new dependencies. The stage owners and completion evidence let Tarek choose the pace after the product direction is settled.
