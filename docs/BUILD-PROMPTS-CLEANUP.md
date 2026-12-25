# XC-MP · Cleanup prompts for Claude Code (before any new feature)

Source: the housekeeping review of 2026-12-25 (`main` at 966c518) and Tek's 8 bug reports. T = Tek's bugs, H / M = review findings.

**How Tek uses this:** one Claude Code session per phase, in order. Paste the line shown at the top of the phase. Merge the PR before starting the next phase.

| Phase | Branch | What you get |
|---|---|---|
| 1 | `cleanup/1-data` | Nothing can act on the wrong track or lose data |
| 2 | `cleanup/2-playback` | Taskbar, seek bar, queue play, fast Open with, real shuffle. First new installer: 1.3.0-rc.2 |
| 3 | `cleanup/3-speed` | No freezes during scans, less work while idle |
| 4 | `cleanup/4-consistency` | Drawers, Browse highlight, sticky bars, error messages, dead code out |
| 5 | `cleanup/5-release` | Docs true, automatic checks, 1.3.0 final |

## Rules for every phase
1. Read `CLAUDE.md`, `docs/STATUS.md`, this section and your phase only. Line numbers are from commit 966c518 and will drift: find code by the function or component name.
2. Start: `git status`. If there are uncommitted changes other than this file, stop and show them. Never discard them. Then switch to `main`, pull, and create the phase branch.
3. Plan first: for each item, confirm the cause in the code, then list the files, the fix, the risk and the test. If a finding is wrong or already fixed, say so and drop it. **Stop and wait for Tek's "go" once per phase.** After "go", do all steps without stopping, unless a step says STOP.
4. For each bug: write the test first and see it fail on the old code, then fix it. Rust: unit tests. Frontend: put the logic in a small pure function and test it with `node --test` in `scripts/tests/` (see `years.test.mjs`). If a bug can't be tested that way, give the exact manual check instead.
5. One commit per item, with its number in the message (`H1: select tracks by id`). One PR per phase. Don't merge it: Tek does.
6. No new features, dependencies, tokens or design changes. No refactor outside the item. New ideas go in one line at the end of the report.
7. Test on a copy of the library (`XCMP_DB`), never on Tek's real one. New strings go in `src/i18n` with an Arabic draft.
8. Testing policy in CLAUDE.md applies: targeted tests while working. Run the 100k benchmark only where a step asks for it.
9. Gate at the end of the phase: `cargo test`, `npm run build` (style check, string check, tsc, vite), the phase's gate list, `CHANGELOG.md`, `docs/STATUS.md`. Then report in this order: result, what was not done, tests run and skipped, Tek's checks. Stop.

---

## Phase 1 · Protect data, stop wrong-track actions
Paste: `Read docs/BUILD-PROMPTS-CLEANUP.md and do Phase 1.`

```
First commit: add docs/BUILD-PROMPTS-CLEANUP.md to the repo and to the docs map in docs/STATUS.md.
In STATUS, mark PR #32 (1.4-C) as merged and set "In progress" to the cleanup.

1A · Data (Rust)

H5 Backup can be cut short and still report success. userdata.rs, userdata_export: the BufWriter is dropped without a
   flush, then the file is renamed over the old backup. Flush, sync_all, then rename. Any error keeps the old file,
   removes the .part file and reaches the UI. Test with a writer that fails at the end.

H6 A crash during a database upgrade stops the library from opening. db.rs, open: v1-v5, v7 and v8 run outside a
   transaction and user_version is written once at the end. Make every step one transaction that includes its own
   user_version. v6 must keep foreign_keys off around its transaction (that PRAGMA does nothing inside one), and its
   album-artist refresh and retag flag belong to the same step.
   A database newer than SCHEMA_VERSION: do not open or change it. Show a clear message (existing dialog plugin) and quit.
   Tests: fail in the middle of each step, reopen, and get the full schema with the data intact; a newer version is refused
   and the file is unchanged.

H4 Smart playlist rules break after a restore. smart.rs Rule.value holds a genre or artist database id; userdata.rs
   exports that id as is. Ids also change or get reused after a cleanup.
   Store the name beside the id inside the rules JSON (no schema change), fill it in for existing rules, resolve by folded
   name when the id no longer matches it, and export names. A rule whose name isn't in the library is kept and matches
   nothing, also for "is not". Old backups hold only ids and can't be resolved safely: keep the playlist, and count these
   rules in the restore preview.
   Tests: restore into a library where the ids differ; genre removed and its id reused; an old backup file.

H7 Open lists point into the old index after a rebuild. library.rs: views hold positions, but rows, ids and view_ids read
   the current index. Reproduced: wrong tracks, then an out-of-bounds panic. albums.rs (views near 453-480) has the same
   pattern. Keep the Arc<Index> (or the ids) with each view. Views are capped, so check the memory held by old indexes
   at 100k. Check artists.rs, favorites.rs and browse.rs for the same pattern.
   Test: query, add a track, rebuild, read the view: same ids as before. Then remove tracks, rebuild, read: no panic.

M1 An unplugged drive marks tracks missing. scan.rs, the WalkDir loop: errors other than PermissionDenied are dropped, and
   unread folders look empty. If any part of a source could not be read, don't mark the tracks under that part missing.
   If the root goes away during the walk, treat the source as offline.

M2 Repair and Locate. scan.rs relink: the source match has no folder boundary ("D:\Music" matches "D:\Music2"), and its own
   merge loses the rating and leaves track_genres rows. Match whole path parts and reuse repair::merge_track. Take the same
   scan gate that other writers use. repair.rs duplicate_pairs: never merge into or from a source that is offline.

1B · Selection (frontend)

H1 TrackList.tsx keeps the selection as row positions (`sel`). After a sort, filter, scan or un-love it covers other tracks,
   and Remove, Delete file and rating act on them. Make the selection follow the item, not the row. Use the track id, except
   in playlists, where one track can appear twice: use the playlist item's own position from the data and clear the
   selection when the order or content changes. Focus and the Shift anchor follow the same rule.
   Hosts to check: Album, Artist, Playlist, Smart playlist, Loved & rated, Most played, Recently added, Home, Habits.
   An open context menu or confirm dialog acts on the ids it was opened with.

H2 Actions skip rows that are not loaded. getRow returns nothing outside loaded blocks of 200: PlaylistPage.tsx
   (startRowDrag, rated, ctxEntries ids), LovedTab.tsx (menu and drag), SimpleTrackList.tsx (menu and drag),
   ArtistTracks.tsx (menu). Take ids from the page's full id list, or from Rust by view when the page has none.
   The count in the menu heading must equal the number of tracks acted on.
   Rating and love for unloaded rows need their real values: ask Rust for them in one call.

H3 AllMusic.tsx favoriteTargets counts unloaded rows as loved (`?? true`), so Favorite can remove love from a whole
   selection. Get the real state from Rust. Rule stays: if any is not loved, love all; else un-love all.

Gate
- Every item above has a test that failed before the fix, or a stated manual check.
- 1,000-track playlist: Ctrl+A, Add to queue adds 1,000. Same with Add to playlist, rating and drag.
- Loved & rated: select 3 rows, change the sort, open Remove from library: the dialog names the same 3 tracks, or
  nothing is selected.
- Upgrade a copy of a v9 and a v10 database: same track, play, rating and playlist counts after.
- 100k benchmark for H7 only: memory and query times.
```
**Tek checks after this phase** (dev build): sort a list with rows selected; Ctrl+A in your biggest playlist and add it to the queue; Settings › Library › Export, then look at the file.

---

## Phase 2 · Playback and Tek's daily bugs
Paste: `Read docs/BUILD-PROMPTS-CLEANUP.md and do Phase 2.`

```
2A · Windows taskbar

T1 + T3 Drop the player card from the taskbar and Alt+Tab. Tek decided this on 2026-12-25; it reverses the picture part of
   CR-21 (record it in docs/DECISIONS.md). taskbar.rs claims an iconic bitmap (set_iconic) and never answers
   WM_DWMSENDICONICLIVEPREVIEWBITMAP, so Peek most likely shows Windows' gray placeholder. Remove the claim, the
   thumbnail request and timer, the taskbar_thumb command, taskbar-thumb.ts, modes/ThumbPreview.tsx and their strings. Move helpers that the button
   icons still use (spriteImage, thumbColors).
   Keep: Previous, Play/Pause, Next and Love buttons, the badge, the window title, the light/dark icon switch.
   Check hover, Peek, Alt+Tab and Win+Tab with the window normal, maximised, minimised, and restored from the tray.
   If a gray window still appears with the claim removed, STOP and report: then the cause is something else.

T7 The mini player shows as a second taskbar window. modes/mini.ts: open it with skipTaskbar. It must still be reachable
   when the main window is minimised, and after "always on top" is turned off.

2B · Seek bar, queue, Open with

T5 Seek bar, three parts:
   a) Paused seek jumps back. audio/output.rs Renderer::render: after skip_until is reached while paused, it returns without
      storing shared.played, so the engine never reaches the new marker and reports the old position. Reproduced. Store it.
      Test: paused, skip_until = 200, render, shared.played = 200, and no sample is consumed past it. Then an engine test:
      pause, seek, status shows the new position; quit while paused, and the new position is restored.
   b) Drag. PlayBar.tsx seeks on every pointer move and clears dragPos after each reply. While dragging, only move the thumb
      and the time. Send one seek on release and hold the thumb there until the engine reports the new position. Pointer
      cancel or a track change during a drag drops it without a seek. Same behaviour in the mini and full-screen players.
      The volume slider keeps changing live.
   c) Wheel over the seek bar: 5 s a notch, 1 s with Shift, wheel up = forward. Reuse the delta handling of
      useVolumeWheel. Add quick notches together into one seek.

T4 No play button on "Then from" rows. RightPanel.tsx LiveQueueTab renders them without `play`, and there is no command for
   it. Add a player command that jumps to a track of the current context by position plus track id (refuse it if they no
   longer match). Up next stays as it is, the context continues from the new track, and shuffle order is kept.
   Then pass `play` to the rows (hover button, double-click).

T6 Open with is slow for unscanned folders. player.rs play_paths reads the tags of every file before playing. Read and play
   the chosen file first, then read the others off the queue lock and add them in folder order around it. If the user
   starts something else or opens another file, drop the rest. Previous must work once the list is in.
   Measure from launch to first sound, cold and warm, with a folder of 200 large FLACs: before and after. If start-up itself
   takes most of the cold time, report the breakdown.

2C · Engine and queue

H8 Shuffle is not random. queue.rs: shuffle_seed is skipped on save, so it is 0 after a restore, and xorshift of 0 stays 0;
   a new session uses one constant. Seed from the system in new() and on restore, and never allow 0.
   Test: two sessions differ; a restored queue is not the original order.

H9 A file that can't be opened leaves the player "Playing" in silence. audio/engine.rs, DecCmd::Play: on failure it only calls
   feed.unplayable. Move to the next playable track as the end-of-file path does. If none is left, stop. It must end with
   repeat one and repeat all when every file fails.

H10 The whole queue is saved every 3 s while playing. player.rs save_session: save the queue only when it changed and the
   position alone on the timer. Reuse one connection. Quitting still saves both.

M3 PlayCounted writes to the database on the audio control thread and drops the play if the database is busy. Hand it to a
   writer thread that retries, and flush it on exit.

M4 Queue footer minutes count only the first 100 context tracks. Compute the remaining time in Rust. Tracks without a
   length are left out.

M5 Files with more than 2 channels are listed as playable but refuse to play (decode.rs). Mark them unsupported at scan, with
   the existing "can't play" state. Say how files that are already scanned get updated without a full rescan.

Also: Play after the queue ended does nothing (engine.rs Toggle); a track of unknown length counts as played after 1 ms.

Gate
- Tests for T5a, T4, H8, H9, M3 and M4 failed before and pass now. Gapless test still passes.
- 30 minutes of playback with one deleted file in the queue, one pause-seek and one restart: no stall, position kept.
- CPU while playing and while idle, before and after.
- Bump to 1.3.0-rc.2 and build the installer. Remind Tek to back up %APPDATA%\com.xcmp.desktop before installing.
```
**Tek checks after this phase** (install rc.2): hover the taskbar and Alt+Tab; pause and click the seek bar, then drag it, then use the wheel; play a "Then from" track; open a file from an unscanned folder; restart with shuffle on.

---

## Phase 3 · Speed and freezes
Paste: `Read docs/BUILD-PROMPTS-CLEANUP.md and do Phase 3.`

```
Measure first, on the 500-album library and once on 100k: longest UI-thread block while browsing during a scan, idle CPU,
page re-renders per minute while playing. Put the numbers in docs/verification/cleanup-3/numbers.md, before and after.

H11 About 130 of 143 commands run on the window thread. lib.rs: only those marked (async) leave it. Move every command that
   touches the database, disk or an index rebuild off it. Keep on it: window, tray and taskbar calls that need it, and small
   player commands that only send a message (their order matters: volume, seek, next).
   Risks to plan for: replies arriving out of order (pages must ignore replies to an older request), two writes at once
   (one writer at a time, longer wait instead of "database is locked"), lock order between player and library.
   Covers: art.rs request reads the database and file dates before queueing. Move that to the workers too.
   Do it in groups (read-only pages, then writes, then covers), testing after each.

M9 Two rebuilds can run at once and the older can win (library.rs rebuild). One at a time; requests made meanwhile become one.

M8 A scan that changed nothing still rebuilds everything and refreshes every page. Skip both. Offline sources rebuild the
   folder watchers after every job (sources_changed, watch_sources): only when the set of sources changes. Merge repeated
   watcher jobs for the same source.

M6 AlbumsPage.tsx uses usePlayer(), so it re-renders about 10 times a second. Use usePlayingAlbum. Check the Resume card
   in HomePage.tsx for the same.

M7 AllMusic.tsx keeps hoverIndex in the page: move hover into the row. client.ts peek searches every loaded block per id:
   keep an id lookup.

M10 Every queue change sends all Up next rows, with the queue lock held and one query per track in `playable`. Release the
   lock before building rows, query in one go, and virtualize Up next over 80 rows (keep drag, keys and focus).

M11 remove.rs runs repair::cleanup for every 25 files deleted. Run it once at the end, and also when it stops early.

M12 The engine thread wakes 40 times a second and lists audio devices every 2 s while idle. Wait longer when nothing plays.
   Losing the device must still be noticed within 2 s while playing. Covers: reuse database connections.

Gate
- During a full rescan, no UI-thread block over 100 ms while switching pages, searching, rating and adding to a playlist.
- Player order test: next, seek, pause, volume sent quickly end in the right state.
- 100k benchmark: the CLAUDE.md targets still hold.
- All tests from phases 1 and 2 still pass.
```
**Tek checks after this phase:** start a full rescan, then browse, search, rate and play while it runs.

---

## Phase 4 · Consistency and dead code
Paste: `Read docs/BUILD-PROMPTS-CLEANUP.md and do Phase 4.`

```
Limit: no screen changes its look, except the items Tek listed.

4A · Tek's navigation bugs

T2 Open album drawers close when the page changes. AlbumsPage.tsx and AlbumGrid.tsx keep `expanded` in local state;
   nav.ts AlbumGridPosition.preview exists but is not connected. Save the open album with the page and restore it by album
   id. The scroll position must allow for its height. AlbumsPage also closes it on every new query (view.viewId): keep it
   if the album is still in the list. It stays open on Back, Forward and through the sidebar, for Home, Albums, Artist,
   Genre and Decade. It closes on X, Esc, a second click, or if the album is gone. Not kept after a restart.

T8a Artist, Genre and Decade pages light Browse, wherever they were opened from. Sidebar.tsx UNDER_BROWSE. The narrow Rail
   ignores UNDER_HOME and UNDER_BROWSE: use one shared function for both.

T8b Pin the command bar on Genre and Decade pages, Albums and Songs tabs. The CommandBar has a `sticky` prop; these pages
   use AlbumsPage.tsx and AllMusic.tsx. The main Albums page stays as it is. This extends the 11 December rule: update R1 in
   docs/LAYOUT-RULES.md. Table heads, letter rail and year strip stick under the bar, and jumps allow for its height.
   Check that pressing '13 highlights '13 (an old bug in the same place).

Seen in Tek's screenshots:
- Favorites › Loved artists: long names overlap or are cut at the start. Limit the name to its cell, one line with an ellipsis.
- Favorites › Top rated: "At My Window" showed 4 stars in a list sorted by rating, between tracks with 5. Try to reproduce
  (change a rating here and elsewhere, hover the stars). Fix it if found; otherwise report what you tried.

4B · Errors and small correctness

M13 A failed row load leaves blank rows for good, because the block stays marked as loading: client.ts ensure, LovedTab,
   PlaylistPage, ArtistTracks, useIdRows, AlbumsPage. Release the block and allow a retry. Then one shared helper for user
   actions that shows an error toast. Use it for remove, playlist, rating, love, source and queue actions.
M14 Covers vanish when their drive is offline although a thumbnail is cached (art.rs). Serve the cached one.
M15 Queue panel: hide "Save as playlist" and the "..." button, both do nothing.
M18 Smart rule "Format is Lossless" leaves out Hi-Res (smart.rs). Include Hi-Res: it is lossless. Update the label text in
   en.ts and its Arabic draft, and note it in the CHANGELOG: existing smart playlists can grow.
Small: Undo after Add to playlist removes by position, so check the track before removing; AllMusic formats numbers with
   Intl "en", use num(); aria-live must not cover the running time (RightPanel LiveNowPlaying).

4C · Dead code
M17 Remove src/mock (move formatTime to src/i18n or src/library first), the mock queue, info and Now Playing panels, the
   browser-preview branches in PlayBar, and the Genres / History placeholder routes. If `npm run dev` in a browser needs
   the mock library, say so in the plan and keep only that part.
   Remove unused exports, unused strings (about 77; check keys built at run time first), commands with no caller
   (smart_played as a command, player_simulate_loss outside tests), and the XCMP_TEST_PANIC hook in release builds. If a
   script uses a hook, keep it for debug builds.
   Fix the 11 garbled comment lines in lib.rs and the comments sitting above the wrong item (lib.rs, queue.rs, db.rs, tags.rs).

4D · One list engine: STOP before this step
M16 All Music has its own list engine, so every list fix is made twice. Write a short plan to move it to TrackList: what
   All Music needs that TrackList lacks (columns, resizing, grouped view, 100k scrolling), the size of the change, the
   risks. Stop and wait for Tek. Without a "go", skip it: the phase is complete without it.

Gate
- Drawer, highlight and sticky bar checked on every page named, light and dark, English and Arabic, wide and narrow sidebar.
- Block a row request once: the rows appear on retry, and a failed action shows a toast.
- Lines removed, before and after. No unused exports left.
```
**Tek checks after this phase:** open a drawer on Albums, visit Favorites, come back; open an artist, a genre and a decade; scroll a genre page; look at the queue footer.

---

## Phase 5 · Docs, repository, release
Paste: `Read docs/BUILD-PROMPTS-CLEANUP.md and do Phase 5.`

```
5A · Docs
- CLAUDE.md: current version; `npm run icons` runs `tauri icon`, the sprite comes from `npm run gen`; ratings and favorites do
  follow a moved file since 1.4-A, within the limits in TESTING.md; what cleanup changed (CR-21 card dropped, sticky rule).
  Shorten what is only history and point to the archive.
- ROADMAP, TESTING, STATUS, README: bring to the real state. main holds 1.3 plus 1.4-A, B and C, and all of it ships
  as 1.3.0. Move finished prompts to docs/archive/.

5B · Repository
- Old remote branches: list each one with proof that it is merged. STOP and wait for Tek's "go", then delete only the merged ones.
- docs is 266 MB, mostly verification screenshots. List what would leave the tree and where it goes (a zip outside the repo).
  Keep the text results, docs/design, and everything the docs link to. STOP for "go". Don't rewrite history.
- scripts/: about 50 one-off gate scripts. Keep those that still run and have a use; move the rest to scripts/archive.
- GitHub Actions on windows-latest for every pull request: npm ci, npm run build, node --test scripts/tests, cargo test,
  cargo clippy. No secrets, no publishing. Clippy warnings don't fail the build until the 52 known ones are fixed.
- ESLint is a new dependency. Propose it with its cost; don't add it without "go".

5C · Release
- Full regression, as CLAUDE.md asks before a release. Includes the first-scan time on the real library: last known 720 s
  against a 45 s target. Measure where the time goes and report. Fix it only if it is small; otherwise it becomes the first
  item after this cleanup.
- Merge docs/verification/1.3/checklist.md and the checks of phases 1 to 4 into one list for Tek, 15 lines at most, the
  riskiest first.
- Build 1.3.0-rc.3 and STOP. After Tek's checks: fix what they found, bump to 1.3.0, CHANGELOG, installer. After Tek merges:
  tag v1.3.0.
```
**Tek checks after this phase:** the single list from 5C, the Arabic strings, and unplugging the audio device while playing.
