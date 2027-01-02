// Runs the Stage 2 bench inside the real Tauri WebView2 window (release bench build) over the
// Chrome DevTools Protocol: once at normal speed, once with 4× CPU throttling.
// Build first:  npx tauri build --no-bundle --config src-tauri/tauri.bench.conf.json
// Then:         npm run bench:webview
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { KEEP_DRAWING } from "./webview-cdp.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const exe = resolve(process.argv.includes("--exe") ? process.argv[process.argv.indexOf("--exe") + 1] : resolve(root, "src-tauri/target/release/xcmp.exe"));

const PORT = 9333;
// Options: --exe path (default: the release build here) · --rates 1,4 (default) · --size 1920x1079 · --only scroll · --across 3..7 (Albums grid) · --page playlist --playlist id · --page artist --artist id · --page genre-albums|genre-songs --genre id · --page decade-albums|decade-songs --decade year · --tag name (output bench-<rate>x[-tag].json)
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const RATES = arg("rates", "1,4").split(",").map(Number);
const ONLY = arg("only", "");
const PAGE = arg("page", ""); // albums: the Albums grid instead of All Music
const BLOCK_ART = process.argv.includes("--block-art"); // diagnostic: no artwork requests (isolates image cost)
const TAG = arg("tag", "");
// --out docs/verification/stage-3 · real library: set XCMP_DB to a populated database before running
const outDir = resolve(root, arg("out", "docs/verification/stage-2"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const app = spawn(exe, [], {
  // its own WebView2 profile: with the installed XC-MP open, a shared profile ignores the debug port
  env: {
    ...process.env,
    XCMP_BACKGROUND: "1", // never takes the focus
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT} ${KEEP_DRAWING}`,
    WEBVIEW2_USER_DATA_FOLDER: process.env.WEBVIEW2_USER_DATA_FOLDER ?? resolve(process.env.XCMP_DB ? dirname(process.env.XCMP_DB) : outDir, "wv2-bench"),
  },
  stdio: "ignore",
});

async function target() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      // the main window, not the tray menu, other ?-pages or a window still at about:blank (1.2 tray Controls menu is its own WebView)
      const page = list.find((t) => t.type === "page" && /^https?:[^?]*$/.test(t.url));
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      /* not up yet */
    }
    await sleep(500);
  }
  throw new Error("WebView2 debug port did not come up");
}

const ws = new WebSocket(await target());
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
});
const cdp = (method, params = {}) =>
  new Promise((res, rej) => {
    const mid = ++id;
    pending.set(mid, (m) => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)));
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
const evaluate = async (expression) => {
  const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
};

mkdirSync(outDir, { recursive: true });
try {
  for (const rate of RATES) {
    await cdp("Emulation.setCPUThrottlingRate", { rate: 1 });
    await evaluate("location.reload()").catch(() => {});
    await sleep(1500);
    for (let i = 0; i < 40 && !(await evaluate("typeof window.__xcmpRunBench === 'function'").catch(() => false)); i++) await sleep(250);
    await sleep(Number(arg("settle", "3000"))); // let the boot index build / incremental scan settle before measuring (--settle ms)
    // --size 1920x1079: a fixed viewport over CDP (the window may be off screen or occluded and stop painting)
    if (arg("size", "")) {
      const [w, h] = arg("size", "").split("x").map(Number);
      await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
      await sleep(500);
    }
    // diagnostic: --sidebar-tab playlists|sources (the library pane opens on Artists, which mounts the tree)
    if (arg("sidebar-tab", "")) {
      await evaluate(`[...document.querySelectorAll('.lib-tabs [role=tab]')].find((b) => b.id === 'lib-tab-${arg("sidebar-tab", "")}' || b.textContent.trim().toLowerCase() === '${arg("sidebar-tab", "")}')?.click()`);
      await sleep(500);
    }
    // diagnostic: --pre "<js>" runs in the page before measuring
    if (arg("pre", "")) {
      await evaluate(arg("pre", ""));
      await sleep(500);
    }
    if (BLOCK_ART) {
      await cdp("Network.enable");
      await cdp("Network.setBlockedURLs", { urls: ["*xcart.localhost*"] });
    }
    await cdp("Emulation.setCPUThrottlingRate", { rate });
    console.log(`bench ${rate}× …`);
    const opts = { ...(ONLY ? { only: ONLY } : {}), ...(PAGE ? { page: PAGE } : {}), ...(arg("playlist", "") ? { playlistId: Number(arg("playlist", "")) } : {}), ...(arg("artist", "") ? { artistId: Number(arg("artist", "")) } : {}), ...(arg("genre", "") ? { genre: Number(arg("genre", "")) } : {}), ...(arg("decade", "") ? { decade: Number(arg("decade", "")) } : {}), ...(arg("across", "") ? { across: Number(arg("across", "")) } : {}) };
    const result = await evaluate(`window.__xcmpRunBench(${JSON.stringify(opts)})`);
    result.cpuThrottle = `${rate}×`;
    const name = `bench-${rate}x${TAG ? `-${TAG}` : ""}.json`;
    writeFileSync(resolve(outDir, name), JSON.stringify(result, null, 2) + "\n");
    console.log(`  wrote ${name}`);
  }
  await cdp("Emulation.setCPUThrottlingRate", { rate: 1 });
} finally {
  ws.close();
  app.kill();
}
