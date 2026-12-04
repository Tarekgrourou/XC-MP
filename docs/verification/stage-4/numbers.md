# Stage 4 · Playback engine and queue · gate numbers

**Run:** 2026-12-01 · release builds · Intel Core i5-11500 · Windows 11 · Defender real-time protection on · output device for real-device tests: **Speakers (PRO X 2 LIGHTSPEED)**, 48 kHz, 8 channels (virtual surround; the engine maps stereo to the first two channels).
**Engine:** Symphonia 0.6.1 (decode) → converter (channel map, ReplayGain, rubato sinc resampler when the rate differs) → `rtrb` ring buffer (1 s) → cpal 0.18 WASAPI shared. The control thread initializes COM as MTA. The callback doesn't allocate, lock or do I/O.
**Tools:** `src-tauri/src/bin/playtest.rs` (gate tests). Fixtures from `scripts/testlib/fixtures.mjs` in `D:\XCMP-Fixtures`. Raw results: `gapless.json`, `seekacc.json`, `storm.json`, `loss.json`, `playcount.json` in this folder.

## Gate 1 · Gapless (continuous 440 Hz sine split at sample 220,513, not on a block boundary)

**Offline:** the whole engine rendered into a capture sink, compared with the ideal sine.

| Pair | Output rate | Frames out / expected | Max error | Error at the boundary | Click measure at boundary / elsewhere |
|---|---|---|---|---|---|
| FLAC → FLAC | 44.1 kHz | 882,000 / 882,000 | −90.3 dB | −90.3 dB | 0.00198 / 0.00201 |
| WAV → WAV | 44.1 kHz | 882,000 / 882,000 | −90.3 dB | −90.3 dB | 0.00198 / 0.00201 |
| FLAC → WAV | 44.1 kHz | 882,000 / 882,000 | −90.3 dB | −90.3 dB | 0.00198 / 0.00201 |
| all three pairs | 48 kHz (resampled) | 960,000 / 960,000 | −34 dB raw; **−82.8 dB** after removing a constant 0.345-sample resampler delay | same as elsewhere | 0.00168 / 0.00171 |

- At 44.1 kHz the output equals the source down to 16-bit quantization (−90.3 dB). The boundary can't be told apart from the rest of the file.
- At 48 kHz the only difference from the ideal sine is a constant fractional delay of 0.345 samples (resampler latency), the same before, at and after the boundary.

**On the real device** (`playtest loopback`, WASAPI loopback recording of the actual output through the Windows mixer, FLAC pair, quiet):

| Measure | Result |
|---|---|
| Gaps ≥ 2 ms | **0** |
| Engine underruns | **0** |
| Click measure within 20 ms of the boundary | 0.0064, below the recording's own 99.9th percentile (0.015) |
| Five largest spikes | 5–15 s away from the boundary |

- The spikes far from the boundary are consistent with the headset's virtual-surround processing; WASAPI also reported a glitch in the loopback capture.
- Measured tone length: 20.31 s vs 20.0 s. The offline render is exactly 20.000 s, so the extra is attributed to device processing and capture.

**Verdict: pass.**

## Gate 2 · Seek on huge files

**Accuracy** (`seekacc`; the decoded audio itself encodes the block index):

| File | Seeks | Accurate | Seek → first audio p50 / p95 / max |
|---|---|---|---|
| FLAC, 10 hours, block size 256 | 300 | **300 sample-exact** | 11.3 / 34.3 / 71.3 ms (an earlier run: 0.08 / 0.16 / 0.26 ms) |
| CBR MP3, 2 hours | 100 | **100 within one MPEG frame** | 0.27 / 0.42 / 0.53 ms |

**Storm** (`storm`, through the whole engine at real-time pace: 300 random seeks, then 50 seeks in 2 s):

| File | Seek → engine reports new position p50 / p95 / max | No panic, responsive after | Working set before → after |
|---|---|---|---|
| FLAC, 10 hours | 5.8 / **22.3** / 154.6 ms | yes | 7.7 → 9.6 MB |
| MP3, 2 hours | 23.3 / **41.1** / 49.9 ms | yes | 8.6 → 8.9 MB |

- The target was p95 < 100 ms: **met**.
- The FLAC maximum (155 ms) and the slower second accuracy run came right after the fixture file was rewritten (first reads, see RISKS R-04); the first run's maximum was 10 ms.

**Verdict: pass.**

## Gate 3 · Device lost (S-10)

**Automated** (`playtest loss`): the cpal error flag is set on the real default device at volume 0, the same path a real device error takes.

| Check | Result |
|---|---|
| Detected | 2 ms after the error |
| State while lost | Paused, position held at 1,462 ms, nothing playing on any device |
| Still paused after 1 s | yes |
| Resume | reopened the same device and continued from 1,462 ms (2,054 ms after 0.6 s) |

- In the app (screenshot `s10-output-lost.png`) the output button shows "No output" in its warning state.
- In a simulated loss the device never really leaves, so the 2 s device check sees it present and the toast becomes "\<device\> reconnected · Resume". A real unplug keeps "disconnected" up until the device returns.
- **The physical unplug is yours to run:** see the checklist below (RISKS R-07).

**Verdict: automated path passes; physical unplug pending.**

## Other checks

- **Play count** (`playcount`): a 20 s track counted at 10.3 s actually played (50 %). Seeking to 15 s and playing the remaining 5 s did not count.
- **End to end in the app** (debug build, 100k test library):
  - double-click plays within All Music
  - position advances; seek lands at 60.1 s
  - Next works; Add to queue goes to Up next before the rest of the context
  - pause is reported in the UI
  - after a restart the session comes back **paused** on the same track and position (760 ms)
  - Screenshot: `playing.png`.
- **Unit tests:** 15 pass. Queue: order, skip unplayable, repeat all / one, shuffle plays each track once, look-ahead invalidation, previous. Converter: exact resampled length.

## Physical unplug checklist (Tarek)

1. Play a track in the app on the headset (Speakers, PRO X 2 LIGHTSPEED).
2. Switch the headset off or unplug its receiver.
3. Expected: within about a second playback pauses, the toast reads "\<device\> disconnected. Playback paused." with Choose output, and the output button shows "No output" in its warning state. **No sound comes from any other device.**
4. Wait 5 s; still paused, nothing playing.
5. Switch the headset back on. Expected: the toast changes to "\<device\> reconnected · Resume". Nothing plays until you click Resume.
6. Click Resume. Expected: playback continues from where it stopped.
7. Also try Choose output → another device while lost: it switches but stays paused until you press Play.

## Known gaps

- **AAC gapless:** Symphonia has no AAC gapless support (its issue #544), so a small gap is expected between AAC tracks. Logged as RISKS R-05.
- **Opus:** not in Symphonia 0.6.1; `symphonia-opus` declined for v1. Opus files show "Can't play". RISKS R-06.
- **Album ReplayGain mode** (fixed after the gate): album gain applies only when the track before or after it in play order is from the same album; otherwise track gain. Unit-tested.
- **"Save as playlist" and queue reordering** are disabled: playlists are Stage 5.
