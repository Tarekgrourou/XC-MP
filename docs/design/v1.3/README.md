# Handoff: XC-MP 1.3 · list system + detail pages

**Design freeze · 2026-12-17.** In the repo this package lives in `docs/design/v1.3/`. It stacks on 1.2 → 1.1 → v1.0. Only what is listed here changes.

## Start here
1. **`FEATURES.md`**: every new section and feature, split into UI-only work and real development (backend, data, jobs, integrations), with what already exists in the code (checked against `main` 30016b5). **Read it before planning.**
2. **`CHANGE-REQUESTS.md`**: CR-22 to CR-32, the rules per page.
3. **`prompts/BUILD-PROMPTS-1.3.md`**: gated stages (plan → "go" → build → check → stop).
4. The boards and `ref/` PNGs.

Order of authority: `CHANGE-REQUESTS.md` → E17 board (detail pages) → E14 board (list rules and the other pages) → the 1.2, 1.1 and v1.0 packages. **Tokens win over any colour on a board.**

## Design rules
Keep the existing design language, IBM Plex Sans, the 1.1 icon sprite and the spacing exactly. **No new tokens.** Draw the page header and the command bar exactly as built (`command-bar.css`); don't restyle them. Lists fill the width (no caps, no empty side space). The accent colour means playback state, selection and focus only.

## Files
| File | What |
|---|---|
| `XC-MP 1.3 - E17 D1 Detail Pages.dc.html` | 24 screens: D1 anatomy, Album (top, Files, queue open, dark), Artist (top, All songs), Playlist, empty playlist, Smart playlist, **Favorites Overview / Loved & rated / Habits (redesigned)**, Genre, Decade, Most played, Recently added, Recycle Bin, Folder, plus 5 screenshots of the built app ("Built UI · reference") |
| `XC-MP 1.3 - E14 List System.dc.html` | 19 screens: pattern inventory P1–P5, Browse flat and grouped, Artists table, Genre, Album, Album peek, Albums List and Split, Artist, Playlist, All playlists, Home, Queue, Search, States. **Favorites, Genre and the detail pages here are superseded by E17.** |
| `ref/E17-*.png`, `ref/E14-*.png` | Every screen as a PNG (1440 × 1000) |
| `uploads/` + `support.js` | Needed by the .dc.html files (open in a browser; arrows switch screens) |

## Open decisions (Tek)
1. **Recycle Bin page (CR-30):** **(A) a "Removed from library" page over the existing excluded list, with Restore and no countdown [recommended]**, or (B) a real 30-day bin where the app sends files to the Windows Recycle Bin on its own schedule.
2. **"Fix tags" on Album › Files (CR-24):** **hide it until a tag editor exists, and show "Show in Explorer" [recommended]**, or build a single-album tag fix in 1.3 (a new feature: it writes tags, needs `lofty` write paths and a backup).
3. **Smart playlists (CR-27):** **keep them as the last 1.3 stage, behind their own "go" [recommended]**, or move them to 1.4. They are the largest backend item, and the rule editor isn't drawn yet.
4. **Folder page (CR-31):** **leave it in "Later" [recommended]** or build it in 1.3.
5. **Compact bar on scroll (CR-23):** a 56 px bar with cover, title and Play pins when the band leaves. It is separate from the command bar, which stays not sticky (L1.1). **Build it [recommended]** or skip it.
6. **Most played entry point:** Home › Heavy rotation "Show all" only **[recommended]**, or also the sidebar or Browse.

The approvals behind this package: E14 patterns and page map (Tek, 17 Dec: "Done"), D1 Band picked over D4·A (17 Dec), and the Favorites redesign (17 Dec: not a playlist, list system, Habits period in the bar). The Browse default columns and Home › Recently played come from the E14 decisions list, which Tek approved with the board.
