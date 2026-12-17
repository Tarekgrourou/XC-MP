# XC-MP

XC-MP is a Windows desktop music player and library manager for large local collections. Add your music folders, find tracks with fast library search, and listen to FLAC albums with gapless playback.

![XC-MP in dark mode showing the album grid, playback queue, and player controls](docs/verification/1.1-c/10-albums-grid-dark.png)

## Features

- Browse by song, album, artist, genre, or decade. Switch between grid, list, and split views for albums.
- Build playlists, pin collections, rate tracks, and revisit favorites and see your listening habits.
- Use Windows media keys, taskbar playback controls, and the system tray.
- Choose a light or dark theme. English and Arabic interfaces support left-to-right and right-to-left layouts.

## Run from source on Windows

Install Git, Node.js 22.12 or newer, and the Windows build tools for Tauri. The [Tauri prerequisites guide](https://v2.tauri.app/start/prerequisites/#windows) covers Rust, Microsoft C++ Build Tools, and WebView2.

```powershell
git clone https://github.com/Tarekgrourou/XC-MP.git
cd XC-MP
npm ci
npm run tauri dev
```

To build a Windows installer, run `npm run tauri build`. With the default build settings, the NSIS installer is written to `src-tauri/target/release/bundle/nsis/`.

## Project information

XC-MP uses Tauri 2, Rust, React, and TypeScript. SQLite FTS5 indexes the library, while Symphonia and CPAL handle audio decoding and output.

- [Changelog](CHANGELOG.md) and [version tags](https://github.com/Tarekgrourou/XC-MP/tags)
- [Roadmap](docs/ROADMAP.md) and [testing notes](docs/TESTING.md)
- [Design handoff](docs/design/README.md) and [engineering guide](CLAUDE.md)
- [Issue tracker](https://github.com/Tarekgrourou/XC-MP/issues)

<details>
<summary>Original v1 design and implementation notes</summary>

## Priorities

1. **UI/UX quality and motion polish**
2. **Reliable playback**, with FLAC first and other popular formats after
3. **Performance with 100,000+ tracks**, including fast scans, responsive navigation, and low resource use

When two goals conflict, the higher priority wins.

## Stack

The stack is decided. Ask before changing it.

| Area | Technology |
| --- | --- |
| Desktop shell | Tauri 2 with a fully custom window surface, without Mica or Acrylic |
| Frontend | React 19, TypeScript, and Vite |
| Library | Rust scanning and tag reading with `lofty` |
| Search | SQLite with FTS5 trigram indexing |
| Playback | Symphonia for decoding and `cpal` for audio output |

Audio decoding, file scanning, and tag reading run in Rust. The frontend renders state and sends commands. If development stalls on the playback engine, stop and report the blocker. Ask before switching engines.

## Design source of truth

The design is frozen at **UI freeze v1.0 · 2026-12-01**. Start with the [design handoff README](docs/design/README.md).

Use these references in order of authority:

1. [`design-system/tokens.json`](docs/design/design-system/tokens.json)
2. [`COMPONENT-REGISTRY.md`](docs/design/design-system/COMPONENT-REGISTRY.md) and [`components.json`](docs/design/design-system/components.json)
3. [`INTERACTION-PATTERNS.md`](docs/design/design-system/INTERACTION-PATTERNS.md)
4. [Working desktop prototype](docs/design/Desktop%20Music%20Player%20-%20XC-MP%20v5.0.dc.html)
5. [States board](docs/design/XC-MP%20v5.0%20-%20States%20Board.dc.html) and [RTL board](docs/design/XC-MP%20v5.0%20-%20RTL%20Board.dc.html)

### Implementation rules

- Use the `.dc.html` and `dmp50-*.js` files as visual references. Build the components in React.
- Generate CSS variables from `tokens.json` at build time. Use token-backed `var()` references without fallbacks. Avoid raw hex, off-scale pixel values, and new shadows.
- Take measurements from the registry and tokens. When the prototype and tokens disagree, the tokens win.
- Bundle IBM Plex Sans and IBM Plex Sans Arabic locally.
- Export the 24×24 SVG sprite from the 1.1 icon set [`xcmp-icons-1.1.svg`](docs/design/v1.1/icons/xcmp-icons-1.1.svg) (`npm run gen`) into the app’s icon system. Use that icon family throughout.
- Use artwork from the user’s files. When an album has no artwork, show missing cover B: the title letter on larger tiles, a note glyph below that. Rules in [`GRAPHICS.md`](docs/design/v1.1/graphics/GRAPHICS.md).

### Final v1.0 decisions

`DESIGN-SYSTEM.md` still uses the old release-candidate wording, lists 11 type roles, and shows D-01 and D-07 as open. Use these decisions:

| Decision | Rule |
| --- | --- |
| D-01 | The primary button uses ink. Accent is reserved for playback state, selection, and focus. |
| D-03 | The artist header stays bottom-aligned. |
| D-04 | Hide the quality badge when the format is unknown. |
| D-07 | The mini player and full-screen player follow the theme. |
| Typography | Use the 13 type roles in `tokens.json`. |
| High contrast | Out of scope for v1. |

### Changes during the build

Arabic copy can change after native review. The layout and RTL rules are frozen. Map off-scale radii and font sizes to the nearest token using the [token audit](docs/design/design-system/v5.0/TOKEN-AUDIT.md).

For any other design change, describe the request in one paragraph and ask Tarek before proceeding. Explore new designs outside this repository and bring them back as a frozen v1.1 package.

## v1 scope

Build what the frozen design and v1 roadmap cover. Ask before implementing an unclear feature.

- **Deferred to V2:** Tag editor, Edit tags, Batch tags, Duplicates, and Genre detail. Omit Edit tags from the v1 context menu.
- **Outside v1 playback scope:** CUE sheets, DSD, exclusive WASAPI, EQ/DSP, and multichannel output. Downmix 5.1 to stereo.
- **Separate project:** Native mobile.
- **Listening modes:** Mini player and full-screen player follow the core app and require Tarek’s approval.

## Engineering rules

### Performance

- Virtualize lists over 80 rows with TanStack Virtual.
- Use keyset pagination with indexed `WHERE` clauses. Avoid `OFFSET`.
- Keep the library usable during scans, as shown in state S-02.

Targets with 100,000 tracks:

| Operation | Target |
| --- | ---: |
| Cold scan | < 45 s |
| Incremental boot scan using mtime and size | < 3 s |
| Search | < 15 ms |
| Virtualized scroll fetch | < 5 ms |

### Playback

- Support gapless FLAC and verify it with a sine wave split across two files.
- If the output device is lost, pause and show S-10. Leave device selection to the user.
- Restore playback in a paused state.
- Count a play at 50% of the track duration or 4 minutes, whichever comes first.

### Data

- Display the metadata available in the library. Omit missing fields.
- Store favorites in the app database.
- Ask for explicit confirmation before changing files and show the number of affected items.

### RTL and accessibility

- Use logical CSS properties so one stylesheet serves LTR and RTL.
- Keep the transport controls, progress bar, times, volume, and shortcuts in LTR order.
- Set metadata to `dir="auto"` and align it to the interface edge.
- Make animations instant when reduced motion is enabled.
- Keep targets at least 24×24 px, provide a non-color cue for every state, and preserve the 2 px focus ring.

## Build stages

Finish and verify each stage before starting the next. Stop at each gate and report the result.

| Stage | Build | Verification gate |
| --- | --- | --- |
| 0 | Scaffold, token generator, fonts, icon sprite, theme, accent, and density | Light and dark render all four accents using tokens |
| 1 | App shell with mock data, including title bar, sidebar, workspace, right panel, playback bar, breakpoints, and resizable panels | Match the prototype at 1440 and 1100 px and verify that panel widths persist |
| 2 | Virtualized All Music table with 100,000 generated rows | Verify smooth scrolling, sorting, and filtering, and report measurements |
| 3 | Rust library, SQLite schema, scanner, FTS5, real folders, and states S-01 to S-10 | Meet the scan targets and keep the UI responsive during scans |
| 4 | Playback engine and queue | Verify gapless playback, seeking, and device loss |
| 5 | Home, Albums, Album Detail, Artists, Favorites, Playlists, Search with `Ctrl+K`, Settings, RTL, and Arabic | Match all 16 review screens and states to the registry |

## Working agreement

- Start each stage with a short plan. Wait for approval before large changes.
- Make small commits that address one concern each. Keep `.env` files and secrets out of commits.
- Ask before adding a dependency.
- End each task with two or three lines covering what works, what was verified, and what remains.
- Keep documentation, research, and design under [`docs/`](docs/). The R1–R6 reports live in [`docs/research/`](docs/research/). Open them when the task calls for them.

</details>
