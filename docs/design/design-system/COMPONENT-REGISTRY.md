# Component registry

XC-MP Design System 1.0.0-rc.1 · 2026-11-28

> Status: Release candidate · awaiting sign-off · not implemented in the application. Source pages: XC-MP Design System Studio.dc.html.

| Component ID | Name | Family | Variants | States | Dependencies | Usage | Approval status |
|---|---|---|---|---|---|---|---|
| XC-Button | Button | Primitives | hierarchy: primary (ink) · accent (Requires approval, INC-01) · secondary (outlined) · ghost · danger; size: sm 28 · md 32. Filled buttons hover with opacity-hover-hint .88; outlined and ghost hover with surface.hover; pressed adds surface.pressed + 0.5 px | default · hover · pressed · focus · disabled · loading | Icon | One primary per header or dialog | Consolidated |
| XC-IconButton | Icon button | Primitives | style: ghost · outlined · overlay (on artwork) · solid-round (transport, row play); size: xs 24 · sm 28 · md 32 · lg 40 | default · hover · pressed · toggled (aria-pressed) · focus · disabled | Icon, Tooltip | Toolbars, rows, artwork | Consolidated |
| XC-Toggle | Toggle | Primitives | — | off · on · focus · disabled | — | Settings rows | Refined |
| XC-Checkbox | Checkbox / radio | Primitives | checkbox · radio | off · on · mixed · focus · disabled | — | Dialogs, column chooser | Refined |
| XC-Field | Text field | Primitives | default · search (title bar) · filter (lists) · mono (patterns) | default · hover · focus · filled · mixed · error · disabled | Icon, IconButton | Text entry | Preserved |
| XC-Select | Dropdown button | Primitives | labelled ("Sort  Title ↑") · plain | default · hover · open · focus · disabled | XC-Menu | Toolbars | Consolidated |
| XC-Tabs | Tabs | Primitives | panel (segmented, equal width, h32) · underline (page level, h36) · compact segment (icon, h22) | default · hover · selected · focus | — | Panel = sidebar/right panel; underline = page; segment = view mode | Preserved |
| XC-Slider | Slider | Primitives | seek · volume | default · hover (thumb) · dragging · focus · disabled | — | Seek and volume | Extracted |
| XC-Badge | Badge | Primitives | neutral (raised) · outline · on-artwork (white) · status (warn) | — | — | Format, Queue N, V2 | Consolidated |
| XC-Tooltip | Tooltip | Primitives | — | shown after 500 ms | — | Name icon-only controls | Requires approval |
| XC-Menu | Menu | Primitives | context · dropdown · grouped (listening modes, profiles) | item: default · hover/active · disabled · checked · destructive | — | Context and overflow actions | Consolidated |
| XC-Divider | Divider | Primitives | row · section · vertical (toolbar, 20 high) | — | — | Separate rows and groups | Preserved |
| XC-Scrollbar | Scrollbar | Primitives | default · thin (shelves) | idle · hover | — | Scroll indicator | Preserved |
| XC-Progress | Progress & skeleton | Primitives | bar (scan, write tags) · continue-listening strip (on artwork) · skeleton | determinate · indeterminate (shimmer) · reduced motion (static) | — | Show progress and loading | Consolidated |
| XC-TrackRow | Track row | Music | context: library table · album tracklist · playlist (handle + position) · history (played at) · preview; density: compact 32 · balanced 36 · comfortable 40 | default · hover · pressed · focus · selected · multi-selected · playing · paused · favorited · queued · unavailable · drag source · drop target (all combinable) | XC-IconButton, XC-Badge, EQ indicator, XC-Favorite | All track lists | Refined |
| XC-TrackTable | Track table | Music | library (All Music, Favorites, Artist, Genre) · album tracklist · playlist · history · folder | loading (skeleton rows) · empty · filtered · no match | XC-TrackRow, XC-TableToolbar | Sortable, resizable list of tracks | Consolidated |
| XC-AlbumTracklist | Album tracklist | Music | single column · two columns (preview ≥ 760 wide, > 6 tracks) · multi-disc | as XC-TrackRow | XC-TrackRow | Album Detail, Expanded preview | Refined |
| XC-AlbumCard | Album card | Music | grid (fluid ≥ 152) · strip (128) · compact tile (52, two-line) | default · hover (play) · focus · expanded (preview open, 2 px accent ring) · favorited · offline · drag | XC-IconButton, XC-Badge | Browse albums | Consolidated |
| XC-AlbumHeader | Album header | Music | full (200 art, display title) · compact (112 art, title-2) for split detail and preview | favorited · pinned · playing (Play tooltip changes) · offline (actions disabled) | XC-ActionGroup, XC-MetaFacts | Identity and actions for one album | Refined |
| XC-AlbumPreview | Expanded album preview | Music | shelf · grid (one markup) | opening (pop) · playing track · reduced motion | XC-AlbumHeader compact, XC-AlbumTracklist | Explore an album in place | Refined |
| XC-ArtistCard | Artist card & header | Music | card · list row (32) · header (128) | hover · favorited · focus | XC-ActionGroup | Browse and identify artists | Consolidated |
| XC-QueueRow | Queue row | Music | up next · from context | hover · selected · multi · dragging · drop target · unavailable | XC-IconButton | Queue panel | Preserved |
| XC-NowPlaying | Now playing card | Music | queue panel · info panel | playing · paused · nothing playing | EQ indicator | Current track summary in the right panel | Preserved |
| XC-Favorite | Favorite control | Music | inline (rows, hidden until hover/focus when off) · button (headers, bar) · chip (artwork, read-only) | off · on · hover · focus · disabled (unavailable track) | XC-IconButton | Add / remove favorites | Consolidated |
| XC-QualityBadge | Audio quality indicator | Music | badge (known) · notice ("Audio format not in library metadata · playback simulated") | known · mixed (per row) · unknown | XC-Badge | Album header summary; per row only when formats differ | Requires approval |
| XC-MetaFacts | Technical metadata (label / value) | Music | facts line (inline, header) · table (Info panel, 104 label) · collapsible group | collapsed · expanded · copy confirmation | — | Metadata pairs | Consolidated |
| XC-PageHeader | Page header | Composite | object (album, artist, genre, playlist) · directory (title + meta + toolbar) | — | XC-ActionGroup | Title of a library page | Consolidated |
| XC-SectionHeader | Section header | Composite | — | — | XC-Button | Heading for a shelf or group | Preserved |
| XC-ActionGroup | Album / page action group | Composite | full (header) · compact (preview: Play + icons) | disabled when offline | XC-Button, XC-IconButton, XC-Favorite | Album, artist, playlist, genre headers | Refined |
| XC-TableToolbar | Table toolbar & selection bar | Composite | list · selection | filtered (count in accent) · selection active | XC-Field, XC-Tabs (segment), XC-Select | Filter, density, view, sort; multi-select actions | Consolidated |
| XC-Shelf | Discovery shelf | Composite | expanded cards · compact tiles; Continue listening adds progress strip; Heavy rotation uses the same shelf | empty (no history yet) | XC-Tabs, XC-AlbumCard, XC-AlbumPreview | Home: Recently added, Continue listening, Rediscover, Most played | Preserved |
| XC-Discography | Artist discography | Composite | by year · by release type (only when types are tagged) | — | XC-AlbumCard, XC-Tabs | Albums of an artist | Preserved |
| XC-RightPanel | Right panel (Queue · Info · Lyrics) | Composite | docked · drawer | empty queue · no lyrics · nothing playing | XC-Tabs, XC-NowPlaying, XC-QueueRow, XC-MetaFacts | Queue sections, track info, lyrics | Preserved |
| XC-Health | Library health popover | Composite | — | scanning · issues · clean | XC-Menu shell | Scan state and issues | Preserved |
| XC-SettingsGroup | Settings group & row | Composite | toggle · select · button · signal path block | modified · focus · disabled | XC-Toggle, XC-Select | Configure | Preserved |
| XC-SignalPath | Signal path | Composite | popover · settings | bit-perfect · modified · unverified · simulated (current library) | XC-MetaFacts | Source → device stages and verdict | Consolidated |
| XC-NavItem | Navigation item & group | Navigation | browse · pinned (type icon) · playlist (+ folder) | default · hover · selected · focus · drop target · drag | — | Sidebar destinations | Preserved |
| XC-TreeNode | Tree node | Navigation | artist · album child · folder | collapsed · expanded · selected · focus | — | Artist → album tree, source folders | Preserved |
| XC-AZRail | Alphabet rail | Navigation | letters · decades | available · unavailable · current | — | Jump to letter | Preserved |
| XC-TitleBar | Title bar, global search & panel controls | Navigation | — | history disabled · panel open (pressed) | XC-IconButton, XC-Field | History, search, status, panels, window | Preserved |
| XC-Breadcrumb | Breadcrumb | Navigation | — | — | — | — | Experimental |
| XC-Transport | Transport controls | Playback | bar · mini (32) · full screen (48) | playing · paused · disabled (nothing playing) · shuffle on (accent + dot) · repeat all / one | XC-IconButton | Play / pause, previous, next, shuffle, repeat | Refined |
| XC-PlayBar | Playback bar | Playback | center 400 / 480 | playing · paused · nothing playing · device lost | XC-Transport, XC-Slider, XC-Favorite, XC-Output | Global playback | Preserved |
| XC-Output | Audio output & volume | Playback | — | exclusive · shared · device lost · simulated | XC-Menu, XC-Slider, XC-SignalPath | Device, volume, quality summary | Preserved |
| XC-MiniPlayer | Mini player & full screen | Playback | mini card · full screen | pinned · playing · paused | XC-Transport, XC-Slider | Approved listening modes (integrated in v4.6) | Preserved |
| XC-Overlay | Dialog, toast, banner, empty state | Overlays & feedback | dialog sm / lg · toast message / warning · banner error / scanning · empty page / panel / filter | — | XC-Button | Interrupt, confirm or explain | Consolidated |
| XC-Album-B/C/D | Album Experience Lab directions B, C, D | Experimental | — | — | — | Editorial, Precision and Minimal album concepts | Experimental |
| XC-Legacy-InkPlay | Accent ≠ ink primary split; 22 px controls; unguarded badge | Deprecated | — | — | — | Patterns retired by this library | Deprecated |
| XC-LevelBars | Level bars (playing indicator) | Playback | animated (playing) · static at 50 % (paused) | playing · paused · reduced motion (static) | — | Track rows, queue now playing, shelf tiles | Preserved |
| XC-DirectoryRow | Directory row | Music | genre · folder · artist list | hover · focus · selected | — | Genres, Sources, Artists list | Preserved |
| XC-SearchPalette | Global search palette | Navigation | — | empty query · results · no results · keyboard selection | XC-Field | Search tracks, albums and artists from anywhere | Extracted |

## Specifications

### XC-Button · Button

Status: **Consolidated** · Family: Primitives

Text action

- **Anatomy:** container · optional leading icon · label
- **Variants:** hierarchy: primary (ink) · accent (Requires approval, INC-01) · secondary (outlined) · ghost · danger; size: sm 28 · md 32. Filled buttons hover with opacity-hover-hint .88; outlined and ghost hover with surface.hover; pressed adds surface.pressed + 0.5 px
- **States:** default · hover · pressed · focus · disabled · loading
- **Dimensions:** h 28/32 · pad-x 10/12 (icon side −2) · radius-md
- **Type:** label 12/16·500 (sm) · body-strong 13/18·600 (md primary)
- **Spacing:** icon gap 6
- **Tokens:** text.primary, surface.panel, accent, text.on-accent, border.default, surface.hover, surface.pressed, status.error, focus.ring, opacity-disabled
- **Icons:** icon-sm (sm) · icon-md (md), leading only
- **Interaction:** Loading keeps width; label swaps to spinner + same text
- **Keyboard:** Enter / Space
- **Accessibility:** Visible focus ring 2 px; ≥ 24 px target; disabled uses aria-disabled when focusable
- **Responsive:** Never wraps; label truncates only in menus
- **Use:** One primary per header or dialog
- **Don't:** Two primaries side by side; accent primary outside album surfaces until INC-01 is decided
- **Replaces:** BTN-01, BTN-02, BTN-03, BTN-07 (26 + 3 + 65 + 3 inline copies)
- **Depends on:** Icon
- **Implementation boundary:** <XcButton variant size icon loading>

### XC-IconButton · Icon button

Status: **Consolidated** · Family: Primitives

Icon-only action

- **Anatomy:** square or round container · icon · tooltip
- **Variants:** style: ghost · outlined · overlay (on artwork) · solid-round (transport, row play); size: xs 24 · sm 28 · md 32 · lg 40
- **States:** default · hover · pressed · toggled (aria-pressed) · focus · disabled
- **Dimensions:** 24/28/32/40 · radius-md (square) · full (round)
- **Tokens:** text.secondary → text.primary (hover), surface.hover, accent (toggled), elev-2 (overlay), text.on-overlay
- **Icons:** xs→12 · sm→14 · md→16 · lg→18
- **Interaction:** Tooltip after 500 ms with label + shortcut
- **Keyboard:** Enter / Space
- **Accessibility:** aria-label required; 22 px sizes removed
- **Use:** Toolbars, rows, artwork
- **Don't:** Outlined icon buttons next to ghost ones in one group
- **Replaces:** BTN-04, BTN-05, BTN-06 (5 square sizes, 3 overlay diameters)
- **Depends on:** Icon, Tooltip
- **Implementation boundary:** <XcIconButton icon label size look pressed>

### XC-Toggle · Toggle

Status: **Refined** · Family: Primitives

Boolean setting

- **Anatomy:** track · thumb
- **States:** off · on · focus · disabled
- **Dimensions:** 32 × 18 · thumb 14 · radius-full
- **Tokens:** accent (on), border.strong (off, was border.default 1.53:1), elev-1 thumb
- **Interaction:** Click track or label
- **Keyboard:** Space
- **Accessibility:** role=switch · aria-checked; off track now 3.28:1
- **Use:** Settings rows
- **Don't:** Use for actions
- **Replaces:** TOG-01
- **Implementation boundary:** <XcToggle checked>

### XC-Checkbox · Checkbox / radio

Status: **Refined** · Family: Primitives

Choose items

- **Anatomy:** box or circle · check · label
- **Variants:** checkbox · radio
- **States:** off · on · mixed · focus · disabled
- **Dimensions:** 14 × 14 · radius-sm 4 (checkbox) / radius-full (radio)
- **Type:** body
- **Spacing:** gap 8
- **Tokens:** border.strong (off), accent (on), text.on-accent
- **Icons:** check 10
- **Interaction:** Whole row clickable
- **Keyboard:** Space; arrows for radio groups
- **Accessibility:** 3:1 boundary
- **Use:** Dialogs, column chooser
- **Replaces:** CHK-01
- **Implementation boundary:** <XcCheck type>

### XC-Field · Text field

Status: **Preserved** · Family: Primitives

Text entry

- **Anatomy:** container · optional leading icon · input · trailing clear / hint
- **Variants:** default · search (title bar) · filter (lists) · mono (patterns)
- **States:** default · hover · focus · filled · mixed · error · disabled
- **Dimensions:** h 28 · radius-md · pad 8
- **Type:** body 13 (meta 12 in toolbars)
- **Spacing:** icon gap 6
- **Tokens:** surface.panel, border.default, focus.ring, text.muted (placeholder), status.error
- **Icons:** search, filter 14 · close 14
- **Interaction:** Esc clears filter; Ctrl F / Ctrl K focus
- **Keyboard:** Esc, Ctrl F, Ctrl K
- **Accessibility:** Label or aria-label; error text linked
- **Responsive:** flex 160–260 in toolbars
- **Don't:** Placeholder as label
- **Replaces:** INP-01, INP-02
- **Depends on:** Icon, IconButton
- **Implementation boundary:** <XcField kind>

### XC-Select · Dropdown button

Status: **Consolidated** · Family: Primitives

Pick one option (Sort, View, device)

- **Anatomy:** label · value · chevron · menu
- **Variants:** labelled ("Sort  Title ↑") · plain
- **States:** default · hover · open · focus · disabled
- **Dimensions:** h 28 · radius-md · pad 0 6 0 10
- **Type:** meta 12 (label t2, value 600)
- **Spacing:** gap 4
- **Tokens:** border.default, surface.hover
- **Icons:** down 14
- **Interaction:** Opens XC-Menu anchored below
- **Keyboard:** Enter / Space / ↓ opens
- **Accessibility:** aria-haspopup=menu
- **Use:** Toolbars
- **Replaces:** Sort, View, Profile and device buttons
- **Depends on:** XC-Menu
- **Implementation boundary:** <XcSelect label value>

### XC-Tabs · Tabs

Status: **Preserved** · Family: Primitives

Switch views

- **Anatomy:** tab list · tab (label, optional count, optional icon) · indicator
- **Variants:** panel (segmented, equal width, h32) · underline (page level, h36) · compact segment (icon, h22)
- **States:** default · hover · selected · focus
- **Dimensions:** see variants
- **Type:** label 12
- **Spacing:** gap 2
- **Tokens:** surface.raised, surface.panel, border.subtle, accent (underline 1.5)
- **Icons:** icon-sm
- **Interaction:** Arrow keys move selection
- **Keyboard:** ← → Home End
- **Accessibility:** role=tablist/tab, aria-selected
- **Responsive:** Underline tabs scroll horizontally
- **Use:** Panel = sidebar/right panel; underline = page; segment = view mode
- **Don't:** Mixing panel and underline at one level
- **Replaces:** SEG-01, SEG-02, TAB-01 (intentional variants kept)
- **Implementation boundary:** <XcTabs look>

### XC-Slider · Slider

Status: **Extracted** · Family: Primitives

Seek and volume

- **Anatomy:** track · fill · thumb (on hover/drag) · optional tooltip
- **Variants:** seek · volume
- **States:** default · hover (thumb) · dragging · focus · disabled
- **Dimensions:** track 4 · thumb 12 · hit area 24
- **Type:** tech 12 for times
- **Tokens:** border.subtle (track), text.primary (fill; accent when dragging), focus.ring
- **Interaction:** Click to jump, drag to scrub
- **Keyboard:** ← → 5 s / 5 %; Home End
- **Accessibility:** role=slider + aria-valuetext ("1:23 of 3:59")
- **Responsive:** Seek fills center column
- **Replaces:** Playback bar seek + volume
- **Implementation boundary:** <XcSlider>

### XC-Badge · Badge

Status: **Consolidated** · Family: Primitives

Short label

- **Anatomy:** container · text
- **Variants:** neutral (raised) · outline · on-artwork (white) · status (warn)
- **Dimensions:** h 16 · pad 0 5 · radius-sm
- **Type:** badge 11/16·600 +.02em
- **Tokens:** surface.raised, border.default, opacity-overlay, text.on-overlay, status.warning
- **Interaction:** Static
- **Accessibility:** Not the only carrier of meaning
- **Use:** Format, Queue N, V2
- **Don't:** Rendering with empty text (INC-03)
- **Replaces:** BDG-01, BDG-02
- **Implementation boundary:** <XcBadge look>

### XC-Tooltip · Tooltip

Status: **Requires approval** · Family: Primitives

Name icon-only controls

- **Anatomy:** ink bubble · label · optional shortcut
- **States:** shown after 500 ms
- **Dimensions:** pad 4 8 · radius-sm
- **Type:** meta 12 · shortcut at 60 %
- **Spacing:** gap 8
- **Tokens:** text.primary bg, surface.panel text
- **Interaction:** Hover / focus
- **Keyboard:** Esc hides
- **Accessibility:** Mirrors aria-label
- **Responsive:** Flips at edges
- **Replaces:** Native title attributes (current)
- **Implementation boundary:** <XcTooltip>

### XC-Menu · Menu

Status: **Consolidated** · Family: Primitives

Context and overflow actions

- **Anatomy:** overlay · items (icon, label, shortcut, check) · separators · submenu
- **Variants:** context · dropdown · grouped (listening modes, profiles)
- **States:** item: default · hover/active · disabled · checked · destructive
- **Dimensions:** radius-xl · pad 4 · item h 28 · min w 200
- **Type:** body 13; shortcut meta t3
- **Spacing:** item pad 0 10
- **Tokens:** surface.overlay, elev-3, surface.hover, status.error (destructive, new)
- **Icons:** icon-md 16
- **Interaction:** Opens at pointer or anchor; closes on choice / Esc / outside
- **Keyboard:** ↑ ↓ Enter Esc → ←
- **Accessibility:** role=menu/menuitem; focus returns to opener
- **Responsive:** Flips to stay on screen
- **Don't:** Separate styling per menu
- **Replaces:** MNU-01 (4 implementations)
- **Implementation boundary:** <XcMenu items>

### XC-Divider · Divider

Status: **Preserved** · Family: Primitives

Separate rows and groups

- **Anatomy:** hairline
- **Variants:** row · section · vertical (toolbar, 20 high)
- **Dimensions:** 1 px
- **Spacing:** toolbar 4 each side
- **Tokens:** divider, border.subtle
- **Accessibility:** role=separator where it groups
- **Replaces:** inline borders
- **Implementation boundary:** CSS only

### XC-Scrollbar · Scrollbar

Status: **Preserved** · Family: Primitives

Scroll indicator

- **Anatomy:** thumb
- **Variants:** default · thin (shelves)
- **States:** idle · hover
- **Dimensions:** 12 wide · thumb inset 3 · radius-md · min 32
- **Tokens:** border.default
- **Replaces:** global ::-webkit-scrollbar
- **Implementation boundary:** CSS only

### XC-Progress · Progress & skeleton

Status: **Consolidated** · Family: Primitives

Show progress and loading

- **Anatomy:** bar track · fill / skeleton block
- **Variants:** bar (scan, write tags) · continue-listening strip (on artwork) · skeleton
- **States:** determinate · indeterminate (shimmer) · reduced motion (static)
- **Dimensions:** bar 4 · strip 3
- **Tokens:** border.subtle, accent, surface.skeleton, loop-shimmer 1.4 s
- **Accessibility:** role=progressbar + value; status text nearby
- **Don't:** Two shimmer speeds
- **Replaces:** SKL-01 + inline bars
- **Implementation boundary:** <XcProgress> <XcSkeleton>

### XC-TrackRow · Track row

Status: **Refined** · Family: Music

One track in any list

- **Anatomy:** lead cell (number / play / bars / check) · title (+ queue badge, warn + fix) · optional columns · favorite · duration · more
- **Variants:** context: library table · album tracklist · playlist (handle + position) · history (played at) · preview; density: compact 32 · balanced 36 · comfortable 40
- **States:** default · hover · pressed · focus · selected · multi-selected · playing · paused · favorited · queued · unavailable · drag source · drop target (all combinable)
- **Dimensions:** h by density · pad 0 4 0 10 · gap 12
- **Type:** body 13 title (600 when current) · tech 12 numbers
- **Spacing:** more column 32
- **Tokens:** surface.hover, surface.selected, surface.selected-playing, focus.ring, divider, state.playing, state.favorite, text.muted, status.warning, opacity-inactive
- **Icons:** play/pause 12 in 24 round · heart 14 · more 14 · warn 14
- **Interaction:** Click selects; Ctrl/⌘ toggles; Shift extends; double-click / Enter plays; hover swaps number for play; ⋯ opens the same menu as right-click
- **Keyboard:** ↑ ↓ Space Enter F (favorite) Shift+F10
- **Accessibility:** role=row · aria-selected · aria-label includes playing / paused / missing; actions visible on focus
- **Responsive:** Optional columns drop by priority (COLS.p)
- **Use:** All track lists
- **Don't:** Communicating all states with one blue fill
- **Replaces:** TRK-01 (6 markup copies)
- **Depends on:** XC-IconButton, XC-Badge, EQ indicator, XC-Favorite
- **Implementation boundary:** One <XcTrackRow cols ctx> rendered by XcTrackTable

### XC-TrackTable · Track table

Status: **Consolidated** · Family: Music

Sortable, resizable list of tracks

- **Anatomy:** toolbar (optional) · sticky header · rows · group headings · footer
- **Variants:** library (All Music, Favorites, Artist, Genre) · album tracklist · playlist · history · folder
- **States:** loading (skeleton rows) · empty · filtered · no match
- **Dimensions:** header h 28 · caption caps
- **Type:** caption 11 caps
- **Tokens:** as XC-TrackRow + surface.panel sticky
- **Icons:** sort chevron 12
- **Interaction:** Column sort, resize, reorder, fit (double-click edge)
- **Keyboard:** Shift+← → resize, Ctrl+Shift+← → move
- **Accessibility:** role=grid · aria-rowcount
- **Responsive:** Virtualizes above 80 rows
- **Don't:** Showing columns with no data anywhere (Format today)
- **Replaces:** TBL-01 copies
- **Depends on:** XC-TrackRow, XC-TableToolbar
- **Implementation boundary:** <XcTrackTable view>

### XC-AlbumTracklist · Album tracklist

Status: **Refined** · Family: Music

Album listening, not a database view

- **Anatomy:** optional disc heading (disc icon · Disc N · count · subtotal) · track rows (#, title, time) · footer (n tracks · total)
- **Variants:** single column · two columns (preview ≥ 760 wide, > 6 tracks) · multi-disc
- **States:** as XC-TrackRow
- **Dimensions:** disc heading h 34
- **Type:** heading 13·600 for disc
- **Tokens:** as XC-TrackRow
- **Icons:** disc 14
- **Interaction:** Collapsible after 12 rows in previews (Requires approval)
- **Accessibility:** Disc headings are role=rowheader
- **Use:** Album Detail, Expanded preview
- **Don't:** Library columns (artist, album, year) on an album
- **Replaces:** Album and preview tables
- **Depends on:** XC-TrackRow
- **Implementation boundary:** XcTrackTable view="album"

### XC-AlbumCard · Album card

Status: **Consolidated** · Family: Music

Browse albums

- **Anatomy:** artwork (overlay play, favorite chip, optional badge) · title · meta
- **Variants:** grid (fluid ≥ 152) · strip (128) · compact tile (52, two-line)
- **States:** default · hover (play) · focus · expanded (preview open, 2 px accent ring) · favorited · offline · drag
- **Dimensions:** art radius-md (tile radius-sm)
- **Type:** label 12·600 title · meta 12 t2
- **Spacing:** art → text 6 · gap 2
- **Tokens:** art.radius, elev-art, elev-2, opacity-overlay, opacity-inactive, focus.ring
- **Icons:** play 16 in 32 overlay · heartf 12 chip
- **Interaction:** Click previews; double-click / Ctrl Enter opens
- **Keyboard:** Enter, Ctrl Enter, Esc closes preview
- **Accessibility:** aria-expanded mirrors preview
- **Responsive:** Column min 152
- **Don't:** Badge without text
- **Replaces:** ALB-01, ALB-02, ALB-03 (5 copies)
- **Depends on:** XC-IconButton, XC-Badge
- **Implementation boundary:** <XcAlbumCard look>

### XC-AlbumHeader · Album header

Status: **Refined** · Family: Music

Identity and actions for one album

- **Anatomy:** artwork · genre eyebrow · title · artist link · facts (released, label, tracks · length) · audio notice · action group
- **Variants:** full (200 art, display title) · compact (112 art, title-2) for split detail and preview
- **States:** favorited · pinned · playing (Play tooltip changes) · offline (actions disabled)
- **Dimensions:** gap 24 · top-aligned
- **Type:** display 28 / title-2 20 · heading 15 artist · meta 12 facts
- **Spacing:** title → artist 4 · → facts 12 · → actions auto
- **Tokens:** accent (artist link), elev-art-lg, text.muted (notice)
- **Icons:** info 13 notice
- **Accessibility:** h1 title
- **Responsive:** Facts wrap; title clamps to 2 lines
- **Don't:** Inventing descriptions to fill space
- **Replaces:** HDR-01, HDR-02
- **Depends on:** XC-ActionGroup, XC-MetaFacts
- **Implementation boundary:** <XcAlbumHeader size>

### XC-AlbumPreview · Expanded album preview

Status: **Refined** · Family: Music

Explore an album in place

- **Anatomy:** compact album header · Open album · Collapse · tracklist
- **Variants:** shelf · grid (one markup)
- **States:** opening (pop) · playing track · reduced motion
- **Dimensions:** surface.raised · radius-lg · pad 18 20 12
- **Type:** as compact header
- **Spacing:** header → list 14
- **Tokens:** surface.raised, border.subtle
- **Icons:** close 16 · chev 14
- **Interaction:** Esc collapses; focus moves to first row
- **Keyboard:** Esc, Ctrl Enter
- **Accessibility:** role=region named after the album
- **Responsive:** Two-column tracklist ≥ 760
- **Don't:** Nested cards / double borders
- **Replaces:** PRV-01 (2 copies)
- **Depends on:** XC-AlbumHeader compact, XC-AlbumTracklist
- **Implementation boundary:** <XcAlbumPreview>

### XC-ArtistCard · Artist card & header

Status: **Consolidated** · Family: Music

Browse and identify artists

- **Anatomy:** circle image or monogram · name · meta · (header) eyebrow, actions
- **Variants:** card · list row (32) · header (128)
- **States:** hover · favorited · focus
- **Dimensions:** 128 / 96 / 32 circles
- **Type:** monogram 36 / 28 / 11 → title-1 / heading / caption
- **Tokens:** surface.raised, border.subtle, text.muted
- **Accessibility:** Monogram is aria-hidden
- **Don't:** Inventing artist photos
- **Replaces:** ART-01, HDR-03 (artist)
- **Depends on:** XC-ActionGroup
- **Implementation boundary:** <XcArtistCard size>

### XC-QueueRow · Queue row

Status: **Preserved** · Family: Music

Upcoming track in the queue

- **Anatomy:** grip · art 32 · title / artist · duration · remove
- **Variants:** up next · from context
- **States:** hover · selected · multi · dragging · drop target · unavailable
- **Dimensions:** h 44 balanced · art-xs
- **Type:** body 13 / meta 12
- **Spacing:** gap 10
- **Tokens:** as XC-TrackRow
- **Icons:** grip 16 · close 14
- **Interaction:** Drag to reorder; Delete removes
- **Keyboard:** ↑ ↓ Delete Alt+↑↓
- **Accessibility:** aria-grabbed during drag
- **Use:** Queue panel
- **Replaces:** QUE-01 rows
- **Depends on:** XC-IconButton
- **Implementation boundary:** <XcQueueRow>

### XC-NowPlaying · Now playing card

Status: **Preserved** · Family: Music

Current track summary in the right panel

- **Anatomy:** art 52 · title · artist · album · state (bars / paused)
- **Variants:** queue panel · info panel
- **States:** playing · paused · nothing playing
- **Dimensions:** art-sm
- **Type:** heading 15 / meta 12
- **Tokens:** state.playing, state.paused
- **Icons:** EQ indicator
- **Interaction:** Click opens album
- **Accessibility:** Live region for track change
- **Replaces:** Queue "now" row
- **Depends on:** EQ indicator
- **Implementation boundary:** <XcNowPlaying>

### XC-Favorite · Favorite control

Status: **Consolidated** · Family: Music

Add / remove favorites

- **Anatomy:** heart outline / heartf filled
- **Variants:** inline (rows, hidden until hover/focus when off) · button (headers, bar) · chip (artwork, read-only)
- **States:** off · on · hover · focus · disabled (unavailable track)
- **Dimensions:** icon 14 in 24/28 · 16 in 32
- **Tokens:** state.favorite (all surfaces), text.muted (off)
- **Icons:** heart / heartf
- **Interaction:** Toggle; announces "added / removed"
- **Keyboard:** F on focused row
- **Accessibility:** aria-pressed; state = fill, not color
- **Don't:** Accent or ink as "on" color (INC-02)
- **Replaces:** FAV-01 (3 on-colors)
- **Depends on:** XC-IconButton
- **Implementation boundary:** <XcFavorite on>

### XC-QualityBadge · Audio quality indicator

Status: **Requires approval** · Family: Music

Show format only when known

- **Anatomy:** badge text (FLAC 24/96 · MP3 320) or one-line notice
- **Variants:** badge (known) · notice ("Audio format not in library metadata · playback simulated")
- **States:** known · mixed (per row) · unknown
- **Dimensions:** badge h 16
- **Type:** badge / meta
- **Tokens:** XC-Badge, text.muted
- **Icons:** info 13 for notice
- **Use:** Album header summary; per row only when formats differ
- **Don't:** Repeating one identical format on every row; presenting simulated values as verified
- **Replaces:** BDG-01 format badge
- **Depends on:** XC-Badge
- **Implementation boundary:** <XcQuality album>

### XC-MetaFacts · Technical metadata (label / value)

Status: **Consolidated** · Family: Music

Metadata pairs

- **Anatomy:** label · value · optional copy button
- **Variants:** facts line (inline, header) · table (Info panel, 104 label) · collapsible group
- **States:** collapsed · expanded · copy confirmation
- **Dimensions:** row h 24 · label col 104
- **Type:** meta 12
- **Spacing:** gap 12
- **Tokens:** text.secondary label, text.primary value
- **Icons:** chev 12 for groups
- **Interaction:** Hover shows explanation tooltip
- **Accessibility:** <dl> semantics
- **Responsive:** Value wraps
- **Don't:** Label widths 88 / 112
- **Replaces:** KV-01 (≥ 5 copies), INF-01 rows
- **Implementation boundary:** <XcMeta rows>

### XC-PageHeader · Page header

Status: **Consolidated** · Family: Composite

Title of a library page

- **Anatomy:** optional art / mosaic / avatar · eyebrow · title · meta · actions
- **Variants:** object (album, artist, genre, playlist) · directory (title + meta + toolbar)
- **Dimensions:** object art 160–200 · directory h 44
- **Type:** title-1 22 (display 28 only for albums)
- **Spacing:** pad 16
- **Accessibility:** One h1
- **Responsive:** Actions wrap under meta
- **Don't:** Bottom-aligned for one type, top-aligned for another without a reason (INC-05, Requires approval)
- **Replaces:** HDR-03 copies
- **Depends on:** XC-ActionGroup
- **Implementation boundary:** <XcPageHeader kind>

### XC-SectionHeader · Section header

Status: **Preserved** · Family: Composite

Heading for a shelf or group

- **Anatomy:** title · optional note · optional action (See all)
- **Dimensions:** h 32
- **Type:** heading 15
- **Spacing:** gap 8
- **Tokens:** text.muted note
- **Accessibility:** h2
- **Replaces:** inline h2s
- **Depends on:** XC-Button
- **Implementation boundary:** <XcSection>

### XC-ActionGroup · Album / page action group

Status: **Refined** · Family: Composite

Playback then library actions

- **Anatomy:** Play (primary) · Shuffle (secondary) · divider · Play next · Add to queue · divider · Favorite · Pin · More
- **Variants:** full (header) · compact (preview: Play + icons)
- **States:** disabled when offline
- **Dimensions:** md 32 (full) · sm 28 (compact)
- **Type:** as XC-Button
- **Spacing:** gap 8 · divider margin 4
- **Accessibility:** role=toolbar
- **Responsive:** Wraps as a group
- **Use:** Album, artist, playlist, genre headers
- **Don't:** Every action as a labelled outlined button
- **Replaces:** Header button rows
- **Depends on:** XC-Button, XC-IconButton, XC-Favorite
- **Implementation boundary:** <XcActions>

### XC-TableToolbar · Table toolbar & selection bar

Status: **Consolidated** · Family: Composite

Filter, density, view, sort; multi-select actions

- **Anatomy:** filter field · count · spacer · density segment · View · Sort | selection: "N selected" · actions · clear
- **Variants:** list · selection
- **States:** filtered (count in accent) · selection active
- **Dimensions:** h 40
- **Type:** meta 12
- **Spacing:** gap 8
- **Interaction:** Selection bar replaces toolbar while > 1 selected
- **Keyboard:** Esc clears selection
- **Accessibility:** role=toolbar; count is a live region
- **Responsive:** Count truncates first
- **Replaces:** tblBar + selection toolbar
- **Depends on:** XC-Field, XC-Tabs (segment), XC-Select
- **Implementation boundary:** <XcTableToolbar>

### XC-Shelf · Discovery shelf

Status: **Preserved** · Family: Composite

Home: Recently added, Continue listening, Rediscover, Most played

- **Anatomy:** underline tabs · horizontal card grid (expanded or compact) · scroll edges
- **Variants:** expanded cards · compact tiles; Continue listening adds progress strip; Heavy rotation uses the same shelf
- **States:** empty (no history yet)
- **Dimensions:** tile 232 × 52
- **Spacing:** gap 8 16
- **Interaction:** Collapse shelf; preview opens below
- **Keyboard:** arrows within shelf
- **Responsive:** Scrolls horizontally
- **Replaces:** Home shelf markup
- **Depends on:** XC-Tabs, XC-AlbumCard, XC-AlbumPreview
- **Implementation boundary:** <XcShelf>

### XC-Discography · Artist discography

Status: **Preserved** · Family: Composite

Albums of an artist

- **Anatomy:** grouping segment (type / year) · sections · album cards
- **Variants:** by year · by release type (only when types are tagged)
- **Don't:** Inventing release types (library has none)
- **Replaces:** Artist detail sections
- **Depends on:** XC-AlbumCard, XC-Tabs

### XC-RightPanel · Right panel (Queue · Info · Lyrics)

Status: **Preserved** · Family: Composite

Queue sections, track info, lyrics

- **Anatomy:** panel tabs · now playing · sections (Up next, From context) · info groups · lyrics lines / empty state
- **Variants:** docked · drawer
- **States:** empty queue · no lyrics · nothing playing
- **Dimensions:** w 320 (280–440)
- **Spacing:** pad 12
- **Keyboard:** Queue toggle in the title bar (shortcut to be verified)
- **Responsive:** Drawer below 1440
- **Replaces:** QUE-01, INF-01, LYR-01
- **Depends on:** XC-Tabs, XC-NowPlaying, XC-QueueRow, XC-MetaFacts
- **Implementation boundary:** <XcRightPanel>

### XC-Health · Library health popover

Status: **Preserved** · Family: Composite

Scan state and issues

- **Anatomy:** status · issues list with actions
- **States:** scanning · issues · clean
- **Dimensions:** overlay w 320
- **Tokens:** surface.overlay, elev-3
- **Icons:** warn
- **Keyboard:** Esc
- **Accessibility:** role=dialog
- **Don't:** Hard-coded counts
- **Replaces:** HLT-01
- **Depends on:** XC-Menu shell

### XC-SettingsGroup · Settings group & row

Status: **Preserved** · Family: Composite

Configure

- **Anatomy:** group title · rows (label, help, control, modified dot)
- **Variants:** toggle · select · button · signal path block
- **States:** modified · focus · disabled
- **Dimensions:** row min-h 48 balanced
- **Type:** body / meta help
- **Spacing:** pad 8 12 8 20
- **Tokens:** accent dot
- **Accessibility:** Label ↔ control association
- **Replaces:** SET-02
- **Depends on:** XC-Toggle, XC-Select
- **Implementation boundary:** <XcSettingRow>

### XC-SignalPath · Signal path

Status: **Consolidated** · Family: Composite

Source → device stages and verdict

- **Anatomy:** stages (label · value) · processing list · verdict
- **Variants:** popover · settings
- **States:** bit-perfect · modified · unverified · simulated (current library)
- **Dimensions:** label col 112 → 104
- **Type:** meta 12
- **Tokens:** status.success / warning, text.muted
- **Accessibility:** Verdict in text, not color
- **Don't:** Claiming bit-perfect without audio files
- **Replaces:** PB-03 (2 copies)
- **Depends on:** XC-MetaFacts
- **Implementation boundary:** <XcSignalPath>

### XC-NavItem · Navigation item & group

Status: **Preserved** · Family: Navigation

Sidebar destinations

- **Anatomy:** icon · label · count · (group) caption heading · separator
- **Variants:** browse · pinned (type icon) · playlist (+ folder)
- **States:** default · hover · selected · focus · drop target · drag
- **Dimensions:** h 28 balanced · radius-md · icon 16
- **Type:** body 13 · caption headings
- **Spacing:** pad 0 8 · gap 8
- **Tokens:** surface.selected, surface.hover
- **Icons:** icon-md
- **Interaction:** Drag to pin / reorder
- **Keyboard:** ↑ ↓ Enter
- **Accessibility:** aria-current=page
- **Responsive:** Rail (56) shows icons only
- **Replaces:** NAV-01, NAV-03
- **Implementation boundary:** <XcNavItem>

### XC-TreeNode · Tree node

Status: **Preserved** · Family: Navigation

Artist → album tree, source folders

- **Anatomy:** disclosure · label · count / year
- **Variants:** artist · album child · folder
- **States:** collapsed · expanded · selected · focus
- **Dimensions:** h 28 · indent 16
- **Type:** body 13 / meta 12
- **Icons:** chev 12
- **Keyboard:** ← → collapse/expand, ↑ ↓
- **Accessibility:** role=tree/treeitem aria-expanded
- **Replaces:** NAV-02
- **Implementation boundary:** <XcTree>

### XC-AZRail · Alphabet rail

Status: **Preserved** · Family: Navigation

Jump to letter

- **Anatomy:** # A–Z …
- **Variants:** letters · decades
- **States:** available · unavailable · current
- **Dimensions:** w 20 · caption 11
- **Type:** caption
- **Tokens:** text.secondary / text.disabled
- **Interaction:** Click / drag
- **Keyboard:** Type a letter in the list
- **Accessibility:** aria-label per letter
- **Responsive:** Hidden below 1100
- **Replaces:** NAV-04
- **Implementation boundary:** <XcAZ>

### XC-TitleBar · Title bar, global search & panel controls

Status: **Preserved** · Family: Navigation

History, search, status, panels, window

- **Anatomy:** back · forward · search field (Ctrl K) · health status · queue toggle · window controls
- **States:** history disabled · panel open (pressed)
- **Dimensions:** h 44
- **Icons:** back, fwd, search, queue, min, max, close
- **Interaction:** Search opens the command palette
- **Keyboard:** Alt ← →, Ctrl K
- **Replaces:** NAV-05, PAL-01 entry
- **Depends on:** XC-IconButton, XC-Field
- **Implementation boundary:** <XcTitleBar>

### XC-Breadcrumb · Breadcrumb

Status: **Experimental** · Family: Navigation

—

- **Replaces:** Not present in v4.6. Back/forward and page eyebrows cover this today.

### XC-Transport · Transport controls

Status: **Refined** · Family: Playback

Play / pause, previous, next, shuffle, repeat

- **Anatomy:** shuffle · prev · play/pause (solid round 40) · next · repeat (one / all)
- **Variants:** bar · mini (32) · full screen (48)
- **States:** playing · paused · disabled (nothing playing) · shuffle on (accent + dot) · repeat all / one
- **Dimensions:** 40 round center, 32 others
- **Spacing:** gap 8
- **Tokens:** text.primary (solid), accent (toggled), opacity-disabled
- **Icons:** icon-lg 18 center · icon-md 16
- **Interaction:** Space toggles play
- **Keyboard:** Space, Ctrl ← →, S, R
- **Accessibility:** Toggled state uses dot + aria-pressed, not color alone
- **Replaces:** Bar, mini and full-screen buttons
- **Depends on:** XC-IconButton
- **Implementation boundary:** <XcTransport size>

### XC-PlayBar · Playback bar

Status: **Preserved** · Family: Playback

Global playback

- **Anatomy:** now-playing (art 52, title, artist, favorite) · transport + seek (400/480) · quality / output · volume · modes
- **Variants:** center 400 / 480
- **States:** playing · paused · nothing playing · device lost
- **Dimensions:** h 76
- **Type:** body-strong title · meta artist · tech times
- **Tokens:** surface.panel, border.subtle
- **Keyboard:** global shortcuts
- **Accessibility:** Live region for track change
- **Responsive:** Center 400 below 1280
- **Don't:** Favorite in accent (INC-02)
- **Replaces:** PB-01
- **Depends on:** XC-Transport, XC-Slider, XC-Favorite, XC-Output
- **Implementation boundary:** <XcPlayBar>

### XC-Output · Audio output & volume

Status: **Preserved** · Family: Playback

Device, volume, quality summary

- **Anatomy:** speaker button · device menu · volume slider · quality popover
- **States:** exclusive · shared · device lost · simulated
- **Icons:** speaker, vol, mute
- **Keyboard:** M mutes
- **Replaces:** PB-02
- **Depends on:** XC-Menu, XC-Slider, XC-SignalPath

### XC-MiniPlayer · Mini player & full screen

Status: **Preserved** · Family: Playback

Approved listening modes (integrated in v4.6)

- **Anatomy:** art · title · artist · transport · seek · pin / restore / close; full screen adds lyrics / queue side
- **Variants:** mini card · full screen
- **States:** pinned · playing · paused
- **Dimensions:** mini 420 wide
- **Tokens:** Should use DARK semantic tokens (today literals, INC-10)
- **Keyboard:** Esc exits full screen
- **Don't:** Literal colors
- **Replaces:** PB-04, PB-05
- **Depends on:** XC-Transport, XC-Slider
- **Implementation boundary:** dmp46-modes.js

### XC-Overlay · Dialog, toast, banner, empty state

Status: **Consolidated** · Family: Overlays & feedback

Interrupt, confirm or explain

- **Anatomy:** dialog: title · body · actions right · toast: message · Undo · banner: icon · text · action · empty: title · sub · action
- **Variants:** dialog sm / lg · toast message / warning · banner error / scanning · empty page / panel / filter
- **Dimensions:** dialog radius-xl elev-4 · toast h 40
- **Type:** title-2 dialog title
- **Spacing:** pad 16 / 20
- **Tokens:** surface.overlay, scrim, elev-3 / elev-4, status.*
- **Icons:** warn 16
- **Interaction:** Focus trap in dialogs; toast 5 s
- **Keyboard:** Esc, Enter
- **Accessibility:** role=dialog aria-modal; toast role=status
- **Don't:** Different empty-state layouts per page (EMP-01)
- **Replaces:** DLG-01, TST-01, BAN-01, EMP-01
- **Depends on:** XC-Button
- **Implementation boundary:** <XcDialog> <XcToast> <XcEmpty>

### XC-Album-B/C/D · Album Experience Lab directions B, C, D

Status: **Experimental** · Family: Experimental

Editorial, Precision and Minimal album concepts

- **Replaces:** Not adopted. Only A (Refined Classic) is integrated.
- **Implementation boundary:** archive/pages

### XC-Legacy-InkPlay · Accent ≠ ink primary split; 22 px controls; unguarded badge

Status: **Deprecated** · Family: Deprecated

Patterns retired by this library

- **Replaces:** 22 px icon buttons → 24; empty badge pill; #17171A ink; label/value 88 & 112

### XC-LevelBars · Level bars (playing indicator)

Status: **Preserved** · Family: Playback

Mark the current track

- **Anatomy:** 3 bars, 2.5 wide, gap 2, 12 high
- **Variants:** animated (playing) · static at 50 % (paused)
- **States:** playing · paused · reduced motion (static)
- **Dimensions:** 12 × 12
- **Tokens:** state.playing, state.paused, loop-eq
- **Accessibility:** aria-label Playing / Paused; never the only cue (title weight + colour too)
- **Use:** Track rows, queue now playing, shelf tiles
- **Don't:** More than one animated instance per list
- **Replaces:** EQ-01
- **Implementation boundary:** workspace.eqEl() → <XcLevelBars playing>

### XC-DirectoryRow · Directory row

Status: **Preserved** · Family: Music

Genre, folder and artist list rows

- **Anatomy:** mosaic / icon / avatar · name · numeric columns
- **Variants:** genre · folder · artist list
- **States:** hover · focus · selected
- **Dimensions:** h 44 balanced
- **Type:** body-strong name · tech numbers
- **Spacing:** pad 0 8 0 10 · gap 12
- **Tokens:** surface.hover, text.secondary
- **Icons:** folder 16
- **Interaction:** Click opens
- **Keyboard:** Enter
- **Accessibility:** role=button or link
- **Responsive:** Numeric columns drop first
- **Use:** Genres, Sources, Artists list
- **Don't:** Using the track row for collections
- **Replaces:** GEN-01, folder rows, artist list rows
- **Implementation boundary:** <XcDirectoryRow>

### XC-SearchPalette · Global search palette

Status: **Extracted** · Family: Navigation

Search tracks, albums and artists from anywhere

- **Anatomy:** overlay · query field · grouped results (Tracks, Albums, Artists) · keyboard hints
- **States:** empty query · results · no results · keyboard selection
- **Dimensions:** overlay radius-xl elev-3
- **Type:** body / meta
- **Tokens:** surface.overlay, surface.selected
- **Icons:** search 16
- **Interaction:** Enter opens, Ctrl Enter plays (proposed)
- **Keyboard:** Ctrl K, ↑ ↓, Enter, Esc
- **Accessibility:** role=combobox + listbox
- **Replaces:** PAL-01 (behaviour partly unverified)
- **Depends on:** XC-Field
- **Implementation boundary:** <XcSearch>
