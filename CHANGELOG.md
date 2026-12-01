# Changelog

## Unreleased

### Design-token gaps (merge into `tokens.json` in design v1.1)
- `src/styles/layout.tokens.json` holds the shell dimensions that the frozen v1.0 `tokens.json` lacks: title bar and playback bar height, transport column widths, sidebar / rail / right-panel widths with their min and max, and the workspace minimum. Each value cites its source in the README, `COMPONENT-REGISTRY.md` or `INTERACTION-PATTERNS.md`. They are a gap in `tokens.json`, not new design values, and should move there in v1.1.
- Breakpoints (1440, 1280, 1100, minimum window 960 × 600) are defined once in `src/shell/breakpoints.ts`, because `var()` cannot be used in media queries.
