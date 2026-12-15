# XC-MP 1.2 — build prompts for Claude Code (after v1.1.0 is tagged)

Start only after rc.2 has been used and **v1.1.0** is tagged. Branch per stage from the 1.2 line:
`main` (v1.1.0) → `dev-1.2` → `1.2/p2`, `1.2/m3`, `1.2/l1`, `1.2/t2`. One PR per stage into `dev-1.2`.
Builds are named **1.2.0-beta.N**; 1.2.0-rc.1 only when all four stages pass.

**Design rule for every stage:** keep the existing design language exactly. Same tokens (INK #202124, SEC #555B66,
MUT #8A8E97, LINE #E3E3E8, RAISED #F1F1F4, ACC #315BD6, ACCBG #E6EAF9, LOVE #D23F5B), IBM Plex Sans, the 1.1
icon sprite (Refined round, 16 px), existing radii and spacing. Do not restyle anything outside the stage.
If the reference and the existing app disagree on a detail not listed here, the existing app wins: ask.

References (copy to `docs/design/v1.2/ref/`): `E7-l1.png`, `E7-p2.png`, `E8-t2a/t2s/t2c.png`, `E8-m3a/m3s/m3b.png`.
Live pages: Claude Design project › "XC-MP 1.2 - E7 Refined Components" and "XC-MP 1.2 - E8 Taskbar Card and Tray Menu".

Each stage: plan first (files, components, risks, test list) → wait for "go" → build → self-check list → stop.

---

## Stage 1.2-0 · Setup
```
From tag v1.1.0 create branch dev-1.2. Copy docs/design/v1.2/ (this file + ref/ PNGs). Bump version to 1.2.0-beta.0.
No code changes. Report and stop.
```

## Stage 1.2-P2 · Pinned grid (sidebar)
```
Replace the sidebar Pinned list with a thumbnail grid. Reference: docs/design/v1.2/ref/E7-p2.png.

Spec
- No titles under tiles. Name + type in the existing dark tooltip on hover/focus; also the aria-label.
- Grid: grid-template-columns: repeat(auto-fill, minmax(60px, 1fr)); gap 8px; padding 0 8px; tiles aspect-ratio 1.
  Tiles grow with the sidebar until a new column fits (≈60–84 px). Must hold at every sidebar width the resizer allows.
- Albums square (cover), playlists = 2×2 mosaic of first 4 covers, artists = round monogram (as 1.1). Radius 6 px (4 under 56 px).
- Two rows visible. If more pins: last cell becomes "+N" (RAISED fill, SEC text) and expands the grid in place.
  Header ⋯ menu: Show all / Show two rows. Remember the choice.
- Playing: accent badge 18 px with live bars, inside the tile bottom-right (white 2 px ring). No ring around the tile.
- Hover: 35 % black overlay + play glyph. Clicking the tile keeps the 1.1 behaviour (opens the item); clicking the play glyph plays it. Keyboard: arrows move, Enter opens, Space plays; focus ring 2 px ACC with 2 px offset.
- Drag to reorder: lifted tile + 2 px accent insertion bar. Right-click: existing pin menu (Play, Play next, Add to queue, —, Move to top, Unpin).
- Empty: one dashed tile with + and the hint "Right-click an album, playlist or artist › Pin".
- Missing cover: the 1.1 missing-cover letter tile.
Checks: widths min / 232 / max, 0, 1, 5, 12, 30 pins, light/dark, Arabic, keyboard only, drag, collapsed Pinned section.
```

## Stage 1.2-M3 · Tray menu (Controls menu)
```
Replace the native tray context menu with a custom popup. References: E8-m3a/m3s/m3b.png.

Build: a small borderless, always-on-top, non-taskbar Tauri window (transparent background, rounded 10 px, shadow)
using the app's React components and tokens. Right-click on the tray icon opens it; left-click keeps its 1.1 job.

Layout (288 px wide, padding 8, height follows content)
1 Cover 56 px r6 (missing cover → letter tile). Click → show app on Now Playing, close menu.
2 Title 13/600 one line; artist · album 11 px SEC, max two lines.
3 ♥ toggle 30 px (filled LOVE when loved).
4 Progress: elapsed · 3 px bar (seek by click/drag, thumb 12 px on hover) · −remaining. Tabular numbers.
5 Transport row: Shuffle · Previous · Play/Pause (40 px INK circle) · Next · Repeat (off/all/one). On = ACC icon + 4 px dot.
6 App volume: icon (vol / vol-low / mute) · slider · value (or "Muted"). Wheel anywhere on the menu = ±5 %.
— separator
7 Up next (queue icon) · value = next track title → opens app on the queue.
8 Sleep timer › value = time left. Submenu (opens beside, upward near a bottom taskbar): when running, header
  "23 min left · Stops at 18:47", Add 15 min, Cancel timer, —; then radio list Off, 15/30/45 min, 1 hour, —, End of track/album/queue.
9 Show XC-MP. — separator — Quit XC-MP.
Rows 28 px, row radius 6, icons 16 (17 in transport). States: hover RAISED-like fill, pressed darker, focus 2 px ACC ring,
disabled MUT. Light/dark follow the app theme.

Behaviour
- Playback clicks (transport, ♥, seek, volume, shuffle/repeat) keep the menu open. Navigation (cover, Up next, Show, Quit) closes it.
- Closes on Esc, click outside, focus loss, app window activated.
- Position: toward the screen from the tray icon for bottom/top/left/right taskbars; never covers the icon; multi-monitor + DPI aware.
- Live while open: time each second; track change swaps header without moving the menu.
- Nothing playing: header "Nothing playing / Play resumes <last track>", transport greyed except Play, "Resume queue" row.
- Can't play: amber bar, reason in the artist line.
- Keyboard: Up/Down rows (header → transport row), Left/Right in transport row and into submenu, Space play/pause,
  Enter activate, Ctrl+←/→ prev/next, L love, Esc closes submenu then menu. Opened from keyboard (Win+B → Shift+F10) focuses Play.
Remove "Space" accelerator text (it never worked from the tray).
Checks: all four taskbar positions, 100/150/200 % scaling, two monitors, Arabic title, very long title, light/dark, rapid next ×5.
```

## Stage 1.2-L1 · Tight table (Compact density)
```
Decision needed before this stage: L1 is 32 px; the built TrackList (R3) is 36 px.
Default plan: add a density setting (Settings › Lists: Comfortable 36 = current, Compact 32 = L1). Compact changes only
heights/spacing below; nothing else in the TrackList changes. Reference: E7-l1.png.

Compact spec
- Row 32 px everywhere (album, mixed lists, inline expand), no dividers, row radius 5.
- Columns fixed order: # (24, right-aligned, 11 px tabular) · title (12.5) · [artist in mixed lists] · ♥ 14 · plays 28 · time 36 · ⋯ 14.
- Mixed lists: 24 px cover after #.
- List width = content − 32, max 640 px (right columns stay near the title). <480 px: drop Plays, then artist column.
- ⋯ slot always reserved, icon visible on hover/focus only (right edge never moves). Ghost ♥ outline on hover.
- States unchanged from R3: playing = accent title + live bars + ACCBG, paused = bars frozen grey, selected = grey fill,
  focus = 2 px inset ACC ring, can't play = MUT title + amber "Can't play".
- Footer "10 tracks · 39 min" aligned with the title column.
Checks: every TrackList host in both densities, light/dark, Arabic, 100k-row Songs table scroll performance unchanged.
```

## Stage 1.2-T2 · Taskbar thumbnail: Now playing card
```
References: E8-t2a/t2s/t2c.png. Small Rust module (windows crate): DwmSetIconicThumbnail +
DwmSetIconicLivePreviewBitmap (live preview stays the real window), ITaskbarList3 for buttons and overlay.

- Window title: "Title · Artist" while a track is loaded, "XC-MP" otherwise (setting: Show track in window title, on).
- Thumbnail picture (rendered in Rust or from a hidden canvas → HBITMAP), sized to what Windows requests, proportions in units of height h:
  padding 0.10h, cover square 0.66h radius 0.03h, then text: state line (PLAYING accent + bars / PAUSED / LOADING NEXT / CAN'T PLAY amber, 9.5 px caps),
  title 12.5/600, artist 10.5 SEC (+ " · album" when width > 1.9h), 3 px progress (ink / grey paused / striped loading / amber error), times elapsed and −remaining.
  Background follows the Windows taskbar theme (light #FFFFFF / dark #1E1E22). RTL titles mirror the layout. Missing cover → letter tile.
  Nothing playing: mark + "Nothing playing / Last: <title>".
- Redraw only while the thumbnail is visible (on WM_DWMSENDICONICTHUMBNAIL), then every 1 s for the time.
- Buttons (4, fixed order): Previous · Play/Pause · Next · Love (filled red when loved). 16 px icons from the sprite.
  Disabled (grey) when nothing is queued; never hidden. Tooltips: Previous, Play, Pause, Next, Love, Remove from loved.
- Overlay badge: pause glyph when paused, warning when can't play; none while playing. No taskbar progress.
- Fallback: if the custom picture fails, Windows' normal live preview is used; buttons still work.
Checks: 100/150/200 %, light/dark taskbar, minimised window, Alt+Tab, Arabic, track change while thumbnail open, CPU idle when closed.
```

## Stage 1.2-final
```
Full test suite, manual checklist (new 1.2 section), Arabic review, version 1.2.0-rc.1, CHANGELOG, installer.
```
