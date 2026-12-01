// Runs the Stage 2 bench inside the real Tauri WebView2 window (release bench build) over the
// Chrome DevTools Protocol: once at normal speed, once with 4× CPU throttling.
// Build first:  npx tauri build --no-bundle --config src-tauri/tauri.bench.conf.json
// Then:         npm run bench:webview
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const outDir = resolve(root, "docs/verification/stage-2");
const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const app = spawn(exe, [], {
  env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` },
  stdio: "ignore",
});

async function target() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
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
  for (const rate of [1, 4]) {
    await cdp("Emulation.setCPUThrottlingRate", { rate: 1 });
    await evaluate("location.reload()").catch(() => {});
    await sleep(1500);
    for (let i = 0; i < 40 && !(await evaluate("typeof window.__xcmpRunBench === 'function'").catch(() => false)); i++) await sleep(250);
    await cdp("Emulation.setCPUThrottlingRate", { rate });
    console.log(`bench ${rate}× …`);
    const result = await evaluate("window.__xcmpRunBench()");
    result.cpuThrottle = `${rate}×`;
    writeFileSync(resolve(outDir, `bench-${rate}x.json`), JSON.stringify(result, null, 2) + "\n");
    console.log(`  wrote bench-${rate}x.json`);
  }
  await cdp("Emulation.setCPUThrottlingRate", { rate: 1 });
} finally {
  ws.close();
  app.kill();
}
