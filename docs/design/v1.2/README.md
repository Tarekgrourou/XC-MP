# Handoff: XC-MP desktop music player · 1.1.0-rc.2 fixes and 1.2 additions

**Design freeze · 2026-12-15.** In the repo this package lives in `docs/design/v1.2/`. Everything in `docs/design/` (v1.0) and `docs/design/v1.1/` stays the base: this package changes only what is listed here.

## Read this first: order of work
Agreed Dec 15 2026 (sequence A):
1. **Fix three known issues on branch `fix/rc2`** (no new features). Prompts: `prompts/RC2-FIX-PROMPTS.md`.
2. Test, build **1.1.0-rc.2**, use it on the real library for a few days, then tag **v1.1.0**.
3. **Then 1.2**, from the v1.1.0 tag, one stage per branch: P2 grid → M3 tray menu → L1 compact list → T2 taskbar card. Prompts: `prompts/BUILD-PROMPTS-1.2.md`.

The 1.1 build stays frozen: nothing from sections 2–5 of `CHANGE-REQUESTS.md` goes into rc.2.

## Design rule for everything here
Keep the existing design language, tokens, type (IBM Plex Sans), icon sprite and spacing exactly. **No new tokens.** Do not restyle anything a stage does not name. If these files and the running app disagree on a detail not specified, the app wins: ask before changing it.

## About the design files
The `.dc.html` files are HTML design references, not production code. Open one in a browser. Each needs `support.js` and the `uploads/` folder next to it (both included). Each page shows one screen at a time: use the dropdown or the arrows; the strip above the frame holds the idea, the rules and the build cost. The PNGs in `ref/` are the same screens for quick viewing.

| File | Screens | For |
|---|---|---|
| `XC-MP 1.2 - E7 Refined Components.dc.html` | 4: L1 Tight table · P2 Pinned grid · Taskbar thumbnail (3 directions) · Tray menu (3 directions) | L1, P2. The thumbnail and menu directions are exploration; the picks are in E8. |
| `XC-MP 1.2 - E8 Taskbar Card and Tray Menu.dc.html` | 6: T2 anatomy · states · in context · M3 anatomy · states · behaviour | **Chosen:** T2 Now playing card, M3 Controls menu. Source of truth for both. |

Source of truth, in order: `CHANGE-REQUESTS.md` → the viewer pages → the v1.1 and v1.0 packages.

## Files
- `CHANGE-REQUESTS.md`: bug fixes (CR-B1 to CR-B3) and 1.2 changes (CR-18 to CR-21) with rules.
- `CHANGELOG.md`: what changed from the 1.1 package.
- `prompts/`: stage prompts for Claude Code (plan first, wait for "go").
- `bugs/`: the two screenshots for the fixes (copy to `docs/bugs/`).
- `ref/`: PNGs of every screen.

## Open decisions (Tek)
1. **Drop source folder (CR-B3):** (a) visible "Dropped files" source [recommended], (b) add folder only when a folder is dropped, (c) always add the parent folder.
2. **L1 (CR-18):** Compact density next to the current 36 px rows [default in the prompt], or replace the 36 px rows.
3. Arabic strings for T2/M3 (see CR-21) are drafts for native review.
