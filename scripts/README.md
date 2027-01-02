# Scripts

| What | Files |
|---|---|
| Build | `build-tokens`, `export-icons`, `copy-fonts` (`npm run gen`), `check-styles`, `check-strings` |
| Unit tests | `tests/`: `node --test scripts/tests/*.test.mjs` |
| Test library | `testlib/` (100,000 generated files) |
| Speed | `bench-webview` (`npm run bench:webview`), `make-playlist`, `cleanup-3-measure` with `ui-probe.ps1` |
| Gates in the real app | `*-gate.mjs`, on `webview-cdp.mjs`. How to run each one is in its first lines. They need the bench build and a **copy** of a library |
| `archive/` | Gates of finished stages (1.0, 1.1, layout). Not maintained: many look for elements that are gone. Kept as a record of what was checked |

The app under test opens behind the other windows and never takes the focus (`XCMP_BACKGROUND`, see `docs/BUILD-NOTES.md`), on a debug build and on a bench build. An older or normal build ignores this.

Two gates can run side by side when `XCMP_PORT` gives each its own port; more than two overload the computer and fail at random.
