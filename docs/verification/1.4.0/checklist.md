# 1.4.0 · checklist for Tek

On your own library, riskiest first. The scripts already covered the rest (`numbers.md`).

**First:** quit XC-MP (also from the tray) and copy the folder `%APPDATA%\com.xcmp.desktop` somewhere safe. Then install `src-tauri\target\release\bundle\nsis\XC-MP_1.4.0_x64-setup.exe`. The database is the same as in 1.3.1, so you can go back by installing 1.3.1 again.

If a line fails, tell Claude Code its number, or add it to `docs/TESTING.md` › Open bugs.

- [ ] **1. Your data:** the library opens; favorites, ratings, playlists and pins are all there. Settings › About says 1.4.0.
- [ ] **2. Player bar, by sound:** play, seek, next, shuffle, repeat (off, all, one). The pills say the right state and nothing moves. Two tracks of a live or mixed album follow each other with no gap.
- [ ] **3. Queue:** play an album, add two songs, press one of them, then one in Up next. Repeat one shows its notice; Turn off works. The same in full screen (F11).
- [ ] **4. Resume:** play a few songs of an album, play something else, come back: "Resume at track N" is the right song. Play from beginning starts at 1.
- [ ] **5. Search** (Ctrl K): a song opens its album at that song. Try a genre, a name with accents, and an Arabic name. Close and open the app: your last searches are there.
- [ ] **6. Lyrics:** a song with synced lyrics: press a line, scroll away, Back to current line. An MP3 with lyrics inside it shows them.
- [ ] **7. Info › File:** Copy the folder and paste it somewhere; Show in folder opens it.
- [ ] **8. Window:** drag both side panels, then make the window as narrow as it goes and open the queue on Browse and Albums. Nothing is cut off or drawn over the queue.
- [ ] **9. Songs, Grouped:** the track numbers match your tags, also on an album with two discs.
- [ ] **10. Favorites › Most played and Playlists › Smart:** they look right, in light and dark.
- [ ] **11. Windows:** media keys, tray menu, mini player (Ctrl M) and the taskbar preview work. Close to the tray and open again: the window comes to the front.
- [ ] **12. Arabic:** the same pages, and the 83 new or changed texts in `docs/i18n/ar-1.4-review.md`.
