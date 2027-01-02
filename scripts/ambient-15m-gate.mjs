// 1.5-M gate (CR-58 Ambient and the Listening modes menu, N23; docs/design/v1.5/CHANGE-REQUESTS.md), in the real app on copies of a real library:
//   XCMP_WORK=<folder with library.db and library.art (copies)> [XCMP_OUT=<folder>] [XCMP_ONLY=ways-app,…] node scripts/ambient-15m-gate.mjs
// A debug build with the Vite dev server running (XCMP_EXE: another debug exe). Parts, three apps at a time, about a minute:
//   ways-app, ways-fs   every way in and out, where it goes back to, the focus, what the key or click did besides
//   idle                by itself after 1, 3, 10 minutes (the page's long timers run 40 times faster)
//   awake               when the screen is asked to stay on, and let go: what the page asks, and what Windows says
//                       (only if nothing else keeps the screen on at that moment)
//   covers              contrast on a white, black, yellow and missing cover; new song, paused, end of the queue
//   sizes-en, sizes-ar  the five widths and the three screens of CR-58, a very long title, the menu and Settings
// One hour: scripts/ambient-hour.mjs.
import { launch } from "./webview-cdp.mjs";
import { copyFileSync, existsSync, mkdirSync, rmdirSync, symlinkSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const exe = resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/debug/xcmp.exe"));
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.5-ambient");
mkdirSync(out, { recursive: true });
const LONG = "The Decline and Fall of Everything We Ever Said to Each Other on the Long Road Home, Part Two: Reprise for Orchestra, Choir and a Very Patient Audience (Remastered)";

const table = [];
const numbers = {};
const VK = { Enter: 13, Escape: 27, " ": 32, End: 35, Home: 36, ArrowUp: 38, ArrowDown: 40, F11: 122, Shift: 16, MediaPlayPause: 179, l: 76, x: 88 };

async function session(part, port, body) {
  const dir = resolve(tmpdir(), `xcmp-m15-${part}-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const db = resolve(dir, "library.db");
  copyFileSync(resolve(work, "library.db"), db);
  if (existsSync(resolve(work, "library.art"))) symlinkSync(resolve(work, "library.art"), resolve(dir, "library.art"), "junction");
  const d = new DatabaseSync(db);
  // three songs of three albums with covers; the third gets a very long title
  const ids = d.prepare("select min(t.id) id from tracks t join album_art x on x.album_id = t.album_id where x.kind <> 'none' and t.duration_ms > 120000 group by t.album_id order by t.album_id limit 3").all().map((r) => r.id);
  d.prepare("update tracks set title = ? where id = ?").run(LONG, ids[2]);
  d.close();
  const record = (n, check, ok, detail = "") => {
    table.push({ part, n, check, ok: !!ok, detail });
    if (!ok) console.log(`FAIL ${part} · ${n} · ${check}: ${JSON.stringify(detail)}`);
  };
  const app = await launch({ exe, port, env: { XCMP_DB: db, WEBVIEW2_USER_DATA_FOLDER: resolve(dir, "wv") } });
  try {
    const js = (f, ...a) => app.evaluate(`(${f})(...${JSON.stringify(a)})`);
    await app.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 60_000);
    // the address the app itself loaded: an edited module has another one
    await app.evaluate(`Promise.all(["/src/prefs/prefs.ts", "/src/modes/ambient-host.ts", "/src/library/player.ts", "/src/settings/SettingsDialog.tsx"].map((m) => import(performance.getEntriesByType("resource").map((r) => r.name).findLast((n) => n.includes(m)) ?? m))).then(([p, h, l, s]) => {
      const t = (window.__m15 = { set: p.setPrefs, get: p.getPrefs, state: l.getPlayerState, settings: s.openSettings, asked: [] });
      const ask = h.ambientHost.awake;
      h.ambientHost.awake = (on) => ask(on).then((held) => (t.asked.push([on, held]), held));
      // the covers the page shows can be replaced: a colour, or none
      const other = (url) => (t.cover && /xcart.*album/.test(url) ? t.cover : url);
      const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
      Object.defineProperty(HTMLImageElement.prototype, "src", { ...src, set(v) { src.set.call(this, other(v)); } });
      const attr = Element.prototype.setAttribute;
      HTMLImageElement.prototype.setAttribute = function (k, v) { attr.call(this, k, k === "src" ? other(String(v)) : v); };
      return 1;
    })`);
    await app.sleep(500); // the saved preferences load first
    const a = {
      app, js, record, ids,
      prefs: async (p) => (await js((p) => void window.__m15.set(p), p), await app.sleep(250)),
      size: async (width, height = 900) => (await app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }), await app.sleep(300)),
      shot: (name) => app.screenshot(resolve(out, `${name}.png`)),
      down: (key, o = {}) => app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code: key === " " ? "Space" : key.length === 1 ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: VK[key], modifiers: o.shift ? 8 : 0, autoRepeat: !!o.repeat }),
      up: (key, o = {}) => app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key, code: key === " " ? "Space" : key.length === 1 ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: VK[key], modifiers: o.shift ? 8 : 0 }),
      mouse: (type, x, y, more = {}) => app.cdp("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" || type === "mouseWheel" ? "none" : "left", clickCount: type === "mouseMoved" || type === "mouseWheel" ? 0 : 1, ...more }),
      where: () => js(() => ({ amb: !!document.querySelector("dialog.amb[open]"), fs: !!document.querySelector("dialog.fs[open]"), focus: document.activeElement?.ariaLabel ?? document.activeElement?.className ?? "" })),
      play: async (from, n = ids) => (await app.invoke("player_play_ids", { ids: n, index: from, name: "test" }), await app.until("window.__m15.state().state === 'playing'", 10_000), await app.sleep(400)),
      state: () => js(() => { const s = window.__m15.state(); return { state: s.state, track: s.track?.id, muted: window.__m15.get().muted }; }),
    };
    a.key = async (key, o) => (await a.down(key, o), await a.up(key, o), await app.sleep(220));
    a.shiftF11 = async () => (await a.down("Shift", { shift: true }), await a.down("F11", { shift: true }), await a.up("F11", { shift: true }), await a.up("Shift"), await app.sleep(450));
    a.click = async (s) => {
      const p = typeof s === "string" ? await js((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, s) : s;
      await a.mouse("mouseMoved", ...p);
      await a.mouse("mousePressed", ...p);
      await a.mouse("mouseReleased", ...p);
      await app.sleep(350);
    };
    a.scene = () => app.until("!!document.querySelector('.amb .amb-song') && document.querySelectorAll('.amb .amb-song').length === 1", 6000).then(() => true, () => false);
    await a.prefs({ theme: "light", lang: "en", muted: true, panelOpen: false, lmArtLast: true, lmLast: "fs", ambIdle: "3", ambAwake: true });
    await a.size(1440);
    await body(a);
    const errors = await js(() => window.__xcmpErrors ?? []);
    record("all", "console clean", errors.length === 0, errors);
    await app.close();
    await app.sleep(700);
    a.ended?.();
  } finally {
    await app.close();
    await app.sleep(500);
    // the link first, so nothing can follow it to the thumbnails
    if (existsSync(resolve(dir, "library.art"))) rmdirSync(resolve(dir, "library.art"));
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch((e) => console.log(`left behind: ${dir} (${e.code})`));
  }
}

const MODES = ".pb-right > .xc-icon-btn";
/** Every way out, one after the other. `open` brings Ambient up; `back` is where it must lead. */
async function waysOut(a, open, back) {
  const { app, record } = a;
  const same = (w) => !w.amb && w.fs === back.fs && w.focus === back.focus;
  const out = async (name, act) => {
    await open();
    await app.sleep(350); // past the first 500 ms with the time `open` takes
    const was = await a.state();
    await act();
    await app.sleep(350);
    const [w, now] = [await a.where(), await a.state()];
    record(1, `out by ${name}: back where it was, and nothing else happened`, same(w) && JSON.stringify(now) === JSON.stringify(was), { w, back, was, now });
  };
  await out("Esc", () => a.key("Escape"));
  await out("Space", () => a.key(" "));
  await out("Space held down", async () => (await a.down(" "), await app.sleep(60), await a.down(" ", { repeat: true }), await a.down(" ", { repeat: true }), await a.up(" ")));
  await out("a letter", () => a.key("x"));
  await out("L", () => a.key("l"));
  await out("F11", () => a.key("F11"));
  await out("Shift F11", () => a.shiftF11());
  await out("Shift alone", () => a.key("Shift"));
  await out("a click", () => a.click([700, 450]));
  await out("a click where play is", () => a.click([411, 862]));
  await out("the wheel", async () => (await a.mouse("mouseWheel", 1250, 862, { deltaX: 0, deltaY: 120 }), await a.mouse("mouseWheel", 1250, 862, { deltaX: 0, deltaY: 120 })));
  await out("a move of 12 px", async () => (await a.mouse("mouseMoved", 600, 400), await a.mouse("mouseMoved", 612, 400)));
  // what doesn't leave
  await open();
  await app.sleep(350);
  await a.mouse("mouseMoved", 500, 300);
  await a.mouse("mouseMoved", 505, 303);
  await app.sleep(200);
  record(1, "a move of 6 px stays", (await a.where()).amb);
  await a.key("MediaPlayPause");
  record(1, "a media key stays", (await a.where()).amb);
  await a.key("Escape");
}

const waysApp = async (a) => {
  const { app, js, record } = a;
  await a.play(0);
  await js((s) => document.querySelector(s).focus(), ".tb-search");
  const at = (await a.where()).focus;
  await a.shiftF11();
  record(1, "Shift F11 opens Ambient from the app", (await a.where()).amb && !(await a.where()).fs);
  record(1, "the first 500 ms ignore the mouse", await (async () => {
    await a.key("Escape");
    await js((s) => document.querySelector(s).focus(), ".tb-search");
    await a.down("F11", { shift: true });
    await a.up("F11", { shift: true });
    await a.mouse("mouseMoved", 100, 100);
    await a.mouse("mouseMoved", 300, 300);
    await a.mouse("mousePressed", 300, 300);
    await a.mouse("mouseReleased", 300, 300);
    const r = (await a.where()).amb;
    await app.sleep(500);
    await a.key("Escape");
    return r;
  })());
  await waysOut(a, async () => (await js((s) => document.querySelector(s).focus(), ".tb-search"), await a.shiftF11()), { fs: false, focus: at });
  // the menu
  await a.click(MODES);
  const lines = await js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem]")].map((e) => e.innerText.replace(/\n/g, " | ")));
  record(6, "the menu: Mini player, Full screen, Ambient, the switch", lines.length === 4 && /^Ambient \| Large artwork and a clock \| Shift F11$/.test(lines[2]), lines);
  for (const k of ["Home", "ArrowDown", "ArrowDown", "Enter"]) await a.key(k);
  await app.sleep(700);
  record(1, "the menu opens Ambient", (await a.where()).amb);
  await a.key("Escape");
  const w = await a.where();
  record(1, "back to the app, focus on the menu's button", !w.amb && !w.fs && w.focus === "Listening modes", w);
  // the artwork
  record(1, "the artwork is named after the last mode", (await js(() => document.querySelector(".pb-art").title)) === "Ambient (Shift F11)");
  await a.click(".pb-art");
  await app.sleep(500);
  const open = (await a.where()).amb;
  await a.key("Escape");
  const b = await a.where();
  record(1, "the artwork opens it; back to the app, focus on the artwork", open && !b.amb && b.focus === "Ambient", b);
  // as before
  await a.key("F11");
  await app.sleep(500);
  const fs = await a.where();
  await a.key("F11");
  await app.sleep(500);
  record(6, "F11 still opens and closes the full-screen player", fs.fs && !fs.amb && !(await a.where()).fs, fs);
  for (const t of ["rawKeyDown", "keyUp"]) await app.cdp("Input.dispatchKeyEvent", { type: t, key: "m", code: "KeyM", windowsVirtualKeyCode: 77, modifiers: 2 });
  const mini = await app.attach("?mini").then((p) => p.until("!!document.querySelector('.mini-art')", 15_000).then(() => p), () => null);
  record(6, "Ctrl M still opens the mini player", !!mini);
  const inMini = mini ? await mini.evaluate("[...document.querySelectorAll('button')].map((b) => b.ariaLabel).join()") : "";
  record(6, "the mini player has no Ambient", !!mini && !/Ambient/.test(inMini), inMini);
  await mini?.evaluate("document.querySelectorAll('.mini-tools button')[3].click()").catch(() => undefined);
};

const waysFs = async (a) => {
  const { app, js, record } = a;
  await a.play(0);
  await a.key("F11");
  await app.sleep(600);
  const clock = ".fs-top [aria-label=Ambient]";
  record(1, "the clock button stands before Mini player", await js((s) => document.querySelector(s)?.nextElementSibling?.ariaLabel === "Mini player" && /Shift F11/.test(document.querySelector(s).title), clock));
  await a.shot("full-screen-light-en");
  await waysOut(a, async () => (await js(() => document.querySelector(".fs-play").focus()), await a.shiftF11()), { fs: true, focus: "Pause" });
  await a.click(clock);
  await app.sleep(500);
  const open = (await a.where()).amb;
  await a.key("Escape");
  const w = await a.where();
  record(1, "the clock button opens it; back to the full-screen player, focus on the button", open && w.fs && w.focus === "Ambient", w);
  record(6, "Esc then leaves the full-screen player", await (async () => (await a.key("Escape"), await app.sleep(400), !(await a.where()).fs))());
};

const idle = async (a) => {
  const { app, js, record } = a;
  const FASTER = 40;
  await js((n) => {
    const real = window.setTimeout.bind(window);
    window.__m15.long = [];
    window.setTimeout = (f, ms, ...r) => (ms >= 60_000 && ms % 60_000 === 0 ? (window.__m15.long.push(ms), real(f, ms / n, ...r)) : real(f, ms, ...r));
  }, FASTER);
  await a.play(0);
  await a.prefs({ ambIdle: "1", lmLast: "mini" });
  await a.key("F11");
  const opens = async (ms) => app.until("!!document.querySelector('dialog.amb[open]')", ms).then(() => true, () => false);
  await js(() => document.querySelector(".fs-play").focus());
  record(1, "by itself after 1 minute", await opens(2500));
  await a.key("Escape");
  const w = await a.where();
  record(1, "back to the full-screen player, same focus", w.fs && !w.amb && w.focus === "Pause", w);
  record(1, "starting by itself isn't the last mode used", (await js(() => window.__m15.get().lmLast)) === "fs");
  // input restarts it
  const t0 = Date.now();
  let early = false;
  for (let i = 0; Date.now() - t0 < 3000; i++) (await a.mouse("mouseMoved", 400 + (i % 2) * 20, 300), await app.sleep(300), (early ||= (await a.where()).amb));
  record(1, "moving the mouse keeps it away", !early);
  record(1, "and it comes once that stops", await opens(2500));
  await a.key("Escape");
  await app.invoke("player_set_paused", { paused: true });
  record(1, "not while paused", !(await opens(2300)));
  await app.invoke("player_set_paused", { paused: false });
  record(1, "again after play", await opens(2800));
  await a.key("Escape");
  await a.key("l");
  record(1, "not with a side panel open", !(await opens(2300)));
  await a.key("l");
  await a.prefs({ ambIdle: "off" });
  record(1, "not when Off", !(await opens(2300)));
  await js(() => (window.__m15.long.length = 0));
  await a.prefs({ ambIdle: "3" });
  await a.prefs({ ambIdle: "10" });
  const long = await js(() => window.__m15.long);
  record(1, "3 and 10 minutes set that time", long.includes(180_000) && long.at(-1) === 600_000, long);
  await a.key("Escape");
  await app.sleep(400);
  await a.prefs({ ambIdle: "1" });
  record(1, "not in the app window", !(await opens(2300)));
};

/** does any program keep the screen on? Needs no administrator, unlike `powercfg /requests`, but doesn't say which */
function screenKept() {
  const ps = `Add-Type -Name P -Namespace W -MemberDefinition '[DllImport("powrprof.dll")] public static extern uint CallNtPowerInformation(int l, IntPtr i, uint il, out uint o, uint ol);'; $s = 0; [void][W.P]::CallNtPowerInformation(16, [IntPtr]::Zero, 0, [ref]$s, 4); $s`;
  return (Number(execFileSync("powershell.exe", ["-NoProfile", "-Command", ps]).toString()) & 2) !== 0;
}

const awake = async (a) => {
  const { app, js, record } = a;
  const last = async () => (await app.sleep(350), js(() => window.__m15.asked.at(-1)));
  const is = async (check, on) => {
    const l = await last();
    record(5, check, !!l && l[0] === on && l[1] === on, l);
  };
  await a.play(0);
  const other = screenKept();
  const windows = (check, on) => (other ? console.log(`not checked, another program keeps the screen on: ${check}`) : record(5, `Windows: ${check}`, screenKept() === on));
  await js(() => (window.__m15.asked.length = 0));
  await a.key("F11");
  record(5, "the full-screen player doesn't ask", (await last()) == null);
  await a.shiftF11();
  await is("Ambient while music plays: on", true);
  windows("on in Ambient", true);
  await app.invoke("player_set_paused", { paused: true });
  await is("paused: let go", false);
  windows("off when paused", false);
  await app.invoke("player_set_paused", { paused: false });
  await is("playing again: on", true);
  await a.prefs({ ambAwake: false });
  await is("setting off: let go", false);
  await a.prefs({ ambAwake: true });
  await is("setting on: on", true);
  await a.key("Escape");
  await is("left: let go", false);
  windows("off after leaving", false);
  await a.shiftF11();
  await is("open again: on", true);
  // closed to the tray, and shown again
  await a.prefs({ closeButton: "tray" });
  await app.invoke("plugin:window|close", { label: "main" });
  await app.sleep(800);
  windows("off when the window is closed to the tray", false);
  await app.invoke("player_set_paused", { paused: true }); // a media key, with the window away
  await app.sleep(500);
  await app.invoke("player_set_paused", { paused: false });
  await app.sleep(800);
  windows("and stays off when the music is paused and goes on there", false);
  const hidden = await last();
  record(5, "asked for with the window away: not given", hidden?.[0] === true && hidden[1] === false, hidden);
  await app.invoke("tray_menu_show_app", { page: null }); // quiet in a test run
  await app.sleep(800);
  windows("on when the window is back", true);
  await app.invoke("plugin:window|minimize", { label: "main" });
  await app.sleep(800);
  windows("off when minimized", false);
  await app.invoke("plugin:window|unminimize", { label: "main" });
  await app.sleep(800);
  windows("on when restored", true);
  const gone = "wasapi:{0.0.0.00000000}.{00000000-0000-0000-0000-000000000015}";
  await app.invoke("player_set_output", { id: gone });
  await app.until("window.__m15.state().outputLost", 8000).catch(() => undefined);
  await is("output lost: let go", false);
  record(4, "and Ambient stays, paused", (await a.where()).amb && (await js(() => !!document.querySelector(".amb-pause"))), await js(() => { const s = window.__m15.state(); return [s.state, s.outputLost]; }));
  // the app ends without saying goodbye
  await app.invoke("player_set_output", { id: null });
  await app.sleep(600);
  await app.invoke("player_set_paused", { paused: false });
  await app.sleep(600);
  windows("on again with an output", true);
  a.ended = () => windows("off when the app is killed", false);
};

const solid = (c) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="${c}"/></svg>`)}`;
const covers = async (a) => {
  const { app, js, record, ids } = a;
  const contrast = () =>
    js(() => {
      const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      const L = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      const rgb = (e) => getComputedStyle(e).color.match(/[\d.]+/g).slice(0, 3).map(Number);
      const c = document.querySelector(".amb-ground:last-of-type canvas") ?? [...document.querySelectorAll(".amb-ground canvas")].at(-1);
      let top = L(18, 20, 24);
      if (c) {
        const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        top = 0;
        for (let i = 0; i < d.length; i += 4) top = Math.max(top, L(d[i], d[i + 1], d[i + 2]));
      }
      const worst = (s) => Math.round(((L(...rgb(document.querySelector(s))) + 0.05) / (top + 0.05)) * 100) / 100;
      return { canvas: !!c, clock: worst(".amb-clock"), title: worst(".amb-title"), date: worst(".amb-clock + span"), sub: worst(".amb-sub") };
    });
  await app.invoke("queue_clear"); // the copied library's own Up next
  await app.invoke("player_set_shuffle", { on: false });
  await app.invoke("player_set_repeat", { repeat: "off" });
  await a.play(0);
  const real = ["white", "black", "#ffe600"];
  for (const [name, cover] of [["white", solid("white")], ["black", solid("black")], ["yellow", solid(real[2])], ["none", "data:image/png;base64,AAAA"], ["real", null]]) {
    await js((c) => void (window.__m15.cover = c), cover);
    await a.shiftF11();
    if (name === "none") await app.sleep(2600);
    await a.scene();
    await app.sleep(400);
    const c = await contrast();
    numbers[`contrast, ${name}`] = c;
    record(2, `${name} cover: every text 4.5:1 or more`, c.canvas === (name !== "none") && Math.min(c.clock, c.title, c.date, c.sub) >= 4.5, c);
    if (name === "none") record(2, "no cover: the note", await js(() => !!document.querySelector(".amb-art .xc-art-note") && !document.querySelector(".amb-art .xc-art-letter")));
    await a.shot(`ambient-${name}`);
    await a.key("Escape");
  }
  // a new song: both for 600 ms, then one
  await a.shiftF11();
  await a.scene();
  await js(() => {
    window.__m15.seen = [];
    new MutationObserver(() => window.__m15.seen.push([performance.now(), document.querySelectorAll(".amb-song").length])).observe(document.querySelector(".amb"), { childList: true, subtree: true });
  });
  const before = await js(() => document.querySelector(".amb-clock").getBoundingClientRect().top);
  await app.invoke("player_next");
  await app.until("window.__m15.seen.some(([, n]) => n === 2)", 5000).catch(() => undefined);
  await app.sleep(1000);
  const fade = await js(() => { const s = window.__m15.seen, two = s.find(([, n]) => n === 2), one = s.find(([t, n]) => two && t > two[0] && n === 1); return two && one ? Math.round(one[0] - two[0]) : null; });
  record("fade", "a new song crosses in 600 ms", fade !== null && fade >= 560 && fade <= 800, fade);
  record("fade", "the clock stands still", Math.abs((await js(() => document.querySelector(".amb-clock").getBoundingClientRect().top)) - before) < 9);
  await app.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await js(() => (window.__m15.seen.length = 0));
  await app.invoke("player_previous");
  await app.sleep(1500);
  record("fade", "reduced motion: no fade", await js(() => window.__m15.seen.length > 0 && window.__m15.seen.every(([, n]) => n === 1)), await js(() => window.__m15.seen));
  await app.cdp("Emulation.setEmulatedMedia", { features: [] });
  // paused, and the end of the queue
  await app.invoke("player_set_paused", { paused: true });
  await app.sleep(300);
  record("states", "paused: the icon before the title", await js(() => document.querySelector(".amb-title").firstElementChild.classList.contains("amb-pause")));
  await a.shot("ambient-paused");
  await a.prefs({ queueEnd: "stop" });
  await app.invoke("queue_clear"); // "previous" put a song there
  await a.play(0, [ids[0]]);
  await app.sleep(1500);
  const title = await js(() => document.querySelector(".amb-title").innerText);
  await app.invoke("player_next");
  await app.sleep(1200);
  const end = await js(() => ({ amb: !!document.querySelector("dialog.amb[open]"), title: document.querySelector(".amb-title")?.innerText, pause: !!document.querySelector(".amb-pause"), state: window.__m15.state().state, track: !!window.__m15.state().track }));
  record("states", "end of the queue: it stays, paused, with the last song", end.amb && end.pause && end.title === title && end.state !== "playing", { end, title });
  await a.key("Escape");
  record("states", "and it can be left", !(await a.where()).amb);
};

const sizes = (lang) => async (a) => {
  const { app, js, record } = a;
  const theme = lang === "ar" ? "dark" : "light";
  await a.prefs({ lang, theme });
  // the menu and Settings
  await a.click(MODES);
  await a.shot(`menu-${theme}-${lang}`);
  const off = await js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem]")].map((e) => e.ariaDisabled === "true" || e.disabled));
  const loaded = await js(() => !!window.__m15.state().track);
  record(6, "the three modes are disabled only when nothing plays", off.length === 4 && off.slice(0, 3).every((x) => x === !loaded) && !off[3], { off, loaded });
  await a.key("Escape");
  await js(() => void window.__m15.settings("general"));
  await app.sleep(600);
  await a.shot(`settings-${theme}-${lang}`);
  const groups = await js(() => [...document.querySelectorAll(".xc-dialog .set-group-title")].map((e) => e.innerText.toLowerCase()));
  record("settings", "the group stands above Window", groups[0] === (lang === "ar" ? "ملء الشاشة" : "full screen") && groups.length > 2, groups);
  const pressed = await js(() => [...document.querySelectorAll(".xc-dialog .set-group:first-of-type [role=radio], .xc-dialog .set-group:first-of-type [role=switch], .xc-dialog .set-group:first-of-type button")].map((e) => [e.innerText, e.ariaChecked ?? e.ariaPressed]));
  record("settings", "3 min and on, by default", pressed.some(([t, c]) => /^3/.test(t) && c === "true") && pressed.at(-1)[1] === "true", pressed);
  await a.key("Escape");
  await app.sleep(300);
  await a.play(2);
  await a.shiftF11();
  await a.scene();
  for (const [w, h] of [[960, 640], [1100, 700], [1280, 720], [1440, 900], [1920, 1080], [3440, 1440]]) {
    await a.size(w, h);
    await app.sleep(150);
    const r = await js(() => {
      const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
      const title = document.querySelector(".amb-title > span");
      return {
        art: box(".amb-art"), col: box(".amb-col"), parts: [".amb-clock", ".amb-clock + span", ".amb-line", ".amb-title", ".amb-sub", ".amb-bar"].map(box),
        lines: Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight)),
        clock: parseFloat(getComputedStyle(document.querySelector(".amb-clock")).fontSize), weight: getComputedStyle(document.querySelector(".amb-clock")).fontWeight, font: document.fonts.check("300 20px 'IBM Plex Sans'"),
        edge: [".amb-title > span", ".amb-sub"].map((s) => { const g = document.createRange(); g.selectNodeContents(document.querySelector(s)); const b = g.getBoundingClientRect(), c = document.querySelector(".amb-col").getBoundingClientRect(); return Math.round(document.documentElement.dir === "rtl" ? c.right - b.right : b.left - c.left); }),
        cursor: getComputedStyle(document.querySelector(".amb")).cursor, rtl: document.documentElement.dir, back: getComputedStyle(document.querySelector(".amb")).backgroundColor, text: document.querySelector(".amb-clock").innerText, date: document.querySelector(".amb-clock + span").innerText,
      };
    });
    const inside = (b) => b[0] >= 0 && b[1] >= 0 && b[2] <= w && b[3] <= h;
    const apart = lang === "ar" ? r.col[2] <= r.art[0] : r.art[2] <= r.col[0];
    const stacked = r.parts.every((p, i) => i === 0 || p[1] >= r.parts[i - 1][3]);
    numbers[`${w}x${h} ${lang}`] = { cover: r.art[2] - r.art[0], clock: Math.round(r.clock), time: r.text, date: r.date };
    record(3, `${w} x ${h}: nothing overlaps or leaves the screen, the long title takes two lines`, inside(r.art) && inside(r.col) && r.parts.every(inside) && apart && stacked && r.lines <= 2 && r.cursor === "none" && r.weight === "300" && r.font, r);
    record(3, `${w} x ${h}: a Latin title stands at the interface's edge`, r.edge[1] <= 2 && r.edge[1] >= -2 && r.edge[0] >= -2 && r.edge[0] < 60, r.edge);
    if (w === 1440) record(3, "1440 x 900: cover 520, time 132", Math.abs(r.art[2] - r.art[0] - 522) <= 2 && Math.round(r.clock) === 132, r);
    if (w >= 1280) await a.shot(`ambient-long-${w}-${lang}`);
    if (w === 1440) {
      await app.invoke("player_set_paused", { paused: true });
      await app.sleep(300);
      await a.shot(`ambient-long-paused-${lang}`);
      await app.invoke("player_set_paused", { paused: false });
      await app.sleep(300);
    }
  }
  await a.size(1440);
  await app.invoke("player_previous");
  await app.sleep(1800);
  await a.shot(`ambient-${theme}-${lang}`);
  record("all", "always dark", (await js(() => getComputedStyle(document.querySelector(".amb")).backgroundColor)) === "rgb(18, 20, 24)");
  await a.key("Escape");
};

const PARTS = { "ways-app": waysApp, "ways-fs": waysFs, idle, covers, "sizes-en": sizes("en"), "sizes-ar": sizes("ar"), awake };
const only = process.env.XCMP_ONLY?.split(",");
const todo = Object.entries(PARTS).filter(([k]) => !only || only.includes(k));
const ports = Object.fromEntries(Object.keys(PARTS).map((k, i) => [k, Number(process.env.XCMP_PORT ?? 9560) + i]));
const run = async (list) => {
  for (let next; (next = list.shift()); )
    await session(next[0], ports[next[0]], next[1]).catch((e) => {
      table.push({ part: next[0], n: "all", check: "ran to the end", ok: false, detail: String(e?.stack ?? e).slice(0, 500) });
      console.log(`FAIL ${next[0]} · ran to the end: ${table.at(-1).detail}`);
    });
};
// awake runs alone, last: the other parts are in Ambient too, and Windows only says that something keeps the screen on.
const alone = todo.filter(([k]) => k === "awake");
const rest = todo.filter(([k]) => k !== "awake");
await Promise.all([run(rest), run(rest), run(rest)]);
await run(alone);
if (!only) writeFileSync(resolve(out, "results.json"), `${JSON.stringify({ numbers, table }, null, 1)}\n`);
else console.log(JSON.stringify(numbers));
console.log(`${table.filter((r) => r.ok).length} of ${table.length} passed`);
process.exit(table.every((r) => r.ok) ? 0 : 1);
