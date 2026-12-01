# XC-MP v5.0 · Token audit

Date: 2026-12-01 · Compared: `design-system/tokens.json` (DS 1.0 RC + v1.1) · Desktop v5.0 (`dmp50-logic.js`, `Desktop Music Player - XC-MP v5.0.dc.html`) · Mobile v0.2 (`xcm-app-b.js`, `xcm-views-b.js`, `XcmSectionB.dc.html`) · States and RTL boards.

## Result

Colour, accent and type family are consistent across desktop, mobile and tokens. There are four small colour gaps (fixed or added below) and a short list of off-scale radius and font sizes in desktop v5.0. Nothing blocks the handoff.

## Colour

| Item | Desktop v5.0 | Mobile v0.2 | tokens.json | Action |
|---|---|---|---|---|
| Core semantic set (surfaces, text, borders, status, favorite) | match | match | — | None |
| Accents cobalt · ember · jade · violet | match | match | match | None |
| surface.skeleton | #ECECF0 / #25252A | — | #ECECEF / #26262B | **Fixed** in dmp50-logic.js to token values |
| Hover / pressed on raised (hover2, press2) | #ECECEF · #E3E3E8 / #2D2D33 · #33333A | same | missing | **Added** surface.hover-raised, surface.pressed-raised |
| Dark menu shadow | own dark value | own dark value | light value only | **Added** elevation.elev-3-dark |
| Warning banner fill (States board S-09, S-10) | — | — | missing | **Added** status.warning-bg (#FBF3EA / #2C2418) |
| Scrim | rgba(16,16,22,.24) | rgba(16,16,22,.32) | .24 | Keep: mobile sheets need the darker scrim. Document as m.scrim in the mobile extension |
| High-contrast text (t2, t3) | not implemented | #3E434C / #D2D2DA | missing | Decide: bring high contrast to desktop v1, or keep mobile-only |
| desk #D3D3D9 / #060607 | prototype backdrop | — | — | Not an app token. Do not build |
| Template literals (#17171A, #17181C, #55555E) | CSS fallbacks and one preview swatch | — | — | Replace with var() only, no fallback, in the build |

## Radius (desktop v5.0, count of uses)

Scale: 2 · 4 · 6 · 8 · 10 · full.

- On scale: 2 (39), 4 (124), 6 (359), 8 (50), 10 (50).
- Half-height circles that should be `radius-full`: 3, 7, 9, 11, 14, 16, 18, 20, 22 and up (dots, toggles, round buttons). Same result, cleaner tokens.
- **Off scale: 5 (15)** on tabs and small chips, and 1 (7). Map 5 to 4 and 1 to 2 in the build.
- 12 (2): mobile-style value used twice. Map to 10.

## Type (desktop v5.0, count of uses)

Scale: 11 · 12 · 13 · 15 · 20 · 22 · 28.

- On scale: 11 (135), 12 (439), 13 (46), 15 (42), 20 (6), 22 (7), 28 (3).
- **Off scale: 9, 10, 14 ×2, 17 ×2, 19, 30, 36.** Mostly full-screen and mini player modes.
- **Decided:** added two full-screen roles to tokens.json: np-hero 36/42 600 and np-title 30/36 600. The full-screen player is read from a distance, so it gets its own sizes; everything else stays on the desktop scale.
- Build mapping for the rest: 14 → 13 (body) or 15 (heading) by context, 17 and 19 → 20 (title-2), 9 and 10 → 11 (caption / badge).

## Mobile

- Mobile uses its own type scale (body 15) and adds radius 14 for sheets, as documented in MOBILE-EXTENSION.md. Intended.
- **Fixed** MOBILE-EXTENSION.md: track rows now 56 / 64 / 72 (were 52 / 60 / 68).
- Mobile v0.2 badge colours in the component reference (Inherited / Adapted / New / Experimental) are documentation-only. Not app tokens.

## Decisions

1. High-contrast theme: not in desktop v1. Mobile keeps its high-contrast option.
2. Full-screen player type: np-hero 36 and np-title 30 added.
