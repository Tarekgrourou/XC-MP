// The 1.4 player bar. Since 1.5 its CR-36 lines (buttons, widths, Settings switch) fail: use player-15p-gate.mjs for the bar.
// 1.4-P gate (CR-33 to CR-36, docs/design/v1.4/CHANGE-REQUESTS.md), in the real app on copies of a real library:
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] [XCMP_EXE=<xcmp.exe>] [XCMP_ONLY=widths|use] node scripts/player-14p-gate.mjs
// The bench build by default, or a debug build with the Vite dev server (started after the last edit), passed as XCMP_EXE.
// Two apps side by side: `widths` (the player bar and title bar at every width, both languages), `use` (what the buttons do).
import { launch } from "./webview-cdp.mjs";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const exe = resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe"));
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.4-player");
mkdirSync(out, { recursive: true });

const table = [];
const record = (bug, check, ok, detail = "") => {
  table.push({ bug, check, ok: !!ok, detail: typeof detail === "string" ? detail : JSON.stringify(detail) });
  if (!ok) console.log(`FAIL ${bug} · ${check}: ${table.at(-1).detail}`);
};

async function session(tag, port, body) {
  const dir = resolve(work, `player-${tag}-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  copyFileSync(resolve(work, "library.db"), resolve(dir, "library.db"));
  const app = await launch({ exe, port, env: { XCMP_DB: resolve(dir, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(dir, "wv") } });
  const js = (f, ...a) => app.evaluate(`(${f})(...${JSON.stringify(a)})`);
  const ready = async () => {
    await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 60_000);
    // bench builds have the hooks; on the dev server they come from the modules themselves
    if (await js(() => location.port === "1420"))
      await app.evaluate(`Promise.all(["/src/prefs/prefs.ts", "/src/shell/nav.ts", "/src/settings/SettingsDialog.tsx"].map((m) => import(m))).then(([p, n, s]) => { window.__xcmpSetPrefs = p.setPrefs; window.__xcmpNavigate = n.navigate; window.__xcmpOpenSettings = s.openSettings; return 1; })`);
    await app.until("typeof window.__xcmpSetPrefs === 'function' && typeof window.__xcmpNavigate === 'function' && typeof window.__xcmpOpenSettings === 'function'");
    await app.sleep(500); // the saved preferences load first
  };
  const a = {
    app, js, ready,
    settle: (ms = 350) => app.sleep(ms),
    prefs: async (p) => (await js((p) => void window.__xcmpSetPrefs(p), p), await app.sleep(250)),
    go: async (page, init = {}) => (await js((p, i) => void window.__xcmpNavigate(p, i), page, init), await app.sleep(650)),
    size: async (width, height = 998) => (await app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }), await app.sleep(350)),
    shot: (f) => app.screenshot(resolve(out, f)),
    mouse: (type, x, y, o = {}) =>
      app.cdp("Input.dispatchMouseEvent", { type, x, y, button: o.button ?? (type === "mouseMoved" && !o.down ? "none" : "left"), buttons: o.down || type === "mousePressed" ? 1 : 0, clickCount: type === "mouseMoved" ? 0 : (o.count ?? 1) }),
    key: async (key, code, vk, ctrl) => {
      for (const type of ["rawKeyDown", "keyUp"])
        await app.cdp("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: vk, modifiers: ctrl ? 2 : 0, commands: ctrl && key === "a" && type === "rawKeyDown" ? ["selectAll"] : [] });
      await app.sleep(120);
    },
  };
  a.click = async (x, y, o) => (await a.mouse("mouseMoved", x, y), await a.mouse("mousePressed", x, y, o), await a.mouse("mouseReleased", x, y, o), await app.sleep(250));
  a.drag = async (from, to, during) => {
    await a.mouse("mouseMoved", ...from);
    await a.mouse("mousePressed", ...from);
    for (const k of [0.1, 0.5, 1]) await a.mouse("mouseMoved", from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, { down: true });
    await app.sleep(200);
    const r = during ? await during() : undefined;
    await a.mouse("mouseReleased", ...to);
    await app.sleep(300);
    return r;
  };
  a.at = (sel, i = 0) => js((s, i) => { const r = [...document.querySelectorAll(s)].at(i)?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, sel, i);
  try {
    await app.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await ready();
    await a.prefs({ theme: "light", lang: "en", dirMode: "auto", sidebarW: 256, panelW: 320, panelOpen: true, panelTab: "queue" });
    await body(a);
    const errors = (await js(() => window.__xcmpErrors)).filter((e) => !/ResizeObserver loop/.test(e)); // harmless browser notice
    record("all", `${tag}: console clean`, errors.length === 0, errors.slice(0, 3).join(" || ").slice(0, 600));
  } catch (e) {
    record("all", `${tag}: ran to the end`, false, String(e?.stack ?? e).slice(0, 600));
  } finally {
    await app.close();
  }
}


// ---------- widths ----------
const ACCEPT = { 960: 96, 1100: 220, 1280: 200, 1440: 270, 1920: 700 };
const WIDTHS = [960, 1000, 1099, 1100, 1279, 1280, 1366, 1399, 1400, 1439, 1440, 1599, 1600, 1919, 1920];
const TIMES = ["1:02:33", "−1:08:19"];
async function widths(a) {
  const { app, js } = a;
  const measure = (long) =>
    js((long, times) => {
      // an hour-long track: only the two times differ, so they are written in
      const ends = [...document.querySelectorAll(".pb-time")];
      const was = ends.map((e) => e.firstChild.data);
      if (long) ends.forEach((e, i) => (e.firstChild.data = times[i]));
      const w = (s) => Math.round(document.querySelector(s).getBoundingClientRect().width);
      const gap = (bar, sel) => {
        const box = bar.getBoundingClientRect();
        const r = [...bar.querySelectorAll(sel)].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect()).sort((x, y) => x.left - y.left);
        let worst = Math.min(r[0].left - box.left, box.right - r.at(-1).right);
        for (let i = 1; i < r.length; i++) worst = Math.min(worst, r[i].left - r[i - 1].right);
        return Math.round(worst * 10) / 10;
      };
      const bar = document.querySelector(".playbar");
      const res = {
        seek: w(".pb-seek-slider"), vol: w(".pb-vol-slider"), now: w(".pb-now"), search: w(".tb-search"),
        bar: gap(bar, ".pb-art, .pb-now-text, .pb-now > .xc-icon-btn, .pb-transport > *, .pb-time, .pb-seek-slider, .pb-output, .pb-volume > *, .pb-right > .pb-queue, .pb-right > .xc-icon-btn"),
        title: gap(document.querySelector(".titlebar"), ".tb-history, .tb-search, .tb-drag, .tb-health, .tb-settings, .titlebar > .xc-icon-btn, .tb-window"),
        drag: w(".tb-drag"), word: !!document.querySelector(".pb-queue .t-body-strong"), pill: !!document.querySelector(".pb-pill[data-on] .t-badge"),
        count: document.querySelector(".pb-queue .t-tech").textContent,
      };
      if (long) ends.forEach((e, i) => (e.firstChild.data = was[i]));
      return res;
    }, long, TIMES);
  await app.invoke("player_set_shuffle", { on: true });
  const ids = (await app.invoke("queue_view")).upNext.map((t) => t.id);
  const budget = [];
  for (const n of ["short", "long"]) {
    if (n === "long") await app.invoke("queue_add", { ids: Array.from({ length: 5030 }, () => ids[0]), next: false });
    for (const lang of ["en", "ar"]) {
      await a.prefs({ lang });
      await a.settle(500);
      for (const w of WIDTHS) {
        await a.size(w);
        for (const hour of [false, true]) {
          const r = await measure(hour);
          budget.push({ w, lang, queue: n, hour, ...r });
          const least = ACCEPT[w] ?? 96;
          record("CR-36", `${w} ${lang}, ${n} queue${hour ? ", hour-long track" : ""}: seek bar ≥ ${least}, nothing overlaps`, r.seek >= least && r.vol >= 64 && r.bar >= 0, r);
          // what gives way, in order: nothing, the volume slider, then Now playing
          const floor = ACCEPT[w >= 1920 ? 1920 : w >= 1440 ? 1440 : w >= 1280 ? 1280 : w >= 1100 ? 1100 : 960];
          const full = w < 1100 ? 200 : w < 1280 ? 220 : 260;
          record("CR-36", `${w} ${lang}, ${n} queue${hour ? ", hour-long track" : ""}: the volume slider gives only what is needed, then Now playing`, (r.vol === 120 || r.seek <= floor + 1) && (r.now >= full - 1 || r.vol === 64), r);
          if (hour) continue;
          record("CR-34", `${w} ${lang}, ${n} queue: title bar fits, search 200 to 320`, r.title >= 0 && r.search >= 200 && r.search <= 320 && r.drag > 0, r);
          record("CR-35", `${w} ${lang}: words from 1400, Queue from 1600`, r.pill === w >= 1400 && r.word === w >= 1600, r);
        }
        if (n === "short" && [960, 1440, 1920].includes(w)) await a.shot(`bar-${w}-${lang}.png`);
      }
    }
  }
  if (!process.env.XCMP_ONLY) writeFileSync(resolve(out, "budget.json"), JSON.stringify(budget) + "\n");
  console.log(budget.filter((b) => ACCEPT[b.w] && !b.hour).map((b) => [b.w, b.lang, b.count, "seek", b.seek, "vol", b.vol, "now", b.now, "search", b.search].join(" ")).join("\n"));
}

// ---------- use ----------
async function use(a) {
  const { app, js } = a;
  const nameOf = (s) => js((s) => document.querySelector(s)?.getAttribute("aria-label"), s);
  const modes = ".pb-mode";
  const place = () => js(() => [...document.querySelectorAll(".pb-transport > *, .pb-seek-slider")].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.width]; }).flat().join());

  // CR-35: names, looks and nothing moves, in both languages, with and without words
  const look = (i) => js((i) => { const b = document.querySelectorAll(".pb-mode")[i], p = b.querySelector(".pb-pill:not([data-room])"); const c = getComputedStyle(p); return { name: b.getAttribute("aria-label"), on: p.hasAttribute("data-on"), word: p.querySelector(".t-badge")?.textContent ?? "", h: p.offsetHeight, icon: p.querySelector("use")?.getAttribute("href") ?? "", bg: c.backgroundColor, round: c.borderRadius }; }, i);
  const WORDS = { en: [["Shuffle off", ""], ["Shuffle on", "On"], ["Repeat off", ""], ["Repeat all", "All"], ["Repeat one", "One"]], ar: [["العشوائي متوقف", ""], ["العشوائي مفعّل", "مفعّل"], ["التكرار متوقف", ""], ["تكرار الكل", "الكل"], ["تكرار الأغنية", "واحدة"]] };
  for (const [lang, width] of [["en", 1920], ["ar", 1920], ["en", 1280]]) {
    await a.prefs({ lang });
    await a.size(width);
    await app.invoke("player_set_shuffle", { on: false });
    await app.invoke("player_set_repeat", { repeat: "off" });
    await js(() => document.activeElement?.blur());
    await a.settle();
    const seen = [], places = new Set([await place()]);
    seen.push(await look(0));
    await a.key("s", "KeyS", 83); await a.settle(300);
    places.add(await place()); seen.push(await look(0));
    seen.push(await look(1));
    for (let i = 0; i < 2; i++) { await a.key("r", "KeyR", 82); await a.settle(300); places.add(await place()); seen.push(await look(1)); }
    const ok = seen.every((s, i) => s.name === WORDS[lang][i][0] && s.word === (width >= 1400 ? WORDS[lang][i][1] : "") && s.h === 28 && s.on === [false, true, false, true, true][i]) && /repeat-one/.test(seen[4].icon) && !/repeat-one/.test(seen[3].icon);
    record("CR-35", `${lang} ${width}: S and R go through the states, with their names, words and pill`, ok, seen);
    record("CR-35", `${lang} ${width}: nothing in the transport moves`, places.size === 1, [...places]);
    await a.key("r", "KeyR", 82); await a.settle(300);
    record("CR-35", `${lang} ${width}: after Repeat one comes Repeat off`, (await look(1)).name === WORDS[lang][2][0]);
  }
  await a.click(...(await a.at(modes, 0)));
  record("CR-35", "a click turns shuffle off", (await nameOf(modes)) === "Shuffle off");

  // CR-36: the Queue button, docked and as a drawer
  const panel = () => js(() => ({ open: document.querySelector(".rpanel").hasAttribute("data-open"), tab: document.querySelector(".rpanel [role=tab][aria-selected=true]")?.id, pressed: document.querySelector(".pb-queue").getAttribute("aria-pressed"), tip: document.querySelector(".pb-queue").title }));
  const same = (p, open, tab) => p.open === open && (!open || p.tab === "rp-tab-" + tab) && p.pressed === String(open && tab === "queue") && p.tip === (open && tab === "queue" ? "Hide the queue panel" : "Show the queue panel");
  const q = async () => a.click(...(await a.at(".pb-queue")));
  for (const width of [1920, 1280]) {
    await a.size(width);
    await a.prefs({ lang: "en", panelOpen: false, panelTab: "info" });
    const steps = [];
    if (width === 1280 && (await panel()).open) await q();
    await a.prefs({ panelTab: "info" });
    const go = async (open, tab) => { const p = await panel(); steps.push([p, same(p, open, tab)]); };
    await go(false);
    await q(); await go(true, "queue"); // closed on Info: opens on Queue
    for (const t of ["info", "lyrics"]) { await a.click(...(await a.at("#rp-tab-" + t))); await go(true, t); await q(); await go(true, "queue"); }
    await q(); await go(false);
    record("CR-36", `${width}: the Queue button opens, switches to and closes the Queue tab`, steps.every((s) => s[1]), steps.filter((s) => !s[1]));
  }
  await a.size(1440);
  const view = await app.invoke("queue_view");
  const total = view.upNext.length + view.contextRemaining;
  record("CR-36", "the name has the count, also with the word hidden", (await nameOf(".pb-queue")) === `Queue ${total}`, { total, name: await nameOf(".pb-queue") });
  await app.invoke("queue_add", { ids: [view.current?.id ?? view.upNext[0].id], next: false });
  await a.settle(500);
  record("CR-36", "the count follows the queue", (await nameOf(".pb-queue")) === `Queue ${total + 1}`, await nameOf(".pb-queue"));
  record("CR-36", "order: output, volume, Queue, mini player, full screen; no queue button in the title bar", await js(() => [...document.querySelector(".pb-right").children].map((e) => e.className.split(" ")[0]).join() === "pb-output-wrap,pb-volume,pb-queue,xc-icon-btn,xc-icon-btn" && !/Queue/.test([...document.querySelectorAll(".titlebar [aria-label]")].map((e) => e.ariaLabel).join()))  );

  // full screen and mini player: button and shortcut
  const fs = () => js(() => !!document.querySelector("dialog.fs[open]"));
  await a.click(...(await a.at('.pb-right [aria-label="Full screen"]'))); await a.settle(600);
  const byButton = await fs();
  await a.key("F11", "F11", 122); await a.settle(600);
  const closed = !(await fs());
  await a.key("F11", "F11", 122); await a.settle(600);
  const byKey = await fs();
  await a.key("F11", "F11", 122); await a.settle(600);
  record("CR-36", "full screen: button and F11", byButton && closed && byKey, { byButton, closed, byKey });

  // the mini player is a window of its own; its last button closes it
  const miniOpens = async (open) => {
    await open();
    const mini = await app.attach("?mini");
    await mini.until("!!document.querySelector('.mini-art')", 15_000);
    await mini.evaluate("document.querySelectorAll('.mini-tools button')[3].click()").catch(() => {});
    await a.settle(1000);
    return true;
  };
  record("CR-36", "mini player: button", await miniOpens(async () => a.click(...(await a.at('.pb-right [aria-label="Mini player"]')))));
  record("CR-36", "mini player: Ctrl M", await miniOpens(() => a.key("m", "KeyM", 77, true)));

  // Settings › Window
  await app.evaluate("void window.__xcmpOpenSettings('general')");
  await app.until("!!document.querySelector('.xc-dialog')", 8000);
  await a.settle(400);
  const row = () => js(() => { const s = [...document.querySelectorAll(".xc-dialog [role=switch]")].find((e) => /Clicking the artwork/.test(document.getElementById(e.getAttribute("aria-labelledby"))?.textContent ?? "")); return s ? s.getAttribute("aria-checked") : null; });
  const before = await row();
  await js(() => [...document.querySelectorAll(".xc-dialog [role=switch]")].find((e) => /Clicking the artwork/.test(document.getElementById(e.getAttribute("aria-labelledby"))?.textContent ?? "")).click());
  await a.settle(300);
  record("CR-36", "Settings › Window has the artwork switch, on by default", before === "true" && (await row()) === "false", { before, after: await row() });
  await a.shot("settings-window.png");
  await a.prefs({ lmArtLast: true });
  await js(() => document.querySelector(".xc-dialog button").focus());
  await a.key("Escape", "Escape", 27);
  await a.settle(400);

  // CR-34
  await js(() => document.querySelector(".tb-search").click());
  await a.settle(500);
  const s = await js(() => ({ bar: document.querySelector(".tb-search-text").textContent, field: document.querySelector(".sp-field input").placeholder, key: document.querySelector(".tb-search .tb-kbd").textContent }));
  record("CR-34", "same text in the title bar and the palette", s.bar === "Search the whole library" && s.field === s.bar && s.key === "Ctrl K", s);
  await a.key("Escape", "Escape", 27);
  const order = (l) => js(() => [".tb-history", ".tb-search", ".tb-drag", ".tb-health", ".titlebar > .xc-icon-btn", ".tb-window"].map((s) => document.querySelector(s).getBoundingClientRect().left));
  for (const lang of ["en", "ar"]) {
    await a.prefs({ lang });
    const o = await order();
    record("CR-34", `order from the start (${lang})`, o.every((x, i) => !i || (lang === "en" ? x > o[i - 1] : x < o[i - 1])), o);
  }

  // CR-33
  await a.prefs({ lang: "en", panelOpen: true, panelTab: "queue" });
  await a.go("home");
  for (const width of [1920, 1440, 1366, 960]) {
    await a.size(width);
    const h = await js(() => ["new", "red"].map((id) => { const s = document.querySelector("#ho-" + id).closest("section"), c = [...s.querySelectorAll(".al-card")], r = c.at(-1).getBoundingClientRect(), row = s.querySelector(".shelf-row"); return { more: !!s.querySelector(".shelf-more"), cards: c.length, cols: getComputedStyle(row).gridTemplateColumns.split(" ").length, link: s.querySelector(".section-action").textContent, note: s.querySelector(".ho-muted").textContent }; }));
    record("CR-33", `${width}: both shelves end in a cover`, h.every((x) => !x.more && x.cards === x.cols) && /^View all [\d,]+$/.test(h[0].link) && h[0].note.endsWith(h[0].link.slice(9)) && h[1].link === "See all", h);
  }
  await a.size(1920);
  for (const [theme, lang] of [["light", "en"], ["dark", "en"], ["light", "ar"], ["dark", "ar"]]) {
    await app.invoke("player_set_shuffle", { on: true });
    await app.invoke("player_set_repeat", { repeat: "one" });
    await a.prefs({ theme, lang });
    await a.settle(700);
    await a.shot(`home-1920-${theme}-${lang}.png`);
  }
  await a.prefs({ theme: "light", lang: "en" });
  await js(() => [...document.querySelectorAll(".section-action")].find((b) => /^View all/.test(b.textContent)).click());
  await a.settle(700);
  record("CR-33", "View all opens Recently added", await js(() => document.querySelector(".workspace h1").textContent === "Recently added"));

  // keyboard: every control of the bar is reached in order, with a focus ring
  await js(() => document.querySelector(".pb-art").focus());
  const tabs = [];
  for (let i = 0; i < 14; i++) { await a.key("Tab", "Tab", 9); tabs.push(await js(() => { const e = document.activeElement; const c = getComputedStyle(e); return [e.closest(".playbar") ? e.getAttribute("aria-label") : null, c.outlineStyle !== "none" && c.outlineWidth]; })); }
  const names = tabs.map((t) => t[0]).filter(Boolean);
  record("CR-36", "Tab goes through the bar to Queue, Mini player, Full screen", names.slice(-3).map((n) => n.replace(/ [\d,]+$/, "")).join() === "Queue,Mini player,Full screen" && names.some((n) => /^Shuffle/.test(n)), tabs);
}

const only = process.env.XCMP_ONLY;
const port = Number(process.env.XCMP_PORT ?? 9660);
await Promise.all([only !== "use" && session("widths", port, widths), only !== "widths" && session("use", port + 10, use)]);
const bad = table.filter((r) => !r.ok);
if (!only) writeFileSync(resolve(out, "results.json"), JSON.stringify({ table }, null, 1) + "\n");
console.log(`${table.length - bad.length}/${table.length} passed`);
process.exit(bad.length ? 1 : 0);
