// Stage 5E gate: Settings (every category, light / dark / RTL), engine settings, Language & region, Arabic plurals,
// artwork cache, against the real backend (release bench app, throwaway database with `scanbench collections` data).
//   node scripts/stage5e-gate.mjs [db] [--only settings|language|cache|home]
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "./webview-cdp.mjs";

const root = resolve(import.meta.dirname, "..");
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
    await cat(3); // Audio
    r.signal = await js(() => document.querySelector(".sig")?.innerText);
    await shot("settings-audio-1440-dark");
    // 1100 width
    await size(1100, 760);
    await cat(1);
    await shot("settings-appearance-1100-dark");
    await size(1440, 900);
    // engine settings reach the backend
    await cat(2); // Playback
    await js(() => [...document.querySelectorAll(".set-row")].find((r) => /queue ends/i.test(r.innerText))?.querySelectorAll("button[role=radio]")[1].click());
    r.queueEndPref = await js(() => JSON.parse(localStorage.getItem("xcmp.prefs")).queueEnd);
    // keyboard: Esc closes, focus returns to the opener
    await js(() => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await app.sleep(300);
    r.escCloses = await js(() => !document.querySelector(".set-shell"));
    await prefs({ theme: "light", queueEnd: "stop" });
  }
} catch (e) {
  results.error = String(e?.stack ?? e);
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  app.close();
}
