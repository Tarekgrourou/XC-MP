# Stage 3 · Rust library at 100,000 tracks · gate numbers

**Run:** 2026-12-01 · release builds · Intel Core i5-11500 (6 cores / 12 threads) · 32 GB · NVMe · Windows 11 · **Windows Defender real-time protection on** (no exclusions known; can't read them without admin).
**Test library:** `D:\XCMP-TestLib`, written by `scripts/testlib/generate.mjs` (seed 7). 100,001 files, about 1.7 GB: 99,781 readable tracks (about 75 % FLAC, 25 % MP3 with ID3v2.3 and v2.4), 165 unsupported files, 55 non-audio files, and one folder made unreadable for S-08. Includes compilations, multi-disc albums, multi-artist tags, same-named albums by different artists, MusicBrainz ids with varying album case, malformed years, broken encodings, and paths over 260 characters.
**Tools:** `src-tauri/src/bin/scanbench.rs` (scan, verify, search, row fetch). `scripts/bench-webview.mjs` (real Tauri WebView2 window, real database). `scripts/stage3-states.mjs` (state checks with screenshots in this folder).

## Targets (CLAUDE.md)

| Target | Result | Verdict |
|---|---|---|
| Cold scan < 45 s at 100k | **4.0 s** (walk 0.37 s · tag reads 0.95 s across 12 threads · writes 2.6 s), then 0.32 s to build the index | **Met** (warm OS file cache, see below) |
| Incremental boot scan < 3 s | **0.47–0.49 s** with no changes (3 runs), plus 0.31–0.33 s index rebuild. After 100 retags, 200 new files and 50 deleted: **1.75 s** | **Met** |
| Search < 15 ms | Backend filter **1.6–5.1 ms** for every query in the UI bench. scanbench over 30 queries × 7: FTS path p95 4.6 ms (max 7.2), in-memory path p95 9.0 ms (max 9.2) | **Met** |
| Row fetch < 5 ms | Backend, 200 rows by id: p95 0.32 ms. Over Tauri IPC in isolation (binary rows): p50 1.5 · **p95 2.2 ms**. During the scroll bench, request → rows applied: p50 6.5 · **p95 11 ms** | **Met in isolation, missed under scroll load.** See note 1. |

**Cold OS cache:** not measured. The files were written shortly before the scans, so they were in the OS file cache. A cold-cache number needs a reboot before `scanbench cold`. The tag-read phase is the part a cold cache would slow down.

## Correctness (scanbench verify against the generator manifest)

| Check | Expected | Database |
|---|---|---|
| Readable tracks | 99,781 | 99,781 |
| Unsupported files (corrupt, fake extension, zero-byte) | 165 | 165 |
| Intended albums merged with another | 0 | 0 |
| Intended albums split | 0 | 55, all of them the deliberately broken UTF-16 test files (see below) |
| Field checks: artist splitting, malformed years → NULL, disc / track (6,840 tracks) | 0 mismatches | 0 mismatches |

- **The 55 splits** are by design of the test. Each "Broken text" folder pairs a FLAC with an MP3 whose ID3 text frame is invalid UTF-16. That MP3's tags can't be decoded, so it is read with audio properties only, plays, shows its file name, and is grouped by its folder. The generator wrongly expected it to join the FLAC's album.
- **Missing files are never deleted.** The mutation run deleted 50 files; all 50 rows stayed, flagged `missing`, with their ids. Retagged files kept their ids too.

## Fixes the test library forced

1. **ID3 dates that lofty rejects.** A malformed `TYER` / `TDRC` (e.g. "abcd") made lofty fail the whole MP3 in its default mode, so 428 tracks disappeared. Fix: retry in `Relaxed` mode, which drops just that field. A third fallback reads audio properties only, for tags that can't be decoded at all.
2. **Full dates in ID3v2.3 `TYER`** ("1971-05-03") are left out of lofty's generic tag, so those MP3s lost their year and split their albums. Fix: a small raw ID3v2 frame reader as a year fallback.
3. **Release profile** switched from `panic = "abort"` to unwind, so the per-file `catch_unwind` actually contains a panic.

## UI bench on the real database (WebView2, `bench-1x.json` / `bench-4x.json`)

| | 1× | 4× CPU throttle |
|---|---|---|
| Scroll: % frames > 16.7 ms (4 phases) | 0.0 % in all | 0.9 – 3.1 % · no long frames |
| Random jump → rows painted, p50 / p95 | 24.9 / 32.9 ms | 84 / 109 ms |
| Keystroke → painted (filter) | 16.5 – 25 ms | 29 – 73 ms |
| Sort click → painted, cold / cached | 25 – 33 / 16 – 23 ms | – / 24 – 73 ms (all cached) |

- **RISKS R-01** (4× scroll ≤ 5 % late frames, no long frames) **passes on the real library.**

## Real-file sample

`D:\XCMP-RealSample` did not exist at the time of this run, so tag reading on real encoders is **not verified yet**. Once the folder is there, run `src-tauri\target\release\scanbench.exe real D:\XCMP-RealSample`. It only reads.

## Notes

1. **Row fetch under load.** The backend and IPC take about 2 ms. The rest of the 11 ms p95 is the reply waiting behind scroll frames on the main thread, with more event-loop hops through Tauri's IPC than the Stage 2 worker had (its p95 was 4.9 ms). The user doesn't see it: rows are prefetched a block ahead and no skeleton appeared in any run. Options if it matters: prefetch two blocks ahead, or stream rows over a Tauri `Channel`.
2. **Filter path.** Tokens of 3+ characters (not CJK) narrow the candidates through FTS5 trigram. 1–2 character and CJK tokens are checked in memory on those candidates; if there are none, a parallel scan runs over a folded "title · artist · album" string.

## Addendum (after the gate): manifest fix and the first read of fresh files

- The generator manifest now expects the broken UTF-16 MP3s to group by their folder (decision B-01 / B-02 in `docs/DECISIONS.md`). After regenerating the library, `scanbench verify` reports **9,257 albums expected, 9,257 in the database, 0 split, 0 merged**, and 0 field mismatches.
- **A cold scan run right after the files were written took 63.5 s, which misses the 45 s target.** Running the same scan again straight away took 3.7 s (twice). The difference is the first read of each newly written file, consistent with Windows Defender's on-access scan; the scanner's own work is unchanged. Tracked as RISKS R-04. The earlier 4.0 s figure was measured about 20 minutes after the files were written.
