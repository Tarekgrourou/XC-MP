# XC-MP · Status

**The one page to open first.** Updated 2026-12-26 (1.3.0 released, M16 merged). Keep it to one screen: update it at the end of any task that changes what's below.

## Now
| | |
|---|---|
| **Current version** | **1.3.0**, released 2026-12-26 (PR #37, merge `b574e59`). Database v11. 1.2 stays at 1.2.0-rc.1 (no 1.2.0 final built). |
| **Last tag** | `v1.3.0`, on the merge `b574e59`. Before it: `v1.3.0-rc.1` (`4200cab`) and `v1.1.0` (the 1.1.0-rc.2 commit `e691d8d`). 1.2 and 1.0 were never tagged. |
| **In progress** | Nothing. On `main` after 1.3.0, not in a release yet: M16, All Music on the shared list (PR #38), sorting Songs from a column head by keyboard (PR #40), and quality counts with the Loved & rated Quality filter (branch `quality-counts`). Before it: the five-phase cleanup (PRs #33 to #37, `docs/archive/BUILD-PROMPTS-CLEANUP.md`). 1.3.0 also holds 1.4-A, 1.4-B and 1.4-C (PRs #30 to #32). |
| **Building next** | 1.4 is not decided beyond 1.4-C (`docs/ROADMAP.md` › Next). Later: Folder page (CR-31); 1.3-F leftovers ("rate" hover word, Columns on Loved & rated). |

## Next actions, in order
| # | What | Who |
|---|---|---|
| 1 | Pick what comes after 1.3.0 (`docs/ROADMAP.md` › Next) | Tek |

## Can wait
- Old 1.0 field tests (unplug, cold scan, clean-machine install): `docs/TESTING.md` › Waiting on Tek.
- Layout follow-ups that need new Rust queries (Genre / Decade About row): `docs/ROADMAP.md` › Next.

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
| `docs/verification/1.3.0/` | The release checklist and the regression results of 1.3.0 |
| `docs/ROADMAP.md` | Versions: shipped, next, later, cut |
| `docs/TESTING.md` | What's tested, what's waiting, open bugs and risks |
| `CHANGELOG.md` | What changed in each release |
| `docs/BUILD-NOTES.md` | Engineering notes per stage, commands, test hooks (for Claude Code) |
| `docs/DECISIONS.md`, `docs/LAYOUT-RULES.md` | Build decisions; layout rules R1–R7 |
| `docs/design/` | Frozen design packages: v1.0 (root), `v1.1/`, `v1.2/`, `v1.3/` |
| `docs/verification/` | Gate results per stage (screenshots: see its README) |
| `docs/research/` | R1–R6 reports |
| `docs/archive/` | Finished plans, prompts, the 1.0 bug list, roadmap rev 3, risk detail. Read only for history. |

## Git rules
- `main` is the release branch. Work happens on one short-lived branch per task, merged by PR, then deleted.
- Every release gets a tag: `v<version>` (rc builds don't need one).
