# XC-MP · Status

**The one page to open first.** Updated 2027-01-02 (1.4.0 tagged, 1.5 stage M built). Keep it to one screen: update it at the end of any task that changes what's below.

## Now
| | |
|---|---|
| **Current version** | **1.4.0** (2027-01-02), merged to `main` and tagged `v1.4.0`. Database v11, as in 1.3.1. `main` is at 1.5.0-beta.0. |
| **Last tag** | `v1.4.0`, on `0c18416`, the merge of the `release/1.4.0` PR. Before it: `v1.3.1`, `v1.3.0` (`b574e59`), `v1.3.0-rc.1` (`4200cab`) and `v1.1.0` (the 1.1.0-rc.2 commit `e691d8d`). 1.2 and 1.0 were never tagged. |
| **In progress** | **1.5** (`docs/design/v1.5/`, CR-50 to CR-60). Stages 0, L (logo and file icons) and P (player bar and pins) are merged. **Stage M** (Ambient) is built on `1.5/ambient`, not merged: `docs/verification/1.5-ambient/numbers.md`. |
| **Building next** | **1.5, stage A** (artist pictures, CR-55, N24) after M, prompt in `docs/design/v1.5/prompts/BUILD-PROMPTS-1.5.md`. Open from before: Folder page (CR-31); 1.3-F leftovers ("rate" hover word, Columns on Loved & rated). |

## Next actions, in order
| # | What | Who |
|---|---|---|
| 1 | Try the beta: the three lines at the end of `docs/verification/1.5-logo/numbers.md` | Tek |
| 2 | Stage M: `powercfg /requests` while Ambient plays and when paused (`docs/verification/1.5-ambient/numbers.md`, last section), then merge. From stage P: unplug the chosen output while it plays, picker open and closed (`docs/verification/1.5-player/numbers.md`, last section) | Tek |
| 3 | The next 1.5 stage, in a new session | Claude Code |
| 4 | The 1.4.0 checklist, if not run yet: no result is recorded in the repo (`docs/verification/1.4.0/checklist.md`) | Tek |
| 5 | Native review of the 1.4 Arabic (`docs/i18n/ar-1.4-review.md`) and 1.5 (`ar-1.5-review.md`) | Tek |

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
| `docs/verification/1.4.0/` | The regression results and release checklist of 1.4.0 (`1.3.1/`, `1.3.0/`: the earlier ones) |
| `docs/ROADMAP.md` | Versions: shipped, next, later, cut |
| `docs/TESTING.md` | What's tested, what's waiting, open bugs and risks |
| `CHANGELOG.md` | What changed in each release |
| `docs/BUILD-NOTES.md` | Engineering notes per stage, commands, test hooks (for Claude Code) |
| `docs/DECISIONS.md`, `docs/LAYOUT-RULES.md` | Build decisions; layout rules R1–R7 |
| `docs/design/` | Frozen design packages: v1.0 (root), `v1.1/`, `v1.2/`, `v1.3/`, `v1.4/`, `v1.5/` |
| `docs/verification/` | Gate results per stage (screenshots: see its README) |
| `docs/research/` | R1–R6 reports |
| `docs/archive/` | Finished plans, prompts, the 1.0 bug list, roadmap rev 3, risk detail. Read only for history. |

## Git rules
- `main` is the release branch. Work happens on one short-lived branch per task, merged by PR, then deleted.
- Every release gets a tag: `v<version>` (rc builds don't need one).
