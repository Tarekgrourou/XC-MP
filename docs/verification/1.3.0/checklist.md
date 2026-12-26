# 1.3.0-rc.3 · the one checklist

Replaces the 1.3 list (`docs/verification/1.3/checklist.md`) and the "Tek checks" of cleanup phases 1 to 4. Riskiest first. The gates already covered the rest.

**Result: all 15 passed (Tek, 2026-12-26).** 1.3.0 is the same app with a new version number.

**First:** close XC-MP, copy the folder `%APPDATA%\com.xcmp.desktop` somewhere safe, install `XC-MP_1.3.0-rc.3_x64-setup.exe`. Failures go in `docs/TESTING.md` › Open bugs, or just tell Claude Code the line number.

- [x] **1. Your data:** the app opens on your library; favorites, ratings, playlists and pins are all there. Settings › About says 1.3.0-rc.3.
- [x] **2. Unplug the audio device while a track plays:** it pauses and says so, and does not switch device by itself. Plug it back in: Resume works.
- [x] **3. Full rescan** (Settings › Library sources), and while it runs: browse, search, rate, play. Nothing freezes.
- [x] **4. Right tracks:** in a long list select rows, sort it, then add them to the queue: the same tracks. Then Ctrl + A in your biggest playlist and add it to the queue: all of it.
- [x] **5. Seek bar:** paused, click it, drag it, use the wheel. It stays where you put it.
- [x] **6. Queue:** play a "Then from" track; Up next stays. Restart with shuffle on: same track, same place, paused.
- [x] **7. Open with:** open a file from a folder that is not in the library. It starts at once, the rest of the folder follows.
- [x] **8. Windows:** hover the taskbar button and use Alt + Tab: a live picture. Media keys and tray menu work.
- [x] **9. Export** (Settings › Library › Your data), and look at the file. Playlist ⋯ › Export as M3U… too.
- [x] **10. Drawers and sidebar:** open a drawer on Albums, visit Favorites, come back. Open an artist, a genre and a decade: Browse stays lit; on genre and decade the bar stays while you scroll.
- [x] **11. Detail pages:** an album with other versions (Files, note row), an artist (All songs), a playlist (drag a row, Stats).
- [x] **12. Smart playlist:** make one with a live count, then rate a track that fits: it appears. One that says "Lossless" now includes Hi-Res.
- [x] **13. Remove from library,** then View, then Restore: the track is back with its heart and rating.
- [x] **14. Home, Most played, Recently added, Favorites › Habits, queue panel:** they look right in light and dark, at your usual window size.
- [x] **15. Arabic:** the same pages read right to left, times and transport left to right, and the texts are right (`docs/i18n/ar-1.1-review.md`, `ar-1.2-review.md`; newer texts: `docs/i18n/ar-1.3-review.md`).
