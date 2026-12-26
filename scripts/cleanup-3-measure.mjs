// Cleanup phase 3: longest block of the window's thread while browsing during a full rescan, idle CPU, page re-renders
// a minute while playing. Real release app on a COPY of a library (its tracks are only read; the copy is changed).
//   node scripts/cleanup-3-measure.mjs <library.db copy> [--exe path] [--only scan,idle,render,quiet] [--out file.json]
import { execFile } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { launch } from "./webview-cdp.mjs";

const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const db = resolve(process.argv[2]);
const real = join(process.env.APPDATA, "com.xcmp.desktop");
if (db.toLowerCase().startsWith(real.toLowerCase())) throw new Error("that is the real library: pass a copy");
const exe = resolve(arg("exe", resolve(import.meta.dirname, "../src-tauri/target/release/xcmp.exe")));
const only = arg("only", "quiet,idle,render,scan").split(",");
const dir = mkdtempSync(join(tmpdir(), "xcmp-c3-"));
const env = { XCMP_DB: db, WEBVIEW2_USER_DATA_FOLDER: join(dir, "webview") };
const places = join(real, ".window-state.json");
const kept = join(dir, "window-state.json");
if (existsSync(places)) copyFileSync(places, kept);

// counts what React rendered, from its own commit hook (works in the release build)
const HOOK = `if (!window.__xcmpRenders) {
  const c = (window.__xcmpRenders = { commits: 0, components: 0, pages: 0, rows: 0 });
  const host = (f) => { for (let n = f; n; n = n.child) if (n.tag === 5) return n.memoizedProps?.className ?? ""; return ""; };
  const walk = (f) => {
    const prev = f.alternate;
    if ([0, 11, 14, 15].includes(f.tag) && f.flags & 1) {
      c.components++;
      const cls = " " + host(f) + " ";
      if (cls.includes(" page ")) c.pages++;
      if (cls.includes(" tm-row ")) c.rows++;
    }
    if (f.child !== prev?.child) for (let n = f.child; n; n = n.sibling) if (n !== n.alternate) walk(n);
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, isDisabled: false, renderers: new Map(), inject: () => 1, onCommitFiberRoot: (_, root) => { c.commits++; walk(root.current); }, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onScheduleFiberRoot() {} };
}`;

const probe = (pid, seconds, cpuOnly = false) =>
  new Promise((res, rej) => execFile("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(import.meta.dirname, "ui-probe.ps1"), "-AppId", String(pid), "-Seconds", String(seconds), ...(cpuOnly ? ["-CpuOnly"] : [])], (e, out, err) => {
      try {
        res(JSON.parse(out));
      } catch {
        rej(new Error(`probe: ${e ?? err}`));
      }
    }));
const pidOf = () => new Promise((res) => execFile("powershell", ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process -Filter "Name='${exe.split(/[\\/]/).pop()}'" | Where-Object ExecutablePath -eq '${exe}' | Select-Object -First 1).ProcessId`], (_, out) => res(Number(out))));

process.on("unhandledRejection", (e) => console.log("unhandled", String(e))); // the app is still closed below
const result = { exe, db, at: new Date().toISOString() };
const app = await launch({ exe, env, port: Number(arg("port", 9361)) });
const listen = (event) =>
  app.evaluate(`window.__TAURI_INTERNALS__.invoke("plugin:event|listen", { event: ${JSON.stringify(event)}, target: { kind: "Any" }, handler: window.__TAURI_INTERNALS__.transformCallback(() => { (window.__events ??= {})[${JSON.stringify(event)}] = (window.__events[${JSON.stringify(event)}] ?? 0) + 1; }) })`);
const events = () => app.evaluate("({ ...(window.__events ?? {}) })");
const scanning = async () => (await app.invoke("library_status")).scanning !== null;
const quiet = async (ms = 1500, max = 900_000) => {
  let since = Date.now();
  for (const t0 = Date.now(); Date.now() - t0 < max; await app.sleep(100)) {
    if (await scanning()) since = Date.now();
    else if (Date.now() - since > ms) return;
  }
  throw new Error("the scan does not end");
};
const PAGES = ["Home", "Favorites", "Browse", "Albums"];
const page = async (i) => {
  if (!(await app.evaluate(`(() => { const b = [...document.querySelectorAll(".nav-item")].find((b) => b.querySelector(".nav-label")?.textContent === "${PAGES[i]}"); b?.click(); return !!b; })()`))) throw new Error(`no ${PAGES[i]} in the sidebar`);
};

try {
  await app.cdp("Page.addScriptToEvaluateOnNewDocument", { source: HOOK });
  await app.evaluate("location.reload()").catch(() => {});
  await app.sleep(1500);
  await app.until(`document.querySelectorAll(".sb-nav .nav-item").length >= 4`);
  const pid = await pidOf();
  await quiet(2500);
  await listen("library-changed");
  await listen("queue-changed");
  const total = (await app.invoke("library_status")).total;
  result.tracks = total;
  result.albums = (await app.invoke("albums_query", { sort: "added", dir: -1, format: "all", source: null, blockStart: 0, n: 1 })).count;

  if (only.includes("quiet")) {
    const before = (await events())["library-changed"] ?? 0;
    const p = probe(pid, 15);
    await app.sleep(2500); // the probe compiles first
    await app.invoke("rescan");
    await app.sleep(500);
    await quiet();
    result.quietRescan = { refreshes: ((await events())["library-changed"] ?? 0) - before, sources: (await app.invoke("library_status")).sources.length, ui: await p };
    console.log("rescan, nothing changed", JSON.stringify(result.quietRescan));
  }

  if (only.includes("idle")) {
    await page(0);
    await app.sleep(3000);
    result.idle = [];
    for (let i = 0; i < 2; i++) result.idle.push(await probe(pid, 12, true));
    console.log("idle", JSON.stringify(result.idle.map((x) => [x.cpuAll, x.cpuApp])));
  }

  if (only.includes("render")) {
    const v = await app.invoke("library_query", { sort: { key: "duration", dir: -1 }, filter: "", hideUnavailable: false, blockStart: 0, n: 50 });
    const long = v.rows.filter((r) => !r.missing && !r.unsupported && !r.offline && r.albumId)[0];
    await app.invoke("player_set_volume", { volume: 0, muted: true });
    await app.invoke("player_play_ids", { ids: [long.id], index: 0, name: "Measure" });
    await app.sleep(1500);
    result.render = {};
    for (const [i, name] of PAGES.entries()) {
      await page(i);
      await app.sleep(1500);
      const c0 = await app.evaluate("({ ...window.__xcmpRenders })");
      const t = Date.now();
      const cpu = await probe(pid, 8, true);
      const c1 = await app.evaluate("({ ...window.__xcmpRenders })");
      const min = (Date.now() - t) / 60_000;
      result.render[name] = { pagesPerMin: Math.round((c1.pages - c0.pages) / min), componentsPerMin: Math.round((c1.components - c0.components) / min), commitsPerMin: Math.round((c1.commits - c0.commits) / min), cpuAll: cpu.cpuAll, cpuApp: cpu.cpuApp };
      console.log("playing,", name, JSON.stringify(result.render[name]));
    }
    await app.invoke("player_set_paused", { paused: true });
  }

  if (only.includes("hover")) {
    await page(2);
    await app.sleep(800);
    await app.evaluate(`(document.querySelector('#bz-tab-songs') ?? [...document.querySelectorAll('[role=tab]')].find((b) => b.id.endsWith('songs')))?.click()`); // Songs
    await app.sleep(1000);
    const r = await app.evaluate(`(() => { const r = document.querySelector(".tm-row")?.getBoundingClientRect(); return r && { x: r.x + 200, y: r.y, h: r.height }; })()`);
    const c0 = await app.evaluate("({ ...window.__xcmpRenders })");
    for (let k = 0; k < 40; k++) await app.cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y + r.h * ((k % 8) + 0.5) }), await app.sleep(50);
    const c1 = await app.evaluate("({ ...window.__xcmpRenders })");
    result.hover = { moves: 40, pages: c1.pages - c0.pages, rows: c1.rows - c0.rows, components: c1.components - c0.components };
    console.log("hover", JSON.stringify(result.hover));
  }

  if (only.includes("queue")) {
    // 2,000 tracks in Up next: what one more costs
    const ids = await app.evaluate(`(async () => { const i = window.__TAURI_INTERNALS__.invoke; const v = await i("library_query", { sort: { key: "title", dir: 1 }, filter: "", hideUnavailable: true, blockStart: 0, n: 1 }); return i("library_ids", { viewId: v.viewId, start: 0, end: 2000 }); })()`);
    await app.invoke("player_play_ids", { ids: ids.slice(0, 500), index: 0, name: "Measure" });
    await app.invoke("player_set_paused", { paused: true });
    await app.invoke("queue_add", { ids, next: false });
    await app.sleep(1500);
    const p = probe(pid, 9);
    await app.sleep(2500);
    const r = await app.evaluate(`(async () => {
      const i = window.__TAURI_INTERNALS__.invoke, view = [], add = [];
      let size = 0;
      for (let k = 0; k < 10; k++) {
        let t = performance.now();
        await i("queue_add", { ids: [${ids[0]}], next: false });
        add.push(performance.now() - t);
        t = performance.now();
        size = JSON.stringify(await i("queue_view")).length;
        view.push(performance.now() - t);
        await new Promise((r) => setTimeout(r, 250));
      }
      const mid = (v) => Math.round(v.sort((a, b) => a - b)[v.length >> 1] * 10) / 10;
      return { upNext: 2010, addMs: mid(add), viewMs: mid(view), replyKB: Math.round(size / 1024), rowsInPage: document.querySelectorAll(".queue-row").length };
    })()`);
    result.queue = { ...r, ui: await p };
    await app.invoke("queue_clear");
    console.log("long queue", JSON.stringify(result.queue));
  }

  if (only.includes("scan")) {
    // every file counts as changed: the rescan reads all of them again
    const c = new DatabaseSync(db);
    c.exec("PRAGMA busy_timeout = 8000; UPDATE tracks SET mtime = 0;");
    c.close();
    const seconds = Number(arg("seconds", 30));
    const ids = (await app.invoke("library_query", { sort: { key: "title", dir: 1 }, filter: "", hideUnavailable: false, blockStart: 0, n: 200 })).rows.map((r) => r.id);
    const pl = await app.invoke("playlist_create", { name: "Measure", ids: [] });
    const p = probe(pid, seconds);
    await app.sleep(2500);
    const before = (await events())["library-changed"] ?? 0;
    const t0 = Date.now();
    await app.invoke("rescan");
    const took = {};
    const timed = async (name, f) => {
      const t = Date.now();
      await f().catch((e) => ((result.errors ??= []).push(`${name}: ${e.message}`)));
      (took[name] ??= []).push(Date.now() - t);
    };
    let during = 0;
    for (let k = 0; Date.now() - t0 < (seconds - 3) * 1000; k++) {
      if (await scanning()) during++;
      await timed("page", () => page(k % 4));
      await app.sleep(120);
      await timed("search", () => app.invoke("library_search", { query: ["love", "the", "a", "blue"][k % 4], perGroup: 6 }));
      await timed("rate", () => app.invoke("rating_set", { ids: [ids[k % 200]], rating: (k % 5) + 1 }));
      await timed("playlist", () => app.invoke("playlist_add", { id: pl, ids: ids.slice(0, 20), at: null }));
      await timed("songs", () => app.invoke("library_query", { sort: { key: "artist", dir: k % 2 ? 1 : -1 }, filter: "", hideUnavailable: false, blockStart: 0, n: 200 }));
      await app.sleep(120);
    }
    const ui = await p;
    const scanEnd = Date.now();
    result.scan = { loops: took.page.length, loopsDuringScan: during, stillScanning: await scanning(), refreshes: ((await events())["library-changed"] ?? 0) - before, ui, replyMsMax: Object.fromEntries(Object.entries(took).map(([k, v]) => [k, Math.max(...v)])), replyMsMedian: Object.fromEntries(Object.entries(took).map(([k, v]) => [k, v.sort((a, b) => a - b)[v.length >> 1]])) };
    console.log("browsing during a full rescan", JSON.stringify(result.scan), (scanEnd - t0) / 1000);
    await quiet();
  }
  result.pageErrors = await app.evaluate("window.__xcmpErrors.slice(0, 5)");
  if (result.errors) result.errors = [...new Set(result.errors)].slice(0, 10);
} finally {
  // the page goes away with the app, so the reply never comes
  await Promise.race([app.invoke("tray_menu_quit").catch(() => {}), app.sleep(2500)]);
  app.close();
  if (existsSync(kept)) copyFileSync(kept, places);
}
if (arg("out", "")) writeFileSync(arg("out", ""), JSON.stringify(result, null, 2) + "\n");
if (result.errors || result.pageErrors.length) console.log("errors", JSON.stringify([result.errors, result.pageErrors]));
process.exit(0);
