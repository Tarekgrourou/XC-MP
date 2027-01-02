// Launch the Tauri app with WebView2 remote debugging and drive it over CDP (evaluate JS, screenshots).
// Used by the Stage 3 state checks. Example:
//   const app = await launch({ exe, env: { XCMP_DB: "…" } });
//   await app.evaluate("1 + 1"); await app.screenshot("out.png"); app.close();
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

/** A covered window counts as visible: no throttled timers, no paused animation frames. */
export const KEEP_DRAWING = "--disable-backgrounding-occluded-windows --disable-renderer-backgrounding";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ERRORS = `if (!window.__xcmpErrors) {
  const list = (window.__xcmpErrors = []);
  addEventListener("error", (e) => list.push(String(e.error?.stack ?? e.message)));
  addEventListener("unhandledrejection", (e) => list.push("rejection: " + String(e.reason?.stack ?? e.reason)));
  const was = console.error;
  console.error = (...a) => (list.push(a.map((x) => String(x?.stack ?? x)).join(" ")), was.apply(console, a));
}`;

export async function launch({ exe, env = {}, port = Number(process.env.XCMP_PORT ?? 9334), args = [] }) {
  const proc = spawn(exe, args, {
    // XCMP_BACKGROUND: its windows never take the focus and open behind the others (src-tauri/src/dev_window.rs), so
    // the page must go on drawing while it is covered
    env: { ...process.env, XCMP_BACKGROUND: "1", ...env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} ${KEEP_DRAWING}` },
    stdio: "ignore",
  });
  let wsUrl;
  for (let i = 0; i < 80 && !wsUrl; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      wsUrl = list.find((t) => t.type === "page" && /^https?:[^?]*$/.test(t.url))?.webSocketDebuggerUrl; // main window: not the tray menu (?tray), nor a window still at about:blank
    } catch {
      /* not up yet */
    }
    if (!wsUrl) await sleep(250);
  }
  if (!wsUrl) throw new Error("WebView2 debug port did not come up");
  const page = await connect(wsUrl);
  // `window.__xcmpErrors` for the gates: uncaught errors, rejections and console.error (React reports a crash there)
  await page.cdp("Page.enable");
  await page.cdp("Page.addScriptToEvaluateOnNewDocument", { source: ERRORS });
  await page.evaluate(ERRORS);
  return { ...page, attach: (match, timeout) => attach(port, match, timeout), close: () => (page.close(), proc.kill()) };
}

/** Another page of the same app (e.g. the mini player window): the first target whose URL contains `match`. */
export async function attach(port, match, timeout = 15_000) {
  const t0 = Date.now();
  for (;;) {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json().catch(() => []);
    const t = list.find((x) => x.type === "page" && x.url.includes(match));
    if (t) return connect(t.webSocketDebuggerUrl);
    if (Date.now() - t0 > timeout) throw new Error(`no page target matching ${match}`);
    await sleep(100);
  }
}

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    } else if (m.method) for (const l of listeners) l(m);
  });
  const listeners = new Set();
  /** CDP events (e.g. Tracing.dataCollected); returns an unsubscribe function */
  const onEvent = (l) => (listeners.add(l), () => listeners.delete(l));
  const cdp = (method, params = {}) =>
    new Promise((res, rej) => {
      const mid = ++id;
      pending.set(mid, (m) => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)));
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const screenshot = async (path) => {
    const r = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(path, Buffer.from(r.data, "base64"));
  };
  const invoke = (cmd, args = {}) => evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(cmd)}, ${JSON.stringify(args)})`);
  const until = async (expr, timeout = 60_000) => {
    const t0 = Date.now();
    while (!(await evaluate(expr).catch(() => false))) {
      if (Date.now() - t0 > timeout) throw new Error(`timeout waiting for ${expr}`);
      await sleep(250);
    }
  };
  return { cdp, onEvent, evaluate, screenshot, invoke, until, sleep, close: () => ws.close() };
}
