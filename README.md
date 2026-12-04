# XC-MP

XC-MP is a Windows desktop music player for local music collections. Add your music folders, browse by album or artist, and search and play your library from one app.

XC-MP is currently in release-candidate testing.

## Features

- Scan local music folders and browse tracks, albums, and artists.
- Search the library with `Ctrl+K` and preview an album directly in the grid.
- Play FLAC and other common audio formats, manage the queue, and choose an output device.
- Organize music with favorites, playlists, and pins.
- Switch between the main player, mini player, and full-screen view.
- Use the interface in English or Arabic, with right-to-left layout support.

## Run from source

On Windows, install Git, Node.js, Rust with the MSVC toolchain, the Visual Studio C++ Build Tools, and Microsoft Edge WebView2 Runtime.

```powershell
git clone https://github.com/Tarekgrourou/XC-MP.git
cd XC-MP
npm.cmd ci
npm.cmd run tauri dev
```

The first run may take a few minutes while Rust compiles. Once XC-MP opens, select **Add folder** and choose a folder containing music.

## Build the Windows installer

```powershell
npm.cmd run tauri build
```

The NSIS installer is generated under `src-tauri/target/release/bundle/nsis/`.

## Project structure

| Path | What it contains |
| --- | --- |
| `src/` | React and TypeScript interface |
| `src-tauri/` | Tauri and Rust backend for scanning, search, and playback |
| `docs/design/` | Design reference |
| `docs/verification/` | Test results and release checks |

XC-MP uses SQLite for the library index, Symphonia for audio decoding, and cpal for audio output.

## Project status

See the [current build status](docs/STATUS.md) and [known issues](docs/ISSUES.md).
