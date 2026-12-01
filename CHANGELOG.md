# Changelog

## Unreleased

### Design-token gaps (merge into `tokens.json` in design v1.1)
- `src/styles/layout.tokens.json` holds the shell dimensions that the frozen v1.0 `tokens.json` lacks: title bar and playback bar height, transport column widths, sidebar / rail / right-panel widths with their min and max, and the workspace minimum. Each value cites its source in the README, `COMPONENT-REGISTRY.md` or `INTERACTION-PATTERNS.md`. They are a gap in `tokens.json`, not new design values, and should move there in v1.1.
- Breakpoints (1440, 1280, 1100, minimum window 960 × 600) are defined once in `src/shell/breakpoints.ts`, because `var()` cannot be used in media queries.

### Values without a spec
- Center column 480 / 400 is confirmed by `dmp50-logic.js` (`barW`); the build applies it to transport + seek together.
- Title-bar search field width (200 = 5 × `space-1000`) and volume slider width (120 = 3 × `space-1000`) are in neither the registry nor `dmp50-logic.js`. Placeholders until v1.1 specifies them.
- In RTL the window controls mirror to the left edge (decided 2026-12-01).
