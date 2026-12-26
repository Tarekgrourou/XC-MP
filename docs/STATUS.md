# XC-MP · Status

**The one page to open first.** Updated 2026-12-26 (cleanup phase 4 built). Keep it to one screen: update it at the end of any task that changes what's below.

## Now
| | |
|---|---|
| **Current version** | **1.3.0-rc.2** on `main` (last merge: PR #35, `248f4c9`), database v11. 1.2 stays at 1.2.0-rc.1 (no 1.2.0 final built). |
| **Last tag** | `v1.3.0-rc.1`, on the merge `4200cab` (same files as the commit the installer was built from). Before it: `v1.1.0` on the 1.1.0-rc.2 commit `e691d8d`. 1.2 and 1.0 were never tagged. |
| **In progress** | **Cleanup before any new feature**, five phases (`docs/BUILD-PROMPTS-CLEANUP.md`). Phases 1 to 3 are merged (PRs #33, #34, #35). Phase 4 (consistency and dead code) is built on `cleanup/4-consistency` and waits for review; the version number is still 1.3.0-rc.2. Its last item, All Music on the shared list (M16), waits for a decision: `docs/PLAN-M16.md`. 1.4-A, 1.4-B and 1.4-C are merged (PRs #30, #31, #32). 1.3.0 final waits for the cleanup. |
| **Building next** | 1.4 is not decided beyond 1.4-C (`docs/ROADMAP.md` › Next). Later: Folder page (CR-31); 1.3-F leftovers ("rate" hover word, Columns on Loved & rated). |

## Next actions, in order
| # | What | Who |
|---|---|---|
| 1 | Back up `%APPDATA%\com.xcmp.desktop`, install 1.3.0-rc.2 and do the phase 2 checks (`docs/BUILD-PROMPTS-CLEANUP.md` › Phase 2 › Tek checks). Then the phase 3 check (start a full rescan, then browse, search, rate and play while it runs) and the phase 4 checks (same file › Phase 4 › Tek checks). Review and merge the phase 4 PR, decide on `docs/PLAN-M16.md`, and start phase 5 | Tek |
| 2 | With 1.3.0-rc.2 installed (back up `%APPDATA%\com.xcmp.desktop` first: the database moves to v11), run `docs/verification/1.3/checklist.md` (16 checks). Log failures in `docs/TESTING.md` › Open bugs | Tek |
| 3 | Native review of the Arabic drafts: `docs/i18n/ar-1.1-review.md`, `docs/i18n/ar-1.2-review.md`, and the 1.3 and 1.4 strings | Tek |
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
| `docs/BUILD-PROMPTS-CLEANUP.md` | The five cleanup phases: prompts, rules, gates |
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
