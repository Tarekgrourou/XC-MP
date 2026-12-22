# 1.4-A Data safety (2026-12-21)

## Gate (`scripts/data-14a-gate.mjs`, a copy of the real library, release bench build): 18/18
Launch 1, daily backup on: the backup is written and opens with all 5,229 tracks. Settings › Library › Your data shows Export… and Restore… (English, Arabic right to left, 1100 px without sideways scroll). Export writes the file in 114 ms; its counts match the database (40 favorite tracks, 7 favorite albums, 32 ratings, 1 playlist with 14 items, 7 pins, 697 plays; 122 tracks). The copy's user data is then wiped. Launch 2: a JSON file that is not an export is refused without asking; Restore… shows the counted confirm ("122 of 122 tracks in the file are in this library … Adds 47 favorites · 32 ratings · 1 playlist · 7 pins · 697 plays"); Restore puts everything back in 230 ms (same counts as before the wipe; pins in the sidebar without a restart); a second Restore says nothing new. Console clean in both launches (this check could not fail when first run; repeated 2026-12-22 with a working one, 18/18, see `../1.4-b/numbers.md`). Screenshots: `data-light.png`, `data-dark.png`, `data-rtl.png`, `data-1100.png`, `restore-confirm.png`, `restore-done.png`.

## 100k
| What | Time |
|---|---|
| Daily backup (`VACUUM INTO`, own thread, 83 MB database → 75 MB copy) | 1.9 s |
| Export (95,292 tracks referenced, 313,169 plays, 16,658 ratings; 27.8 MB file) | 0.49 s |
| Restore preview (match every track, count, roll back) | 1.3 s |
| Restore of the same file (nothing new; includes the 1.3 s index rebuild) | 2.8 s |

Scans (`scanbench`, `D:\XCMP-TestLib\Music`, 99,946 files, fresh scratch database; OS cache warm):

| Scan | Total | Moved (kept their track) | Added / marked missing |
|---|---|---|---|
| Cold | 5.6 s | | |
| Incremental, no change (3 runs) | 0.71 · 0.71 · 0.71 s | 0 | 0 / 0 |
| 200 files moved to a new folder and renamed | 0.91 s | 200 | 0 / 0 |
| The same 200 moved back | 1.13 s | 200 | 0 / 0 |
| Again, no change | 0.67 s | 0 | 0 / 0 |

After the sequence: 99,946 tracks, none missing, no duplicates. The test library was put back exactly as it was.
A first version counted size-only claims and left 22 of 200 unlinked (synthetic files of the same size with other tags); the rule is now judged on size, length and tags together, after reading.

## Tests
- `cargo test --release --lib`: 93 passed, 7 ignored (the 100k timing tests, run on their own). New: `repair::launch_backup_daily_and_rotates`, `userdata::round_trip_by_path_and_tags` (moved file matched by tags, a lookalike pair matched by neither, a playlist of the same name kept, a second restore adds nothing), `scan::moved_and_renamed_files_keep_their_track` (moved, renamed in place, identical twins moved together → new tracks, same size and length but another title → new track).
- `tsc`, `check:styles`, `check:strings` (ar 1,305 keys, 105 plurals × 6 forms).

## Skipped
- The playback suite (gapless, seek, device loss): playback code is untouched.
- The WebView scroll bench: no list or virtualization change.
- A cold-cache scan after a reboot: not part of this change (the new pass only runs when a scan finds new files).
