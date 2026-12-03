# Listening modes gate · full-screen player and mini player

2026-12-03 · release bench build · `node scripts/modes-gate.mjs` (raw results in `gate.json`) · throwaway copy of the
100k `scanbench collections` DB for behaviour and screenshots; a fresh DB with one small folder
(`D:\XCMP-TestLib\Music\Path Tester`) for the mini window's cost.

## Scope
- PB-06 Listening modes menu (play bar): Mini player (Ctrl M), Full screen (F11), "Artwork opens the last mode".
  Play-bar artwork opens the last mode.
- PB-05 Full screen: an overlay in the main window with Windows full screen. Artwork, state, title, artist · album ·
  year, quality → device, seek, transport, favorite. L lyrics and Q queue side panels. Controls fade after 3 s
  without input, except while a panel is open. Esc closes the panel, then exits. F11 toggles.
- PB-04 Mini player: its own undecorated window, 248 × 348 (approved), always on top by default. It opens in the
  bottom corner of the work area on the inline-end side. Controls show on hover or focus; drag anywhere but a control.
- Both follow theme and language (D-07). No tinted background, because the app does not extract artwork colors.

## Full screen
| Check | Result |
|---|---|
| Open from play-bar artwork → painted | 56–62 ms |
| Windows full screen on open / after Esc | true / false |
| Focus on open → after exit | Pause button → play-bar artwork |
| Idle after 3 s | controls opacity 0, cursor hidden; panels keep them shown |
| Lyrics (L) / Queue (Q) panels | open; queue shows 8 rows |
| Language switch while open | stays open, RTL |
| Title at 1100 / with a panel | np-title (np-hero at ≥ 1280 with no panel) |
| Playback continues | position 0:12 → 0:14 across the checks |
| F11 opens / closes | true / true |

## Mini player
| Check | Result |
|---|---|
| Ctrl M → window created, card painted | 410–575 ms (new WebView2 renderer) |
| Window | 248 × 348, undecorated, always on top, x 1648 y 708 (inline-end bottom, 24 from the edges) |
| Pause / play from the mini window | reaches the engine and the main play bar |
| Always on top off, then on | is_always_on_top false, then true |
| Full screen from the mini window | main window opens full screen; mini closes |
| Reopen | same position (window-state plugin) |
| Close | playback continues |
| Theme / language follow from main | dark / ar (storage event) |
| Cost, playing, animations held | +1 renderer process at ~4 % of one core, GPU unchanged; +85 MB working set (413 → 499 MB), back to 417 MB after close |

## Fixes found by this gate (committed separately)
- **RTL metadata alignment, app-wide** (8733cf5): Chromium has only `-webkit-match-parent`, so all 12 existing
  `text-align: match-parent` rules were ignored. Latin titles in the Arabic interface aligned to the text edge.
- **Playback position re-rendered every frame** (b01e0fd): now 10 updates a second. Over 5 s of playback: script
  345 → 54 ms, layouts 600 → 83, task time 1280 → 356 ms.
- **Time tokens in the release build** (3f35a46): minified CSS turns `3000ms` into `3s` and `100ms` into `.1s`.
  `parseFloat` then read 3 ms and 0.1 ms, so full-screen controls vanished at once and menus skipped their exit
  transition. `cssMs()` now parses the unit.

## R-08 · decided and mitigated (2026-12-03)
Tarek's decision: pause the bars when the window is unfocused, hidden or minimized; try one stepped `scaleY` timing.
`node scripts/r08-gate.mjs` (results in `r08.json`). Release app, 100k DB copy, a track playing, 6 s per sample,
% of one core:

| State | GPU | Renderer |
|---|---|---|
| Focused, bars smooth (before) | 24.0 | 12.8 |
| Focused, bars stepped, `steps(4)` over 300 ms ≈ 13 fps (kept) | 7.8 | 12.5 |
| Focused, no bars (floor) | 4.2 | 9.9 |
| Minimized (bars paused) | 7.3 | 9.4 |

- Unfocused: the mini window has focus and the main window's bars report `paused`. That sample (GPU 14.6) includes
  the mini window's own compositing, so it is not a clean comparison.
- Minimized: WebView2 still reports `visibilityState` `visible`, but the window `blur` event pauses the bars.
- On restore and focus they run again.
- Virtualization: with the playing row scrolled out of view, 0 bars are mounted (56 rows mounted); scrolling back
  remounts them.
- The animation was already `transform: scaleY()` only, so the change is the stepped timing plus the pause.

### Before the change (first measurement)
The All Music row's "now playing" equalizer bars (a transform-only CSS animation) keep the WebView2 GPU process at
25–36 % of one core while a track plays. WebView2 re-composites the whole window on every refresh, at 120 Hz on this
display. With animations held: GPU 5–7 %, renderer 6–10 %, audio engine 1–2 %. Paused: about 1 %. This is a motion
design choice versus battery use, so it is left as is. Options: keep it; or animate only while the window has focus;
or swap in a static icon when the bars scroll out of view. The Stage 2/4 numbers did not measure it.

## Notes
- M still mutes in full screen (registry: "M mutes"), so the mini player is on Ctrl M everywhere.
- The CPU sample in full screen (~46 %) was taken during the 100k DB's boot scan, which is still slow on a cold
  disk cache (R-04).
- New Arabic strings (`mini.*`, `fs.*`, `lm.*`) are drafts pending native review.
- Gate quirk: CDP mouse moves do not reach the full-screen dialog in the release app, so the gate wakes it with a
  Shift key press before each shot. Real mouse moves wake it (checked in the dev view).

## Screenshots
`fs-1440-light`, `fs-1440-light-idle`, `fs-1440-light-lyrics`, `fs-1440-light-queue`, `fs-1440-dark`,
`fs-1440-dark-ar`, `fs-1100-light`, `mini-light`, `mini-light-hover`, `mini-dark`, `mini-dark-ar`.
