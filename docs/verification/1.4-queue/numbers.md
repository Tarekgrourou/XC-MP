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
