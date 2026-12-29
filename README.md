<img width="1280" height="320" alt="XC-MP" src="https://github.com/user-attachments/assets/274b6b32-c67f-4927-b2c2-98af9c7553ae" />


XC-MP is a Windows desktop music player and library manager for large **local** collections. Add your music folders, find any track quickly, and listen to FLAC albums without gaps. No account, no streaming, no telemetry.

<img width="1918" height="1079" alt="Screenshot 2026-12-29 011555 1" src="https://github.com/user-attachments/assets/27f2a559-9c1d-48ae-99e0-69ab21c90264" />

<img width="1919" height="1079" alt="Screenshot 2026-12-29 012024 1" src="https://github.com/user-attachments/assets/5688809f-f10e-4584-bb49-b7fee8fd833f" />


## Features

- Browse by song, album, artist, genre or decade. Albums as a grid, a list or a split view.
- Playlists, smart playlists, pins, ratings, favorites and listening habits. Import and export M3U.
- Gapless playback of FLAC, ALAC, MP3, AAC, Ogg Vorbis, WAV and AIFF (AAC has a short gap between tracks). Synced lyrics from tags or `.lrc` files.
- Mini player, full-screen player, media keys, Windows media overlay, taskbar buttons, tray menu and sleep timer.
- Light and dark themes. English and Arabic, left to right and right to left.
- Your data stays yours: ratings, favorites and playlists live in a local database with a daily backup, and can be exported. XC-MP never edits your music files.

Opus, DSD, CUE sheets and multichannel files are not supported. See the known limits in the [testing notes](docs/TESTING.md).

## Run from source on Windows

Install Git, Node.js 24 and the Windows build tools for Tauri: Rust, Microsoft C++ Build Tools and WebView2 ([Tauri prerequisites](https://v2.tauri.app/start/prerequisites/#windows)).

```powershell
git clone https://github.com/Tarekgrourou/XC-MP.git
cd XC-MP
npm ci
npm run tauri dev
```

| Task | Command |
|---|---|
| Build the installer | `npm run tauri build` (written to `src-tauri/target/release/bundle/nsis/`) |
| Style, text and type checks, frontend build | `npm run build` |
| Unit tests | `node --test "scripts/tests/*.test.mjs"` |
| Rust tests | `cargo test` in `src-tauri` |

The installer is not signed, so Windows SmartScreen warns about an unknown publisher.

## How it is built

Tauri 2, Rust, React 19 and TypeScript. SQLite with FTS5 indexes the library, Symphonia decodes and CPAL plays.

- [Status](docs/STATUS.md): current version and next steps
- [Changelog](CHANGELOG.md), [roadmap](docs/ROADMAP.md), [testing notes](docs/TESTING.md)
- [Engineering guide](CLAUDE.md) and [design packages](docs/design/README.md)
