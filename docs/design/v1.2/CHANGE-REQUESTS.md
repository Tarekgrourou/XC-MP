# Change requests · 1.1.0-rc.2 and 1.2

Tokens used: INK #202124 · SEC #555B66 · MUT #8A8E97 · LINE #E3E3E8 · RAISED #F1F1F4 · ACC #315BD6 · ACCBG #E6EAF9 · LOVE #D23F5B · WARN #A35407. Font IBM Plex Sans. Icons from the 1.1 sprite (Refined round, 16 px). Nothing new.

# A · rc.2 fixes (branch `fix/rc2`, fixes only)

## CR-B1 · Selected row + hover: white box on the number cell
**Seen:** `bugs/rc2-1-number-cell.png` (Favorites › Overview › Top rated).
**Bug:** with row 1 selected and the pointer over row 2, a white box appears around the number of the selected row.
**Rule:** the selected row has one continuous fill, number cell included. Hover affects only the hovered row (its number cell shows ▶ as today). Selected+hover, playing, paused and keyboard-focus states keep their current look. Fix once in the shared TrackList and check every host.
**Likely cause (unverified):** the number cell/button has its own background or `:focus` ring left after the click.

## CR-B2 · Favorites › Habits: hover and play
**Seen:** `bugs/rc2-2-habits.png`.
- **Top albums** use the same parts as Recently loved album tiles (BoxArt tile + BoxText): hover, centred ▶ that plays, click on title opens, double-click opens, shared album right-click menu. Caption "N plays" stays. **Enter = open album** (rule R7, as everywhere).
- **Loved, not played in 90 days** becomes the shared `SimpleTrackList`, two-line rows (cover, title over artist): hover fill, ▶ on cover, ⋯ menu, double-click plays, keyboard, Properties. "Last played" goes in the date column ("Never played" when none). Play all and Add to queue stay.
- **Top artists / Top genres:** unchanged (already buttons with hover that open the page). Only verify.
- Remove the unused `.hb-forgotten` / `.hb-f-*` CSS.
**Decided Dec 15:** Enter = open album on Top albums.

## CR-B3 · Drag-and-drop: source folder missing from the folder list
**Bug:** dropped files join the library but nothing appears in Sidebar › Sources.
**Rule (pending Tek's answer, recommended (a)):** files dropped from outside every library folder appear under a visible **"Dropped files"** source (count, "Up to date", ⋯ with Remove from library). It is not watched. When one of those folders is later added as a real library folder, files move there with no duplicates. Other options: (b) a dropped **folder** becomes a library folder, loose files go to "Dropped files"; (c) always add the parent folder (risk: one file from Downloads scans all of Downloads).

# B · 1.2 changes (after v1.1.0 is tagged)

## CR-18 · L1 Tight table (Compact density)
**Where:** E7 screen 1. **Default plan:** Settings › Lists › Density: Comfortable 36 px (current) / Compact 32 px (L1).
- Row 32 px in album page, mixed lists and inline expand (were 32 / 34 / 28). No dividers, row radius 5.
- Columns, fixed order: # (24, right, 11 px tabular) · title 12.5 · [artist, mixed lists] · ♥ 14 · plays 28 · time 36 · ⋯ 14. Mixed list cover 24 px.
- Width: list = content − 32, max 640 px. Under 480 px drop Plays, then the artist column.
- ⋯ slot always reserved; icon on hover/focus only. Ghost ♥ outline on hover.
- States as in layout rule R3: playing = accent title + live bars + ACCBG; paused = frozen grey bars; selected = grey fill; focus = 2 px inset ACC ring; can't play = MUT title + amber "Can't play".
- Footer "10 tracks · 39 min" on the title column.

## CR-19 · P2 Pinned grid
**Where:** E7 screen 2. Replaces the sidebar Pinned list.
- No titles under tiles. Name + type in the dark tooltip on hover/focus and as aria-label.
- `grid-template-columns: repeat(auto-fill, minmax(60px, 1fr)); gap: 8px; padding: 0 8px;` tiles `aspect-ratio: 1`; tiles grow ≈60–84 px with the sidebar. Shown at 200 / 232 / 280 / 340 px.
- Two rows visible, last cell "+N" expands in place; header ⋯: Show all / Show two rows (remembered).
- Albums square, playlists 2×2 mosaic, artists round monograms. Radius 6 (4 under 56 px). Missing cover = 1.1 letter tile.
- Playing: 18 px accent badge with bars inside the tile, white 2 px ring. Hover: 35 % black + ▶ (click tile = open as in 1.1, click ▶ = play). Focus: 2 px ACC ring. Arrows move, Enter opens, Space plays.
- Drag: lifted tile + 2 px accent insertion bar. Right-click: Play, Play next, Add to queue, —, Move to top, Unpin. Empty: one dashed tile + hint.

## CR-20 · Tray menu: M3 Controls menu
**Where:** E8 screens 4–6. Replaces the native tray right-click menu (supersedes CR-15's tray menu list). Left-click keeps show/hide.
- Custom borderless, always-on-top Tauri window, 288 px wide, radius 10, same components as the app.
- Rows: cover 56 · title/artist·album · ♥ · progress (seekable) · Shuffle/Prev/Play/Next/Repeat · app volume · — · Up next › · Sleep timer › (value = time left; submenu with Add 15 min / Cancel when running + presets) · Show XC-MP · — · Quit XC-MP. Rows 28 px.
- Playback clicks keep the menu open; navigation closes it. Esc / click outside / focus loss / app activated close it.
- Opens toward the screen from the tray for all four taskbar positions, DPI and multi-monitor aware. Live time and track updates.
- States: hover, pressed, focus ring, disabled, nothing playing (Resume queue), can't play, muted, Arabic RTL, light/dark.
- Keyboard map in E8 screen 6. "Space" label removed (it never worked from the tray).

## CR-21 · Taskbar thumbnail: T2 Now playing card
**Where:** E8 screens 1–3. Supersedes CR-15's three-button thumbnail toolbar.
- Four buttons: Previous · Play/Pause · Next · Love. Disabled when nothing is queued, never hidden. Tooltips: Previous, Play, Pause, Next, Love, Remove from loved.
- Custom thumbnail picture (cover 0.66h, padding 0.10h, state line, title, artist, progress, times), light/dark follows the Windows taskbar; RTL mirrors. Window title = "Title · Artist" (setting: Show track in window title, on).
- Overlay badge only when paused or can't play. No taskbar progress. Fallback to the live window if the custom picture fails.
- Arabic drafts: "قيد التشغيل" Playing · "متوقف مؤقتًا" Paused · "جارٍ تحميل التالي" Loading next · "تعذّر التشغيل" Can't play · "لا شيء قيد التشغيل" Nothing playing. Native review needed.
