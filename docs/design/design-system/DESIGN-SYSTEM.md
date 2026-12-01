# XC-MP Design System

XC-MP Design System 1.0.0-rc.1 · 2026-11-28

> Status: Release candidate · awaiting sign-off · not implemented in the application. Source pages: XC-MP Design System Studio.dc.html.

## Contents

01 — Overview and design principles  
02 — Foundations  
03 — Primitive components  
04 — Music components  
05 — Composite components  
06 — Navigation  
07 — Playback  
08 — Feedback  
09 — Interaction patterns  
10 — Layout patterns  
11 — Themes and customization  
12 — Accessibility  
13 — Component usage (registry)  
14 — Migration map  
15 — Experimental components  
16 — Changelog

## 01 — Overview and design principles

- **Music first.** Artwork, titles and the act of listening come before chrome. Album pages read as listening destinations, not database views.
- **Professional desktop density.** Information is compact but readable: 13 px body, 32–40 px rows, pointer and keyboard both first-class.
- **Honest data.** Show only metadata the library has. Missing values are dropped or stated once; simulated playback is labelled as such.
- **Independent states.** Selection, focus, playback, favorite and queue are separate visual layers that can combine.
- **One component per job.** Every element maps to one canonical component. Variants exist only for a functional reason.
- **Customizable, safely.** Preferences re-point tokens and variants. They cannot hide essential controls or break contrast.

### Source of truth

| Area | Authoritative artifact | Data source |
|---|---|---|
| Design tokens | tokens.json (primitive · semantic light/dark · component · typography · elevation · density) | ds-foundations.js |
| Semantic colors | tokens.json → semantic | ds-foundations.js · semantic |
| Typography | tokens.json → typography (11 roles) | ds-foundations.js · type.scale |
| Spacing & sizes | tokens.json → primitive.space / size / density | ds-foundations.js · space, size |
| Interaction states | COMPONENT-REGISTRY.md + components.json → states | ds-library.js |
| Component definitions | components.json · COMPONENT-REGISTRY.md | ds-library.js |
| Layout patterns | INTERACTION-PATTERNS.md §Layout | ds-patterns.js · shell, templates |
| Accessibility | DESIGN-SYSTEM.md §12 | ds-foundations.js · a11y |
| Motion | tokens.json → duration / easing · INTERACTION-PATTERNS.md §Motion | ds-foundations.js · motion; ds-patterns.js · motion |
| Customization | DESIGN-SYSTEM.md §11 | ds-foundations.js · customization; ds-patterns.js · custom |

## 02 — Foundations

### Semantic colors

| Token | Role | Light | Dark | Note |
|---|---|---|---|---|
| surface.window | Window background (behind panels) | #ECECEF | #0F0F11 |  |
| surface.workspace | Workspace (main content) | #FFFFFF | #19191C | Split from panel so workspace and side panels can differ later (panel separation preference). |
| surface.panel | Sidebar, queue and right panel | #FFFFFF | #19191C |  |
| surface.raised | Inset / subtle surface (previews, segment tracks) | #F6F6F8 | #202024 |  |
| surface.overlay | Menus, popovers, dialogs, toasts | #FFFFFF | #19191C | Named role; value unchanged. Allows a lifted overlay color in dark mode later. |
| surface.hover | Pointer hover | #F1F1F4 | #26262B |  |
| surface.pressed | Pressed | #E6E7EB | #2D2D33 |  |
| surface.selected | Selected item | mix(accent, panel, .89) | mix(accent, panel, .80) | Derived from the active accent; resolves to #E8EDFA / #2F3447 for cobalt. |
| surface.selected-playing | Selected + currently playing row | mix(accent, panel, .78) | mix(accent, panel, .70) | Replaces an inline color-mix in trackRow(). |
| surface.skeleton | Loading placeholder | #ECECEF | #26262B | Merged into window / hover: differed by 1 step of 255. |
| text.primary | Primary text | #202124 | #F3F3F5 |  |
| text.secondary | Secondary text, metadata | #555B66 | #ADADB7 |  |
| text.muted | Muted text, labels, numbers | #646A74 | #93939D | Worst case is the window background (4.62:1 light). |
| text.disabled | Disabled text | #A2A6AD | #5F6069 | Exempt from 1.4.3 (inactive components). |
| text.on-accent | Text and icons on accent fills | #FFFFFF | #111114 | Replaces 9 #FFFFFF literals on accent buttons. |
| text.on-overlay | Ink on white artwork overlays | #202124 | #202124 | Merged into neutral-900 (INC-11). Overlays are always white, so this is theme-independent. |
| text.link | Artist / album links | accent | accent |  |
| accent | Accent (brand, primary emphasis) | #315BD6 | #86A0F5 |  |
| border.subtle | Container outlines | #E3E3E8 | #2A2A30 |  |
| border.default | Control outlines (buttons, fields) | #D0D0D7 | #3B3B43 | Kept: buttons also carry a label or icon, so the outline is not the only indicator. |
| border.strong | Boundaries that are the only indicator (toggle off-track, checkbox, input in a bare row) | #8A8E97 | #6B6B75 | New. border.default is 1.53:1; WCAG 1.4.11 needs 3:1 where the boundary alone identifies the control. |
| divider | Row and section separators | border.subtle @75% | border.subtle @75% |  |
| focus.ring | Keyboard focus ring | accent | accent |  |
| state.playing | Current track: bars, number, title | accent | accent |  |
| state.paused | Current track, paused (bars static) | accent @50% | accent @50% | Pause is shown by static bars + label, not by color alone. |
| state.favorite | Favorite on (all surfaces) | #D23F5B | #F2788F | One token for every surface (INC-02). Filled vs outline icon carries the state; color is secondary. |
| state.queued | Queued marker | text.secondary on border.default | text.secondary on border.default | Text label "Queue N"; no color meaning. |
| status.success | Success | #27794A | #4CC27F |  |
| status.warning | Warning, missing files | #A35407 | #F0A44B |  |
| status.error | Error, destructive | #C42B1C | #FF7A6B |  |
| scrim | Modal backdrop | rgba(16,16,22,.24) | rgba(0,0,0,.5) |  |

### Typography

Family: 'IBM Plex Sans', system-ui, sans-serif

| Role | Size / line | Weight | Tracking | Use |
|---|---|---|---|---|
| display | 28 / 34 | 600 | -0.012em | Album Detail title (only display-size text) |
| title-1 | 22 / 28 | 600 | -0.015em | Page titles: Artist, Genre, Playlist, Edit tags |
| title-2 | 20 / 26 | 600 | -0.008em | Expanded preview title, dialog titles |
| heading | 15 / 20 | 600 | 0 | Section headings, component titles, artist link in headers |
| body | 13 / 18 | 400 | 0 | Track titles, menu items, row text (app default) |
| body-strong | 13 / 18 | 500 | 0 | Component titles in cards, emphasized row text |
| label | 12 / 16 | 500 | 0 | Button and control labels |
| meta | 12 / 16 | 400 | 0 | Artist / album metadata, supporting text |
| tech | 12 / 16 | 400 | 0 | Durations, counts, technical values |
| caption | 11 / 14 | 600 | 0.04em | Column headers, section labels, eyebrows |
| badge | 11 / 16 | 600 | 0.02em | Badges and counts |

### Spacing

| Token | px |
|---|---|
| space-0 | 0 |
| space-050 | 2 |
| space-100 | 4 |
| space-150 | 6 |
| space-200 | 8 |
| space-250 | 10 |
| space-300 | 12 |
| space-400 | 16 |
| space-500 | 20 |
| space-600 | 24 |
| space-800 | 32 |
| space-1000 | 40 |

| Role | Value | Use |
|---|---|---|
| gap.tight | space-050 · 2 | Segments, icon-button groups |
| gap.inline | space-150 · 6 | Icon + label, badge + text |
| gap.related | space-200 · 8 | Buttons in a group, card text |
| gap.group | space-300 · 12 | Grid columns, header blocks |
| gap.section | space-600 · 24 | Between sections on a page |
| pad.control-x | space-250 · 10 (md) / space-300 · 12 (lg) | Button horizontal padding |
| pad.row-x | space-250 · 10 left / space-100 · 4 right | Track rows (⋯ needs the right edge) |
| pad.container | space-400 · 16 | Panels, previews, cards |
| pad.page | space-400 · 16 | Workspace gutter |
| pad.overlay | space-100 · 4 | Menu inner padding |

### Radius

| Token | px | Use |
|---|---|---|
| radius-xs | 2 | Cell highlights |
| radius-sm | 4 | Rows, badges, small artwork (≤52) |
| radius-md | 6 | Buttons, inputs, cards, artwork |
| radius-lg | 8 | Containers, previews, segmented tracks |
| radius-xl | 10 | Menus, dialogs, popovers, panels |
| radius-full | full | Round buttons, toggles, avatars |

art.radius = radius-md (6); art.radius-sm = radius-sm (4). Exposed as a preference (0 / 4 / 6 / 8).

### Elevation

| Token | Value | Use |
|---|---|---|
| elev-0 | none | Flat surfaces |
| elev-art | 0 0 0 1px rgba(0,0,0,.06) inset | Artwork edge (all sizes) |
| elev-art-lg | 0 0 0 1px rgba(0,0,0,.08), 0 6px 16px rgba(0,0,0,.12) | Album Detail artwork |
| elev-1 | 0 1px 2px rgba(0,0,0,.18) | Toggle thumb, small raised controls |
| elev-2 | 0 2px 8px rgba(0,0,0,.25) | Buttons on artwork |
| elev-3 | 0 12px 32px rgba(20,20,30,.16), 0 0 0 1px rgba(0,0,0,.05) | Menus, popovers, toasts (= --shadow) |
| elev-4 | 0 0 0 1px border.default, 0 24px 64px rgba(0,0,0,.18) | Dialogs |

### Sizes

| Control | px | Use | Was |
|---|---|---|---|
| control-xs | 24 | Row play, badge buttons, compact icon buttons | 22 → 24 (target size 2.5.8) |
| control-sm | 28 | Default buttons, inputs, menu items, icon buttons | 28 · 30 |
| control-md | 32 | Header actions, toolbars, title bar | 32 · 34 · 36 |
| control-lg | 40 | Transport play / pause | 40 |

| Icon | px | Use | Was |
|---|---|---|---|
| icon-xs | 12 | Inside 24 px controls, chips | 10 · 11 · 12 · 13 |
| icon-sm | 14 | Inside 28 px controls, rows | 14 |
| icon-md | 16 | Inside 32 px controls, sidebar | 15 · 16 |
| icon-lg | 18 | Transport | 18 |
| icon-xl | 24 | Empty states, large surfaces | 20 · 22 · 24 · 36 |

| List | Compact | Balanced | Comfortable |
|---|---|---|---|
| Track row | 32 | 36 | 40 |
| Sidebar row | 26 | 28 | 32 |
| Queue row | 40 | 44 | 48 |
| Directory row (Genres, artists list) | 40 | 44 | 48 |
| Settings row (min) | 44 | 48 | 52 |
| Key / value row | 22 | 24 | 28 |

- Density changes list row heights and row padding only. Buttons, inputs and type stay the same so controls never change size under the pointer.
- Balanced is the default. Compact equals today's compact (32). Comfortable adds 4 px per row step.
- One density preference drives every list (tables, sidebar, queue, directories). No per-page density.

### Motion

| Token | Value | Use |
|---|---|---|
| duration-fast | 100ms | Hover, press, color changes |
| duration-std | 150ms | Popovers, preview open, small moves |
| duration-panel | 180ms | Drawers, sidebar and queue slides |
| duration-slow | 300ms | Background and lyric color fades |
| ease-std | cubic-bezier(.2,0,0,1) | Default for state changes |
| ease-enter | cubic-bezier(0,0,.2,1) | Elements appearing |
| ease-exit | cubic-bezier(.4,0,1,1) | Elements leaving (currently unused; assign to menu/toast exit) |

data-motion="reduce" or system preference: all animation and transition durations become 0. Loops stop; level bars show the static paused shape.

### Iconography

Single custom outline set: 66 symbols in one SVG sprite, 24×24 viewBox, stroke 1.6–1.75, round caps and joins, currentColor.

- Use only the XC-MP sprite. No mixed icon families.
- Sizes come from the icon scale (12 / 14 / 16 / 18 / 24), always paired with its control size.
- Outline means off or idle. Filled (heartf, play, pause) means on, or the primary transport glyph.
- Inactive icons use text.secondary. Active ones (pressed, current tab, selected tool) use accent. Never use color alone: pair it with fill, an underline or a pressed state.
- Playback: play / pause swap in place; the current track shows level bars, not a play icon. Next and previous never change color.
- Favorite: heart outline (off) and heartf filled (on) in state.favorite. Inside a row it is always hidden at opacity 0 rather than removed.
- Audio: speaker (output), vol (volume), note (track), disc (album), lyrics. The quality badge is text, not an icon.
- Optical alignment: play glyphs are offset +1–2 px right inside round buttons.

## 03–07 — Components

See COMPONENT-REGISTRY.md (registry and specifications) and the Phase 03 gallery in the Studio.

## 08–10 — Feedback, interaction and layout

See INTERACTION-PATTERNS.md.

## 11 — Themes and customization

| Preference | Tokens | How |
|---|---|---|
| Theme | All semantic color tokens | Swap the light ↔ dark map; components unchanged |
| Accent | accent, surface.selected*, focus.ring, state.playing, text.link, text.on-accent | Generate from one hex and apply the contrast guard |
| Typography | type.* font-size and line-height | One multiplier (0.9 / 1 / 1.1), rounded to whole px; weights unchanged |
| Density | size.row.*, pad.row-x | compact / balanced / comfortable |
| Artwork radius | art.radius, art.radius-sm | 0 / 4 / 6 / 8 |
| Panel separation | panel.gap, surface.workspace vs surface.panel, border.subtle | Separated (8 px gap, window shows) or joined (0 gap + divider) |
| Workspace layout | panel.sidebar, panel.queue, breakpoints | Widths within min / max; breakpoints fixed |

Appearance profile: Theme, Accent, Type scale, Density, Artwork radius, Panel separation.  
Workspace profile: Panels, Home sections, Album browsing, Track tables, Playback presentation.

Safeguards:

- Essential controls can never be hidden: play / pause, the queue toggle, search, Settings, and the way back to defaults.
- Title and Time columns cannot be removed from any track table; # cannot be removed from album tracklists.
- A custom accent is adjusted or rejected if it fails the contrast guard (accent text and on-accent text ≥ 4.5:1, focus ring ≥ 3:1).
- The type multiplier and density cannot shrink controls below 24 × 24 or text below 11 px.
- Hiding every Home section leaves the Browse block visible.
- Every profile has "Reset to default", and the last working profile is kept if a profile fails to load.
- Appearance and workspace profiles are stored and switched independently. Changing one never changes the other.

## 12 — Accessibility

| Area | Requirement | Status | Evidence |
|---|---|---|---|
| Text contrast | ≥ 4.5:1 for text below 18 px; ≥ 3:1 for 20 px+ semibold | Verified by calculation for every semantic text token on its worst background (table above). | verified |
| Non-text contrast | ≥ 3:1 for boundaries that alone identify a control, focus rings and state icons | Fails today: toggle off-track and bare input outlines are 1.53:1. border.strong (3.28:1 light, 3.33:1 dark) is proposed. | verified |
| Keyboard focus | 2 px focus.ring, offset 1–2 px, never removed; rows use an inset ring | Global :focus-visible rule exists. Per-component focus still needs testing (Phase 01 missing-state register). | needs testing |
| Target size | ≥ 24 × 24 px (WCAG 2.2 AA 2.5.8) | Fails today: 22 px controls. control-xs is raised to 24. | verified |
| Color-independent states | Every state has a non-color cue | Playing: bars + weight. Favorite: filled icon. Selected: fill + aria-selected. Queued: text. Missing: warn icon + text. Paused: static bars + label. | verified |
| Text scaling | Layout holds at 90–125 % type scale; text truncates with an ellipsis and shows the full title on hover | Needs testing. min-width:0 + ellipsis is used throughout. | needs testing |
| High-DPI | Vector icons; 1 px hairlines; artwork source ≥ 2× its largest display size | Covers are 500 × 500 (verified) against a 200 px maximum, so 2.5×. Hairlines need checking at 150 % scaling. | needs testing |
| Reduced motion | Respect the OS setting + in-app override | Verified: data-motion = system \| reduce removes animation and transition. | verified |
| Custom accent | Accent text ≥ 4.5:1 on panel and on selected surface; on-accent text ≥ 4.5:1 | All four presets pass in both themes (lowest: ember light 4.73:1). Custom accents: darken (light) or lighten (dark) in 4 % steps until both checks pass, otherwise reject. | verified |

## 13 — Component usage

Use the canonical component listed in COMPONENT-REGISTRY.md whenever the matching element is needed. If none fits, follow the governance rules below before adding a component.

## 14 — Migration map

See MIGRATION-MAP.md.

## 15 — Experimental components

| Item | Where | Status |
|---|---|---|
| Album Experience Lab · B Editorial, C Precision, D Minimal | archive/pages/XC-MP Album Experience Design Lab.dc.html | Not adopted |
| XC-Tooltip (custom tooltip) | Phase 03 library | Requires approval |
| XC-QualityBadge mixed-format behavior | Phase 03 library | Requires approval (no format data exists) |
| XC-Breadcrumb | Not present in v4.6 | Experimental |
| Advanced Settings concepts beyond the integrated frames | archive/pages/XC-MP Advanced Settings and Customization Concepts | Experimental |
| XC-MP v4.7 and v5 explorations | archive/pages | Not approved |
| V2-badged features in v4.6 (Batch tags, Tag editor, Duplicates, Genre detail) | v4.6 | Present in the app; flagged V2 |

## 16 — Changelog

See CHANGELOG.md.

## Governance

- A new component is accepted only if no existing family covers the job. Extending a family with a variant comes first.
- Components reuse primitives (XC-Button, XC-IconButton, XC-Tabs, XC-Menu…) instead of restyling them.
- Components consume semantic or component tokens only. No raw hex, px literals outside the scales, or new shadows.
- Every interactive component documents default, hover, pressed, focus and disabled, plus every domain state it can show.
- Accessibility checks (contrast, 24 px targets, keyboard path, non-color cues) are part of the definition of done.
- Changes to a shared component list every dependent interface from the registry, and are reviewed against each.
- Experimental components live in section 15 with status Experimental until approved. They are never used in shipped screens.
- Every change is recorded in the changelog with a semantic version: patch for fixes, minor for new variants or tokens, major for removed or renamed tokens or components.

## Self-review (corrections made in v1.0)

| Check | Finding | Result |
|---|---|---|
| Duplicate tokens | surface.workspace, surface.panel and surface.overlay share one value. Kept as named aliases, because each is a separate customization hook (panel separation, overlay lift). Documented as aliases, not duplicates. | Documented |
| Conflicting rules | Filled-button hover used opacity .88 (ink) and brightness 1.08 (accent). Unified to opacity-hover-hint .88. | Corrected |
| Inconsistent dimensions | Checkbox radius was written as "radius-xs+1". Corrected to radius-sm 4 (checkbox) and full (radio). | Corrected |
| Missing states | Button spec listed hover as a value, not a state. Now default · hover · pressed · focus · disabled · loading for every button. | Corrected |
| Unverified shortcuts | Ctrl Alt Q (queue), F (favorite), Alt ← → (history) were written as facts. Marked "to be verified" or proposed. | Corrected |
| Terminology | Mixed British and US spelling (colour / color, favourite / favorite, customisation). The app uses US English, so the system now does too. | Corrected |
| Terminology | "Right panel" and "Queue panel" meant the same region. "Right panel" is the region; "Queue" is one of its tabs. | Corrected |
| Missing canonical components | Level bars, directory rows and the search palette had no canonical entry. Added XC-LevelBars, XC-DirectoryRow, XC-SearchPalette. | Corrected |
| Incompatible theme behavior | Mini player and full screen use literal dark colors and ignore the theme. Not resolved: they may be always-dark by design (open decision D-07). | Open |
| Accessibility risk | border.default (1.53:1) stays for buttons that also carry a label. border.strong is required wherever a boundary is the only indicator. | Documented |
| Overly complex configuration | XC-TrackRow is configured only by context and density. Column sets come from the view, not per-instance props. | Documented |
| Specimen data | Earlier Studio specimens used invented durations. All specimens now read real tracks from xcmp-library.js. | Corrected |

## Open decisions (not approved)

| ID | Decision | State |
|---|---|---|
| D-01 | Primary button color: ink or accent (INC-01) | Open |
| D-02 | Accent Play on album surfaces only, or everywhere | Open |
| D-03 | Object headers all top-aligned (INC-05) | Proposed |
| D-04 | Audio-quality badge when the format is unknown: hide (proposed) or show "Unknown" | Proposed |
| D-05 | Tooltip component vs native title attributes | Open |
| D-06 | Queue rows share the full track-row state set | Proposed |
| D-07 | Mini player and full screen: follow the theme or stay always-dark | Open |
| D-08 | Collapsible album tracklists in previews after 12 rows | Open |
| D-09 | Favorites stored in the app library only (never in file tags) | Proposed |
| D-10 | Keyboard shortcuts (queue toggle, F for favorite, Alt arrows) to be verified in v4.6 | Open |
| D-11 | Drawer motion 180 ms with ease-std (today 150 ms) | Proposed |
| D-12 | Sidebar row 26 px in compact density | Proposed |
