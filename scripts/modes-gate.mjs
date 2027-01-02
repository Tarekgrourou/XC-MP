// Listening modes gate: full-screen player and mini player window, against the real backend (release bench app,
// throwaway copy of the 100k `scanbench collections` database).
//   node scripts/modes-gate.mjs [--only fs|mini]
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "./webview-cdp.mjs";

const root = resolve(import.meta.dirname, "..");
const exe = resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe"));
const out = resolve(root, "docs/verification/listening-modes");
mkdirSync(out, { recursive: true });
const gateDir = process.env.XCMP_WORK ?? String.raw`C:\Users\Tarek\AppData\Local\Temp\xcmp-gate`; // holds d5.db: a 100k library after `scanbench collections`
const dbPath = resolve(gateDir, "modes.db");
for (const ext of ["", "-wal", "-shm"]) rmSync(dbPath + ext, { force: true });
copyFileSync(resolve(gateDir, "d5.db"), dbPath);
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : "";
const want = (part) => !only || only === part;
const results = {};

/** Working set (MB) and total CPU seconds of the app and its WebView2 processes. */
function usage() {
  const ps = String.raw`
$app = Get-Process xcmp -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $app) { '{}'; exit }
$all = @($app.Id)
$q = @($app.Id)
while ($q.Count) { $p = $q[0]; $q = $q[1..$q.Count]; $kids = (Get-CimInstance Win32_Process -Filter "ParentProcessId=$p").ProcessId; foreach ($k in $kids) { $all += $k; $q += $k } }
$procs = Get-Process -Id $all -ErrorAction SilentlyContinue
@{ mb = [math]::Round(($procs | Measure-Object WorkingSet64 -Sum).Sum / 1MB, 1); cpu = [math]::Round(($procs | Measure-Object CPU -Sum).Sum, 2); n = $procs.Count } | ConvertTo-Json -Compress`;
  return JSON.parse(execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8" }).trim() || "{}");
}
/** Wait (up to 30 s) until the app is quiet: < 15 % of one core over 3 s. While a track plays the table row's
 *  equalizer animation keeps the GPU process near 30 %, so this mostly caps out (see numbers.md). */
async function settle() {
  const t0 = Date.now();
  let s;
  do s = await sample(3000);
  while (s.cpuPct >= 15 && Date.now() - t0 < 30_000);
  return Math.round((Date.now() - t0) / 1000);
}
/** CPU % of one core over `ms`, and working set at the end. */
async function sample(ms) {
  const a = usage();
  await new Promise((r) => setTimeout(r, ms));
  const b = usage();
  return { mb: b.mb, procs: b.n, cpuPct: Math.round(((b.cpu - a.cpu) / (ms / 1000)) * 1000) / 10 };
}

const app = await launch({ exe, env: { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(gateDir, `wv2-modes-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const size = (pg, width, height) => pg.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const shot = async (pg, name) => {
  // full screen: wake the controls (they fade after 3 s) unless the shot is of the idle state
  // (CDP mouse moves do not reach the full-screen dialog in the release app; a Shift key press counts as input too)
  if (pg === app && !name.endsWith("idle")) await key("Shift");
  await app.sleep(500);
  if (pg === app) (results.shotState ??= {})[name] = await js(() => { const d = document.querySelector("dialog.fs"); return d ? `idle=${d.dataset.idle ?? "-"} top=${getComputedStyle(d.querySelector(".fs-top")).opacity} focus=${document.activeElement?.className} hasFocus=${document.hasFocus()} vis=${document.visibilityState}` : "no dialog"; });
  await pg.screenshot(resolve(out, `${name}.png`));
};
const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
const win = (cmd, label = "main") => app.invoke(`plugin:window|${cmd}`, { label }).catch((e) => `error: ${e.message ?? e}`);
const key = (k, init = {}) => js((k, init) => (document.querySelector("dialog.fs") ?? document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init })), k, init);
const pos = () => js(() => document.querySelector(".pb-time")?.innerText);

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await prefs({ theme: "light", lang: "en", accent: "cobalt", panelOpen: true, panelTab: "queue", lmLast: "fs", lmArtLast: true, miniTop: true });
  await size(app, 1440, 900);
  await js(() => window.__xcmpNavigate("all-music"));
  await app.until("document.querySelectorAll('.tm-row[id^=tm-row-]').length > 8", 30_000);
  await js(() => document.querySelector(".tm-row[id^=tm-row-]").dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  await app.until("!!document.querySelector('.pb-art:not([disabled])')", 10_000);
  await app.sleep(2000);

  if (want("fs")) {
    const r = (results.fs = {});
    // open from the play-bar artwork (last mode = full screen): click → dialog painted
    r.openMs = await js(async () => {
      const t0 = performance.now();
      document.querySelector(".pb-art").click();
      while (!document.querySelector("dialog.fs[open]")) await new Promise((r) => requestAnimationFrame(r));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return Math.round((performance.now() - t0) * 10) / 10;
    });
    await app.sleep(800);
    r.osFullscreen = await win("is_fullscreen");
    r.focus = await js(() => document.activeElement?.getAttribute("aria-label"));
    r.text = await js(() => document.querySelector(".fs-meta")?.innerText);
    await size(app, 1440, 900);
    await shot(app, "fs-1440-light");
    // idle: controls fade after 3 s without input
    r.beforeIdle = await js(() => ({ dialog: !!document.querySelector("dialog.fs[open]"), top: !!document.querySelector(".fs-top") }));
    await app.sleep(3600);
    r.afterIdle = await js(() => ({ dialog: !!document.querySelector("dialog.fs[open]"), top: !!document.querySelector(".fs-top"), track: document.querySelector(".pb-title")?.innerText }));
    r.idle = await js(() => ({ idle: document.querySelector(".fs")?.dataset.idle === "true", opacity: getComputedStyle(document.querySelector(".fs-top")).opacity, cursor: getComputedStyle(document.querySelector(".fs")).cursor }));
    await shot(app, "fs-1440-light-idle");
    await js(() => document.querySelector("dialog.fs").dispatchEvent(new PointerEvent("pointermove", { bubbles: true })));
    // L / Q side panels
    await key("l");
    await app.sleep(600);
    r.lyricsPanel = await js(() => document.querySelector(".fs")?.dataset.side);
    await shot(app, "fs-1440-light-lyrics");
    await key("q");
    await app.sleep(600);
    r.queuePanel = await js(() => ({ side: document.querySelector(".fs")?.dataset.side, rows: document.querySelectorAll(".fs-queue-row").length }));
    await shot(app, "fs-1440-light-queue");
    await key("q");
    // dark, Arabic, 1100
    await prefs({ theme: "dark" });
    await shot(app, "fs-1440-dark");
    await prefs({ lang: "ar" });
    await app.until("document.documentElement.dir === 'rtl' && !!document.querySelector('dialog.fs[open]')", 5000).catch(() => {});
    r.afterLangSwitch = await js(() => ({ open: !!document.querySelector("dialog.fs[open]"), dir: document.documentElement.dir }));
    if (!r.afterLangSwitch.open) await js(() => document.querySelector(".pb-art").click());
    await shot(app, "fs-1440-dark-ar");
    await prefs({ lang: "en", theme: "light" });
    if (!(await js(() => !!document.querySelector("dialog.fs[open]")))) await js(() => document.querySelector(".pb-art").click());
    await size(app, 1100, 760);
    await shot(app, "fs-1100-light");
    r.titleClass1100 = await js(() => document.querySelector(".fs-title")?.className);
    await size(app, 1440, 900);
    // playback keeps going; Esc exits Windows full screen and returns focus to the artwork
    const p0 = await js(() => document.querySelector(".fs-time")?.innerText);
    await app.sleep(2000);
    r.position = [p0, await js(() => document.querySelector(".fs-time")?.innerText)];
    r.cpuInFullScreen = await sample(5000);
    await key("Escape");
    await app.sleep(800);
    r.afterEsc = { open: await js(() => !!document.querySelector("dialog.fs")), osFullscreen: await win("is_fullscreen"), focus: await js(() => document.activeElement?.className) };
    // F11 toggles
    await js(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "F11", bubbles: true, cancelable: true })));
    await app.sleep(500);
    r.f11Opens = await js(() => !!document.querySelector("dialog.fs[open]"));
    await js(() => document.querySelector("dialog.fs").dispatchEvent(new KeyboardEvent("keydown", { key: "F11", bubbles: true, cancelable: true })));
    await app.sleep(500);
    r.f11Closes = !(await js(() => !!document.querySelector("dialog.fs")));
  }

  if (want("mini")) {
    const r = (results.mini = {});
    // Ctrl M → window created, card painted (wall clock from the key to the first paint in the new window)
    const t0 = Date.now();
    await js(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "m", ctrlKey: true, bubbles: true, cancelable: true })));
    const mini = await app.attach("?mini");
    await mini.until("!!document.querySelector('.mini-art') && document.fonts.status === 'loaded'", 15_000);
    r.openMs = Date.now() - t0;
    r.window = { onTop: await win("is_always_on_top", "mini"), size: await win("inner_size", "mini"), position: await win("outer_position", "mini"), decorated: await win("is_decorated", "mini") };
    await app.sleep(1500);
    r.text = await mini.evaluate("document.querySelector('.mini').innerText");
    await shot(mini, "mini-light");
    // controls on hover
    await mini.cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: 124, y: 120 });
    await app.sleep(400);
    r.hoverOpacity = await mini.evaluate("getComputedStyle(document.querySelector('.mini-over')).opacity");
    await shot(mini, "mini-light-hover");
    await mini.cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 340 });
    await app.sleep(400);
    r.leave = await mini.evaluate("JSON.stringify({ opacity: getComputedStyle(document.querySelector('.mini-over')).opacity, hover: !!document.querySelector('.mini-art:hover'), focus: document.activeElement?.className })");
    // prefs follow from the main window
    await prefs({ theme: "dark" });
    await mini.until("document.documentElement.dataset.theme === 'dark'", 5000).catch(() => {});
    r.themeFollows = await mini.evaluate("document.documentElement.dataset.theme");
    await shot(mini, "mini-dark");
    await prefs({ lang: "ar" });
    await app.sleep(800);
    r.langFollows = await mini.evaluate("document.documentElement.lang");
    await shot(mini, "mini-dark-ar");
    await prefs({ lang: "en", theme: "light" });
    // play / pause from the mini window reaches the engine and the main window
    await mini.evaluate("document.querySelector('.mini-play').click()");
    await app.sleep(600);
    r.pauseFromMini = await js(() => document.querySelector(".pb-transport .xc-icon-btn[data-look=solid-round]")?.getAttribute("aria-label"));
    await mini.evaluate("document.querySelector('.mini-play').click()");
    await app.sleep(600);
    r.resumeFromMini = await js(() => document.querySelector(".pb-transport .xc-icon-btn[data-look=solid-round]")?.getAttribute("aria-label"));
    // always on top off and back
    await mini.evaluate("document.querySelector('.mini-tools button').click()");
    await app.sleep(400);
    r.onTopOff = await win("is_always_on_top", "mini");
    await mini.evaluate("document.querySelector('.mini-tools button').click()");
    await app.sleep(400);
    // Full screen from the mini window: mini closes, the main window opens full screen
    await mini.evaluate("document.querySelectorAll('.mini-tools button')[1].click()").catch(() => {});
    await app.sleep(1500);
    r.fsFromMini = { fs: await js(() => !!document.querySelector("dialog.fs[open]")), miniClosed: (await win("is_visible", "mini")).toString().startsWith("error") };
    await key("Escape");
    await app.sleep(800);
    // reopen: position restored by the window-state plugin
    await js(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "m", ctrlKey: true, bubbles: true, cancelable: true })));
    const mini2 = await app.attach("?mini");
    await mini2.until("!!document.querySelector('.mini-art')", 15_000);
    r.reopenPosition = await win("outer_position", "mini");
    await mini2.evaluate("document.querySelectorAll('.mini-tools button')[3].click()").catch(() => {});
    await app.sleep(1000);
    r.afterClose = { playing: await js(() => document.querySelector(".pb-transport .xc-icon-btn[data-look=solid-round]")?.getAttribute("aria-label")) };
  }
} catch (e) {
  results.error = String(e?.stack ?? e);
} finally {
  app.close();
}

// Cost of the mini window, measured on a small fresh library (the 100k boot scan would swamp the CPU numbers):
// playing, main window alone, then with the mini window open, then after closing it.
if (want("cost") || (!only && want("mini"))) {
  const costDb = resolve(gateDir, "modes-cost.db");
  for (const ext of ["", "-wal", "-shm"]) rmSync(costDb + ext, { force: true });
  await new Promise((r) => setTimeout(r, 1500));
  const c = await launch({ exe, env: { XCMP_DB: costDb, WEBVIEW2_USER_DATA_FOLDER: resolve(gateDir, `wv2-cost-${Date.now()}`) } });
  const r = (results.cost = {});
  try {
    await c.until("typeof window.__xcmpSetPrefs === 'function'", 30_000);
    await c.evaluate(`window.__xcmpSetPrefs(${JSON.stringify({ theme: "light", lang: "en", lmLast: "fs", miniTop: true })})`);
    await c.invoke("source_add", { path: String.raw`D:\XCMP-TestLib\Music\Path Tester` });
    await c.until("!document.querySelector('.ls-scan') && document.querySelector('.tb-health-dot')?.dataset.tone !== 'busy'", 60_000);
    await c.evaluate("window.__xcmpNavigate('all-music')");
    await c.until("document.querySelectorAll('.tm-row[id^=tm-row-]').length > 0", 15_000);
    await c.evaluate("document.querySelector('.tm-row[id^=tm-row-]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))");
    await c.until("!!document.querySelector('.pb-art:not([disabled])')", 10_000);
    r.settleS = [await settle()];
    r.mainOnly = await sample(10_000);
    await c.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true, cancelable: true }))");
    const m = await c.attach("?mini");
    await m.until("!!document.querySelector('.mini-art')", 15_000);
    r.settleS.push(await settle());
    r.withMini = await sample(10_000);
    r.extraMb = Math.round((r.withMini.mb - r.mainOnly.mb) * 10) / 10;
    r.extraCpuPct = Math.round((r.withMini.cpuPct - r.mainOnly.cpuPct) * 10) / 10;
    await m.evaluate("document.querySelectorAll('.mini-tools button')[3].click()").catch(() => {});
    r.settleS.push(await settle());
    r.afterClose = await sample(10_000);
  } catch (e) {
    r.error = String(e?.stack ?? e);
  } finally {
    c.close();
  }
}
writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
