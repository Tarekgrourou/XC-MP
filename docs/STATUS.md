# XC-MP · Status

**The one page to open first.** Updated 2026-12-26 (1.3.0-rc.3 built). Keep it to one screen: update it at the end of any task that changes what's below.

## Now
| | |
|---|---|
| **Current version** | **1.3.0-rc.3** on `cleanup/5-release` (PR #37); `main` is at PR #36, `ce98a72`. Database v11. 1.2 stays at 1.2.0-rc.1 (no 1.2.0 final built). |
| **Last tag** | `v1.3.0-rc.1`, on the merge `4200cab` (same files as the commit the installer was built from). Before it: `v1.1.0` on the 1.1.0-rc.2 commit `e691d8d`. 1.2 and 1.0 were never tagged. |
| **In progress** | **Cleanup before any new feature**, five phases (`docs/archive/BUILD-PROMPTS-CLEANUP.md`). Phases 1 to 4 are merged (PRs #33 to #36). Phase 5 (docs, repository, release) is on PR #37: 1.3.0-rc.3 is built and waits for Tek's checks. 1.3.0 also holds 1.4-A, 1.4-B and 1.4-C (PRs #30 to #32). All Music on the shared list (M16) comes after 1.3.0 (decided 2026-12-26): `docs/PLAN-M16.md`. |
| **Building next** | 1.4 is not decided beyond 1.4-C (`docs/ROADMAP.md` › Next). Later: Folder page (CR-31); 1.3-F leftovers ("rate" hover word, Columns on Loved & rated). |

## Next actions, in order
| # | What | Who |
|---|---|---|
| 1 | Back up `%APPDATA%\com.xcmp.desktop`, install 1.3.0-rc.3 and run **`docs/verification/1.3.0/checklist.md`** (15 checks, riskiest first; it replaces every older list) | Tek |
| 2 | Read the Arabic texts: `docs/i18n/ar-1.1-review.md`, `ar-1.2-review.md`, `ar-1.3-review.md` (1.3 and 1.4) | Tek |
| 3 | Fix what the checks find, bump to 1.3.0, CHANGELOG, installer, on PR #37 | Claude Code |
| 4 | Merge PR #37; then the tag `v1.3.0` on the merge | Tek, then Claude Code |
| 5 | M16: All Music on the shared list (`docs/PLAN-M16.md`) | Claude Code |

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
