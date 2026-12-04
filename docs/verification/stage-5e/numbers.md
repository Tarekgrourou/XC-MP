# Stage 5E gate: Settings, Language & region + Arabic, Clear artwork cache

Release bench build (`tauri build --no-bundle --config src-tauri/tauri.bench.conf.json`), throwaway database (copy of
the 100k `scanbench collections` library), 2026-12-03. Raw output: `gate.json` (scripts/stage5e-gate.mjs) and
`strings-audit.json` (scripts/stage5e-strings.mjs). Times are measured inside the page from the click until the
condition holds plus two frames (painted).

## Numbers
| Measure | Result |
|---|---|
| Open Settings (5 runs) | median 20.5 ms, max 21.2 ms |
| Switch category (7 categories) | median 19.5 ms, max 29.9 ms |
| Theme change from the row (light → dark repaint) | 43.7 ms |
| Language switch English → Arabic (remount, mirrored, Arabic painted) | 108 ms; Settings stays open on Language & region |
| Clear artwork cache (284.3 KB, 2 thumbnail sizes) | 16.6 ms to the in-row result |
| Queue-end setting reaches prefs and engine | yes (`queueEnd: repeat`) |
| Esc closes Settings | yes |
| Rust queue tests (incl. `queue_end_setting_wraps_without_repeat`) | 9 / 9 pass |
| check-strings | 67 files clean; ar.ts 628 keys = en.ts, 58 plurals × 6 forms, placeholders match |

## Arabic plurals (`src.tracks`, live catalogue)
| n | Western digits | Arabic-Indic digits |
|---|---|---|
| 0 | لا أغاني | لا أغاني |
| 1 | أغنية واحدة | أغنية واحدة |
| 2 | أغنيتان | أغنيتان |
| 3 / 10 | 3 أغانٍ / 10 أغانٍ | ٣ أغانٍ / ١٠ أغانٍ |
| 11 / 99 | 11 أغنية / 99 أغنية | ١١ أغنية / ٩٩ أغنية |
| 100 / 101 / 1000 | 100 أغنية / 101 أغنية / 1,000 أغنية | ١٠٠ / ١٠١ / ١٬٠٠٠ أغنية |

Dates (board sample 6 Oct 2023), dmy / mdy / ISO: `6 أكتوبر 2023` / `أكتوبر 6، 2023` / `2023-10-06`, and the same with
Arabic-Indic digits. Times (4:36), format badges, years, sizes and kHz stay Western.

Detect text direction: a Latin title in the RTL interface computes `ltr` with the setting on, `rtl` with it off.

## String audit (pseudo-locale, S-01 to S-10)
Every catalogue string wrapped in ⟦ ⟧; anything visible without the marks is hard-coded. Remaining, all accepted:
keyboard shortcuts (Ctrl K, Alt ←, Space), format badges, metadata (titles, names, paths). Health chip per state:
S-01 hidden; S-02 busy (accent, "Scanning… 32%"); healthy ok (green); S-03, S-06, S-08, S-09 warning (amber).
Remove source uses the in-app confirm: Esc keeps the source, Confirm removes it.

## Screenshots
- Settings, English light 1440: `settings-1…7-*-1440-light.png`; dark: `settings-appearance-1440-dark.png`,
  `settings-audio-1440-dark.png`; 1100: `settings-appearance-1100-dark.png`.
- Arabic RTL light 1440, every category: `settings-ar-1…7-1440-light.png`; dark 1440 and 1100: `settings-ar-language-*-dark.png`.
- All Music in Arabic with Arabic-Indic digits: `all-music-ar-arabic-digits-1440.png`; detect direction off: `all-music-ar-detect-off-1440.png`.
- Artwork cache before / after: `settings-cache-*-1440.png`.
- String audit per state: `audit-*.png`.

## Not built
- Customize Home: cut. In the prototype the button opens the Settings › Home group, which is deferred to v1.1; a
  Home-page version has no frozen design (change request).
- Settings search, profiles, import / export: not in the v1 Settings scope (decided 2026-12-03).
