# 1.5 stage P: player bar and pins (CR-56, CR-57, CR-59, CR-60, F-6, N22) · 2027-01-02

`scripts/player-15p-gate.mjs`, in the real app on a copy of a real library (5,033 tracks), English and Arabic, light and dark: **105 of 105**. Every check is in `results.json`.

## Seek bar (px)
Repeat one on. Measured at 13 widths from 960 to 1920; nothing overlaps at any of them.

| Window | Accept | 7 in the queue | 7, an hour | 5,037 | 5,037, an hour (EN / AR) | Now playing, worst case |
|---|---|---|---|---|---|---|
| 1920 | 900 | 1025 / 1010 | 989 / 974 | 1000 / 985 | **964 / 950** | 260 |
| 1440 | 480 | 545 / 530 | 509 / 494 | 520 / 505 | **484 / 480** | 260 / 250 |
| 1280 | 380 | 429 | 393 | 404 | **380** | 248 |
| 1100 | 280 | 305 | 280 | 280 | **280** | 184 |
| 960 | 190 | 201 | 190 | 190 | **190** | 150 |

The volume slider never had to give way (88, 72, 56). The play button stays within 0.2 px when shuffle, repeat or the output changes, and when the output is lost. The times keep the room of the whole length, so passing time doesn't move it either. Below 1920 it can move when the song or the number of digits in the queue changes.

## The rest
| Part | Checked |
|---|---|
| Picker (CR-57, N22) | This PC's four outputs: titles, types, icons. Keys, focus, choosing, Esc. Made-up outputs: looking, none, seven, two with the same name, a long name, unplugged, one that comes and goes while open |
| Modes (CR-58, stage P part) | Mini player and Full screen from the menu and by key; the switch saves, and works with nothing playing |
| Covers (CR-60) | Albums grid, list and split, Favorites: white bars over the whole cover, still when paused. Browse, the queue and the pins were checked by hand |
| Pins (CR-59) | 4, 5 and 20 pins: the last tile, Show less, focus |
| F-6 | "99,999 plays" and "99,999 تشغيل" on one line |

Also run: 171 Rust tests, clippy (nothing new), 73 unit tests, `tsc`, `check:styles`, `check:strings`, `rest-14r-gate` (11 of 11, updated for the new menu).

Not run: the 100k benchmark, `modes-gate` (it measures on the 100k library; the modes themselves didn't change) and the full regression suite. `player-14p-gate` describes the 1.4 bar and is replaced by this one.

## Decided while building
- **Lost output in Arabic:** the output button stands beside the transport there, so "لا مخرج" takes its room from the volume, not the seek bar; otherwise the play button would move. Under 1280 the slider is hidden for that time; mute and the wheel stay.
- **The type comes from Windows' own record** (read only): the audio library reports HDMI and some others as unknown. The PRO X 2 headset shows a speaker, because Windows calls it "Speakers".
- **The last pinned tile** appears from 7 pins at the normal sidebar width (three columns), from 5 in a narrow one (two).

## For Tek, by hand
Choose an output, play, unplug it: once with the picker closed, once with it open. Expect a pause, "No output" in the bar, and the device first in the list with "Disconnected". Plug it in again and choose it.
