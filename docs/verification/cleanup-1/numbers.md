# Cleanup phase 1 · gate numbers (2026-12-25)

## H7 at 100k (99,946 tracks, `scanbench search`, release, copies of one database)
Three alternating runs of the code before H7 and of the finished phase. Peak memory is the process peak.

| | Before | After |
|---|---|---|
| Filter, full text, p50 / p95 | 2.3–2.6 / 4.9–6.1 ms | 2.4–2.6 / 5.7–5.9 ms |
| Filter, in memory, p50 | 1.2–1.6 ms | 1.3–1.6 ms |
| 200 rows, p50 / p95 | 0.49–0.51 / 0.73–0.87 ms | 0.47–0.51 / 0.79–0.84 ms |
| First sort by artist | 10–12 ms | 12–14 ms |
| Peak working set | 112 MB | 112 MB |

No difference beyond the noise. Targets: search < 15 ms, scroll fetch < 5 ms.

## Upgrades, on copies of backups of a real library
| From | To | Tracks | Plays | Ratings | Favorites | Playlist entries | Backup made first |
|---|---|---|---|---|---|---|---|
| v9 | v11 | 5,229 = | 697 = | 32 = | 40 = | 14 = | yes |
| v10 | v11 | 5,229 = | 697 = | 32 = | 40 = | 14 = | yes |

Compared row by row, not only by count; `integrity_check` ok. There was no v10 backup: that copy is the v9 one with the v10 step applied by hand.

## Real app (release bench build)
- `scripts/select-c1-gate.mjs`, own library of 1,100 files: 21/21. In a 1,000-track playlist, Ctrl A then Add to queue, Add to playlist, rating by key, rating in the menu and drag each reach 1,000. In Loved & rated, 3 selected rows stay the same 3 after a new sort; the dialog says 3 and exactly those leave the library.
- On a copy of a real library: `playlists-13p-gate.mjs` 24/24, `favorites-13f-gate.mjs` 36/36.
