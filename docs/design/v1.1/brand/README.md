# XC-MP 1.1 · Brand assets

Mark: **R3 Module disc, as approved**, on a white tile (T3). One colour, ink `#202124`.
Source boards in Claude Design: `XC-MP 1.1 - A4 Brand Assets` (these files), `XC-MP 1.1 - A2 Graphics` (file-type icons with the mark), `XC-MP 1.1 - A3 Module Disc` (pixel masters).

| File | Use |
|---|---|
| `xcmp.ico` | App / window / installer icon. Sizes 16, 20, 24, 32, 40, 48, 64, 256; every size is its own pixel-snapped image, not a downscale. |
| `app-icon-{16…256}.png` | Same images as PNG (Store, docs, About uses 64). |
| `tray-black.ico`, `tray-white.ico` (+ PNGs 16–32) | Tray icon. Bare mark, no tile. Use black when `SystemUsesLightTheme = 1`, white otherwise; swap on theme change. |
| `nsis-header.bmp` (150 × 57), `nsis-sidebar.bmp` (164 × 314) | NSIS installer images. Tauri: `bundle.windows.nsis.headerImage` / `sidebarImage`; `installerIcon` = `xcmp.ico`. Check against the repo config before swapping. |

Rules
- Tile: white, corner radius 22 %, 1 px border at 14 % black (2 px from 96 up). Mark inside: 16 in 20/24, 20 in 32, 24 in 40, 32 in 48, master from 64.
- 16 px app icon has no margin: the mark fills the tile.
- No splash screen. If the window paints before the library is ready: bare mark, 48 px, text-muted, centred, max 300 ms, then the S-04 skeleton.
- About lives in Settings › About.
