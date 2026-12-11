# Layout L1.2 gate · PanelTabs (R6, P2) · 2026-12-11

Release bench build, real WebView2 over CDP, 1920 × 1000 (so both panels fit at their widest), real library copy.
Script `scripts/layout-l1-2-gate.mjs`; raw `gate.json`; clips `<theme>-<lang>-<min|def|max>-<queue|info>-<sidebar|panel>.png`;
`contact-sheet.png` has the key ones.

| Width | Sidebar strip | Panel strip | Labels |
|---|---|---|---|
| min (200 / 280) | 184 | 224 | active only, others icon (+ count) |
| default (248 / 320) | 232 | 264 | active only, others icon (+ count) |
| max (360 / 440) | 344 | 384 | all |

- 15 cases (light en/ar × 3 widths × Queue/Info active, dark en × 3): 0 problems. No tab overflows, no label
  ellipsizes; tooltip = full name and aria-label = full name (+ count) on every tab; Queue count (17) shows active
  and inactive at every width.
- Arabic: tab order mirrors (Queue / Artists at the right), icons as drawn (none is directional).
- Keyboard (en, ar): ← → move focus only (visual order in RTL, wraps), Home / End, Enter selects, Space selects.
- Not run: 100k bench (UI only).
