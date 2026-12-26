# Cleanup phase 4 · gate

2026-12-26, bench build, on a copy of the real library (435 albums, 5,229 tracks).

| Check | Result |
|---|---|
| `cleanup-4-gate` · highlight, open drawer and scroll place after coming back, pinned bar; Home, Albums, Artist, Genre, Decade; light and dark, English and Arabic, wide and narrow sidebar | 232 of 232 |
| `cleanup-4-gate` · a blocked row request is asked again (Songs, Albums); a failed action shows the message (heart, play, shuffle) | 5 of 5 |
| Lines of code (ts, tsx, css, rs) | 53,956 before M17, 52,356 after |
| Unused exports | 0 |
| `cleanup-3-gate`, `cleanup-2-gate` (23), `select-c1-gate` (21), `playlists-13p-gate` (24), `favorites-13f-gate` (36) | all pass |
| `cargo test` | 157 pass, 8 ignored |
| `node --test scripts/tests/*.test.mjs` | 47 pass |

`favorites-13f-gate` stopped once in Arabic with three test apps running at the same time; alone it passes.
The 100k benchmark was not run: queries, index, scan and the virtual lists' engine did not change.
