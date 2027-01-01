# 1.4 stage X: the five fixes (F-1 to F-5)

2027-01-01, in the Windows app (WebView2) on copies of the real library (5,033 tracks). `scripts/fixes-14x-gate.mjs`: **66/66** (`results.json`), debug build with the dev server. Control: on `main` before the fixes (`8fa54bb`) the same script fails every F-1 check, the F-2 selection checks and F-4 on every page named below. It passes F-5 there (see below) and stops before F-3, at the missing Copy buttons. Not run on a bench build yet: that comes with the release tests.

| Bug | Before | After |
|---|---|---|
| **F-1** | Both handles 1,920 px wide in a 1,920 px window, each with its line | Handles 8 px; only the dragged one shows its line, at the panel's edge; `col-resize` over the whole window. Both panels, LTR and RTL |
| **F-2** | Ctrl A selected 2,102 characters on Home, 3,324 with Settings open; a drag on Home 505 | 0 on Home, Browse, Album, Queue, Info, Lyrics, Settings and Properties |
| **F-3** | Labels had `cursor: auto`, so the text cursor showed over them | Only fields can show the text cursor |
| **F-4** | At 960 px the pinned bars covered part of the open queue on Browse (4 tabs), Genre, Decade and a scrolled album | 0 uncovered points on those and on Albums (Grid, List, Split) |
| **F-5** | 1,106 px of app in a 960 px window | As wide as the window at 960, 1100, 1366 and 1920, shrinking and growing, with every column on and custom widths |

- **F-5 was already gone on `main`** when the stage started: the long-title fix (PR #47) stops the middle row from growing. "Before" is measured with that line switched off. The grid column fix covers the title bar and player bar too.
- **Albums (Grid, List, Split)** did not show F-4 before the fix. Their floating size readout and tip were not triggered.
- Also checked: typing, Ctrl A, double-click and drag in the filter, search, playlist rename and rule editor; Ctrl A in Songs, an album, a playlist and the Albums grid; dragging a track to the queue and to a playlist; every Copy button (the clipboard call is caught, so the real clipboard isn't touched).
- Skipped: the 100k benchmark (no data, scan, search or list change) and the Rust tests (no Rust change).
