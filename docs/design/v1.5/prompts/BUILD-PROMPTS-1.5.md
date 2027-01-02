# XC-MP 1.5 · build prompts for Claude Code

One stage per session. Branch per stage from `main`: `1.5/<stage>`, one PR per stage, builds named **1.5.0-beta.N**.

**Order:** 0 Setup → L Logo → P Player bar and pins → M Listening modes → A Artist pictures → I1 Setup engine → I2 Setup window → R Release. `PLAN.md` says why, and where you can stop.

**Every stage:** read `CLAUDE.md`, `docs/STATUS.md`, `docs/design/v1.5/README.md`, then the ids the prompt names. Look at the named `ref/` images before planning. Plan first (files, components, Rust, strings, risks, test list) → **wait for "go"** → build → check → stop. Anything in `PARKED.md` is out.

**Every check of an app stage (P, M, A):** light and dark, English and Arabic (RTL), at 1920, 1440, 1280, 1100 and 960 px, keyboard only once, console clean, `check:styles` and `check:strings` pass. Targeted tests only. Save screenshots and numbers in `docs/verification/1.5-<stage>/` and list tests run, skipped and why.

**Never run an installer or the setup on this PC: it replaces the real app.** Test with copies of the library, never the real one.

---

## Stage 1.5-0 · Setup
```
XC-MP 1.5, stage 0: setup. No app code.

The package is in docs/design/v1.5/ (README, PLAN, CHANGE-REQUESTS, FEATURES, STRINGS, PARKED, prompts, brand, ref).
If it isn't there, stop and tell me.

1. Create branch 1.5/setup from main. Commit the package as it is.
2. CLAUDE.md › Design source of truth: 1.5 (CR-50 to CR-60) stacks on 1.4. Add the order of authority from the 1.5 README.
   Brand assets now point to docs/design/v1.5/brand/. Add: "docs/design/v1.5/PARKED.md is not scope."
3. docs/STATUS.md: it still says 1.4.0 is not tagged. Check with git (v1.4.0 should be on 0c18416) and correct it.
   Building next = 1.5, stage L.
4. docs/ROADMAP.md: add 1.5 as in progress with the stages from PLAN.md. Add the parked items worth keeping to Later.
5. docs/LAYOUT-RULES.md and docs/DECISIONS.md: add README › "Rules this package changes" where each rule is written.
6. Bump to 1.5.0-beta.0.
7. Check every repo file, component and string key named in CHANGE-REQUESTS.md, FEATURES.md and STRINGS.md against main.
   List any that are wrong. Don't fix code.
Report and stop.
```

## Stage 1.5-L · Logo and file icons (CR-50, CR-51, CR-52, CR-54, N25)
```
XC-MP 1.5, stage L. Read CHANGE-REQUESTS.md CR-50, CR-51, CR-52, CR-54 and FEATURES.md N25.
Ref: app-icon, taskbar-tray, about, about-dark, nsis-installer, nsis-uninstaller, file-icons.

Branch 1.5/logo. Plan: each file you replace, add or delete, where you searched before deleting, where the nine .ico files end up
under $INSTDIR, and the new hooks.nsh. Wait for "go".

Copy the files from docs/design/v1.5/brand/. Don't resize, recolour or regenerate any of them, and don't run `npm run icons`.
Two commits: logo, then file types.
For N25, write a small workflow that runs on GitHub only (workflow_dispatch, contents: read, no secrets): install 1.4.0, set .flac to
XCMP.Audio the way 1.4 does, install this build, and check that .flac still opens XC-MP, the nine new types are listed, no default
changed, and uninstall leaves nothing. If the .flac check fails, take the file types out of this stage and tell me.
Check here: the icon inside the built exe is the .ico from the package (compare bytes); About in light, dark, English and Arabic;
the tray on both taskbar themes; the NSIS file builds and, unpacked with 7-Zip, has the new art. Stop.
```

## Stage 1.5-P · Player bar and pins (CR-56, CR-57, CR-59, CR-60, F-6, N22)
```
XC-MP 1.5, stage P. Read CHANGE-REQUESTS.md CR-56, CR-57, CR-59, CR-60, F-6, the menu part of CR-58, and FEATURES.md N22.
Ref: bar-1920, bar-widths, bar-states, output-picker, picker-states, pins-peek, app-pins-open, playing-marker, modes-menu.

Branch 1.5/player. First, before the plan: print what cpal gives for every output on this PC (name, driver, device_type,
interface_type) and show me the title, sub line and icon each one would get by the rules in CR-57.
In the plan, show the player bar's width budget at 960, 1100, 1280, 1440 and 1920 against the table in CR-56, and the list of places
that show playing bars on a picture. Wait for "go".

Build in this order, one commit each: F-6, CR-60, CR-59, N22 with CR-57, CR-56.
The Listening modes button opens its menu with Mini player, Full screen and the artwork switch. Ambient comes in stage M: leave it out,
no disabled line.
Watch: removing the two mode buttons and the Queue word leaves dead strings, props and CSS; remove them. The artwork switch leaves
Settings › Window and keeps its saved value. Nothing may move the play button.
Measure the seek bar at the five widths with 7 and 5,037 in the queue, a 4-minute and an hour-long track, in both languages.
Test by hand: unplug the chosen device while it plays, with the picker open and closed. Stop.
```

## Stage 1.5-M · Listening modes and Ambient (CR-58, N23)
```
XC-MP 1.5, stage M. Read CHANGE-REQUESTS.md CR-58 and FEATURES.md N23.
Ref: modes-menu, modes-menu-dark, modes-menu-arabic, full-screen, settings-full-screen, ambient, ambient-warm, ambient-paused,
ambient-no-cover.

Branch 1.5/ambient. In the plan: a small table of every way in and out of Ambient and where each one returns to; how the idle timer
works beside the 3-second one in FullScreenPlayer.tsx; how the text stays readable on a white cover; how the awake request is released
in every case. Wait for "go".

Build: weight 300 of both fonts, the menu line and shortcut (Shift before the F11 check in modes.ts), Ambient, the settings group, N23.
Blur one small copy of the cover once per song. Don't animate a blur.
Check every "Done when" in CR-58 and report each by number. For the one-hour run, use a script and give memory and CPU at the start and
the end. Check the awake request with `powercfg /requests`, which needs an administrator window: give me the command to run. Stop.
```

## Stage 1.5-A · Artist pictures (CR-55, N24)
```
XC-MP 1.5, stage A. Read CHANGE-REQUESTS.md CR-55 and FEATURES.md N24.
Ref: artists-default, artists-mixed, and every picture-* image.

Branch 1.5/artist-pictures. In the plan: the v12 step and its tests; every caller of ArtistAvatar and how it gets the artist's key;
the new path in the xcart protocol and how it refuses anything that isn't in the table; the carry rule for a renamed artist;
the export format and its size with 50 pictures; how an image dropped on the artist picture avoids the normal drop.
Wait for "go".

Build in this order, one commit each: database and carry, storing and serving files, artwork colours, the avatar everywhere, the window,
hover and menus, export and restore.
Nothing may write into a music folder: add a test for it.
Show me the 12 artworks for five real artists from a copy of my library before you finish the window, so I can judge the colours.
Check every "Done when" in CR-55 and report each by number. Measure Browse › Artists scrolling before and after. Stop.
```

## Stage 1.5-I1 · Setup engine (N19, N20, N21)
```
XC-MP 1.5, stage I1: the setup engine, with no design yet. Read FEATURES.md N19, N20, N21 and PLAN.md › What can go wrong.

Branch 1.5/setup-engine. First read Tauri's installer.nsi, process.nsh and shortcuts.nsh for the CLI version in package-lock.json,
and confirm each claim in N19: /S, /UPDATE, /NS, /D, when the desktop shortcut is made, how a running app is closed.
If one is wrong, stop and tell me.
Then plan: crate layout, how the NSIS file is embedded, the command list between page and Rust, the error type, the test list.
Say if anything needs a new dependency. Wait for "go".

Build N20, then N19 with a plain unstyled page, then the workflow in N21.
Run everything that installs in GitHub Actions only. Report: each line of the N21 table with its result, the final file size,
and how long the silent install took. If the main install or update test still fails at the end of this session, stop and say so:
we then release 1.5 without the setup. Stop.
```

## Stage 1.5-I2 · Setup window (CR-53)
```
XC-MP 1.5, stage I2. Read CHANGE-REQUESTS.md CR-53 and STRINGS.md › Setup.
Look at every setup-* image before planning.

Branch 1.5/setup-window. Plan: the one layout with its two changing rows, and how the fake engine shows all ten states. Wait for "go".

Build with the fake engine first (npm run setup:dev, it installs nothing), then connect the real one.
Use brand/setup/preview.png, @1.5x and @2x as they are. Don't rebuild the picture in HTML.
Check all ten states at 100, 150 and 200 %, a very long folder path, keyboard only, reduced motion, Alt F4 while installing.
Save screenshots beside the ref images in docs/verification/1.5-setup/. Run the N21 workflow once more. Stop.
```

## Stage 1.5-R · Release
```
XC-MP 1.5, release. Branch release/1.5.0.
Run the full regression suite once. If stages I1 and I2 are in: `npm run setup:build` and the N21 workflow on that build.
Go through every "Done when" table. Update CHANGELOG, STATUS, ROADMAP, TESTING and README.
List the new Arabic strings in docs/i18n/ar-1.5-review.md.
Don't tag and don't run any installer here. Stop and give me a short checklist to run myself, starting with the backup of
%APPDATA%\com.xcmp.desktop.
```
