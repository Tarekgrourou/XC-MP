// R-08 check: GPU cost of the "now playing" equalizer bars, release bench app, throwaway copy of the 100k DB.
//   node scripts/r08-gate.mjs
// One sample per state, while a track plays with the window focused: stepped bars (shipped), smooth bars
// (the previous timing, injected), no bars (floor). Then: unfocused (mini window has focus), minimized,
// and whether off-screen rows keep their bars mounted.
import { execFileSync } from "node:child_process";
import { copyFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe");
const gateDir = String.raw`C:\Users\Tarek\AppData\Local\Temp\xcmp-gate`;
const dbPath = resolve(gateDir, "r08.db");
for (const ext of ["", "-wal", "-shm"]) rmSync(dbPath + ext, { force: true });
copyFileSync(resolve(gateDir, "d5.db"), dbPath);
const results = {};

/** CPU seconds per process kind (app, gpu, renderer, other) for the app and its WebView2 children. */
function usage() {
  const ps = String.raw`
$app = Get-Process xcmp -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq '${exe}' } | Select-Object -First 1
if (-not $app) { '{}'; exit }
$all = @($app.Id); $q = @($app.Id)
while ($q.Count) { $p = $q[0]; $q = $q[1..$q.Count]; $kids = (Get-CimInstance Win32_Process -Filter "ParentProcessId=$p").ProcessId; foreach ($k in $kids) { $all += $k; $q += $k } }
$r = @{ app = 0.0; gpu = 0.0; renderer = 0.0; other = 0.0 }
foreach ($id in $all) {
  $pr = Get-Process -Id $id -ErrorAction SilentlyContinue; if (-not $pr) { continue }
  $cl = (Get-CimInstance Win32_Process -Filter "ProcessId=$id").CommandLine
  $k = if ($id -eq $app.Id) { 'app' } elseif ($cl -match '--type=gpu-process') { 'gpu' } elseif ($cl -match '--type=renderer') { 'renderer' } else { 'other' }
  $r[$k] += $pr.CPU
}
$r | ConvertTo-Json -Compress`;
  return JSON.parse(execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8" }).trim() || "{}");
}
/** % of one core per process kind over `ms`. */
async function sample(ms = 6000) {
  const a = usage();
  await new Promise((r) => setTimeout(r, ms));
  const b = usage();
  const pct = (k) => Math.round(((b[k] - a[k]) / (ms / 1000)) * 1000) / 10;
  return { gpu: pct("gpu"), renderer: pct("renderer"), app: pct("app"), other: pct("other") };
}

// own WebView2 folder, so a copy of the app the user has open does not take the debug-port launch
const app = await launch({ exe, env: { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(gateDir, "wv2-r08") } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const win = (cmd, label = "main") => app.invoke(`plugin:window|${cmd}`, { label }).catch((e) => `error: ${e.message ?? e}`);
const timing = (v) => js((v) => {
  let s = document.getElementById("r08");
  if (!s) { s = document.createElement("style"); s.id = "r08"; document.head.append(s); }
  s.textContent = v;
}, v);
const barState = () => js(() => {
  const b = document.querySelector(".eq-bars span");
  return { quiet: document.documentElement.hasAttribute("data-window-quiet"), bars: document.querySelectorAll(".eq-bars").length, play: b ? getComputedStyle(b).animationPlayState : null, timing: b ? getComputedStyle(b).animationTimingFunction : null };
});

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await js((p) => window.__xcmpSetPrefs(p), { theme: "light", lang: "en", accent: "cobalt", panelOpen: false });
  await js(() => window.__xcmpNavigate("all-music"));
  await app.until("document.querySelectorAll('.tm-row[id^=tm-row-]').length > 8", 30_000);
  await js(() => document.querySelector(".tm-row[id^=tm-row-]").dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  await app.until("!!document.querySelector('.eq-bars')", 10_000);
  // let the boot scan finish so it does not count
  const t0 = Date.now();
  while (Date.now() - t0 < 180_000 && !/up to date/i.test(await js(() => document.querySelector(".tb-health")?.innerText ?? ""))) await app.sleep(2000);
  await app.sleep(3000);

  // The gate window rarely gets OS focus (Windows foreground lock), which pauses the bars. Animation cost does not
  // depend on focus, so the "focused" samples force the bars to run.
  await win("set_focus");
  const run = ".eq-bars span { animation-play-state: running !important; }";
  results.focused = { osFocus: await js(() => document.hasFocus()) };
  await timing(run);
  results.focused.stepped = { ...(await sample()), ...(await barState()) };
  await timing(run + ".eq-bars span { animation-timing-function: var(--ease-std) !important; }");
  results.focused.smooth = { ...(await sample()), ...(await barState()) };
  await timing(".eq-bars span { animation: none !important; }");
  results.focused.none = { ...(await sample()), ...(await barState()) };
  await timing("");

  // unfocused: the mini window takes focus
  await js(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "m", ctrlKey: true, bubbles: true })));
  await app.sleep(1500);
  await win("set_focus", "mini");
  await app.sleep(800);
  results.unfocused = { ...(await sample()), ...(await barState()) };
  await win("close", "mini");
  await app.sleep(800);

  // minimized
  await win("minimize");
  await app.sleep(1500);
  results.minimized = { ...(await sample()), ...(await barState()), visibility: await js(() => document.visibilityState) };
  await win("unminimize");
  await win("set_focus");
  await app.sleep(1500);
  results.restored = await barState();

  // virtualization: scroll the playing row far out of view → no bars mounted
  results.offscreen = await js(async () => {
    let el = document.querySelector(".tm-row[id^=tm-row-]");
    while (el && !(el.scrollHeight > el.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
    if (!el) return "no scroller";
    const before = document.querySelectorAll(".eq-bars").length;
    el.scrollTop = el.scrollHeight / 2;
    await new Promise((r) => setTimeout(r, 500));
    const after = document.querySelectorAll(".eq-bars").length;
    const rows = document.querySelectorAll(".tm-row[id^=tm-row-]").length;
    el.scrollTop = 0;
    await new Promise((r) => setTimeout(r, 500));
    return { before, after, rowsMounted: rows, back: document.querySelectorAll(".eq-bars").length };
  });
} finally {
  writeFileSync(resolve(root, "docs/verification/listening-modes/r08.json"), JSON.stringify(results, null, 1));
  console.log(JSON.stringify(results, null, 1));
  await app.close();
}
