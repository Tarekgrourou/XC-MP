# Handoff: XC-MP 1.4 · clearer player, queue and lists, plus five fixes

**Design freeze · 2027-01-01.** In the repo this package lives in `docs/design/v1.4/`. It stacks on 1.3 → 1.2 → 1.1 → v1.0. Only what is listed here changes.

It comes from Tek's review of 48 proposed changes (1 Jan 2027): **17 approved, 5 bugs added, 12 parked, 19 dropped.**

## Start here
1. **`BUGS.md`**: F-1 to F-5, with the cause in the code and the fix. Built first.
2. **`CHANGE-REQUESTS.md`**: CR-33 to CR-49, one per approved change, with the rules, states and wording.
3. **`FEATURES.md`**: what is UI only and what needs Rust (N14 to N18).
4. **`STRINGS.md`**: every new or changed string, English and Arabic draft.
5. **`PARKED.md`**: what Tek keeps for later and what was dropped. **Nothing in it is built in 1.4.**
6. **`prompts/BUILD-PROMPTS-1.4.md`**: gated stages (plan → "go" → build → check → stop).
7. `ref/`: screens of the target.

Order of authority: `CHANGE-REQUESTS.md` and `BUGS.md` → `STRINGS.md` → `ref/` → the 1.3, 1.2, 1.1 and v1.0 packages. Tokens win over any colour or size in an image.

Checked against `main` at 1.3.1. Line numbers are from that version; find the code by name if they moved.

## Design rules
- The existing design language, IBM Plex Sans, the icon sprite and the spacing stay as they are. **No new tokens, no new icons, no new dependencies.**
- Accent means playback state, selection and focus only. The Smart label is neutral. The active shuffle and repeat pills are playback state, so they use accent.
- Every string goes in `src/i18n` with its Arabic draft. Logical CSS only. Check RTL on every screen.
- Targets at least 24 px, the 2 px focus ring, reduced motion respected.
- `ref/` was rendered from a throwaway copy of the app's UI. **It is a picture of the target, not code to copy.** Its library has 118 albums with sample plays and placeholder lyrics. Where an image and the text differ, the text is right: for example, Arabic screens say مقطوعة where the app says أغنية.

## Rules this package changes
| Existing rule | Change | Where |
|---|---|---|
| LAYOUT-RULES R4: "+N more" is the last column of a shelf | Not on the two Home shelves. Browse, Artist and Album shelves keep it | CR-33 |
| PB-06: one Listening modes menu in the player bar | Replaced by two buttons. Its setting moves to Settings | CR-36 |
| 1.3 decision of 20 Dec: Most played is reached from Home only | It is also a tab in Favorites. The Home entry stays | CR-45 |
| LAYOUT-RULES R2: detail page actions wrap when narrow | On the album page with Resume showing, actions fold into ⋯ first | CR-43 |

## Decisions already made in this package (change them before the stage starts)
1. **"Clicking the artwork opens the last mode used"** keeps working. Its switch moves from the removed menu to Settings › Window.
2. **Enter on a song in search opens its album at that song.** Ctrl Enter plays it. Today Enter opens All Music filtered by the title.
3. **The queue can't be reordered below "Added by you".** The review prototype allowed reorder, remove and undo there. Those were not among the approved changes, and they need new queue commands, so they are left out.
4. **Below 1400 px the word inside the shuffle and repeat pills goes away**, so the seek bar keeps its length. The filled pill and the 1 stay.

## Files
| File in `ref/` | Shows |
|---|---|
| `home-1920`, `home-1440-repeat-one` | CR-33, 34, 35, 36, 38 |
| `player-bar-modes-on` | CR-35, 36 with shuffle and repeat one on |
| `queue-added-by-you` | CR-37 |
| `fullscreen-queue` | CR-49 |
| `track-info`, `lyrics-states` | CR-39, CR-40 (synced, plain, instrumental, none, loading, error) |
| `songs-grouped` | CR-41, CR-42 |
| `album-in-player`, `album-resume-at-track`, `dark-album` | CR-43 |
| `decade`, `genre` | CR-44 |
| `favorites-most-played` | CR-45 |
| `playlists`, `smart-playlist`, `ar-playlists` | CR-46 |
| `search-results`, `search-recent`, `ar-search` | CR-47, CR-48 |
| `bug1-before` … `bug5-before` | Tek's screenshots of the bugs |
| `bug4-after-960`, `bug5-before-960`, `bug5-after-960` | The layout bugs reproduced and fixed at 960 × 998 |
