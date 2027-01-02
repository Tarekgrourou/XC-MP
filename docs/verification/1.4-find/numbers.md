# 1.4 stage F: find (N16, N18, CR-47, CR-48) · 2027-01-02

`scripts/find-14f-gate.mjs`, in the real app (debug build with the dev server): **99 of 99**. Results in `results.json`. Silent files made by the script for the behaviour, a copy of a real library (5,033 tracks) for the looks.

| Part | What was checked |
|---|---|
| N18 | Song 33 of a 40-track album scrolls into view with its row focused; the arrows and Enter go on from there; a row already in view does not scroll; Back does not jump to the song again |
| CR-47 | Order of the groups, at most 5 each; View all songs and artists; a song with no album; a song without an album tag; a genre opened and played; accents (also in playlist names); Arabic with and without vowel marks; Play, Open and a click by mouse; no results and Clear search; Tab, Enter on Clear, Esc |
| CR-48 | Typing alone saves nothing; 9 searches leave 8; Delete in the middle and at the end; Enter runs one without saving it; Delete edits text when there is some; the same search again moves up; ×, Clear all by keyboard; still there after a reload |
| Looks | Recent, results, a genre word and no results, light and dark, English and Arabic, at 1920, 1440, 1366 and 960: nothing cut or sticking out, buttons at least 24 px |

**Search at 100k** (99,946 tracks, 300 genres added to the synthetic library, `scanbench search`, 210 searches, three runs; target under 15 ms):

| | First search | p50 | p95 | Slowest |
|---|---|---|---|---|
| Counting every genre (first version) | 45–78 ms | 3.1–3.9 | 9.5–11.1 | the first search |
| Counting only the matching ones (kept) | 6–8 ms | 2.8–3.4 | 8.5–10.2 | 12.2 ms |

- **Two bugs found and fixed here:** a song title with Arabic vowel marks was not found by typing it without them, or with them (older than this stage); a still pointer pulled the selection back while the arrows scrolled the list.
- **Back to an album** returns to the exact place in a production build of the interface (120 and 600 px, opened plainly and at a song). With the dev server it starts at the top: React mounts twice there. The app script runs on the dev server, so it only checks that the song is not asked for again.
- **Also run:** the Rust tests (165), 70 frontend unit tests (4 new), `tsc`, `check:styles`, `check:strings`, clippy as in CI; the scripts of stages X (66 of 66), P (390 of 390), Q (107 of 107) and L (161 of 161); the 1.3 scripts that use the search, `sweep-13q` (28 of 28) and `smart-13s` (24 of 24), after updating the lines that looked for texts and marks changed in 1.4.
- **X, P, `sweep-13q` and `smart-13s` ran before the last change**, which only made the genre count faster; F, L and Q ran after it.
- **`sweep-13q`:** one queue hover line failed in two runs next to other work and passed in three others, the last one alone. The queue is unchanged by this stage.
- **Not run:** the rest of the 100k benchmark (no change to scanning, indexes or lists), a release build of the app, the other older scripts.
