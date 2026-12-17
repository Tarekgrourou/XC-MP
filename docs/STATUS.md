# XC-MP · Status

**The one page to open first.** Updated 2026-12-17 (1.3-A built). Keep it to one screen: update it at the end of any task that changes what's below.

## Now
| | |
|---|---|
| **Current version** | **1.2.0-rc.1** on `main` (merged 2026-12-16). Installer `XC-MP_1.2.0-rc.1_x64-setup.exe`. `main` is at **1.3.0-beta.1** (Stage 1.3-L, PR #18 merged). `1.3/detail` is at **1.3.0-beta.2** (Stage 1.3-D, PR #19, open); `1.3/versions` (on top of it) is at **1.3.0-beta.3** (Stage 1.3-A). |
| **Last tag** | `v1.1.0`, on the 1.1.0-rc.2 commit `e691d8d`: 1.1 shipped as rc.2, no final 1.1.0 installer was built. 1.0 was never tagged (last build 1.0.0-rc.2). |
| **In progress** | Releasing 1.2. Stage 1.3-D (D1 band, sections, compact bar) on `1.3/detail` (PR #19, open). Stage 1.3-A (Album › Other versions + Files, read-only, no Fix tags) built on `1.3/versions`, gate 30/30 in `docs/verification/1.3-a/`; waiting for review. |
| **Building next** | **1.3 = list system + detail pages** (Design freeze 1.3 · 2026-12-17, CR-22–CR-32, `docs/design/v1.3/`). Stages in `docs/design/v1.3/prompts/BUILD-PROMPTS-1.3.md`; next is 1.3-F (Favorites redesign) after 1.3-D and 1.3-A merge. |

## Next actions, in order
| # | What | Who |
|---|---|---|
| 1 | Install 1.2.0-rc.1 (back up `%APPDATA%\com.xcmp.desktop` first) and run `docs/verification/1.2/checklist.md` (27 checks). Log failures in `docs/TESTING.md` › Open bugs | Tek |
| 2 | Native review of the Arabic drafts: `docs/i18n/ar-1.1-review.md`, `docs/i18n/ar-1.2-review.md` | Tek |
| 3 | Bump to 1.2.0, CHANGELOG, build the installer, tag `v1.2.0` | Claude Code |
| 4 | Answer the four open decisions left in `docs/design/v1.3/README.md` (Recycle Bin A/B, Smart playlists, Folder page, Most played entry). Decided: compact bar built, Fix tags hidden | Tek |
| 5 | Retarget PR #19 (`1.3/detail`) to `main` and merge it, review `1.3/versions` (1.3-A), then say "go" on Stage 1.3-F | Tek |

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
