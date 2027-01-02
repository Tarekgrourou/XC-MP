// Cleanup phase 3 gate in the real release app, on a COPY of a library: a long Up next (rows drawn, arrow keys, focus,
// move, remove, drag), player commands sent quickly from the page, and a quiet rescan.
//   node scripts/cleanup-3-gate.mjs <library.db copy> [--exe path] [--port n] [--rows 60]
import { copyFileSync, existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { launch } from "./webview-cdp.mjs";

const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const db = resolve(process.argv[2]);
const real = join(process.env.APPDATA, "com.xcmp.desktop");
if (db.toLowerCase().startsWith(real.toLowerCase())) throw new Error("that is the real library: pass a copy");
const exe = resolve(arg("exe", process.env.XCMP_EXE ?? resolve(import.meta.dirname, "../src-tauri/target/release/xcmp.exe")));
const rows = Number(arg("rows", 2000)); // 60: a short list, all rows drawn
const dir = mkdtempSync(join(tmpdir(), "xcmp-c3g-"));
const places = join(real, ".window-state.json");
const kept = join(dir, "window-state.json");
if (existsSync(places)) copyFileSync(places, kept);

let failed = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failed++;
  console.log(ok ? "ok  " : "FAIL", name, extra);
};
const app = await launch({ exe, env: { XCMP_DB: db, WEBVIEW2_USER_DATA_FOLDER: join(dir, "webview") }, port: Number(arg("port", 9371)) });
const js = (s) => app.evaluate(s);
const key = async (k, modifiers = 0) => {
  const code = { ArrowDown: 40, ArrowUp: 38, Delete: 46 }[k];
  for (const type of ["keyDown", "keyUp"]) await app.cdp("Input.dispatchKeyEvent", { type, key: k, code: k, windowsVirtualKeyCode: code, modifiers });
};
const focused = () => js("Number(document.activeElement?.dataset?.q ?? -1)");
const until = async (f, ms = 4000) => {
  for (const t = Date.now(); Date.now() - t < ms; await app.sleep(50)) if (await f()) return true;
  return false;
};
const upNext = async () => (await app.invoke("queue_view")).upNext.map((r) => r.id);
const state = () => app.invoke("player_state");

try {
  await app.until(`document.querySelectorAll(".sb-nav .nav-item").length >= 4`);
  await until(async () => (await app.invoke("library_status")).scanning === null, 60_000);
  await app.sleep(2500);
  const v = await app.invoke("library_query", { sort: { key: "duration", dir: -1 }, filter: "", hideUnavailable: true, blockStart: 0, n: 1 });
  const ids = (await app.invoke("library_ids", { viewId: v.viewId, start: 0, end: rows })).slice(0, rows);
  await app.invoke("player_set_volume", { volume: 0, muted: true });

  // ---------- commands sent quickly, without waiting for replies ----------
  await app.invoke("queue_clear"); // Next plays what the copy still had in Up next first
  let right = 0;
  for (let k = 0; k < 10; k++) {
    await js(`(() => { const i = window.__TAURI_INTERNALS__.invoke;
      i("player_play_ids", { ids: ${JSON.stringify(ids.slice(0, 6))}, index: 0, name: "Gate" });
      for (let n = 1; n <= 3; n++) { i("player_next"); i("player_seek", { ms: 4000 }); i("player_set_volume", { volume: n / 10, muted: true }); }
      i("player_set_paused", { paused: true }); i("player_set_paused", { paused: false }); i("player_set_paused", { paused: true });
      i("player_seek", { ms: 30000 }); })()`);
    const ok = await until(async () => { const s = await state(); return s.track?.id === ids[3] && s.state === "paused" && Math.abs(s.positionMs - 30000) <= 50; });
    if (ok) right++;
    else console.log("     ended in", JSON.stringify({ ...(await state()), track: (await state()).track?.id }), "wanted", ids[3]);
  }
  check("next, seek, pause and volume sent quickly end in the right state", right === 10, `${right} of 10`);

  // ---------- a long Up next ----------
  await app.invoke("queue_clear");
  await app.invoke("queue_add", { ids, next: false });
  // a closed panel keeps its rows, but they can't take the focus
  if (await js(`document.querySelector(".rpanel").inert`)) {
    await js(`[...document.querySelectorAll(".pb-right button")].find((b) => b.getAttribute("aria-pressed") === "false")?.click()`);
    check("the queue button opens the panel", await until(() => js(`!document.querySelector(".rpanel").inert`)));
    await app.sleep(500);
  }
  await app.until(`document.querySelectorAll("[data-drop-list=upnext] .queue-row").length > 5`);
  const drawn = () => js(`document.querySelectorAll("[data-drop-list=upnext] .queue-row").length`);
  check("only the rows in view are drawn", (await drawn()) < 80, `${await drawn()} of ${ids.length}`);
  const gap = await js(`(() => { const l = document.querySelector("[data-drop-list=upnext]"); const r = [...l.querySelectorAll(".queue-row")].map((x) => [Number(x.dataset.q), x.getBoundingClientRect()]); const h = r[0][1].height; return { total: Math.abs(l.getBoundingClientRect().height - h * ${ids.length}) < 1, even: r.every(([i, b]) => Math.abs(b.top - l.getBoundingClientRect().top - i * h) < 1) }; })()`);
  check("rows sit at their place", gap.total && gap.even, JSON.stringify(gap));

  await js(`document.querySelector('[data-q="0"]').focus()`);
  for (let k = 0; k < 40; k++) await key("ArrowDown"), await app.sleep(15);
  check("40 × arrow down", await until(async () => (await focused()) === 40), `row ${await focused()}`);
  const seen = await js(`(() => { const a = document.activeElement.getBoundingClientRect(), s = document.querySelector(".rp-scroll[data-drop=queue]").getBoundingClientRect(); return a.top >= s.top - 1 && a.bottom <= s.bottom + 1; })()`);
  check("the focused row is in view", seen);

  const before = await upNext();
  await key("ArrowUp", 1);
  check("Alt + arrow up moves the entry, focus follows", (await until(async () => (await upNext())[39] === before[40])) && (await until(async () => (await focused()) === 39)), `row ${await focused()}`);
  await key("Delete");
  check("Delete removes it, focus stays at its place", (await until(async () => (await upNext()).length === ids.length - 1)) && (await until(async () => (await focused()) === 39)), `row ${await focused()}`);

  await js(`document.querySelector(".rp-scroll[data-drop=queue]").scrollTop = 50000`);
  await app.sleep(300);
  check("the end of a long scroll has rows", await js(`[...document.querySelectorAll("[data-q]")].filter((r) => { const b = r.getBoundingClientRect(); return b.top > 0 && b.bottom < innerHeight; }).length > 5`));
  check("focus is kept while scrolled away", (await focused()) === 39);
  await key("ArrowDown");
  check("the arrow keys go on from it", await until(async () => (await focused()) === 40), `row ${await focused()}`);

  const list = await upNext();
  const box = (q) => js(`(() => { const b = document.querySelector('[data-q="${q}"] .queue-text').getBoundingClientRect(); return { x: b.x + 20, y: b.y, h: b.height }; })()`);
  await js(`document.querySelector('[data-q="40"]').scrollIntoView({ block: "center" })`);
  await app.sleep(300);
  const [a, b] = [await box(40), await box(43)];
  const mouse = (type, x, y) => app.cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
  await mouse("mousePressed", a.x, a.y + a.h / 2);
  for (let k = 1; k <= 8; k++) await mouse("mouseMoved", a.x, a.y + a.h / 2 + ((b.y + b.h * 0.9 - a.y - a.h / 2) * k) / 8), await app.sleep(20);
  await mouse("mouseReleased", b.x, b.y + b.h * 0.9);
  check("dragging row 41 below row 44 moves it there", await until(async () => (await upNext())[43] === list[40]));
  check("focus follows the dragged row", await until(async () => (await focused()) === 43), `row ${await focused()}`);
  await app.invoke("queue_clear");

  // ---------- a rescan that finds nothing new ----------
  await js(`(() => { window.__n = 0; const T = window.__TAURI_INTERNALS__; return T.invoke("plugin:event|listen", { event: "library-changed", target: { kind: "Any" }, handler: T.transformCallback(() => window.__n++) }); })()`);
  const scan0 = (await app.invoke("library_status")).sources.map((s) => s.lastScan);
  await app.invoke("rescan");
  await until(async () => { const s = await app.invoke("library_status"); return s.scanning === null && s.sources.every((x, i) => x.status !== "ok" || x.lastScan !== scan0[i]); }, 60_000);
  await app.sleep(800);
  check("a rescan with nothing new refreshes no page", (await js("window.__n")) === 0, `${await js("window.__n")} refreshes`);
  check("the page shows no scan any more", !(await js(`/scanning/i.test(document.body.innerText)`)));
  check("no page errors", (await js("window.__xcmpErrors.length")) === 0, JSON.stringify(await js("window.__xcmpErrors.slice(0, 3)")));
} catch (e) {
  check("the script ran to its end", false, String(e));
} finally {
  await Promise.race([app.invoke("tray_menu_quit").catch(() => {}), app.sleep(2500)]);
  app.close();
  if (existsSync(kept)) copyFileSync(kept, places);
}
console.log(failed ? `${failed} FAILED` : "all passed");
process.exit(failed ? 1 : 0);
