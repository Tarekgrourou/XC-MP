# XC-MP 1.5 · Plan

One stage = one Claude Code session = one branch and one PR. Builds are named 1.5.0-beta.N.

| # | Stage | What you get | Ids | Risk |
|---|---|---|---|---|
| 1 | **0 · Setup** | package in the repo, docs updated | | none |
| 2 | **L · Logo and file icons** | new icon everywhere, About, FLAC / MP3… icons | CR-50, 51, 52, 54, N25 | medium: file types on Windows |
| 3 | **P · Player bar and pins** | longer seek bar, output picker, pins tile, playing marker, "190 plays" fix | CR-56, 57, 59, 60, F-6, N22 | low |
| 4 | **M · Listening modes** | the menu and Ambient | CR-58, N23 | low |
| 5 | **A · Artist pictures** | the picture window, pictures everywhere | CR-55, N24 | medium: database step |
| 6 | **I1 · Setup engine** | a setup that installs, with no design | N19, N20, N21 | **high** |
| 7 | **I2 · Setup window** | the designed setup | CR-53 | low |
| 8 | **R · Release** | 1.5.0 | | |

## Why this order
- **P before M:** stage P makes the one Listening modes button, and its menu opens Mini player and Full screen. M adds Ambient to it.
- **L early:** small, visible, and it can ship alone.
- **A after P:** the pins tile and the playing marker are then ready for artist pictures.
- **Setup last:** it is the riskiest part and the one you see least. Nothing else waits for it.

## Where you can stop
After L, P, M or A, `main` is complete and can be released. If I1 doesn't work out, release without I1 and I2: the normal installer already has the new logo from stage L.

## What can go wrong
| Risk | Sign | What to do |
|---|---|---|
| The setup engine is harder than it reads | N21 tests fail after one session | Stop, release without it |
| The setup download grows too much | over 20 MB (today 7.7 MB) | Stop and tell Tek |
| The new file types reset someone's default app | N25's first check fails | Keep `XCMP.Audio` only, park the file icons |
| Windows reports a wrong device type | first step of P | Show the speaker icon and the full name |
| The database step meets a broken library | tests in N24 | Backup first, as in the earlier steps |

## What Tek does
1. Install each beta and use it for a day. Two clicks matter most in P: the output picker and the Queue button without its word.
2. After R: back up `%APPDATA%\com.xcmp.desktop`, run the new setup, run the checklist.
3. Native check of the Arabic strings.
