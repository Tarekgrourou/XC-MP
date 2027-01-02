// Cleanup phase 2 gate: seek bar, "Then from" rows, Play after the end, multi-channel files, restart. Real release app on
// a library of its own. Needs <fixtures>: a folder with at least 6 stereo FLACs of 20 s or more and one 6-channel WAV.
//   node scripts/cleanup-2-gate.mjs <fixtures> [exe]
import { copyFileSync, existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { launch } from "./webview-cdp.mjs";

const [, , fixtures, exeArg] = process.argv;
const exe = exeArg ?? process.env.XCMP_EXE ?? resolve(import.meta.dirname, "../src-tauri/target/release/xcmp.exe");
const dir = mkdtempSync(join(tmpdir(), "xcmp-c2-"));
// nothing of the installed app is used: own library, own browser profile (its cached preferences). The window positions
// have one file for all; it is put back at the end.
const env = { XCMP_DB: join(dir, "library.db"), WEBVIEW2_USER_DATA_FOLDER: join(dir, "webview") };
const places = join(process.env.APPDATA, "com.xcmp.desktop", ".window-state.json");
const kept = join(dir, "window-state.json");
if (existsSync(places)) copyFileSync(places, kept);
let bad = 0;
const check = (name, ok, detail = "") => {
  if (!ok) bad++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail !== "" ? ` (${detail})` : ""}`);
};
let app = await launch({ exe, env, port: 9351 });
const ready = () => app.until("!!window.__TAURI_INTERNALS__");
await ready();
// the app can be gone before it answers: do not wait for the reply
const quit = () => Promise.race([app.invoke("tray_menu_quit").catch(() => {}), new Promise((r) => setTimeout(r, 1000))]);
const size = (pg, width, height) => pg.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const state = () => app.invoke("player_state");
const wait = async (f, ms = 5000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await app.sleep(40)) if (await f()) return true;
  return false;
};
const rect = (pg, sel, i = 0) => pg.evaluate(`(() => { const r = document.querySelectorAll(${JSON.stringify(sel)})[${i}]?.getBoundingClientRect(); return r ? { x: r.x, y: r.y + r.height / 2, w: r.width } : null; })()`);
const mouse = (pg, type, x, y, more = {}) => pg.cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, ...more });
const near = (a, b, tol = 400) => Math.abs(a - b) <= tol;
const thumb = (pg, sel) => pg.evaluate(`Number(document.querySelector(${JSON.stringify(sel)})?.getAttribute("aria-valuenow"))`);

try {
  await size(app, 1440, 900);
  await app.invoke("source_add", { path: resolve(fixtures) });
  // a new library numbers its tracks from 1
  const seven = Array.from({ length: 7 }, (_, i) => i + 1);
  await wait(async () => {
    await app.invoke("player_play_ids", { ids: seven, index: 0, name: "Gate" });
    await app.sleep(300);
    return (await app.invoke("queue_view")).contextUpcoming.length === 6;
  }, 30_000);
  await app.invoke("player_set_volume", { volume: 0.5, muted: false });
  await wait(async () => (await state()).state === "playing");
  const q0 = await app.invoke("queue_view");
  const all = [(await state()).track, ...q0.contextUpcoming];
  const wide = all.filter((r) => r.unsupported);
  check("M5 the 6-channel file is listed as can't play", wide.length === 1, wide.map((r) => r.title).join());
  const ids = all.filter((r) => !r.unsupported).map((r) => r.id);

  const start = async (index = 0, paused = true) => {
    await app.invoke("player_play_ids", { ids, index, name: "Gate" });
    await wait(async () => (await state()).state === "playing" && (await state()).track?.id === ids[index]);
    if (paused) {
      await app.invoke("player_set_paused", { paused: true });
      await wait(async () => (await state()).state === "paused");
    }
    await app.sleep(150);
  };

  // ---------- T5 in the play bar and the mini player ----------
  const seekChecks = async (pg, sel, where) => {
    await start();
    const dur = (await state()).durationMs;
    const b = await rect(pg, sel);
    const at = (f) => b.x + b.w * f;
    const p0 = (await state()).positionMs;
    await mouse(pg, "mousePressed", at(0.2), b.y);
    let early = false;
    for (const f of [0.3, 0.5, 0.7, 0.6]) {
      await mouse(pg, "mouseMoved", at(f), b.y);
      await app.sleep(60);
      if (!near((await state()).positionMs, p0, 50)) early = true;
    }
    const shown = await thumb(pg, sel);
    check(`${where}: no seek while dragging, the thumb follows`, !early && near(shown, 60, 3), `thumb ${shown} %`);
    await mouse(pg, "mouseReleased", at(0.6), b.y);
    await wait(async () => near((await state()).positionMs, dur * 0.6, 200));
    check(`${where}: paused seek on release, position kept`, near((await state()).positionMs, dur * 0.6, 200) && (await state()).state === "paused", `${(await state()).positionMs} of ${dur}`);
    await app.sleep(500);
    check(`${where}: thumb stays`, near(await thumb(pg, sel), 60, 3), await thumb(pg, sel));

    await mouse(pg, "mousePressed", at(0.1), b.y);
    await mouse(pg, "mouseMoved", at(0.2), b.y);
    await pg.evaluate(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: 1 }))`);
    await mouse(pg, "mouseReleased", at(0.2), b.y);
    await app.sleep(300);
    check(`${where}: a cancelled drag does not seek`, near((await state()).positionMs, dur * 0.6, 200));

    await mouse(pg, "mousePressed", at(0.5), b.y);
    await mouse(pg, "mouseMoved", at(0.8), b.y);
    await app.invoke("player_next");
    await wait(async () => (await state()).track?.id === ids[1]);
    await app.sleep(150);
    await mouse(pg, "mouseMoved", at(0.85), b.y);
    await mouse(pg, "mouseReleased", at(0.85), b.y);
    await app.sleep(300);
    check(`${where}: a track change drops the drag`, (await state()).positionMs < 3000, (await state()).positionMs);

    await app.invoke("player_set_paused", { paused: true });
    await app.invoke("player_seek", { ms: 5000 });
    await wait(async () => near((await state()).positionMs, 5000, 50));
    await app.sleep(200);
    const wheel = (deltaY, modifiers = 0) => pg.cdp("Input.dispatchMouseEvent", { type: "mouseWheel", x: at(0.5), y: b.y, deltaX: 0, deltaY, modifiers });
    await wheel(-100);
    await wheel(-100);
    await app.sleep(600);
    check(`${where}: 2 notches up = +10 s`, near((await state()).positionMs, 15_000, 60), (await state()).positionMs);
    await wheel(100, 8);
    await app.sleep(600);
    check(`${where}: Shift + 1 notch down = -1 s`, near((await state()).positionMs, 14_000, 60), (await state()).positionMs);
  };
  await seekChecks(app, ".pb-seek-slider[role=slider], .pb-seek-slider [role=slider]", "play bar");

  // ---------- T4 ---------- (1.4 CR-37: every row has data-q; Up next is the q-from section)
  await start(0, false);
  await app.invoke("queue_add", { ids: [ids[4]], next: false });
  if (!(await rect(app, ".queue-row"))?.w) await app.evaluate(`[...document.querySelectorAll(".pb-right button")].find((b) => b.getAttribute("aria-pressed") === "false")?.click()`);
  await wait(async () => (await rect(app, "[aria-labelledby=q-from] .queue-row", 1))?.w > 0);
  await app.sleep(500); // the panel slides in
  const ctxTitles = await app.evaluate(`[...document.querySelectorAll("[aria-labelledby=q-from] .queue-row")].map((r) => r.querySelector(".box-title").textContent)`);
  const target = (await app.invoke("queue_view")).contextUpcoming[1];
  const at = ctxTitles.lastIndexOf(target.title);
  const row = await rect(app, "[aria-labelledby=q-from] .queue-row .queue-text", at);
  await mouse(app, "mousePressed", row.x + 10, row.y);
  await mouse(app, "mouseReleased", row.x + 10, row.y);
  await mouse(app, "mousePressed", row.x + 10, row.y, { clickCount: 2 });
  await mouse(app, "mouseReleased", row.x + 10, row.y, { clickCount: 2 });
  await wait(async () => (await state()).track?.id === target.id);
  const q1 = await app.invoke("queue_view");
  check("T4 double-click on a \"Then from\" row plays it, Up next stays", (await state()).track?.id === target.id && q1.upNext.length === 1, (await state()).track?.title);
  check("T4 the list goes on from there", q1.contextUpcoming[0]?.id === ids[ids.indexOf(target.id) + 1]);
  check("T4 a wrong track id is refused", (await app.invoke("queue_jump", { at: q1.contextStart, trackId: 999 })) === false);
  await app.invoke("queue_clear");

  // ---------- Play after the queue ended ----------
  await start(ids.length - 1, false);
  await app.invoke("player_seek", { ms: (await state()).durationMs - 1000 });
  await wait(async () => (await state()).state === "stopped" && !(await state()).track, 8000);
  await app.sleep(200);
  const play = ".pb-transport .xc-icon-button, .pb-transport button";
  check("Play stays on after the end", (await app.evaluate(`!document.querySelectorAll(${JSON.stringify(play)})[2].disabled`)) && (await state()).canPlay);
  await app.evaluate(`document.querySelectorAll(${JSON.stringify(play)})[2].click()`);
  await wait(async () => (await state()).state === "playing");
  check("Play starts the list again", (await state()).track?.id === ids[0], (await state()).track?.title);

  // ---------- T7, T5 in the mini player ----------
  await app.evaluate(`dispatchEvent(new KeyboardEvent("keydown", { key: "m", ctrlKey: true, bubbles: true }))`);
  const mini = await app.attach("?mini");
  await mini.until(`!!document.querySelector(".mini-seek [role=slider]")`, 10_000);
  await app.sleep(500);
  await seekChecks(mini, ".mini-seek [role=slider]", "mini player");
  mini.close();

  // ---------- quit while paused, shuffle on ----------
  await app.invoke("player_set_shuffle", { on: true });
  await start(2);
  await app.invoke("player_seek", { ms: 12_345 });
  await wait(async () => (await state()).positionMs === 12_345);
  const before = await app.invoke("queue_view");
  await quit();
  await app.sleep(2500);
  app = await launch({ exe, env, port: 9352 });
  await ready();
  await wait(async () => (await state()).positionMs === 12_345, 10_000);
  const s = await state();
  const after = await app.invoke("queue_view");
  check("restart: paused at the same place", s.state === "paused" && s.positionMs === 12_345 && s.track?.id === ids[2], `${s.state} ${s.positionMs}`);
  check("restart: the same shuffled order", s.shuffle && JSON.stringify(after.contextUpcoming.map((r) => r.id)) === JSON.stringify(before.contextUpcoming.map((r) => r.id)));
  check("no errors in the console", !(await app.evaluate("window.__xcmpErrors.length")), JSON.stringify(await app.evaluate("window.__xcmpErrors.slice(0, 3)")));
} finally {
  await quit();
  await app.sleep(1500);
  app.close();
  if (existsSync(kept)) copyFileSync(kept, places);
}
console.log(bad ? `${bad} FAILED` : "all passed");
process.exit(bad ? 1 : 0);
