# L1.3 fix 2 · R7 exception 3 (album-card preview): gate

`node scripts/layout-l1-3-fix2-gate.mjs` → `gate.json`: 6 contexts × 6 actions = 36 rows, **0 problems** (real mouse and key events, 5,423-track library).

| Action | Albums grid | Home shelf | Artist discography | Album "More by" | Genre Albums | Decade Albums |
|---|---|---|---|---|---|---|
| Art click (off the ▶) | preview opens, 2nd click closes; no play, no navigation | same | same | same | same | same |
| Text click | same | same | same | same | same | same |
| ▶ circle | plays, no preview | same | same | same | same | same |
| Double-click, 0 ms between presses | album page, preview never painted | same | same | same | same | same |
| Double-click, 120 ms between presses | album page; preview painted 7 frames first | 8 frames | 8 | 8 | 8 | 8 |
| Enter / Esc / ✕ | Enter opens the preview, Esc closes, ✕ closes | same | same | same | same | same |

Double-click: the page changes on the second press (before the click ends). With no delay on the first click, the preview shows for the time between the two presses (about 120 ms at a typical speed, fading in over `duration-std` 150 ms).

Other box types: `XCMP_OUT=docs/verification/layout-l1-3-fix2 XCMP_SKIP="^Album card" XCMP_NO_SHOTS=1 node scripts/layout-l1-3-gate.mjs` → `others-gate.json`: 14 box types × 5 actions = 70 rows, 0 problems, the same results as the accepted L1.3 gate.

Screenshots: `preview-<context>.png`, the open preview in each context (light).

Double-click flash: accepted by Tek (12 Dec 2026). No hold delay on the first click.
