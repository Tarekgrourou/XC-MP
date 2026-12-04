# XC-MP 1.1 · Build plan (draft for approval)

Source: `docs/design/v1.1/` (freeze 2026-12-04), CR-02 to CR-16. Written 2026-12-04.
Same working method as 1.0: one stage at a time, plan first, gate with screenshots and numbers, stop and report.

## Stages

| Stage | Build | CRs | Gate | Size | Cut? |
|---|---|---|---|---|---|
| **A · Foundation** | CLAUDE.md + STATUS switched to 1.1 rules. New 1.1 sprite (`i-refresh` → `i-rescan`). Brand assets: `xcmp.ico`, NSIS images. Missing cover B (title letter ≥ 96 px). DB migration with backup: `rating`, multi-genre table, release type / label / comment tags, one forced tag re-read. Artist fallback, letter rail `#` / `?` sort, quality classes (Lossless / Hi-Res / Lossy) in Rust | 04, 08 (data), 11 | Migration on a copy of the real library; 100k numbers unchanged; rail sort test | M | No: everything after depends on it |
| **B · Sidebar + Browse** | New sidebar. Browse hub: Songs (Grouped by album in the same virtual list + Flat), Artists (Grouped + Table), Genres (Grouped + Table), Decades. Quality chips. Tab memory. Context menu order + Go to genre. Three new states | 02, 03, 12, 13 | 100k grouped scroll and sort numbers; G3 03–09, 15–17 match | L | Artists Table and Genres Table can be cut (Grouped only) |
| **C · Albums + Playlists pages** | Albums Grid / List / Split, Ctrl + scroll 7→3, 512 px thumbnails, Cover size menu. Playlists page with mosaic tiles | 05, 06 | Grid at 3 and 7 across, thumbnail cache size, G3 10–14, 18 match | M | List and Split can be cut (Grid + Ctrl scroll only) |
| **D · Detail pages** | Album, Artist, Playlist pages with the info column; Top tracks cards; Discography split | 09 | G4 01–07 match at wide, queue open, 1100 | L | Side cards (Your listening, In your playlists, Quality mix, Top artists) can be cut |
| **E · Genre + Decade pages** | Header, Albums / Songs switch, year jump row | 10 | G4 08–09 match | M | **Whole stage can be cut**: Browse strips open filtered Songs instead |
| **F · Home + Rating** | Four Home sections + first run. Rating UI: Info panel, context menu, keys 1–5, column + one-time toast | 07, 08 (UI) | G2 01–06, G3 01–02 match; rules checked against real play history | M | "Also unfinished" can be cut |
| **G · Windows integration** | Settings › General rows, tray + menu, close-to-tray, launch at sign-in, sleep timer, taskbar thumbnail buttons, Open with | 14, 15 | Manual checklist on Tarek's machine | M | Taskbar buttons (raw Win32, riskiest) and Open with (needs single instance + playing files outside the library) can move to 1.2 |
| **H · Strings + release** | CR-16 Arabic drafts (added stage by stage, finished here), RTL pass on new screens, version bump, installer | 16 | RTL screenshot per new screen; installer runs | S | No |

Cheapest useful 1.1: **A, B, C (Grid only), D (no cards), F, H**. Saves roughly a third.

## Conflicts between the package and CLAUDE.md (my default in bold)
1. **Edit tags** is in the CR-12 menu order. Tag editor is still out of scope. **Leave it out.**
2. **Manage › Duplicates** is in the CR-02 sidebar. Duplicates is V2. **Leave it out.**
3. **1.0.0 is not tagged yet** (rc.2 retest pending). **Build 1.1 on a `1.1` branch** so 1.0 fixes can still land on `main`.
4. **Forced tag re-read:** multi-genre, release type, label and comment aren't stored today, so stage A re-reads tags once. R-04 says "don't change the scanner". **Add a one-time re-read pass, scanner logic unchanged.**
5. **Media keys + Windows media overlay** are in ROADMAP §2b as 1.1 but in no CR. **Not built unless you say so.**

## Needs your answer
- **Favorites tabs** (Overview · Loved & rated · Habits) were never drawn. Options: wait for screens, or keep the 1.0 Favorites page in 1.1.
- **New dependencies** (stage G only): `tauri-plugin-single-instance` (Open with), `tauri-plugin-autostart` (launch at sign-in), Tauri's built-in `tray-icon` feature, more `windows-sys` features (taskbar buttons).
