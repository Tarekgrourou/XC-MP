# 1.4 stage Q: queue, info, lyrics, full screen

## Part 1, Rust (N14, N15) · 2027-01-02

**100k scroll fetch** (`scanbench search`, release, a fresh scan of the 100k test library: 99,946 tracks, 98,426 with a disc and track number). 500 random windows of 200 rows with their binary form, in ms, target under 5:

| Run | p50 | p95 | p99 | max |
|---|---|---|---|---|
| Before, 1 | 0.61 | 1.09 | 1.28 | 1.53 |
| After, 1 | 0.53 | 0.94 | 1.20 | 1.34 |
| Before, 2 | 0.51 | 0.93 | 1.21 | 1.42 |
| After, 2 | 0.58 | 1.01 | 1.20 | 1.47 |

No difference beyond the noise. Search stays under its 15 ms (longest 10.7).

- **Tests:** 163 Rust tests, 58 frontend unit tests, `tsc`, clippy as in CI (no new warning).
- **N14:** encoder and decoder are checked against the same bytes: a row with both numbers, with neither, with a disc only, and one whose disc number doesn't fit. Rows, album heads and the album page read from a database.
- **N15:** each kind, which source wins, an unreadable song and an unreadable `.lrc`. The 20 lyrics files of the test library (all FLAC) read as before.
- **Found and fixed:** lyrics in ID3 tags (MP3) were never found.
- **Not run:** the app itself (part 2 drives it with a new build), `m3u-14c-gate.mjs` (needs a bench build; its lyrics check is updated for the new result).

## Part 2, UI (CR-37, CR-38, CR-49, CR-39, CR-40) · 2027-01-02

`scripts/queue-14q-gate.mjs`, in the real app (debug build with the dev server): **107 of 107**. Results in `results.json`. Silent files made by the script for the behaviour, a copy of a real library (5,033 tracks) for the looks.

| Part | What was checked |
|---|---|
| Queue | Empty; a two-disc album; 3 added tracks; shuffle; 150 left of a playlist ("and 50 more"); reorder, remove, clear; keys |
| Repeat one | Notice, footer, tracks below still play, Turn off, focus |
| Full screen | Same parts, a click and Enter play, 300 added tracks (only rows in view drawn), nothing left, Q and Esc |
| Info | Five groups, position with one and two discs, copy, a blocked copy, Show in folder |
| Lyrics | Synced, plain (an MP3), instrumental, none, and the error with the `.lrc` locked by another program while playback went on |
| Looks | Light and dark, English and Arabic, at 1920, 1440, 1366 and 960: nothing cut or sticking out. Full-screen queue at 1440 and 960 |

- **Also run:** 62 frontend unit tests, `tsc`, `check:styles`, `check:strings`; the gates of stage X (66 of 66; its Info check now looks for "Copy folder") and P (390 of 390) again.
- **Found and fixed on the way:** in full screen, closing a panel with the focus in it left the keys dead; Try again in lyrics lost the focus.
- **Not run:** Rust tests and clippy (no Rust change since part 1), the 100k benchmark (no change to data or scanning), a release build, `m3u-14c-gate.mjs` (needs a bench build). Loading was seen after Try again, not on a slow disk. None of the 81 MP3s checked in the real library has lyrics, so MP3 lyrics were tested with a made file.
- **Seen, on `main` too, not changed:** full-screen lyrics lines are 24 px high for 22 and 28 px text, so they stand close; the "1" on the full-screen Repeat button sits far from its icon.
