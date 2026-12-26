# Plan · M16: All Music on the shared list

Written 2026-12-26, at the end of cleanup phase 4. **Decided by Tek, 2026-12-26: build it after 1.3.0 final, as its own task.** **Built 2026-12-26** on `m16/all-music`; numbers and the stop rule in `docs/verification/m16/numbers.md`.

## Why
Every track list uses `TrackList` (`src/ui/tracklist/`, about 660 lines) except Songs in Browse and the Songs tab of Genre and Decade pages. Those use `AllMusic.tsx` (about 1,090 lines), which has its own rows, selection, keys and scrolling. A list fix is therefore made twice, as the selection fix (H1) in this cleanup was.

## What All Music needs that TrackList lacks
| Need | Today in `AllMusic.tsx` | What `TrackList` would get |
|---|---|---|
| **More columns, any order** | 14 columns (Genre, Bitrate, Sample rate, Filename, Path, Size and others), order and set chosen by the user | An open column set: a table of column definitions passed in, instead of the 11 fixed ones in a fixed order |
| **Resizing and moving** | Drag a head edge or a head, double-click to reset, the same with keys; saved in the prefs | An optional header with resize and move, reporting changes to the page |
| **Sorting from the head** | Click a head | An optional `sort` / `onSort` pair |
| **Grouped view** | An album head above each album's first row; heads load as they come into view | Heads drawn on demand (`headAt(i)`), not a ready-made list. Finding a row's place must not walk all heads: a library of 100k tracks has thousands |
| **100k rows** | Selection is "all except these" or a set of ids; the page never holds every id | Selection over a row count plus a lookup, not over a full list of ids. Today `TrackList` compares and copies the whole list on every change |
| **Focus after a change** | The backend follows the focused row into the new view (`library_follow`) | The same as an option, for lists that don't hold all ids |
| **Timings** | `fetchSamples` for the benchmark | Stays in the library client; no change |

## Steps, each its own commit
1. **Selection for big lists.** `selection.ts` learns "all except these" and a row count. Unit tests first; the existing 6 lists keep their behaviour.
2. **Columns.** `TrackList` takes column definitions. The fixed sets of the other lists become such definitions. Then resize, move and sort in the head.
3. **Heads on demand**, with a binary search for a row's place.
4. **Songs on `TrackList`**, flat then grouped, behind a build flag next to the old one so both can be measured.
5. **Remove the old engine** once the numbers and the checks pass.

## Size
About 500 to 600 lines new or changed in `TrackList` and `selection.ts`; `AllMusic.tsx` shrinks from about 1,090 to about 450. Net about 300 to 400 lines less. Five commits, one PR, no other work in it.

## Risks
| Risk | Why | Guard |
|---|---|---|
| **Slower scrolling at 100k** | All Music's rows were tuned for this; a general row does more | 100k benchmark before and after (flat, grouped, sort, filter). If it is slower, stop at step 4 and keep the old engine |
| **Other lists break** | `TrackList` serves playlists, favorites, albums, artists and Home | Selection tests, and the gates `select-c1`, `playlists-13p`, `favorites-13f`, `detail-13d` after every step |
| **Look changes by accident** | Row insets and head styles differ slightly between the two | Screenshots before and after, light and dark, English and Arabic. Any difference is asked, not decided |
| **Saved columns lost** | Widths, order and sort are in the prefs | The saved format stays the same; a test loads an old one |

## Recommendation
Do it **after 1.3.0 final**, as its own task (decided, see the top). It fixes nothing a user sees today, it touches the busiest screen, and it needs the 100k benchmark.
