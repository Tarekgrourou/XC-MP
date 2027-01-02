// CR-58 "one hour in Ambient": memory and CPU of the app and its WebView, in the real app on a copy of a real library:
//   XCMP_WORK=<folder with library.db and library.art (copies)> [XCMP_OUT=<folder>] [XCMP_MINUTES=60] node scripts/ambient-hour.mjs
// The full-screen player for a few minutes, then Ambient, then the full-screen player again; muted, songs follow each
// other. The window stays a normal window behind the others (its page is given 1920 x 1080), so it covers no screen.
// Ambient asks Windows to keep the screen on all that time.
import { launch } from "./webview-cdp.mjs";
import { copyFileSync, existsSync, mkdirSync, rmdirSync, symlinkSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const exe = resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/debug/xcmp.exe"));
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.5-ambient");
const MINUTES = Number(process.env.XCMP_MINUTES ?? 60);
const BASE = Math.min(5, MINUTES / 2);
const EVERY = Math.min(2, MINUTES / 4);
const run = promisify(execFile);

const dir = resolve(tmpdir(), `xcmp-m15-hour-${Date.now()}`);
mkdirSync(dir, { recursive: true });
mkdirSync(out, { recursive: true });
copyFileSync(resolve(work, "library.db"), resolve(dir, "library.db"));
if (existsSync(resolve(work, "library.art"))) symlinkSync(resolve(work, "library.art"), resolve(dir, "library.art"), "junction");
const d = new DatabaseSync(resolve(dir, "library.db"));
const ids = d.prepare("select min(t.id) id from tracks t join album_art x on x.album_id = t.album_id where x.kind <> 'none' and t.duration_ms between 120000 and 300000 group by t.album_id order by t.album_id limit 60").all().map((r) => r.id);
d.close();

/** the app itself (a debug build: its audio decoding is not optimised) and its WebView, every process under it: seconds of CPU so far, private memory now */
async function measure(pid) {
  const ps = `$all = Get-CimInstance Win32_Process -Property Name,ProcessId,ParentProcessId,KernelModeTime,UserModeTime,PrivatePageCount; $ids = @(${pid}); do { $n = $ids.Count; $ids = @($all | Where-Object { $ids -contains $_.ProcessId -or $ids -contains $_.ParentProcessId } | ForEach-Object ProcessId | Sort-Object -Unique) } while ($ids.Count -ne $n); $all | Where-Object { $ids -contains $_.ProcessId } | ForEach-Object { '{0} {1} {2}' -f $_.ProcessId, ($_.KernelModeTime + $_.UserModeTime), $_.PrivatePageCount }`;
  const { stdout } = await run("powershell.exe", ["-NoProfile", "-Command", ps]);
  const r = { at: Date.now(), app: { cpu: 0, mb: 0 }, page: { cpu: 0, mb: 0 } };
  for (const [id, cpu, mem] of stdout.trim().split(/\r?\n/).map((l) => l.split(" ").map(Number))) {
    const to = id === pid ? r.app : r.page;
    to.cpu += cpu / 1e7;
    to.mb += mem / 1048576;
  }
  return r;
}

const app = await launch({ exe, port: Number(process.env.XCMP_PORT ?? 9590), env: { XCMP_DB: resolve(dir, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(dir, "wv") } });
const rows = [];
/** percent of one core since the last measurement */
const cpu = (a, b, k) => Math.round(((a[k].cpu - b[k].cpu) / ((a.at - b.at) / 1000)) * 1000) / 10;
try {
  await app.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await app.cdp("Performance.enable");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 60_000);
  await app.evaluate(`Promise.all(["/src/prefs/prefs.ts", "/src/modes/modes.ts", "/src/library/player.ts"].map((m) => import(performance.getEntriesByType("resource").map((r) => r.name).findLast((n) => n.includes(m)) ?? m))).then(([p, m, l]) => ((window.__m15 = { set: p.setPrefs, modes: m, state: l.getPlayerState }), 1))`);
  await app.sleep(500);
  await app.evaluate(`void window.__m15.set({ muted: true, ambIdle: "off", ambAwake: true, lang: "en" })`);
  await app.invoke("queue_clear");
  await app.invoke("player_set_repeat", { repeat: "all" });
  await app.invoke("player_play_ids", { ids, index: 0, name: "test" });
  await app.until("window.__m15.state().state === 'playing'", 10_000);

  const phase = async (name, minutes) => {
    await app.sleep(20_000); // opening is not part of it
    let last = await measure(app.pid);
    const from = Date.now();
    while (Date.now() - from < minutes * 60_000 - 1000) {
      await app.sleep(EVERY * 60_000);
      await app.cdp("HeapProfiler.collectGarbage");
      const m = Object.fromEntries((await app.cdp("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
      const now = await measure(app.pid);
      const row = { phase: name, minute: Math.round((Date.now() - from) / 6000) / 10, memoryMB: Math.round(now.app.mb + now.page.mb), appMB: Math.round(now.app.mb), pageMB: Math.round(now.page.mb), pageCpu: cpu(now, last, "page"), appCpu: cpu(now, last, "app"), heapMB: Math.round((m.JSHeapUsedSize / 1048576) * 10) / 10, nodes: m.Nodes, song: await app.evaluate("window.__m15.state().track?.id"), playing: await app.evaluate("window.__m15.state().state"), open: await app.evaluate("[...document.querySelectorAll('dialog[open]')].map((x) => x.className.split(' ')[0]).join()") };
      last = now;
      rows.push(row);
      console.log(JSON.stringify(row));
    }
  };
  // opens the player's page, then puts the window back to a normal one
  await app.evaluate("void window.__m15.modes.openFullScreen()");
  await app.sleep(1500);
  await app.invoke("plugin:window|set_fullscreen", { label: "main", value: false });
  await phase("full-screen player", BASE);
  await app.evaluate("void window.__m15.modes.openAmbient()");
  await phase("Ambient", MINUTES);
  await app.evaluate("void window.__m15.modes.exitAmbient()");
  await phase("full-screen player, after", BASE);
} finally {
  await app.close();
  await app.sleep(1000);
  if (existsSync(resolve(dir, "library.art"))) rmdirSync(resolve(dir, "library.art")); // the link first
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch((e) => console.log(`left behind: ${dir} (${e.code})`));
}
const of = (p) => rows.filter((r) => r.phase === p);
const mean = (l, k) => Math.round((l.reduce((s, r) => s + r[k], 0) / l.length) * 10) / 10;
const amb = of("Ambient");
const third = Math.max(1, Math.floor(amb.length / 3));
const sum = {
  ambientMinutes: amb.at(-1).minute, songs: new Set(amb.map((r) => r.song)).size,
  memoryStartMB: amb[0].memoryMB, memoryEndMB: amb.at(-1).memoryMB, memoryFirstThirdMB: mean(amb.slice(0, third), "memoryMB"), memoryLastThirdMB: mean(amb.slice(-third), "memoryMB"),
  heapStartMB: amb[0].heapMB, heapEndMB: amb.at(-1).heapMB, nodesStart: amb[0].nodes, nodesEnd: amb.at(-1).nodes,
  ...Object.fromEntries(["pageCpu", "appCpu"].flatMap((k) => [[`${k}Start`, amb[0][k]], [`${k}End`, amb.at(-1)[k]], [`${k}Ambient`, mean(amb, k)], [`${k}FullScreenBefore`, mean(of("full-screen player"), k)], [`${k}FullScreenAfter`, mean(of("full-screen player, after"), k)]])),
};
writeFileSync(resolve(out, MINUTES >= 60 ? "hour.json" : "hour-short.json"), `${JSON.stringify({ sum, rows }, null, 1)}\n`);
console.log(JSON.stringify(sum, null, 1));
process.exit(0);
