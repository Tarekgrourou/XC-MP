# XC-MP 1.4 · Change requests (CR-33 to CR-49)

One per change Tek approved on 1 Jan 2027. **No.** is the number in the review prototype. Wording is in `STRINGS.md`, backend work in `FEATURES.md`.

| CR | No. | Change | Stage |
|---|---|---|---|
| CR-33 | 4 | Home shelves end in a cover, not a "+N more" tile | 1.4-P |
| CR-34 | 11 | Search sits at the start of the title bar | 1.4-P |
| CR-35 | 14 | Shuffle and repeat say their state | 1.4-P |
| CR-36 | 16 | One Queue button, plus mini player and full screen | 1.4-P |
| CR-37 | 17 | The queue in named parts | 1.4-Q |
| CR-38 | 18 | Repeat one is explained in the queue | 1.4-Q |
| CR-39 | 20 | Track info in five groups | 1.4-Q |
| CR-40 | 21 | Every lyrics state has its own screen | 1.4-Q |
| CR-41 | 23 | Real track numbers under an album heading | 1.4-L |
| CR-42 | 24 | No repeated album and format under a heading | 1.4-L |
| CR-43 | 31 | Resume and Play are separate on an album | 1.4-L |
| CR-44 | 34 | Genre and decade pages state their rule | 1.4-L |
| CR-45 | 36 | Most played is a tab in Favorites | 1.4-L |
| CR-46 | 39 | Made-by-hand and smart playlists are told apart | 1.4-L |
| CR-47 | 43 | Search results with genres, and every result goes where it says | 1.4-F |
| CR-48 | 44 | Recent searches | 1.4-F |
| CR-49 | 45 | The full-screen queue works | 1.4-Q |

---

# Shell and player bar

## CR-33 · Home shelves end in a cover
**Where:** Home › New in library and Rediscover (`HomePage.tsx:137`, `:168`). Ref `home-1920`.
- Remove the `more` tile from these two shelves only. The freed column shows one more album.
- New in library: the link reads "View all {n}", with the total. It opens Recently added, as now. With no total it stays "See all".
- Rediscover keeps "See all". It has no total that means anything.
- The shared Shelf keeps its "+N more" tile for Browse, Artist and Album.
- Home is being redesigned later (`PARKED.md`). Do this small change and nothing else on Home.

## CR-34 · Search sits at the start of the title bar
**Where:** `TitleBar.tsx:80`. Ref `home-1920`, `bug4-after-960`.
- Order from the start: Back, Forward, **Search**, free space, library status, Settings, window buttons. The free space stays a drag area.
- Width 320 px, shrinking to no less than the built width when the window is narrow. If 320 has no matching token, use the nearest and note it.
- Text "Search the whole library", with the `Ctrl K` key shown. The same text goes in the palette's field.
- No other change. It opens the same palette, and is disabled with no library, as now.
- In RTL it sits at the right, beside Back and Forward.

## CR-35 · Shuffle and repeat say their state
**Where:** `PlayBar.tsx:146`, `:159`. Ref `player-bar-modes-on`, `home-1440-repeat-one`.

| State | Looks like | Tooltip and accessible name |
|---|---|---|
| Shuffle off | Icon, muted | Shuffle off |
| Shuffle on | Filled pill, accent, icon + "On" | Shuffle on |
| Repeat off | Icon, muted | Repeat off |
| Repeat all | Filled pill, accent, icon + "All" | Repeat all |
| Repeat one | Filled pill, accent, icon with 1 + "One" | Repeat one |

- Pill 28 px high, fully round, fill `--surface-selected`, text and icon `--accent`.
- **Nothing in the transport moves when a state changes.** Keep room for the longest word in each language.
- **Below 1400 px window width the word is hidden** and the slot narrows to the icon size. The filled pill and the 1 remain.
- S and R work as now. Each press of R goes off → all → one. The old accent dot and the small corner 1 in the player bar go. Full screen keeps its own buttons as built.

## CR-36 · One Queue button, plus mini player and full screen
**Where:** `TitleBar.tsx:85`, `PlayBar.tsx:64`, `:207`, `:225`. Ref `home-1920`.
- **Remove** the queue button from the title bar and the Listening modes menu from the player bar.
- End of the player bar: output · volume · **Queue {n}** · mini player · full screen.
- Queue: icon, word, number of tracks still to come (added tracks plus the rest of the context). Pressed state while the panel is open **on the Queue tab**. Panel closed: it opens on Queue. Open on Info or Lyrics: it switches to Queue. Open on Queue: it closes. (Today the button only opens and closes the panel, on whatever tab was last used. With a name on it, it has to go to the queue.) Tooltip "Show the queue panel" / "Hide the queue panel".
- **Below 1600 px the word Queue is hidden**, icon and number stay. The accessible name always includes the number.
- Mini player (Ctrl M) and Full screen (F11) use their existing icons and strings. Both are disabled when nothing is loaded.
- "Clicking the artwork opens the last mode used" moves to **Settings › Window** as a switch, same pref (`lmArtLast`), same default.
- **The seek bar must not pay for this.** Measured on the target with these rules, and the least to accept:

| Window | Seek bar in 1.3.1 | Target | Accept |
|---|---|---|---|
| 960 | 99 px | 102 | 96 or more |
| 1100 | 239 | 242 | 220 |
| 1280 | 239 | 218 | 200 |
| 1440 | 399 | 290 | 270 |
| 1920 | 879 | 728 | 700 |

  If it comes out shorter, shorten the volume slider first (not under 64 px). Nothing in the bar may overlap at any width from 960 up.

---

# Right panel and full screen

## CR-37 · The queue in named parts
**Where:** Queue tab, `RightPanel.tsx:235`. Ref `queue-added-by-you`. Needs N14 for the discs.

| Part | Heading | Under the heading | Shown when |
|---|---|---|---|
| 1 | Now playing | The card as built | Something is loaded |
| 2 | **Added by you** · {n} · {length} · Clear | "Plays first, in this order" | You added tracks |
| 3 | **Up next** · {n} · {length} | The source line | The context has tracks left |
| 4 | History (folded) | As built | Always |

- Source line: "Rest of the album: {name}" when every track left is from one album, otherwise "From: {name}". With shuffle on, add " · shuffled".
- When the rest is one album with more than one disc, put a small "Disc {n}" heading before the first track of each disc. Not with shuffle on.
- {n} in part 3 counts everything left, also past the 100 rows that are loaded. Show its length only when all rows are loaded. Keep "and {n} more" at the end.
- Everything you can do today stays the same: reorder, remove and Clear in Added by you; pressing a row in Up next plays it. **No reorder or remove in Up next** (README, decision 3).
- The footer stays "{n} tracks · {m} min", except with Repeat one (CR-38). The empty queue stays as built.

## CR-38 · Repeat one is explained in the queue
**Where:** Queue tab, right under the Now playing card. Ref `home-1440-repeat-one`.
- With Repeat one on and a track loaded, show a notice: repeat-one icon, "Repeat one", "{title} will play again.", and a **Turn off** button that sets repeat to off.
- The tracks below stay listed and playable. The footer then reads "Waiting until Repeat one is off".
- The notice appears and goes without animation. Screen readers hear it once (`role="status"`). After Turn off, focus goes to the Now playing card.

## CR-39 · Track info in five groups
**Where:** Info tab, `RightPanel.tsx` (`FactGroup`). Ref `track-info`.
The built tab already has three foldable groups (Track, Source audio, Your library) and a copy button on the path. This splits them by what you are looking for:

| Group | Rows |
|---|---|
| Track | Title · Artist · Position · Duration · Genre |
| Album | Album · Album artist · Year · Contents |
| Audio | Format · Sample rate · Bit depth · Bitrate · Plays through |
| File | Name · Folder · Size, with Copy on Name and Folder, then Show in folder |
| Listening stats | Rating · Loved · Plays · Last played · Added |

- Position: "Disc 1, track 1" when the album has more than one disc, otherwise "Track 1". It replaces the separate Disc and Track rows.
- Contents: "4 tracks · 2 discs · 1 h 27 min". Leave out discs when there is one.
- **Loved replaces "Favorite"** here, to match the rest of the app.
- Values wrap, never cut. An empty value drops its row, an empty group drops its heading. Folding and its memory work as built.
- Everything shown today stays. If a built row is not in the table, put it in the closest group and say so in the plan.

## CR-40 · Every lyrics state has its own screen
**Where:** `LyricsTab.tsx`, in the panel and in full screen. Ref `lyrics-states`. Needs N15.

| State | Shows |
|---|---|
| Loading | Six grey lines and "Reading lyrics from the file". Only after 200 ms, so a fast read never flashes |
| Synced | "Synced with the song. Select a line to go there." The current line is marked as built |
| Plain | "Plain text, not synced" above the text |
| Instrumental | "Instrumental" · "The file is tagged as having no words." |
| None | As built: "No lyrics for this track" and how to add them |
| Error | "The lyrics could not be read" · "The file may be open in another program. Playback is not affected." · **Try again** |
| Nothing playing | As built |

- Synced lines are buttons: pressing one seeks there and starts following again. Lines stay reachable by keyboard without 80 tab stops: one tab stop, ↑ ↓ to move, Enter to go.
- Scrolling by hand (wheel, touch, keys) stops following and shows **Back to current line**, pinned at the bottom. Pressing it returns and follows again. So does a new track. The app's own scrolling must not count as scrolling by hand.
- Try again reads the file again and shows Loading.

## CR-49 · The full-screen queue works
**Where:** `FullScreenPlayer.tsx:31`. Ref `fullscreen-queue`.
- The same parts and order as the panel: the Repeat one notice, **Added by you**, **Up next**. No history, no disc headings, no reorder.
- Every row is a button. Pressing a row in Up next jumps to it. **Pressing a row in Added by you plays it now**, with the same function as the panel (`playUpNext`). In the reference build those rows do nothing; the app must play them.
- Hover and focus looks from the panel's queue rows. ↑ ↓ move between rows, Enter plays, Q and Esc work as now.
- When nothing follows: "Nothing after this track."

---

# Lists and pages

## CR-41 · Real track numbers under an album heading
**Where:** Browse › Songs, Grouped (`AllMusic.tsx`, through `numberOf` on `TrackList.tsx:94`). Ref `songs-grouped`. Needs N14.
- Grouped: # shows the track number from the tags. On an album with more than one disc it is "{disc}.{track}", like 2.1.
- A track with no number in its tags shows nothing in #, not a made-up number.
- Flat: the running count, as now. Other lists don't change.
- The playing row still shows its bars in this column. The screen reader row position stays the place in the list.

## CR-42 · No repeated album and format under a heading
**Where:** the same view (`songs-columns.tsx:73`). Ref `songs-grouped`.
- Grouped hides the Album column. The heading has the name. Switching to Flat brings it back: this must not change the saved columns.
- In the Columns menu, Album shows as off and unavailable while grouped, with "In the album heading".
- Format: a row shows its badge only when it differs from the heading's badge. The column stays, so rows line up.
- "Can't play" badges always show.

## CR-43 · Resume and Play are separate on an album
**Where:** `AlbumPage.tsx:163` and its compact bar at `:81`. Ref `album-in-player`, `album-resume-at-track`, `dark-album`. Needs N17.

| Situation | Main button | Second button |
|---|---|---|
| This album is in the player, paused | **Resume {song title}**, tooltip "From {time}" | Play from beginning |
| This album is playing | **Pause** | Play from beginning |
| Not in the player, left unfinished in the last 30 days | **Resume at track {n}**, tooltip the song title | Play from beginning |
| Anything else | **Play** | none |

- "Unfinished" is the same rule Home uses (N17), so Home and the album page never disagree.
- "In the player" means the loaded track belongs to this album **and** was started from it, so a song from the album playing inside a playlist does not turn the button into Resume. If the queue doesn't record that today, compare the context name and say so in the plan.
- Resume at track {n} plays the album in order from there. It does not turn shuffle off.
- Cut a long song title in the button at about 24 characters, with the full title in the tooltip.
- The compact bar follows the same rule for its one button.
- **The actions stay on one line.** When they don't fit, Add to queue goes into ⋯, then Play next, then Shuffle. Both are added to ⋯ only when they are folded.
- Tooltips: Play next "Plays right after the current track", Add to queue "Goes after everything you already added".

## CR-44 · Genre and decade pages state their rule
**Where:** `GroupPage.tsx:184`, through the `below` slot of `DetailHeader`. Ref `decade`, `genre`.
- One muted line under the facts, in the description style, at most 72ch. Texts in `STRINGS.md` for genre, decade, No genre tag and Unknown year.
- The decade text matches the scanner: the year comes from the date or year tag (`tags.rs:269`), never from an original-release tag. Don't change the scanner.

## CR-45 · Most played is a tab in Favorites
**Where:** `FavoritesPage.tsx:35`. Ref `favorites-most-played`.
- Tabs: Overview · Loved & rated · **Most played** · Habits. Icon `levels`. Ctrl 1 to 4 in that order, so **Habits moves from Ctrl 3 to Ctrl 4**.
- The tab shows the Most played page's content without its header: Tracks (top 100), Albums, Artists, with the Period menu on the first heading. One component for both places.
- One line on top: "Counted from plays, whether or not you loved or rated the track."
- No command bar controls on this tab, like Overview. Play favorites, Shuffle and From in the page header still mean favorites, so **hide all three on this tab**.
- Opened from Home it stays its own page, as now. Back and the saved tab work like the other tabs.

## CR-46 · Made-by-hand and smart playlists are told apart
**Where:** `PlaylistsPage.tsx:302`, `SmartPlaylistPage.tsx:184`. Ref `playlists`, `smart-playlist`, `ar-playlists`.
- Playlists page: tabs at the start of the command bar, **All {n} · Made by hand {n} · Smart {n}**. Filter and sort work inside the chosen tab. The chosen tab is kept for Back, not saved between runs. With none of a kind, the tab stays and its page offers New playlist or New smart playlist.
- Smart rows get a **Smart** label after the name: filter icon and word, 1 px border, muted text, no accent. It replaces the lone icon.
- Smart playlist page: one line under the facts, "Fills itself from the rules below. You can't add or reorder tracks by hand."
- Sidebar and Add to playlist menus don't change.

---

# Search

## CR-47 · Search results with genres, and every result goes where it says
**Where:** `SearchPalette.tsx`. Ref `search-results`, `ar-search`. Needs N16, N18.
- Order: Top result · Songs · Artists · Albums · Playlists · **Genres**. At most 5 each. Empty groups don't show.
- Under the field: "Searching the whole library", and at the end "To filter only the page you are on, press Ctrl F".
- The selected row (arrows or hover) shows **Play** and **Open**. They are mouse helpers, not tab stops. The keys do the same.

| Result | Enter or click | Ctrl Enter or Play |
|---|---|---|
| Song | Its album, scrolled to the song, with the row focused (N18). With no album: All Music filtered by title | Plays the song |
| Artist, album, playlist, smart playlist, genre | Its page | Plays it |
| View all {n} songs | All Music with the search as filter | nothing |
| View all matching artists | Browse › Artists, filtered | nothing |

- No "View all" for albums unless the Albums page can take the text as a filter. Check it in the plan. The reference build sends it to Songs, which is wrong.
- Footer: ↑ ↓ Move · Enter Open · Ctrl Enter Play.
- No results: the built title, "Nothing in the library matches “{q}”. Check the spelling, or try one word.", and **Clear search**.
- A **Clear** button appears in the field when it has text.

## CR-48 · Recent searches
**Where:** the palette with an empty field. Ref `search-recent`.
- The last 8 searches, newest first, one row each: clock icon, text, remove button. Heading "Recent searches", with **Clear all**.
- A search is saved only when a result is opened or played, not on every key. Saving one again moves it to the top. Compare without case or accents.
- Choosing one fills the field and runs it. ↑ ↓ and Enter work on these rows, **Delete removes the selected one**.
- With none saved: "Songs, artists, albums, playlists and genres".
- Stored in prefs on this computer (`recentSearches`). Not part of Export.
