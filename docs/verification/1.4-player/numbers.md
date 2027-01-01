# 1.4 stage P: player bar and title bar (CR-33 to CR-36)

2027-01-01, in the Windows app (WebView2) on copies of the real library (5,033 tracks), debug build with the dev server. `scripts/player-14p-gate.mjs`: **390/390** (`results.json`, `budget.json`). `scripts/fixes-14x-gate.mjs` again: 66/66.

Player bar in px, 4:11 track, "Speakers (PRO X 2 LIGHT…" as output. Seek bar (volume slider):

| Window | Accept | English, 7 in the queue | Arabic, 7 | English, 5,037 | Arabic, 5,037 |
|---|---|---|---|---|---|
| 960 | 96 | 96 (95) | 96 (95) | 96 (71) | 96 (71) |
| 1100 | 220 | 220 (91) | 220 (91) | 220 (67) | 220 (67) |
| 1280 | 200 | 200 (93) | 200 (93) | 200 (69) | 200 (69) |
| 1440 | 270 | 290 (120) | 275 (120) | 270 (115) | 270 (100) |
| 1920 | 700 | 723 (120) | 700 (103) | 700 (118) | 700 (78) |

- **What gives way:** the volume slider (120 to 64), then Now playing (to 150 at the least). Now playing is 200 below 1100 (it was 220).
- **Hour-long times** (written into the bar) also keep the least seek width, with no overlap, at all 15 widths from 960 to 1920.
- Also checked: S and R through every state with the transport in place; the Queue button from each tab, docked and as a drawer; the count; mini player and full screen by button and key; the Settings switch; search text, order and width; both Home shelves at four widths; Tab order; light and dark in both languages.
- Skipped: the 100k benchmark and the Rust tests (no data, list or Rust change). `modes-gate.mjs` and `home-13h-gate.mjs` need a bench build; neither uses a control that changed.
