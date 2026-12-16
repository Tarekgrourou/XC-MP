# XC-MP · Status

**The one page to open first.** Updated 2026-12-16. Keep it to one screen: update it at the end of any task that changes what's below.

## Now
| | |
|---|---|
| **Current version** | **1.2.0-rc.1**, in [PR #12](https://github.com/Tarekgrourou/XC-MP/pull/12) (branch `1.2/final`). `main` is at 1.2.0-beta.0 and lacks L1 Compact density and T2 taskbar card until #12 merges. |
| **Last tag** | `v1.1.0` (on the 1.1.0-rc.2 commit `e691d8d`). 1.0 was never tagged. |
| **In progress** | Releasing 1.2. |
| **Building next** | Not decided. Candidates in `docs/ROADMAP.md` › Next. |

## Next actions, in order
| # | What | Who |
|---|---|---|
| 1 | Merge PR #12 into `main` | Tek |
| 2 | Install 1.2.0-rc.1 (back up `%APPDATA%\com.xcmp.desktop` first) and run `docs/verification/1.2/checklist.md` (27 checks). Log failures in `docs/TESTING.md` › Open bugs | Tek |
| 3 | Native review of the Arabic drafts: `docs/i18n/ar-1.1-review.md`, `docs/i18n/ar-1.2-review.md` | Tek |
| 4 | Bump to 1.2.0, CHANGELOG, tag `v1.2.0`, delete `1.2/l1`, `1.2/t2`, `dev-1.2`, `1.2/final` | Claude Code |
| 5 | Pick what 1.3 is from the Idea Bank and `docs/ROADMAP.md` › Next | Tek |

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
| `docs/design/` | Frozen design packages: v1.0 (root), `v1.1/`, `v1.2/` |
| `docs/verification/` | Gate results per stage |
| `docs/research/` | R1–R6 reports |
| `docs/archive/` | Finished plans, prompts, the 1.0 bug list, roadmap rev 3, risk detail. Read only for history. |

## Git rules
- `main` is the release branch. Work happens on one short-lived branch per task, merged by PR, then deleted.
- Every release gets a tag: `v<version>` (rc builds don't need one).
