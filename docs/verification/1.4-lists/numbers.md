# 1.4 stage L: lists and pages (N17, CR-41 to CR-46) · 2027-01-02

`scripts/lists-14l-gate.mjs`, in the real app (debug build with the dev server): **161 of 161**. Results in `results.json`. Silent files made by the script for the behaviour, a copy of a real library (5,033 tracks) for the looks.

| Part | What was checked |
|---|---|
| Album button | Never played, half played, playing, paused, and its song playing inside a playlist; by keyboard; shuffle stays on; the compact bar; a cut title with the full one in the tooltip |
| N17 | The album page and Home give the same track |
| One line | Seven widths from 1920 to 960, English and Arabic: nothing wraps, each folded button is in ⋯ and only there |
| Grouped songs | Two discs ("2.1"), no track numbers (empty), mixed formats (only the MP3 shows one), playing bars in #, Columns menu, moving a column past the hidden Album, saved columns the same, Flat as before |
| Genre, decade | Their rule line, and the ones for No genre tag and Unknown year |
| Favorites | Ctrl 3 and Ctrl 4; Most played with nothing loved; period and tab kept for Back; the page on its own |
| Playlists | Tabs and counts, filter inside a tab, empty Smart tab, label, Back, a new visit; the smart playlist's line |
| Looks | Seven pages, light and dark, English and Arabic, at 1920, 1440, 1366 and 960: nothing cut or sticking out |

- **Also run:** the Rust tests (164), 66 frontend unit tests, `tsc`, `check:styles`, `check:strings`, clippy as in CI (nothing new in the changed file); the Favorites gate (36 of 36); the gates of stages X (66 of 66), P (390 of 390) and Q (107 of 107).
- **Home gate: 18 of 19.** "Recently played" expects a play from the last hours; the newest in this library copy is two days old. Not caused by this stage.
- **One Rust test failed once** (163 of 164), while Vite was starting. Its name was not kept. It did not come back in 28 more runs, 12 of them overlapping, so it is not explained.
- **Not run:** the 100k benchmark (no change to queries, indexes or loading), a release build, the other older gates.
- **Seen, not changed:** in Most played in Arabic with the panel open, the first row's count ("184 تشغيلًا") breaks into two lines. The list itself is unchanged by this stage.
