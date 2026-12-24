# Changelog · XC-MP desktop handoff

## v1.0 · 2026-12-01 · UI freeze

Frozen for build. Desktop only (Electron or Tauri). Mobile excluded.

### Included
- Desktop prototype v5.0, all 16 review screens (presets 50a–50p). The sidebar is unchanged from v5.0.
- States board S-01 to S-10: first run, first scan, no music found, loading, no results, missing file, unsupported format, scan permission issue, source disconnected, output device lost.
- RTL board R-01 to R-03: mirroring rules; album detail, albums grid and context menu, and the new Settings › Language & region in English and Arabic.
- Design system 1.0 RC + v1.1 refinements: tokens, component registry, interaction patterns.

### Token changes in this release (tokens.json)
- Added surface.hover-raised, surface.pressed-raised (light and dark).
- Added status.warning-bg (light #FBF3EA, dark #2C2418).
- Added elevation.elev-3-dark.
- Added typography np-hero (36/42) and np-title (30/36) for the full-screen player.
- Prototype skeleton colors aligned to surface.skeleton.

### Build corrections
Decisions made during the build, so the registry and the app do not diverge. Fold into COMPONENT-REGISTRY.md in v1.1.
- **XC-PlayBar:** background `surface.panel` with a `border.subtle` top border, as the registry says. The v5.0 prototype draws the bar on `surface.window`; the registry wins.
- **XC-Slider (seek):** fill is `accent` at all times, not `text.primary` with accent only while dragging. Accent marks playback state (D-01). The volume slider keeps the registry rule.
- **Albums view switch:** v1 builds the Grid view only; the Grid / List / Split switch in the Albums directory header is hidden (decided 2026-12-02). List and Split can follow with the Artists split view.
- **Artists view:** v1 builds the directory list only (README screen 06); the Grid / List / Split switch is hidden (decided 2026-12-02).
- **Artists scope:** the Artists directory and the sidebar Artists tree list album artists only. Featured-only artists are reached through search and "Go to artist" on a track; their page shows Top tracks / Tracks with an empty discography (decided 2026-12-02).
- **Artist discography:** the artist's own albums only, grouped by year (decided 2026-12-02). Artist images: monogram only.
- **Artist top tracks:** by play count; with no play history, the first 10 tracks in album order labelled "Tracks" (decided 2026-12-02).
- **Albums Format filter:** All · FLAC · Hi-Res (above 48 kHz or above 16-bit) · Lossy. DSD is dropped (not in v1).
- **Album artwork source:** folder image first, then the embedded cover of the first readable track (the next track if the first is missing or unreadable). Decided 2026-12-02.
- **Artwork fit (approved 2026-12-02):** artwork uses *contain*: shown whole, centred on `surface.raised`, never cropped, in the album grid, the preview and the album header. The registry and `components.json` are silent on artwork fit; this fills that gap.
- **Lyrics empty state (copy change from the prototype):** the body reads "Embed lyrics in the file's tags to see them here." The prototype's text also suggested an `.lrc` file next to the audio file, which v1 does not read (embedded lyrics only). Decided 2026-12-02. Since 1.4-C (2026-12-24) `.lrc` files are read and the text says so again.
- **Playlist and Favorites headers:** bottom-aligned, matching the album and artist headers (decided 2026-12-02). INTERACTION-PATTERNS asks for top alignment ("Requires approval"); that change is not approved.
- **Delete playlist:** a toast with Undo (10 s), no confirm dialog. Deleting a playlist changes no files and is fully reversible within the window (decided 2026-12-02).
- **Genres and History hidden in v1 (decided 2026-12-03):** both leave the sidebar and the icon rail. History is covered by the All Music saved view "Listening"; a History page is a v1.1 candidate. Genre detail stays V2.
- **Settings in v1 (decided 2026-12-03):** General (open on start), Appearance (all v1 rows), Language & region, Playback (ReplayGain, when the queue ends), Audio (output device, signal path), Library (sources, hide unavailable, Clear artwork cache), About. The Layout group, the Keyboard list and the Home group are deferred to v1.1. Rows for features outside v1 (exclusive mode, EQ, crossfade, waveform, profiles, tray, launch at sign-in, media keys, custom accent colour) are left out.
- **All Music saved view "Listening":** sorted by last played, newest first. The prototype (`dmp50-v2.js`) stores ascending; decided 2026-12-01. Rating is left out of its columns (no ratings in v1).

### To merge into COMPONENT-REGISTRY.md in v1.1
- Artwork fit rule (contain): XC-AlbumCard, XC-AlbumPreview, XC-AlbumHeader.
- "Appears on" for XC-Discography: albums where the artist is credited on tracks but is not the album artist (not in v1).
- The build corrections above.
- Alt ↑ / Alt ↓ move the focused row in a playlist and in the queue (build value, decided 2026-12-02; the design gives no key).
- Playlist folders (XC-NavItem "playlist (+ folder)"): deferred past v1.
- M3U export as a playlist backup: not in v1.
- Settings groups deferred to v1.1: Layout & Workspace, Keyboard (shortcut list), Home (Customize Home stays on the Home page in v1).
- History page (v1.1 candidate).

### Decisions
- RTL is in scope for v1. Metadata aligns to the interface edge; the transport stays LTR.
- No high-contrast theme on desktop v1.
- "Format unknown" is never shown. Take the format from the file extension, or hide the badge.

### Open during build
- Arabic copy review.
- Mapping the off-scale radius and font sizes (see design-system/v5.0/TOKEN-AUDIT.md).
