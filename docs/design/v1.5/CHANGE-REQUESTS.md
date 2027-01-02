# XC-MP 1.5 · Change requests

Sizes are in CSS px. Names like `surface-panel` are the app's tokens. Images are in `ref/`.

| Group | Ids |
|---|---|
| Logo and Windows | CR-50 app and tray icon · CR-51 About · CR-52 standard installer art · CR-54 file-type icons |
| Player | CR-56 play bar · CR-57 output picker · CR-58 listening modes and Ambient · CR-60 playing marker |
| Library | CR-55 artist pictures · CR-59 pins · F-6 bug |
| Setup | CR-53 the setup window |

## CR-50 · App icon and tray icon
**Now:** `src-tauri/icons/icon.ico` is the 1.1 bars icon. The tray uses the 1.1 mark. `Square*Logo.png`, `StoreLogo.png`, `icon.icns` and `placeholder.svg` are still the 1.0 placeholder.

| Repo file | Replace with |
|---|---|
| `src-tauri/icons/icon.ico` | `brand/icon/xcmp.ico` (16, 20, 24, 32, 40, 48, 64, 256) |
| `32x32.png`, `64x64.png`, `128x128.png` | `brand/icon/app-light-32.png`, `-64`, `-128` |
| `128x128@2x.png` | `brand/icon/app-light-256.png` |
| `icon.png` | `brand/icon/app-light-512.png` |
| `icons/tray/*` | `brand/tray/*`, same names |

- Delete the unused placeholder files named above (`Square*Logo.png`, `StoreLogo.png`, `icon.icns`, `placeholder.svg`) and take `icon.icns` out of `tauri.conf.json` › `bundle.icon`. First search the repo to confirm nothing else uses them.
- Remove the `icons` script from `package.json` and its mention in `CLAUDE.md`: it would overwrite the hand-drawn small sizes.
- The tray rule is unchanged: black mark when `SystemUsesLightTheme = 1`, white otherwise.
- `docs/design/v1.1/brand/` stays as history. `CLAUDE.md` › Brand assets points to `docs/design/v1.5/brand/`.

Ref: `taskbar-tray`.

**Done when**
| # | Check |
|---|---|
| 1 | The built exe, the taskbar, Alt Tab, the Start menu and the desktop shortcut show the new icon. Windows caches icons: check on a clean account or machine before calling it a bug |
| 2 | The icon is byte-for-byte the `.ico` in `brand/` |
| 3 | The tray shows black on a light taskbar and white on a dark one, and swaps when the theme changes |
| 4 | No placeholder file is left |

Known limit: at 16 px the opening in the outer ring closes. The slot still reads.

## CR-51 · Logo in Settings › About
**Now:** a small music note above the name.
- Replace the note with the light tile at **64 × 64** (`brand/icon/app-light-128.png`; use the 256 file above 200 % scaling). Decorative: `alt=""`.
- Tile, then name over version, in one row: gap `space-400`, centred on the cross axis. The rest of About stays.
- The same tile in light and dark.
- Nowhere else in the app. The title bar, first run and empty states keep what they have.

Ref: `about`, `about-dark`.

**Done when:** it matches `about` and `about-dark`, in English and Arabic (tile at the start edge), sharp at 100, 150 and 200 %.

## CR-52 · Standard installer and uninstaller art
NSIS stays underneath, so its windows still appear in two cases: the setup window can't open (no WebView2), and uninstalling from Windows Settings.
- `icons/nsis/nsis-sidebar.bmp` and `nsis-header.bmp` ← `brand/installer/`. The side picture is plain light grey on purpose: no large logo.
- In `tauri.conf.json` › `bundle.windows.nsis`, add `uninstallerIcon` (`icons/icon.ico`) and `uninstallerHeaderImage` (the same header). Both exist in Tauri CLI 2.13.
- English only. Don't add a `languages` list.
- No custom uninstaller window (PARKED).

Ref: `nsis-installer`, `nsis-uninstaller`. Their text and layout are Windows' own, so match the art only.

## CR-53 · The setup window
One window, **800 × 536**, no title bar, not resizable, centred, radius `radius-lg`, 1 px `border-default`, system shadow. Always the light theme. **English only.**

**Top, 360 px.** One fixed picture of the app: `brand/setup/preview.png` (`@1.5x`, `@2x`). It is the same in every state. The covers in it are original drawings. Never put real album covers in the setup. The picture is decorative: `alt=""`.
Close sits over it, top right, 46 × 36, red on hover like Windows. The top 36 px drag the window.

**Bottom, 176 px.** `surface-panel`, 1 px `border-subtle` above it, 32 px padding at the sides.
- Row 1: app icon 48 px (`app-light-48`, `-96` at 2×), gap 16, title 20/26 semibold over one line of `meta` text in `text-secondary`. Buttons at the right end, 36 high, gap 8.
- A 1 px line.
- Row 2, 48 px high: fields, or one icon (16 px) with one line of text.
- One primary button (ink, D-01) and at most one outlined button, to its left.

| State | When | Title · line | Buttons (last is primary) | Row 2 | Ref |
|---|---|---|---|---|---|
| Ready | not installed | Install XC-MP · Version 1.5.0 · Plays and organizes the music on this computer | Install | Folder, Change, Desktop shortcut (on) | `setup-ready` |
| Installing | running | Installing XC-MP · Copying files | none, and no Close | moving bar | `setup-installing` |
| Done | success | XC-MP is installed · Version 1.5.0 | Close, Open XC-MP | Next, choose the folders that hold your music. | `setup-done` |
| Update | older version installed | Update XC-MP · From 1.4.0 to 1.5.0 | Update | Your library, ratings and playlists stay as they are. | `setup-update` |
| App is open | the app runs when an install starts | XC-MP is open · Setup has to close it first. The music will stop. | Cancel, Close it and continue | Your library and queue stay as they are. | `setup-app-open` |
| Same version | same version installed | XC-MP 1.5.0 is already installed · If something isn't working, install it again. | Install again, Open XC-MP | Your library, ratings and playlists stay as they are. | `setup-same-version` |
| Older setup | newer version installed | You have a newer version · 1.5.1 is installed. This setup is 1.5.0. | Install 1.5.0, Keep 1.5.1 | warning: An older version may not be able to open your library. | `setup-older-setup` |
| Folder refused | can't create or write the folder | XC-MP can't be installed here · Windows didn't allow Setup to write to this folder. | Try again | Folder (red border), Change | `setup-folder-refused` |
| No space | not enough space | XC-MP can't be installed here · There isn't enough space on this drive. | Try again | Folder (red border), Change | `setup-no-space` |
| Failed | any other failure | XC-MP wasn't installed · Setup stopped before it finished. | Show log, Try again | Your library and music files weren't changed. | `setup-failed` |

- The folder is chosen only on a first install. An update always goes to the folder it is in.
- Choosing a folder that isn't empty and isn't called XC-MP adds `\XC-MP` to it.
- After an update, Done shows no row 2 text about folders. Row 2 then says: Your library, ratings and playlists are as you left them.
- "Keep 1.5.1" closes the setup. "Cancel" returns to the state before.
- **The bar** is 4 px, accent, and has no percentage: NSIS gives none in silent mode, and a made-up one would be a lie. After 30 seconds the line changes to "Still working". Show Installing for at least 800 ms so it doesn't flicker. Reduced motion: a still bar at full width, 40 % opacity.
- The gradient behind the picture is part of the picture. No raw colours in the setup's CSS.

**Keyboard:** the primary button has focus in every state except Folder refused and No space, where Change has it. Enter presses it. Esc is Cancel in App is open, and does nothing else. Each new title is announced (`aria-live`).

**Done when**
| # | Check |
|---|---|
| 1 | All ten states match `ref/` at 100, 150 and 200 % |
| 2 | Only the bottom part changes between states. Nothing in the picture moves |
| 3 | Close and Alt F4 do nothing while installing, and close it in every other state |
| 4 | Keyboard only works from start to end |
| 5 | A very long folder path is cut in the middle, and the full path shows on hover |
| 6 | Every line of the test table in N21 passes |

## CR-54 · File-type icons
**Now:** every file type shows the app icon when XC-MP is its default app.
- Nine icons in `brand/file-icons/`: FLAC, WAV, AIFF (also `.aif`), MP3, M4A, AAC, OGG, M3U, M3U8. Solid label = lossless container, outline = lossy, lines = playlist. M4A can also hold ALAC; it keeps the outline, because the icon can't read the file.
- Each type gets its own name and icon. How: N25.
- **XC-MP still never takes over a file type by itself.** The icons show only on types for which the person chose XC-MP.

Ref: `file-icons`.

**Done when**
| # | Check |
|---|---|
| 1 | After choosing XC-MP for FLAC, FLAC files show the FLAC icon at 16, 32, 48 and 256 px. Other types don't change |
| 2 | Someone who chose XC-MP in 1.4 still opens files in XC-MP after the update |
| 3 | Uninstalling leaves no icon, name or "Open with" entry behind |

Known limit: people who chose XC-MP in 1.4 keep the app icon on those files until they choose XC-MP again for that type.

## CR-55 · Artist pictures
**Now:** every artist is a circle with initials (`src/pages/artists/ArtistAvatar.tsx`).

**Initials stay the default.** A person can change the picture of any artist. Nothing is picked or downloaded automatically.

| Choice | What it is |
|---|---|
| Initials | as today |
| Artwork | 12 drawings (`brand/artist-art/01` to `12`), coloured from that artist's own covers |
| Album covers | the artist's covers, cropped to a circle |
| Your own picture | one JPG, PNG or WebP |

**How to open the window**
- On the artist page: hover or focus the big picture. It turns solid `#4D5058` (the only raw colour, one token-level exception) with an image icon and "Change picture". Click opens the window. Ref `picture-hover`. The grey note under it on that image is a note for you, not app text.
- Dropping an image file on the big picture opens the window with that picture chosen. This must not trigger the "add to library" drop.
- In the ⋯ menu of the artist page, and the right-click menu wherever an artist already has one: **Change picture…**, and **Use initials** when the artist has a picture. Add only these two lines; the other lines in `picture-menu` are examples.

**The window**, 760 × 540, the app's normal dialog, title "Picture for {artist}". Ref `picture-initials`, `picture-artwork`.
- Left, 248 px: preview at 184 px, the name of the choice, then 56, 32 and 24 px, because the small sizes are where pictures fail.
- Right: Initials and Your own picture in one row, then Artwork (2 rows of 6, 52 px circles, gap 24 / 14), then Album covers.
- Selected = a 2 px ring in `text-primary`, 2 px away from the circle. It is one radio group: arrow keys move and select.
- Cancel and Save. Nothing changes in the app before Save. Esc = Cancel. Save closes the window and all copies of the picture update without a reload.

| State | Rule | Ref |
|---|---|---|
| Own picture chosen | the drop field becomes: picture, file name, Choose another, Remove. Remove goes back to Initials | `picture-own-file` |
| Dragging a file over the window | the field turns `surface-selected` with "Drop to use this picture" | `picture-drag` |
| File can't be read | red field: "XC-MP can't read this file. Use a JPG, PNG or WebP." The choice before stays | `picture-bad-file` |
| No covers | the Album covers part is left out. Artworks use the default colours in the SVG files | `picture-no-covers` |
| Many albums | one row that scrolls sideways, newest first, no second row. Loaded as it scrolls | `picture-own-file` |
| Dark | | `picture-dark` |

- **Everywhere the artist shows, the same picture shows**: artist page and its compact bar, pins, search, Browse, Favorites, Most played, Habits. Ref `artists-mixed`.
- The circle stays `aria-hidden`: the name is always next to it. The hover button's name is "Change picture for {artist}".
- Your music folders are never written to, and an own picture is copied, so moving the original later changes nothing.

**Done when**
| # | Check |
|---|---|
| 1 | Each of the four choices can be saved, survives a restart, and shows at every place listed above |
| 2 | Deleting the original file of an own picture changes nothing |
| 3 | A rescan, a retag of the artist's name and an export + restore keep the picture (N24) |
| 4 | An album cover that is replaced in the files updates in the circle too. If the album is removed, the artist goes back to initials |
| 5 | A 50 MB photo, a 1 × 2000 px strip and a renamed text file don't freeze or crash anything |
| 6 | Browse › Artists scrolls as smoothly as before with 200 pictures set |

## CR-56 · Play bar: longer seek bar
**Now:** output name and quality, a 120 px volume, a Queue word and two mode buttons take the room. Seek bar: 723 px at 1920.

The transport and the seek bar keep their order, size and place (CR-35 stays). Around them, from the start: art 52, title and artist, heart · transport · seek · **output · volume · queue · listening modes**.

- **Output** becomes one icon button. Name and quality move into the picker (CR-57). The tooltip still says "Audio output: {name}, {quality}".
- **Output lost:** the button shows the warning icon **and the words "No output"** in `status-warning`. This is the only time it has text.
- **Volume** slider 88 px, 72 below 1280, 56 below 1100.
- **Queue** becomes the icon and the count. No word at any width. Open = `surface-selected` background, accent icon. Nothing in the queue = no number.
- **Listening modes** is one button, icon `i-modes`. It opens the menu in CR-58. It replaces the two buttons from CR-36.

| Window | Seek bar in the drawing | Accept at least | 1.4.0 |
|---|---|---|---|
| 1920 | 993 | 900 | 700 |
| 1440 | 545 | 480 | 270 |
| 1280 | 437 | 380 | 200 |
| 1100 | 317 | 280 | 220 |
| 960 | 219 | 190 | 96 |

"Accept" is with the worst case: 5,037 in the queue, hour-long times, repeat one on, English and Arabic. If it doesn't fit, Now playing gives way first, then the volume. Update `--seek-min` in `shell.css` and drop `queueWord` from `breakpoints.ts` if nothing else uses it.

Ref: `bar-1920` (new above, today below), `bar-widths`, `bar-states`.

**Done when:** the table holds in both languages, nothing overlaps at any width from 960 to 1920, the play button doesn't move when shuffle, repeat or the output changes, and every button has a name and a tooltip with its shortcut.

## CR-57 · Output picker
Replaces the plain menu in `OutputMenu` (in `PlayBar.tsx`). 320 px wide, above the button, end-aligned, at most 5 devices high and then it scrolls.

- Head: "Play on", and at the other end "Playing {quality}".
- First row: **System default**, sub "Follows Windows". When it is the chosen one and the device is known: "Now: {device}".
- A line, then one 48 px row per device: icon 20, device name, sub line, check on the chosen one. Chosen = `surface-selected` background, accent icon.
- A line, then **Audio settings**, which opens Settings › Audio.

**Names.** Windows gives "Speakers (PRO X 2 LIGHTSPEED)". The part that tells devices apart must be the title:
| Type from Windows | Title | Sub line |
|---|---|---|
| Speakers, headphones, headset | the adapter: PRO X 2 LIGHTSPEED | the Windows name: Speakers |
| Anything else (HDMI, digital, line…) | the Windows name: G274F | the adapter: NVIDIA High Definition Audio |

No adapter name = one line only. Two rows that would read the same get the full Windows name. Never translate or shorten a name; cut it with an ellipsis and give the full text on hover.

**Icons** come from the type that Windows reports (N22): headphones and headset `i-headphones`, HDMI / DisplayPort `i-monitor`, S/PDIF `i-digital-out`, everything else `i-speaker`. System default is `i-follow-system`. Four new glyphs in `brand/device-icons/`, added to the sprite. **No guessing from the name.** On the images both headsets have a headphones icon; in the app each shows what Windows says, even if that is "speakers".

| State | Shows |
|---|---|
| Looking | "Looking for devices…" in place of the list |
| Chosen device unplugged | its row stays, first, warning icon, "Disconnected". Picking another or System default ends the state |
| No device at all | only System default, and "No output" in the head |

Ref: `output-picker`, `picker-states`.

**Done when:** choosing a device switches the sound and closes the picker with focus back on the button, arrows / Home / End / Esc work, plugging and unplugging updates the open list, and each of Tek's devices has the right title.

## CR-58 · Listening modes menu and Ambient
**The menu** (`Menu.tsx` already has sub lines and shortcuts). Heading "Listening modes", then:
| Item | Sub | Shortcut |
|---|---|---|
| Mini player | Artwork card, stays on top | Ctrl M |
| Full screen | Artwork, lyrics and signal path | F11 |
| Ambient | Large artwork and a clock | Shift F11 |
| ─ | | |
| ✓ Artwork opens the last mode used | | |

- The last line is the switch `lmArtLast`. It moves back here from Settings › Window and keeps its saved value. `lmLast` gets a third value, `"amb"`.
- With nothing playing the three modes are disabled. The switch isn't.
- **F11 reacts to Shift F11 today.** `modes.ts` must check Shift first.
- The tray menu and the mini player don't get Ambient.

Ref: `modes-menu`, `modes-menu-dark`, `modes-menu-arabic`.

**Ambient** is a full-screen picture for when you listen and don't touch the computer. Always dark, in both themes.
- Ground: the cover, scaled to cover the screen, blurred, under a dark layer, so its colours carry over. Text must pass 4.5:1 on any cover: darken more on light covers.
- Cover: 58 % of the screen height, square, at most 640 px. At 1440 × 900 that is 520.
- Right of it, one column: time 132 px, weight 300 (at 900 high; 14.7 % of the height), date 20 px, a line, title 32 semibold, "artist · album" 20, a 4 px progress bar that can't be clicked.
- Time and date use the app's language and the Windows 12 / 24 hour setting.
- No buttons. The pointer is hidden.
- New song: cover, ground and text cross-fade in 600 ms. Reduced motion: no fade.
- Paused: a pause icon before the title. End of the queue: it stays, paused.
- No cover: a note on `surface-panel` dark, neutral ground.
- Arabic: cover on the right, text column on its left.
- Every minute the whole block moves by up to 8 px, so nothing burns in on an OLED screen.

**Getting in:** the menu, Shift F11, a new clock button in the full-screen player's top bar before Mini player, or by itself: in full screen, after 3 minutes without mouse or keys, while music plays and no side panel is open.
**Getting out:** any key, click, wheel, or a mouse move of more than 8 px. It goes back to where it came from: the full-screen player, or the app window. That key does nothing else, except media keys, which still control the music and don't leave. Ignore the mouse for the first 500 ms.

**Settings › General:** a new group "Full screen" above Window, ref `settings-full-screen`:
- Start Ambient when nothing is touched: Off · 1 min · **3 min** · 10 min
- Keep the screen on in Ambient: **on** (N23)

Ref: `full-screen`, `ambient`, `ambient-warm`, `ambient-paused`, `ambient-no-cover`.

**Done when**
| # | Check |
|---|---|
| 1 | In and out by every path above, always back to the right place, with focus where it was |
| 2 | White text passes 4.5:1 on a white cover, a black cover and no cover |
| 3 | At 1280 × 720, 1920 × 1080 and 3440 × 1440 nothing overlaps, also with a very long title (two lines at most) |
| 4 | One hour in Ambient: no memory growth, and CPU no higher than the full-screen player |
| 5 | With "Keep the screen on", the screen stays on while music plays, and turns off as usual once it is paused or Ambient is closed |
| 6 | F11 and Ctrl M work as before |

## CR-59 · Pinned: the last tile shows what is hidden
**Now:** a grey tile with "+3" (`Sidebar.tsx`, `.pin-more`).
- The tile shows the next pins as small pictures in a 2 × 2 grid, and a chevron down in the last cell. 5 pins: two pictures. 6 or more: three. Artist pins stay round, and use the artist's own picture if there is one.
- Ground `surface-raised`, hover `surface-pressed`. Padding 6, gap 4, pictures radius `radius-sm`.
- Click or Enter shows all pins. A **Show less** button then sits under the grid. The ⋯ menu lines "Show all" and "Show two rows" stay and do the same.
- After Show less, focus returns to the tile. Name: "Show {n} more", as today.
- It is a button, not a pin: it can't be dragged, and nothing can be dropped on it. In the icon rail nothing changes.

Ref: `pins-peek`, `app-pins-open`.

**Done when:** it works with 4 (no tile), 5, 6 and 20 pins, with mouse and keys, and reordering pins still works.

## CR-60 · Playing marker on covers
**Now:** accent bars straight on the picture, or an accent badge on pins. Hard to see on busy covers.
- **Small covers in lists:** the whole cover gets a dark veil, `rgb(18 20 24 / .58)`, with white bars in the middle, 14 px high, 3 px each.
- **Cover tiles and pins:** a gradient from clear at 20 % to `rgb(18 20 24 / .9)` at the bottom, white bars at the bottom start corner, 9 px in, 16 px high. The round accent badge goes. Round artist pins: bars centred, whole veil.
- Paused: the same veil, the bars stand still.
- One component and one pair of theme-independent tokens (`art-veil`, `on-art`), the same in light and dark. Every place that shows bars on a picture uses it: TrackList, songs-columns, GroupsTab, AlbumTracklist, AlbumCard, AlbumList, AlbumSplit, FavoritesPage, HabitsTab, RightPanel, PinTile. Rows without a picture keep the accent bars.
- On hover, the play button of that row or tile replaces the bars, as today.

Ref: `playing-marker`, `modes-menu`.

**Done when:** the bars read at a glance on a white, a black and a busy cover at every size, and no place is left with the old marker.

## F-6 · Bug: "190 plays" breaks into two lines
Favorites › Top rated: the plays column is too narrow for three digits and the word (`playsWord`, `columns.tsx`). Size it for "99,999 plays" in both languages and never wrap. Check the same column wherever `playsWord` is used.
