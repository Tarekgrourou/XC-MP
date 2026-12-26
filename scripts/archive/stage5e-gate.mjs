// Stage 5E gate: Settings (every category, light / dark / RTL), engine settings, Language & region, Arabic plurals,
// artwork cache, against the real backend (release bench app, throwaway database with `scanbench collections` data).
//   node scripts/stage5e-gate.mjs [db] [--only settings|language|cache|home]
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const out = resolve(root, "docs/verification/stage-5e");
mkdirSync(out, { recursive: true });
const gateDir = String.raw`C:\Users\Tarek\AppData\Local\Temp\xcmp-gate`;
const dbPath = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : resolve(gateDir, "gate5e.db");
if (!process.argv[2] || process.argv[2].startsWith("--")) {
  for (const ext of ["", "-wal", "-shm"]) rmSync(dbPath + ext, { force: true });
  copyFileSync(resolve(gateDir, "d5.db"), dbPath);
}
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : "";
const want = (part) => !only || only === part;
const results = {};

const app = await launch({ exe, env: { XCMP_DB: dbPath } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const size = (width, height) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const shot = async (name) => {
  await app.sleep(500);
  await app.screenshot(resolve(out, `${name}.png`));
};
const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
const go = (page, init) => js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
/** Time from a click to a condition, measured inside the page (two frames after the condition holds = painted). */
const timed = (clickSel, cond) =>
  js(async (clickSel, cond) => {
    const t0 = performance.now();
    document.querySelector(clickSel).click();
    const f = new Function(`return (${cond})`);
    while (!f()) await new Promise((r) => requestAnimationFrame(r));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return Math.round((performance.now() - t0) * 10) / 10;
  }, clickSel, cond);
const openSettings = () => timed(".titlebar button[aria-label=Settings]", "!!document.querySelector('.set-shell')");
const cat = (i) => js((i) => document.querySelectorAll(".set-cat")[i].click(), i);
const close = () => js(() => document.querySelector(".xc-dialog .xc-dialog-head button")?.click());

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await prefs({ theme: "light", lang: "en", accent: "cobalt", density: "balanced", panelOpen: true, panelTab: "queue" });
  await size(1440, 900);
  // something playing, so the signal path has a source
  await go("all-music");
  await app.until("document.querySelectorAll('.tm-row[id^=tm-row-]').length > 8", 30_000);
  await js(() => document.querySelector(".tm-row[id^=tm-row-]").dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  await app.sleep(1500);

  if (want("settings")) {
    const r = (results.settings = { openMs: [], catMs: [] });
    for (let i = 0; i < 5; i++) {
      r.openMs.push(await openSettings());
      await close();
      await app.sleep(300);
    }
    await openSettings();
    const n = await js(() => document.querySelectorAll(".set-cat").length);
    r.categories = await js(() => [...document.querySelectorAll(".set-cat")].map((b) => b.innerText));
    for (let i = 0; i < n; i++) {
      r.catMs.push(await timed(`.set-cat:nth-child(${i + 1})`, `document.querySelector('.set-cat:nth-child(${i + 1})').getAttribute('aria-current') === 'page'`));
      await shot(`settings-${i + 1}-${(r.categories[i] ?? "").toLowerCase().replace(/[^a-z]+/g, "-")}-1440-light`);
    }
    // a pref change: theme to dark through the row, time to repaint
    await cat(1);
    r.themeMs = await timed(".set-row .xc-seg button:nth-child(2)", "document.documentElement.dataset.theme === 'dark'");
    r.modifiedDot = await js(() => document.querySelectorAll(".set-dot").length);
    await shot("settings-appearance-1440-dark");
    await cat(4); // Audio
    r.signal = await js(() => document.querySelector(".sig")?.innerText);
    await shot("settings-audio-1440-dark");
    // 1100 width
    await size(1100, 760);
    await cat(1);
    await shot("settings-appearance-1100-dark");
    await size(1440, 900);
    // engine settings reach the backend
    await cat(3); // Playback
    await js(() => [...document.querySelectorAll(".set-row")].find((r) => /queue ends/i.test(r.innerText))?.querySelectorAll("button[role=radio]")[1].click());
    r.queueEndPref = await js(() => JSON.parse(localStorage.getItem("xcmp.prefs")).queueEnd);
    // keyboard: Esc closes, focus returns to the opener
    await js(() => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await app.sleep(300);
    r.escCloses = await js(() => !document.querySelector(".set-shell"));
    await prefs({ theme: "light", queueEnd: "stop" });
  }

  if (want("language")) {
    const r = (results.language = {});
    await prefs({ theme: "light", lang: "en", digits: "western", dateFormat: "dmy", dirMode: "auto", detectDir: true });
    await openSettings();
    const langIdx = await js(() => [...document.querySelectorAll(".set-cat")].findIndex((b) => /language/i.test(b.innerText)));
    await cat(langIdx);
    await shot("settings-language-1440-light-en");
    // switch to Arabic through the row's menu: click → interface mirrored, Arabic text painted, Settings still open
    await js(() => document.querySelector(".set-body .tm-tbtn").click());
    await app.until("!!document.querySelector('[role=menu]')", 5000);
    assert(await js(() => {
      const item = document.querySelector("[role=menu] [role^=menuitem]:nth-child(2)");
      const { x, y, width, height } = item.getBoundingClientRect();
      return item.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    }), "Settings must not cover its menu options");
    r.switchMs = await timed("[role=menu] [role^=menuitem]:nth-child(2)",
      "document.documentElement.dir === 'rtl' && /[\u0600-\u06FF]/.test(document.querySelector('.set-body-title')?.innerText ?? '')");
    r.afterSwitch = await js(() => ({ dir: document.documentElement.dir, lang: document.documentElement.lang,
      open: !!document.querySelector(".set-shell"), cat: document.querySelector(".set-cat[aria-current=page]")?.innerText }));
    const cats = await js(() => document.querySelectorAll(".set-cat").length);
    for (let i = 0; i < cats; i++) {
      await cat(i);
      await shot(`settings-ar-${i + 1}-1440-light`);
    }
    await prefs({ theme: "dark" });
    await cat(langIdx);
    await shot("settings-ar-language-1440-dark");
    await size(1100, 760);
    await shot("settings-ar-language-1100-dark");
    await size(1440, 900);
    // plurals: all six Arabic categories, Western and Arabic-Indic digits
    const ns = [0, 1, 2, 3, 10, 11, 99, 100, 101, 1000];
    r.plurals = {};
    for (const digits of ["western", "arabic"]) {
      await prefs({ digits });
      await app.sleep(200);
      r.plurals[digits] = await js((ns) => ns.map((n) => `${n} → ${window.__xcmpT("src.tracks", { n })}`), ns);
    }
    // dates: each order, both digit settings (the board's sample date)
    r.dates = {};
    for (const digits of ["western", "arabic"]) {
      await prefs({ digits });
      await app.sleep(200);
      r.dates[digits] = await js(() => ["dmy", "mdy", "iso"].map((o) => window.__xcmpFormatDate(new Date(2023, 9, 6).getTime(), o)));
    }
    // All Music in Arabic with Arabic-Indic digits: counts follow the setting, times and formats stay Western
    await close();
    await prefs({ theme: "light", digits: "arabic" });
    await go("all-music");
    await app.until("document.querySelectorAll('.tm-row[id^=tm-row-]').length > 8", 30_000);
    await shot("all-music-ar-arabic-digits-1440");
    r.allMusic = await js(() => ({
      count: document.querySelector(".pg-count, .tm-count, [class*=count]")?.innerText,
      time: document.querySelector(".tm-row[id^=tm-row-] .tm-time, .tm-row[id^=tm-row-] [data-col=time]")?.innerText,
    }));
    // metadata direction: a Latin title keeps LTR inside the RTL interface; off = follows the interface
    const titleDir = () => js(() => getComputedStyle(document.querySelector(".tm-row[id^=tm-row-] [dir=auto]")).direction);
    r.detectOn = await titleDir();
    await prefs({ detectDir: false });
    r.detectOff = await titleDir();
    await shot("all-music-ar-detect-off-1440");
    await prefs({ lang: "en", digits: "western", detectDir: true, theme: "light" });
  }

  if (want("cache")) {
    const r = (results.cache = {});
    await go("albums");
    await app.sleep(6000); // visible cards make thumbnails
    await openSettings();
    const libIdx = await js(() => [...document.querySelectorAll(".set-cat")].findIndex((b) => /library/i.test(b.innerText)));
    await cat(libIdx);
    await app.sleep(300);
    const row = () => js(() => [...document.querySelectorAll(".set-row")].find((r) => /artwork cache/i.test(r.innerText))?.innerText);
    r.before = await row();
    await shot("settings-cache-before-1440");
    r.clearMs = await js(async () => {
      const b = [...document.querySelectorAll(".set-row")].find((r) => /artwork cache/i.test(r.innerText)).querySelector("button");
      const t0 = performance.now();
      b.click();
      while (!/cleared/i.test(b.closest(".set-row").innerText)) await new Promise((r) => requestAnimationFrame(r));
      return Math.round((performance.now() - t0) * 10) / 10;
    });
    r.after = await row();
    await shot("settings-cache-after-1440");
    await close();
  }
} catch (e) {
  results.error = String(e?.stack ?? e);
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  app.close();
}
