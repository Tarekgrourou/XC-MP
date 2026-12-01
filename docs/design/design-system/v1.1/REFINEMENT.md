# XC-MP Design System — v1.1 RC (1.1.0-rc.1)

Refinement candidate. Not applied to XC-MP v4.6. v1.0 is unchanged.

## Audit register

| Issue | Component | Existing | Problem | Evidence | Refinement | Priority | Status |
|---|---|---|---|---|---|---|---|
| A-01 | Color · selected + playing row | Playing title in accent on surface.selected-playing | Accent text on that surface is below 4.5:1 for 7 of 8 accent/theme pairs (cobalt light 4.23, ember light 3.50, jade light 3.65, cobalt dark 3.95). | V · calculated | Selected rows render the playing title in text.primary 600; bars and number keep the accent (non-text, ≥ 3:1). Remove surface.selected-playing. | High | Objective fix · proposed |
| A-02 | Color · selected row numbers (dark) | Track numbers in text.muted on surface.selected | text.muted on selected is 3.89–4.09:1 in dark for every accent. | V · calculated | Inside selected rows, muted text is promoted to text.secondary. | High | Objective fix · proposed |
| A-03 | Color · accent presets claim | v1.0 F2 says every preset passes in both themes | Accent text on surface.selected fails for ember (4.09) and jade (4.26) in light. The v1.0 statement only covered text on the panel. | V · calculated | Correct the claim. Accent text is never placed on selected surfaces (follows from A-01). The contrast guard checks panel, raised and selected. | High | Objective fix · proposed |
| A-04 | Surfaces · hover on raised | surface.hover used on panel and on raised | Hover on raised is 1.04:1 (light) and 1.08:1 (dark): almost invisible inside previews and segment tracks. | V · calculated | Add surface.hover-raised / surface.pressed-raised (light #ECECEF / #E3E3E8 · dark #2D2D33 / #33333A). | Medium | Objective fix · proposed |
| A-05 | Tokens · orphaned roles | text.link, state.queued, surface.skeleton | No v1.0 component references text.link or state.queued. surface.skeleton only aliases window / hover. | V · registry cross-check | Remove all three; links use accent, queue uses XC-Badge, skeleton uses surface.window (light) / surface.hover (dark). | Low | Objective fix · proposed |
| A-06 | Track row · favorite placement | Heart pushed to the far right of the title cell (margin-left:auto) | Wide tables leave a large gap between title and heart; the heart reads as a column, not a property of the track. | S · v4.6 / v1.0 row | Heart follows the title (gap 6), queue badge after it. Duration and ⋯ stay right. | Medium | Requires visual approval |
| A-07 | Track row · multi-select | Check replaces the number in selected rows only | Multi-selected + playing cannot show both; unselected rows give no cue that the list is in multi-select. | S | When more than one row is selected, a 20 px checkbox column appears for every row; the lead cell keeps number / bars. | Medium | Requires interaction testing |
| A-08 | Track row · state precedence | Not specified | Combined states (unavailable + selected, focused + selected) had no rule. | S · spec gap | Precedence table (background, ring, lead, title, icons, opacity) added to XC-TrackRow. | High | Objective fix · proposed |
| A-09 | Album tracklist · identity | Same 36 px row and separators as the library table | Album listening reads as a reduced All Music table (Album Lab brief). | S | Album variant: 40 px balanced rows, inset dividers from the title column, inline heart, disc headings as spaced captions, footer with release line. | Medium | Requires visual approval |
| A-10 | Album header · accent use | Artist link, Play (accent variant) and playing state all use accent | Accent carries three meanings on one screen. | S | Artist name in text.primary (underline on hover). Accent is reserved for playback state and the primary action, pending D-01. | Low | Requires visual approval |
| A-11 | Buttons · hierarchy | Ink primary (26 places) and accent Play (3 places) | Still unresolved (D-01). Blocks migration of every header. | S | Three focused options shown in section 13. No option is selected. | High | Decision required |
| A-12 | Right panel · Now Playing duplicated | Panel-level Now Playing card plus a Now Playing row at the top of the Queue tab | The same track, artwork and state appear twice in one panel. | S · workspace.queuePanel() now row | Keep the panel-level card. The Queue tab starts with Up next, followed by "From <context>". | Medium | Objective fix · proposed |
| A-13 | Metadata · source vs output | Quality badge and output popover share wording | "Format" and "Output" can be read as the same thing; simulated output is easy to mistake for source data. | S · playback.sig() | XC-MetaFacts adds three explicit value states: Known · Unknown (not in metadata) · Simulated (prototype). Source and Output are separate groups. | Medium | Objective fix · proposed |
| A-14 | Tabs · contexts | Panel, underline and segment variants | v1.0 named them by look, not by job. | S | Renamed by job: content navigation (underline), panel switching (panel), display mode (segment). Same tokens. | Low | Objective fix · proposed |
| A-15 | Density · one rule for every list | Rows +4 px per step for every list | Album tracklists, queue and navigation have different jobs; one step size flattens them. | S · v1.0 F5 | Per-component density table (section 11). Buttons and type never change. | Medium | Objective fix · proposed |
| A-16 | Icons · stroke width | Sprite mixes stroke-width 1.6, 1.7 and 1.8 on explicit symbols | Uneven optical weight, most visible beside playback glyphs. | V · sprite scan | Normalize every outline symbol to 1.7 at 24 viewBox. Filled set stays: play, pause, prev, next, heartf, more, warn, grip. | Low | Objective fix · proposed |
| A-17 | Primitives · missing | No disclosure or resize-handle component | Tree and Info groups use ad-hoc chevrons; panel edges have no spec. | S | Add XC-Disclosure (chevron 12, rotates 90° in 100 ms) and XC-ResizeHandle (1 px line, 8 px hit area, col-resize). | Low | Objective fix · proposed |
| A-18 | Cards · variants | Grid, strip, compact tile | Featured, ranked, playlist and missing-artwork cards were undocumented. | S | Card family completed (section 04). Featured and ranked are new variants and need approval. | Medium | Requires visual approval |
| A-19 | Typography · music roles | Generic roles only (display, title-1, body…) | Album, artist and track titles had no named role, so headers drifted. | S | Music aliases: album-title = display, artist-name = heading 15·500, playlist-title = title-1, track-title = body, track-title-current = body 600. No new sizes. | Low | Objective fix · proposed |
| A-20 | Spec · unverified shortcuts | Shortcuts listed in Phase 03/04 | Several are proposals that still read as facts. | S | Each shortcut is marked "existing" or "proposed" in the registry. | Low | Objective fix · proposed |

## Token changes

| Token | Change | Value | Ref |
|---|---|---|---|
| surface.hover-raised | new | #ECECEF / #2D2D33 | A-04 |
| surface.pressed-raised | new | #E3E3E8 / #33333A | A-04 |
| surface.selected-playing | removed | was mix(accent, panel, .78 / .70) | A-01 |
| text.link | removed | use accent | A-05 |
| state.queued | removed | XC-Badge | A-05 |
| surface.skeleton | removed | window / hover | A-05 |
| row.text.muted-on-selected | component | text.secondary | A-02 |
| row.title.current-on-selected | component | text.primary 600 | A-01 |
| type.album-title | alias | display 28/34 600 −.012em | A-19 |
| type.artist-name | alias | heading 15/20 500 | A-19 |
| type.playlist-title | alias | title-1 22/28 600 | A-19 |
| type.track-title | alias | body 13/18 400 | A-19 |
| type.track-title-current | alias | body 13/18 600 | A-19 |
| icon.stroke | normalized | 1.7 (was 1.6 / 1.7 / 1.8) | A-16 |

## State precedence

| Layer | Rule |
|---|---|
| Background | selected > hover > pressed > default. Playing never changes the background. |
| Ring | focus ring (2 px inset, accent) is drawn above everything, including drop targets. Drop target uses a 2 px top line instead. |
| Lead cell | hover (play / pause button) > playing (bars + number) > number. The multi-select check lives in its own column and never replaces the lead. |
| Title | current track = 600; accent only when not selected, text.primary when selected. Unavailable = text.secondary + warning icon. |
| Icons | favorite (filled heart, state.favorite) and queue badge are always shown when true, regardless of selection or playback. |
| Opacity | unavailable rows dim content to 60 %, except the Locate action; selection fill stays at full strength. |
| Muted text | promoted to text.secondary inside selected rows (A-02). |

## Density (px)

| Component | Compact | Balanced | Comfortable |
|---|---|---|---|
| Library table row | 32 | 36 | 40 |
| Album tracklist row | 36 | 40 | 44 |
| Playlist row | 32 | 36 | 40 |
| Queue row | 40 | 44 | 48 |
| Search result row | 40 | 44 | 48 |
| Compact list row (preview) | 30 | 32 | 36 |
| Navigation row | 26 | 28 | 32 |
| Card grid gap | 12 | 16 | 20 |
| List artwork | 28 | 32 | 40 |
| Metadata line gap | 2 | 4 | 6 |

## Registry

| ID | Name | Family | Variants | Status | Change |
|---|---|---|---|---|---|
| XC-Button | Button | Primitives | primary · secondary · tertiary (ghost) · accent ⚑ · destructive; sm 28 · md 32 | Refined | Hierarchy defined; D-01 open |
| XC-IconButton | Icon button | Primitives | ghost · overlay · solid-round · toggle (pressed); xs 24 · sm 28 · md 32 · lg 40 | Refined | hover-raised on raised surfaces |
| XC-Tabs | Tabs | Primitives | content navigation · panel switching · display mode | Refined | Renamed by job (A-14) |
| XC-Field | Field | Primitives | text · search · filter · mono | Preserved |  |
| XC-Select | Dropdown button | Primitives | labelled · plain | Preserved |  |
| XC-Menu | Menu | Primitives | context · dropdown · grouped | Preserved |  |
| XC-Checkbox | Checkbox / radio | Primitives | checkbox · radio · row-select column | Refined | Row-select column (A-07) |
| XC-Toggle | Toggle | Primitives | — | Preserved |  |
| XC-Slider | Slider | Primitives | seek · volume | Preserved |  |
| XC-Badge | Badge | Primitives | neutral · outline · on-artwork · warning | Preserved |  |
| XC-Tooltip | Tooltip | Primitives | — | Requires approval | D-05 |
| XC-Progress | Progress & skeleton | Primitives | bar · strip · skeleton | Preserved |  |
| XC-Disclosure | Disclosure | Primitives | chevron 12 | New | A-17 |
| XC-ResizeHandle | Resize handle | Primitives | vertical | New | A-17 |
| XC-Divider | Divider | Primitives | row · inset · section · vertical | Refined | Inset variant for album rows |
| XC-Scrollbar | Scrollbar | Primitives | default · thin | Preserved |  |
| XC-TrackRow | Track row | Music | library · album · playlist · queue · search · compact | Refined | Precedence, inline heart, check column |
| XC-TrackTable | Track table | Music | by view | Preserved |  |
| XC-AlbumTracklist | Album tracklist | Music | single · two-column · multi-disc | Refined | A-09 |
| XC-AlbumHeader | Album header | Music | full · compact; option A / B | Requires approval | D-13 |
| XC-ActionGroup | Album action group | Composite | full · compact | Refined | D-14 |
| XC-AlbumCard | Album card | Music | standard · compact tile · strip · list item · featured ⚑ · ranked ⚑ · missing artwork | Refined | A-18 |
| XC-ArtistCard | Artist card | Music | card · row · header | Preserved |  |
| XC-PlaylistCard | Playlist card | Music | mosaic | New | A-18 |
| XC-QueueRow | Queue row | Music | up next · from context | Refined | Uses XC-TrackRow queue variant |
| XC-NowPlaying | Now playing card | Music | panel | Refined | Single instance per panel (A-12) |
| XC-Favorite | Favorite | Music | inline · button · chip | Preserved |  |
| XC-MetaFacts | Metadata | Music | inline release · technical summary · property list · playback · source | Refined | Known / Unknown / Simulated (A-13) |
| XC-QualityBadge | Quality indicator | Music | badge · notice | Refined | D-04 resolved: hidden when unknown |
| XC-LevelBars | Level bars | Playback | animated · static | Preserved |  |
| XC-Transport | Transport | Playback | bar · mini · full | Preserved |  |
| XC-PlayBar | Playback bar | Playback | 400 · 480 | Preserved |  |
| XC-Output | Output | Playback | — | Preserved |  |
| XC-MiniPlayer | Mini & full screen | Playback | mini · full | Preserved | D-07 |
| XC-NavItem | Navigation item | Navigation | browse · pinned · rail | Preserved |  |
| XC-TreeNode | Tree node | Navigation | artist · album · folder | Refined | Uses XC-Disclosure |
| XC-AZRail | A–Z rail | Navigation | letters · decades | Preserved |  |
| XC-TitleBar | Title bar | Navigation | — | Preserved |  |
| XC-SearchPalette | Search palette | Navigation | — | Extracted |  |
| XC-Breadcrumb | Breadcrumb | Navigation | — | Experimental | Not in v4.6 |
| XC-PageHeader | Page header | Composite | directory · object | Preserved | D-03 |
| XC-SectionHeader | Section header | Composite | — | Preserved |  |
| XC-TableToolbar | Toolbar & selection bar | Composite | list · selection | Preserved |  |
| XC-AlbumPreview | Album preview | Composite | — | Refined | Compact header option follows D-13 |
| XC-Shelf | Discovery shelf | Composite | — | Preserved |  |
| XC-Discography | Discography | Composite | — | Preserved |  |
| XC-RightPanel | Right panel | Composite | docked · drawer | Refined | A-12 |
| XC-Health | Library health | Composite | — | Preserved |  |
| XC-SettingsGroup | Settings group | Composite | — | Preserved |  |
| XC-SignalPath | Signal path | Composite | — | Refined | Source / output split |
| XC-DirectoryRow | Directory row | Music | genre · folder · artist list · album list | Preserved |  |
| XC-Overlay | Dialog · toast · banner · empty | Feedback | — | Refined | Specimens in section 08 |

## Migration changes

| Existing | Canonical | Variant | Action | Note |
|---|---|---|---|---|
| TRK-01 | XC-TrackRow | library / album / playlist / history / compact | Consolidate | Updated: precedence + inline heart; album rows use XC-AlbumTracklist variant |
| QUE-01 (rows) | XC-TrackRow | queue | Consolidate | Updated: was a separate XC-QueueRow look; now a TrackRow variant |
| QUE-01 (now row) | — | — | Deprecate | Updated: duplicate Now Playing row removed (A-12) |
| HDR-01 / HDR-02 | XC-AlbumHeader | full / compact · option pending D-13 | Adapt | Deferred until D-13 |
| BTN-01 / BTN-02 | XC-Button | primary / accent | Consolidate | Deferred until D-01 |
| BDG-01 | XC-QualityBadge | hidden when unknown | Replace | Updated: D-04 resolved |
| ALB-02 | XC-AlbumCard | compact tile | Adapt | Unchanged |
| Info rows / signal path | XC-MetaFacts | source / output groups | Consolidate | Updated (A-13) |
| Tree chevrons | XC-Disclosure | — | Replace | New mapping (A-17) |
| Panel edges | XC-ResizeHandle | — | Replace | New mapping (A-17) |
| surface.selected-playing usages | surface.selected | — | Tokenize | Updated (A-01) |
| All other 46 v1.0 entries | unchanged | — | — | Re-checked: every canonical ID still exists in the registry |

## Decisions

| ID | Decision | Impact | Classification |
|---|---|---|---|
| D-01 | Primary button: ink or accent | Blocking migration | Requires visual approval |
| D-02 | Accent Play on album surfaces only | Blocking migration | Requires visual approval |
| D-03 | Object headers top-aligned | Non-blocking | Requires visual approval |
| D-04 | Hide quality badge when format is unknown | Resolved by evidence | Hidden: the badge would be empty for 100 % of the library (A-13) |
| D-05 | Custom tooltip vs native title | Non-blocking | Native implementation dependency |
| D-06 | Queue rows share track-row states | Non-blocking | Requires interaction testing |
| D-07 | Mini / full screen follow theme | Non-blocking | Requires visual approval |
| D-08 | Collapse long tracklists in previews | Non-blocking | Requires interaction testing |
| D-09 | Favorites stored in the app only | Non-blocking | Native implementation dependency |
| D-10 | Keyboard shortcuts to verify | Non-blocking | Requires interaction testing |
| D-11 | Drawer motion 180 ms | Non-blocking | Requires interaction testing |
| D-12 | Sidebar 26 px compact | Non-blocking | Resolved: kept, see density table |
| D-13 | Album header option A or B | Blocking (album pages) | Requires visual approval |
| D-14 | Album action group: Pin visible or in More | Non-blocking | Requires visual approval |
| D-15 | Heart inline after title (A-06) | Non-blocking | Requires visual approval |
| D-16 | Featured and ranked card variants | Non-blocking | Experimental |
| D-17 | Checkbox column in multi-select (A-07) | Non-blocking | Requires interaction testing |

## Readiness gate

| Check | Result | Basis |
|---|---|---|
| All blocking specification conflicts resolved | Pass | A-01, A-02, A-03, A-08 fixed in spec |
| Every approved component has a canonical definition | Pass | 56 registry entries |
| Specimens match their specifications | Pass | Specimens are generated from the same builders as the spec values |
| Token references are valid | Pass | Cross-check found no undefined references |
| Contextual variants are justified | Pass | Each variant lists its job |
| Combined interaction states defined | Pass | Precedence table + matrix |
| Light and dark validated | Pass (calculated) | Contrast calculated; not checked on calibrated displays |
| Density variants tested | Pass (specimens) | Section 11 |
| Music components meet intended quality | Pending | Your visual approval (D-13, D-15) |
| Accessibility risks documented | Pass | Section 08 |
| Migration map references latest components | Pass | Section 15 |
| Experimental designs isolated | Pass | Featured / ranked cards, breadcrumb, tooltip |
| Unresolved decisions identified | Pass | 17 listed; 4 blocking |
| Ready for migration | Not ready | Blocked by D-01, D-02, D-13 and your sign-off |

## Quality assessment

| Area | Problems | Improvements | Preserved | Remaining | Approval / limits |
|---|---|---|---|---|---|
| Visual identity | Album pages looked like utility tables | Album tracklist variant, header options, accent reserved for playback | Neutral surfaces, IBM Plex, blue default accent | Header choice (D-13) still open | Visual approval |
| Typography | No music roles | Music aliases on the existing scale | 7 sizes, 3 weights | Album title size unchanged at 28 | — |
| Color consistency | Accent on selected failed contrast; orphan roles | A-01–A-05 fixes; 3 roles removed, 2 added | All v1.0 values | Dark surfaces still close (1.08:1 steps), by design | Calculated, not tested on hardware |
| Spacing consistency | — | Density table per component | v1.0 scale | — | — |
| Component quality | Heart gap, multi-select ambiguity | Inline heart, check column, precedence | Row anatomy | Needs interaction testing | Interaction testing |
| Music-specific design | Generic rows and cards | Album row, disc caption, card family, metadata states | — | Featured / ranked cards experimental | Visual approval |
| Tracklist readability | Uniform 36 px rows | 40 px album rows, inset dividers | Library rows 36 | — | — |
| Album presentation | Accent overuse | Two focused header options | 200 px art, top alignment | D-13 | Visual approval |
| Action hierarchy | Ink vs accent primaries | Three options with specimens | Action order | D-01 blocks migration | Visual approval |
| Interaction-state consistency | Combined states undefined | Precedence rule + combined matrix | Independent layers | Hover is simulated in specimens | Interaction testing |
| Theme compatibility | Hover invisible on raised | hover-raised tokens; dark specimens throughout | Light / dark maps | Mini / full screen still literal (D-07) | — |
| Accessibility | Two text contrast failures in combined states | Fixed by precedence; calculations shown | 24 px targets, border.strong | Screen readers not tested | Not tested with assistive technology |
| Density | One rule for all lists | Per-component table | Balanced default | — | — |
| Customization | — | Stress tests at 110 % text, 4 accents, 3 densities | Profiles split | Type multiplier shown with CSS scaling only | — |
| Component reusability | Queue row separate | Queue = TrackRow variant | Registry | — | — |
| Documentation quality | Unverified claims | Claims tied to calculations or source | Structure | — | — |
| Migration readiness | — | Map updated | — | Not ready: 4 blocking decisions | Your approval |

## Changelog

| Version | Date | Changes |
|---|---|---|
| 1.1.0-rc.1 | 2026-11-28 | 20 audit findings; 8 objective fixes to tokens and specs; track-row precedence; album tracklist variant; card family; metadata value states; Now Playing de-duplication; disclosure and resize-handle primitives; density table; stress tests; updated registry and migration; decisions classified. No change to the application. |
| 1.0.0-rc.1 | 2026-11-28 | Consolidated v1.0 (unchanged; see Design System Studio). |
