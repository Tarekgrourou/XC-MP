# XC-MP 1.4 · Feature inventory: what needs real development

Checked against 1.3.1. Rust paths are under `src-tauri/src/`. **UI** = frontend only. **BE** = new or changed Rust. Sizes: S / M. **No schema change and no new dependency in 1.4.**

## Backend work
| # | For | What is missing today | What to add | Size |
|---|---|---|---|---|
| **N14** | CR-37, 41 | `Row` (`library.rs:53`) has no disc or track number. The index already holds both (`library.rs:176`) | `disc: Option<u32>`, `track_no: Option<u32>` on `Row`; in `encode_rows` (`library.rs:806`) and its decoder in `src/library/client.ts`; in `TrackRow`. Add `discs` to `AlbumHead` (`browse.rs:418`) | S / M |
| **N15** | CR-40 | `track_lyrics` (`lib.rs:530`) returns `Option<Lyrics>`. `lyrics.rs` turns no lyrics, an unreadable file and an unknown track into the same `None` | A result with a kind: `lyrics` (with the data), `instrumental`, `none`, `error` | S |
| **N16** | CR-47 | `SearchResult` (`library.rs:120`) has tracks, albums and artists, no genres | `genres: Vec<{id, name, tracks, albums}>`, at most `per_group`, ranked like the other names, from the in-memory groups (`browse.rs`) | S |
| **N17** | CR-43 | "Where you stopped" is worked out only inside `Library::home` (`home.rs:180–217`), for the 4 most recent albums | Move the per-album part into a function; Home keeps using it. New `album_resume(id) -> Option<{at, trackId, nextTitle}>` | S |
| **N18** | CR-47 | Opening a song's album can't point at the song | `focusTrack?: number` on `NavEntry` (`src/shell/nav.ts:15`), used by the album page to scroll to the row and focus it. Frontend only | S |

### Notes
- **N14** changes the binary row format, which every list uses. Change the encoder and decoder in one commit, with a round-trip test for a row with both numbers, with neither, and with disc only. This is the one change in 1.4 that touches the scroll path, so run the 100k scroll fetch check (target under 5 ms) once in that stage.
- **N14, mixed formats:** no flag is needed. `AlbumHead.format` is the most common format on the album. A row shows its own format only when its text differs from that.
- **N15, error:** the file can't be opened or its tags can't be parsed. A file that opens but has no lyrics is `none`. A missing `.lrc` is never an error. An `.lrc` that exists but can't be read, with no lyrics in the tags, is `error`.
- **N15, instrumental:** the whole lyrics text, trimmed and without square brackets, equals "instrumental" in any case. Nothing else counts, not the genre and not silence. Unit-test "Instrumental", "[instrumental]" and a normal lyric that contains the word.
- **N17** must give the same answer as Home for the same album. Test one album both ways.
- **Search target:** still under 15 ms at 100k with N16. Time it once.

## Data that already exists (UI only)
| Change | Source |
|---|---|
| CR-36, 37, 38, 49 · queue counts, added tracks, context name, repeat | `QueueView` (`player.rs:51`) |
| CR-37, 49 · play a row | `queue_jump` for the context, `playUpNext` (`RightPanel.tsx:113`) for added tracks. Share it with full screen |
| CR-39 · album, file and listening facts | `actions.properties`, `albums.detail`, as the Info tab uses now |
| CR-40 · go to a line | `player.seek` |
| CR-45 · Most played | `MostPlayedPage` and its `most_played` command |
| CR-46 · kinds | `usePlaylists`, `useSmartList` |
| CR-48 · recent searches | New pref `recentSearches: string[]`, at most 8, default `[]`, checked in `sanitize` (`prefs.ts`) |
