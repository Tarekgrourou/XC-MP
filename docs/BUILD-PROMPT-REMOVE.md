# Build prompt · Remove from library + Delete file (Recycle Bin)

Paste into Claude Code in D:\Projects\XC-MP. Branch: finish or park `layout` first, then branch `remove-from-library` from it (or from `1.1` if layout isn't merged yet; say which).

---

Add two actions for tracks and albums. Tarek approved both as a change request on 2026-12-13. They are not in the 1.1 freeze, so follow the rules below and don't improvise beyond them. Write a short plan first and wait for "go". Build them as two commits: Part 1, then Part 2.

- **Remove from library** (Part 1): removes entries from the XC-MP database only. Files on disk are never touched.
- **Delete file** (Part 2): sends the files to the Windows Recycle Bin, then removes them from the library. This is the first feature that changes files on disk, so the rules in Part 2 are strict.

# Part 1 · Remove from library

## Behavior
1. **Stays removed.** Today a removed row would come back at the next boot scan (the incremental scan treats any unknown path under a source as new). Add an exclusion list:
   - DB v9: `CREATE TABLE excluded(path TEXT PRIMARY KEY, source_id INTEGER NOT NULL, title TEXT, artist_text TEXT, excluded_at INTEGER NOT NULL);` Back up the DB before migrating, same as the v6–v8 migrations.
   - `scan.rs` walk: skip any path in `excluded` for that source (load the set for the source once, like `existing`). Don't count skipped files as missing or unsupported.
   - `remove_source` and `relocate_source` keep `excluded` consistent (drop or re-path rows for that source).
2. **What goes with the track** (same as `remove_source`, reuse its SQL; factor a shared `remove_tracks(tx, ids)` instead of copying): FTS row, `track_artists`, `track_genres`, favorites, playlist entries (then `collections::renumber_all`), the track row, then orphan albums / artists / album_art. **Keep `play_events`** so Habits totals don't change, matching source removal. Album/artist favorites and pins go only if their album/artist no longer exists.
3. **Queue:** removed ids leave Up next and the context snapshot. If the playing track is removed, it keeps playing to its end, then playback moves on as usual. No device or playback state changes.
4. **Restore:** Settings › Library sources gets an "Excluded files (n)" row under the sources list, opening a small list (title, artist, path) with **Restore** per item and **Restore all**. Restore deletes the `excluded` row and rescans that source; the track comes back as new (favorites, ratings and playlist entries are not recovered; say so in the restore dialog body).
5. **No Undo toast** (the data loss can't be undone cleanly). Toast after success: "Removed {n} tracks from the library".

## Where it appears
- **Track context menu**, every copy: `AllMusic.tsx` (works on the selection, count in heading), `CompactTracks.tsx trackMenu`, `AlbumTracklist.tsx`, `AlbumPage.tsx`, `PlaylistPage.tsx`, `ArtistTracks.tsx`. Last group, after Properties: separator + **Remove from library…** (`destructive: true`, icon `trash` (already in the sprite)). Disabled when `!actions.available`. Enabled for missing and offline tracks too (that's a main use: clearing dead entries).
- **Album "More" menu** (`AlbumActions.tsx`): separator + **Remove album from library…** (all its tracks).
- In `PlaylistPage.tsx` keep "Remove from playlist" where it is; Remove from library sits at the bottom so the two are never adjacent.
- Not in: artist pages / artist menu, the queue panel, the selection bar. (Later, if Tarek asks.)

## Confirm dialog (CLAUDE.md: confirm with item count)
Use `ui/Confirm.tsx`. Title "Remove from library". Body, built like the `src.remove*` strings:
- "Remove “{title}” from the library?" / "Remove {n} tracks from the library?" / album: "Remove “{album}” ({n} tracks) from the library?"
- + "{n} favorite goes with it." and "{n} playlist entries are removed." only when > 0 (one Rust query `library_remove_impact(ids)` returns the counts).
- + "Files on disk are not touched. You can restore them in Settings › Library sources."
- Confirm button "Remove". If `Button` has a danger variant use it; if not, keep primary (ink, D-01). No new tokens or colors.

## Strings
Add en + ar keys under `rm.*` (Arabic as drafts in `docs/i18n/`, same as the CR-16 process).

## Rust commands
`library_remove_impact(ids) -> {tracks, favorites, playlistEntries}`, `library_remove(ids)`, `library_excluded(limit)`, `library_restore(paths | all)`. All on the writer connection, one transaction, then emit the existing library-changed event so open views refresh (check how `source_remove` notifies the UI and do the same).

## Tests (targeted, per testing policy; no 100k run unless the scan walk gets measurably slower)
- `cargo test`: remove 2 tracks of a 3-track album → album stays, counts right; remove all 3 → album, artist and album_art gone; favorites and playlist entries gone, positions contiguous; play_events kept; rescan does not bring them back; restore + rescan does.
- Migration v8 → v9 on a copy of the real library with backup.
- Boot scan timing on the ~500-album library before/after (exclusion lookup must be a HashSet, not a per-file query).
- Manual: context menu on single + multi-select, album More menu, confirm text with/without favorites, playing track removed, Settings restore. RTL screenshot of the menu and dialog.

# Part 2 · Delete file (Recycle Bin)

## Behavior
1. **Recycle Bin only.** Never a permanent delete, and never a fallback to one. Use `SHFileOperationW` with `FO_DELETE | FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI` from `windows-sys` (`Win32_UI_Shell` is already enabled, so no new dependency). Call it once per file so each failure can be reported. If a path's volume has no Recycle Bin (some network or removable drives), Windows would delete the file permanently. So check first: if a file's volume isn't a fixed local drive (`GetDriveTypeW` != `DRIVE_FIXED`; add the `Win32_Storage_FileSystem` feature if needed), skip that file and report it as "can't go to the Recycle Bin". Don't delete it.
2. **File-in-use check.** Before deleting, skip:
   - the playing track;
   - any track the decoder has `prepared` for gapless playback.

   Rust's `File::open` shares delete access on Windows, so the shell would happily recycle a file that is playing. That's why the check has to be ours. Also skip any file where the shell returns an error (another app has it open, access denied, read-only). Skipped files stay in the library, untouched. The result toast says: "Moved {n} files to the Recycle Bin · {k} skipped". "Details" in the toast opens a short list of each skipped file with its reason: "playing", "in use by another app", "access denied", "not on a local drive" or "file not found".
3. **Then the library.** For each file the shell actually recycled, run the same `remove_tracks` cascade as Part 1 in one transaction. Don't add `excluded` rows: the file is gone. If you restore it from the Recycle Bin, the next scan adds it back as a new track. Make sure the file watcher (`notify`) doesn't also flag these tracks missing or race the cascade: do the DB removal right after each batch, and have the watcher ignore paths that are no longer in `tracks`.
4. **Folders and other files:** delete only the audio files. Never delete folders, cover images, .cue or .lrc files, or anything else.
5. **Missing and offline tracks:** Delete file is disabled for them (there's no file to delete). The hint tooltip says "File not found. Use Remove from library".

## Where it appears
In the same menus as Remove from library, directly under it, with the same icon rule: **Delete file…** / **Delete album files…** (`destructive: true`, no icon, so the two lines read differently). Disabled when `!actions.available`. In All Music it works on the selection. If the selection includes missing or offline rows, those rows are left out, and the confirm dialog says how many.

## Confirm dialog (stricter than Part 1)
- Title: "Delete files".
- Body: "Move {n} files ({size}) to the Recycle Bin? They also leave the library." Add the favorites and playlist-entries lines from Part 1 when > 0. Album version: "Move the {n} files of “{album}” ({size}) to the Recycle Bin?" Get `{size}` from the `size` column, using the existing size formatter.
- If {n} > 1, list the first 5 file names, then "and {m} more".
- Confirm button: "Move to Recycle Bin". Use the danger variant, or primary if `Button` has none. **Autofocus Cancel, not the confirm button**, so Enter can't delete. This needs a `defaultFocus: "cancel"` option on `confirm()`. Part 1 keeps the current behavior.
- No Undo toast. The Recycle Bin is the undo, and the toast says "Restore from the Recycle Bin".

## Rust commands
`library_delete_impact(ids) -> {files, bytes, favorites, playlistEntries, skippedMissing}` and `library_delete_files(ids) -> {recycled: [id], skipped: [{id, path, reason}]}`. Run `library_delete_files` off the UI thread. For more than 50 files, emit progress through the existing toast/progress pattern (look at how scan progress reaches the UI) so the app never looks frozen.

## Tests
- `cargo test` with a temp folder on a fixed drive: recycle 2 files, check they're gone from disk and from `tracks` and that the cascade ran; the playing id is skipped with reason "playing"; a file held open by the test without delete sharing is skipped as "in use"; a read-only file is skipped as "access denied" (if `SHFileOperationW` deletes read-only files silently, report that, and decide with Tarek whether it's acceptable).
- Manual, on a **copy** in `D:\XCMP-TestLib`, never on the real library: single delete, album delete, delete while that album is playing (the playing track is skipped, the rest go), then restore from the Recycle Bin and rescan (the files come back as new tracks). Check that a network or USB path is refused, if you have one.
- RTL screenshot of the menu with both items and of the Delete dialog.

Report: what works, what you verified, tests skipped and why.
