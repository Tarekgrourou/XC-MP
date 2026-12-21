# XC-MP · Status

**The one page to open first.** Updated 2026-12-21 (1.3-Q built, 1.3.0-rc.1). Keep it to one screen: update it at the end of any task that changes what's below.

## Now
| | |
|---|---|
| **Current version** | **1.2.0-rc.1** (installer `XC-MP_1.2.0-rc.1_x64-setup.exe`; 1.2.0 final not built yet). `main` holds 1.3-0 to 1.3-S (PRs #17–#25, **1.3.0-beta.8**). `1.3/sweep` holds 1.3-Q and **1.3.0-rc.1** (installer `XC-MP_1.3.0-rc.1_x64-setup.exe`), not merged yet. |
| **Last tag** | `v1.1.0`, on the 1.1.0-rc.2 commit `e691d8d`: 1.1 shipped as rc.2, no final 1.1.0 installer was built. 1.0 was never tagged (last build 1.0.0-rc.2). |
| **In progress** | 1.3 release: 1.3-Q (Queue, album peek, Albums List / Split, All playlists, Search to E14) built on `1.3/sweep`, gate 28/28 in `docs/verification/1.3-q/`, suite and checklist in `docs/verification/1.3/`. Board differences kept by Tek (21 Dec): queue icon tabs, Split "not played" blank, the "New smart playlist" button on All playlists. |
| **Building next** | After 1.3: Folder page (CR-31, Later); memoize Albums List / Split rows (heavy under 4× CPU throttle at 100k, fine at 1×); 1.3-F leftovers ("rate" hover word, Columns on Loved & rated). |

## Next actions, in order
| # | What | Who |
|---|---|---|
| 1 | Merge the `1.3/sweep` PR (1.3-Q + 1.3.0-rc.1) | Tek |
| 2 | Install 1.3.0-rc.1 (back up `%APPDATA%\com.xcmp.desktop` first: the database moves to v11) and run `docs/verification/1.3/checklist.md` (16 checks). Log failures in `docs/TESTING.md` › Open bugs | Tek |
| 3 | Native review of the Arabic drafts: `docs/i18n/ar-1.1-review.md`, `docs/i18n/ar-1.2-review.md`, and the 1.3 strings | Tek |
| 4 | Bump to 1.2.0 / 1.3.0 final, CHANGELOG, installer, tags | Claude Code |

## Can wait
- Old 1.0 field tests (unplug, cold scan, clean-machine install): `docs/TESTING.md` › Waiting on Tek.
- Layout follow-ups that need new Rust queries (per-quality counts, Genre / Decade About row): `docs/ROADMAP.md` › Next.

## Where things live
| Place | Its job | Source of truth for |
|---|---|---|
| **GitHub repo** `Tarekgrourou/XC-MP` (local `D:\Projects\XC-MP`) | Code and these docs | Everything built, tested, planned. If it isn't in the repo, it isn't decided. |
| **Claude Code sessions** | Building, one task per session | Nothing. A session ends in a commit or PR; archive it once merged. |
| **Claude Design** | Exploring UI; the **XC-MP · Idea Bank** board | Ideas (Idea Bank only). Explorations become real only as a frozen package in `docs/design/v1.x/`. |
| **Claude project "XC-MP"** (threads + project folder) | Planning, research, prompts; handoff inbox | Nothing. Decisions go into the repo. The folder is a drop zone: once a package is in `docs/design/`, its folder copy can go. |

**Flow for an idea:** Idea Bank board → picked for a version → `docs/ROADMAP.md` › Next → if it changes UI: Claude Design → frozen package in `docs/design/v1.x/` → Claude Code builds it in gated stages → `CHANGELOG.md` + tag.

## Docs map
| File | Holds |
|---|---|
| `docs/STATUS.md` | This page: now, next, where things live |
| `docs/ROADMAP.md` | Versions: shipped, next, later, cut |
| `docs/TESTING.md` | What's tested, what's waiting, open bugs and risks |
| `CHANGELOG.md` | What changed in each release |
| `docs/BUILD-NOTES.md` | Engineering notes per stage, commands, test hooks (for Claude Code) |
| `docs/DECISIONS.md`, `docs/LAYOUT-RULES.md` | Build decisions; layout rules R1–R7 |
| `docs/design/` | Frozen design packages: v1.0 (root), `v1.1/`, `v1.2/`, `v1.3/` |
| `docs/verification/` | Gate results per stage |
| `docs/research/` | R1–R6 reports |
| `docs/archive/` | Finished plans, prompts, the 1.0 bug list, roadmap rev 3, risk detail. Read only for history. |

## Git rules
- `main` is the release branch. Work happens on one short-lived branch per task, merged by PR, then deleted.
- Every release gets a tag: `v<version>` (rc builds don't need one).
