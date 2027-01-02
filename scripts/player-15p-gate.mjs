// 1.5-P gate (CR-56, CR-57, CR-59, CR-60, F-6, N22; docs/design/v1.5/CHANGE-REQUESTS.md), in the real app on copies of a real library:
//   XCMP_WORK=<folder with library.db and library.art (copies)> [XCMP_OUT=<folder>] [XCMP_ONLY=bar-en,…] node scripts/player-15p-gate.mjs
// A debug build with the Vite dev server running (XCMP_EXE: another debug exe). Parts, three apps at a time, about a minute:
//   bar-en, bar-ar    seek bar at every width, play button, lost output, names and tooltips
//   picker-en/-ar     the output picker on this PC's outputs, and on made-up ones (looking, none, seven, a device that comes and goes)
//   modes-en/-ar      the Listening modes menu, by keyboard
//   covers-en/-ar     the playing marker on covers, light and dark
//   pins-4, pins-5, pins-20   the last tile, Show less
// By hand: unplugging the chosen device while it plays.
import { launch } from "./webview-cdp.mjs";
import { copyFileSync, existsSync, mkdirSync, rmdirSync, symlinkSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const exe = resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/debug/xcmp.exe"));
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.5-player");
mkdirSync(out, { recursive: true });

const ACCEPT = { 960: 190, 1100: 280, 1280: 380, 1440: 480, 1920: 900 };
const table = [];
const numbers = {};
const recorder = (part) => (cr, check, ok, detail = "") => {
  table.push({ part, cr, check, ok: !!ok, detail });
  if (!ok) console.log(`FAIL ${part} · ${cr} · ${check}: ${JSON.stringify(detail)}`);
};

/** n pins: albums with covers, every fourth an artist */
function setPins(file, n) {
  const db = new DatabaseSync(file);
  const albums = db.prepare("select a.gkey k from albums a join album_art x on x.album_id = a.id where x.kind <> 'none' order by a.id limit 30").all();
  const artists = db.prepare("select fold k from artists where id in (select artist_id from albums) limit 30").all();
  db.exec("delete from pins");
  const add = db.prepare("insert into pins(kind, ref, pos) values (?, ?, ?)");
  for (let i = 0; i < n; i++) i % 4 === 3 ? add.run("artist", artists[i].k, i) : add.run("album", albums[i].k, i);
  db.close();
}

async function session(part, port, pins, body) {
  const dir = resolve(tmpdir(), `xcmp-p15-${part}-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  copyFileSync(resolve(work, "library.db"), resolve(dir, "library.db"));
  if (existsSync(resolve(work, "library.art"))) symlinkSync(resolve(work, "library.art"), resolve(dir, "library.art"), "junction"); // thousands of small files: shared, not copied
  if (pins) setPins(resolve(dir, "library.db"), pins);
  const app = await launch({ exe, port, env: { XCMP_DB: resolve(dir, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(dir, "wv") } });
  const record = recorder(part);
  try {
    const js = (f, ...a) => app.evaluate(`(${f})(...${JSON.stringify(a)})`);
    await app.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 60_000);
    // the address the app itself loaded: an edited module has another one
    await app.evaluate(`Promise.all(["/src/prefs/prefs.ts", "/src/shell/nav.ts", "/src/library/player.ts"].map((m) => import(performance.getEntriesByType("resource").map((r) => r.name).findLast((n) => n.includes(m)) ?? m))).then(([p, n, l]) => { window.__p15 = { set: p.setPrefs, get: p.getPrefs, go: n.navigate, player: l.player }; return 1; })`);
    await app.sleep(500); // the saved preferences load first
    const mouse = (type, x, y, down) => app.cdp("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !down ? "none" : "left", buttons: down || type === "mousePressed" ? 1 : 0, clickCount: type === "mouseMoved" ? 0 : 1 });
    const VK = { Enter: 13, Escape: 27, " ": 32, End: 35, Home: 36, ArrowUp: 38, ArrowDown: 40, F11: 122 };
    const a = {
      app, js, mouse, record,
      prefs: async (p) => (await js((p) => void window.__p15.set(p), p), await app.sleep(300)),
      go: async (page) => (await js((p) => void window.__p15.go(p, {}), page), await app.sleep(700)),
      size: async (width, height = 900) => (await app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }), await app.sleep(300)),
      shot: (name) => app.screenshot(resolve(out, `${name}.png`)),
      key: async (key) => {
        for (const type of ["rawKeyDown", "keyUp"]) await app.cdp("Input.dispatchKeyEvent", { type, key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: VK[key] });
        await app.sleep(180);
      },
      at: (s) => js((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, s),
    };
    a.click = async (s) => {
      const p = typeof s === "string" ? await a.at(s) : s;
      if (!p) throw new Error(`${part}: nothing at ${s}`);
      await mouse("mouseMoved", ...p);
      await app.sleep(250); // the play button on a cover mounts on hover
      await mouse("mousePressed", ...p);
      await mouse("mouseReleased", ...p);
      await app.sleep(350);
    };
    await a.prefs({ theme: "light", lang: "en", muted: true, panelOpen: false });
    await body(a);
    const errors = await js(() => window.__xcmpErrors ?? []);
    record("all", "console clean", errors.length === 0, errors);
  } finally {
    await app.close();
    await app.sleep(500);
    // the link first, so nothing can follow it to the thumbnails
    if (existsSync(resolve(dir, "library.art"))) rmdirSync(resolve(dir, "library.art"));
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch((e) => console.log(`left behind: ${dir} (${e.code})`));
  }
}

/* ---------- CR-56: the bar ---------- */
const measure = (a, o = {}) =>
  a.js((o) => {
    const all = (s) => [...document.querySelectorAll(s)];
    const w = (s) => Math.round(document.querySelector(s).getBoundingClientRect().width * 10) / 10;
    const rooms = all(".pb-time-room");
    const was = rooms.map((e) => e.textContent);
    if (o.hour) rooms.forEach((e, i) => (e.textContent = i ? "−1:02:33" : "1:02:33"));
    const count = document.querySelector(".pb-queue .t-tech");
    const wasCount = count?.textContent;
    let made;
    if (o.count && count) count.textContent = o.count;
    else if (o.count) {
      made = Object.assign(document.createElement("span"), { className: "t-tech", textContent: o.count });
      document.querySelector(".pb-queue").append(made);
    }
    const bits = all(".pb-art, .pb-now-text, .pb-now > button:not(.pb-art), .pb-transport > *, .pb-time, .pb-seek-slider, .pb-output, .pb-volume > *, .pb-queue, .pb-right > .xc-icon-btn").map((e) => e.getBoundingClientRect()).filter((r) => r.width).sort((x, y) => x.left - y.left);
    let gap = Math.min(bits[0].left, innerWidth - bits.at(-1).right);
    for (let i = 1; i < bits.length; i++) gap = Math.min(gap, bits[i].left - bits[i - 1].right);
    const r = { seek: w(".pb-seek-slider"), now: w(".pb-now"), vol: document.querySelector(".pb-vol-slider").offsetWidth, gap: Math.round(gap * 10) / 10, play: Math.round(document.querySelector(".pb-transport").children[2].getBoundingClientRect().left * 10) / 10 };
    rooms.forEach((e, i) => (e.textContent = was[i]));
    if (made) made.remove();
    else if (count) count.textContent = wasCount;
    return r;
  }, o);
const CASES = { "7": { count: "7" }, "7, an hour": { count: "7", hour: true }, "5,037": { count: "5,037" }, "5,037, an hour": { count: "5,037", hour: true } };
const GONE = "wasapi:{0.0.0.00000000}.{00000000-0000-0000-0000-000000000015}";

const bar = (lang) => async (a) => {
  const { app, js, record } = a;
  await a.prefs({ lang });
  const rows = (numbers[`bar ${lang}`] = {});
  for (const width of [960, 1030, 1099, 1100, 1190, 1279, 1280, 1399, 1400, 1440, 1680, 1919, 1920]) {
    await a.size(width);
    await app.invoke("player_set_repeat", { repeat: "one" });
    await app.sleep(120);
    const least = ACCEPT[width] ?? 190;
    for (const [name, o] of Object.entries(CASES)) {
      const r = await measure(a, o);
      if (ACCEPT[width]) (rows[width] ??= {})[name] = r;
      if (r.seek < least || r.gap < 0) record("CR-56", `${width}, ${name}: seek bar at least ${least}, nothing overlaps`, false, r);
    }
    if (!ACCEPT[width]) continue;
    record("CR-56", `${width}: measured`, true);
    const places = [(await measure(a, CASES["5,037, an hour"])).play];
    const look = async () => (await app.sleep(150), places.push((await measure(a, CASES["5,037, an hour"])).play));
    for (const repeat of ["off", "all", "one"]) (await app.invoke("player_set_repeat", { repeat }), await look());
    for (const on of [true, false]) (await app.invoke("player_set_shuffle", { on }), await look());
    await a.shot(`bar-${lang}-${width}`);
    await a.prefs({ outputId: GONE });
    await app.invoke("player_set_output", { id: GONE });
    await app.until("document.querySelector('.pb-output').hasAttribute('data-lost')", 5000).catch(() => undefined);
    await look();
    const lost = await js(() => ({ text: document.querySelector(".pb-output").innerText, icon: document.querySelector(".pb-output use").getAttribute("href") }));
    const m = await measure(a);
    record("CR-56", `${width}: lost output shows the icon and the words, nothing overlaps`, lost.text && lost.icon === "#xc-warn" && m.gap >= 0, { ...lost, ...m });
    await a.shot(`bar-${lang}-${width}-lost`);
    await a.prefs({ outputId: null });
    await app.invoke("player_set_output", { id: null });
    await look();
    record("CR-56", `${width}: the play button stays (shuffle, repeat, output)`, Math.max(...places) - Math.min(...places) < 0.2, places);
  }
  const names = await js(() => [...document.querySelectorAll(".playbar button")].map((e) => [e.ariaLabel, e.title]));
  record("CR-56", "every button has a name and a tooltip", names.every(([n, tip]) => n && tip), names);
};

/* ---------- CR-57, N22: the picker ---------- */
const rows = (a) =>
  a.js(() => ({
    head: document.querySelector(".op-head")?.innerText.replace(/[⁨⁩]/g, "").split("\n"),
    note: document.querySelector(".op-note")?.innerText,
    rows: [...document.querySelectorAll(".op [role=menuitemradio]")].map((e) => ({ text: e.innerText.replace(/[⁨⁩]/g, "").split("\n"), icon: e.querySelector("use").getAttribute("href").slice(4), on: e.ariaChecked === "true", focus: e === document.activeElement, tip: e.title, cut: [...e.querySelectorAll(".op-text > span")].some((s) => s.scrollWidth > s.clientWidth) })),
    list: (() => { const l = document.querySelector(".op-list"); return l && [l.clientHeight, l.scrollHeight]; })(),
    box: (() => { const r = document.querySelector(".op")?.getBoundingClientRect(); return r && { w: r.width, above: document.querySelector(".playbar").getBoundingClientRect().top - r.bottom, start: r.left, end: innerWidth - r.right }; })(),
  }));
const dev = (id, label, adapter, kind, more = {}) => ({ id, name: adapter ? `${label} (${adapter})` : label, label, adapter, kind, isDefault: false, missing: false, ...more });

const picker = (lang) => async (a) => {
  const { app, js, record } = a;
  const theme = lang === "ar" ? "dark" : "light";
  await a.prefs({ lang, theme });
  await a.size(1440);
  const open = async () => (await a.click(".pb-output"), await app.sleep(400));
  const focus = () => js(() => document.activeElement.className);
  await open();
  const real = await rows(a);
  numbers[`picker ${lang}`] = real.rows.map((r) => `${r.text.join(" / ")} [${r.icon}]`);
  const list = await app.invoke("player_outputs", { chosen: null });
  const wanted = list.map((d) => (!d.adapter ? d.name : ["speakers", "headphones"].includes(d.kind) ? d.adapter : d.label));
  record("CR-57", "this PC's outputs have the title that tells them apart", JSON.stringify(real.rows.slice(1).map((r) => r.text[0])) === JSON.stringify(wanted), real.rows.map((r) => r.text));
  record("CR-57", "320 wide, above the button, at the end edge; focus on the chosen row", real.box.w === 320 && real.box.above > 0 && (lang === "ar" ? real.box.start : real.box.end) === 16 && real.rows[0].on && real.rows[0].focus, real.box);
  await a.shot(`picker-${theme}-${lang}`);
  const at = () => js(() => [...document.querySelectorAll(".op [data-row]")].indexOf(document.activeElement));
  const walk = [];
  for (const k of ["ArrowDown", "End", "ArrowDown", "ArrowUp", "Home"]) (await a.key(k), walk.push(await at()));
  const last = real.rows.length;
  record("CR-57", "arrows, Home, End", walk.join() === [1, last, 0, last, 0].join(), walk);
  await a.key("Escape");
  record("CR-57", "Esc closes, focus back on the button", !(await js(() => !!document.querySelector(".op"))) && (await focus()) === "pb-output");
  // keys inside the picker never reach the player; choosing switches the output
  const second = list.find((d) => !d.isDefault);
  const state = () => js(() => ({ open: !!document.querySelector(".op"), name: document.querySelector(".pb-output").ariaLabel, play: document.querySelector(".pb-transport").children[2].ariaLabel }));
  const before = await state();
  if (second) {
    await open();
    for (let i = list.indexOf(second) + 1; i > 0; i--) await a.key("ArrowDown");
    await a.key(" ");
    await app.sleep(700);
    const s = await state();
    record("CR-57", "Space on a device switches the sound, closes, and does not press play", !s.open && s.name.includes(second.name) && s.play === before.play && (await focus()) === "pb-output", s);
    await open();
    await a.key("Home");
    await a.key("Enter");
    await app.sleep(500);
  }
  // made-up outputs from here on
  await js(() => void (window.__p15.player.outputs = () => (window.__p15.devices ? Promise.resolve(window.__p15.devices) : new Promise((r) => setTimeout(() => r([]), 1500)))));
  const given = (d) => js((d) => void (window.__p15.devices = d), d);
  await given(null);
  await a.click(".pb-output");
  const looking = await rows(a);
  await a.shot(`picker-looking-${theme}-${lang}`);
  record("CR-57", "looking: the line in place of the list", !!looking.note && looking.rows.length === 1, looking);
  await given([]);
  await app.sleep(2800);
  const none = await rows(a);
  await a.shot(`picker-none-${theme}-${lang}`);
  record("CR-57", "no device: only System default, No output in the head", none.rows.length === 1 && !none.note && none.head[1] === (lang === "ar" ? "لا مخرج" : "No output"), none);
  // plugged in and out while open
  const two = [dev("a", "Speakers", "PRO X 2 LIGHTSPEED", "speakers"), dev("b", "Headphones", "WH-1000XM5", "headphones")];
  await given(two);
  await app.sleep(1300);
  const came = (await rows(a)).rows.length;
  await a.key("End");
  await a.key("ArrowUp");
  await given(two.slice(0, 1));
  await app.sleep(1300);
  const went = await rows(a);
  record("CR-57", "a device that comes or goes changes the open list; focus stays in it", came === 3 && went.rows.length === 2 && went.rows.some((r) => r.focus), { came, went: went.rows });
  await given([dev("gone", "Speakers", "Logi Z207", "speakers", { missing: true }), ...two, dev("c", "G274F", "NVIDIA High Definition Audio", "hdmi"), dev("d", "Digital Output", "High Definition Audio Device", "digital"), dev("e", "Speakers", "USB Audio", "speakers"), dev("f", "Speakers", "USB Audio", "speakers", { name: "2- Speakers (USB Audio)" }), dev("g", "Living room receiver with a very long name of its own", undefined, "other")]);
  await app.sleep(1300);
  const many = await rows(a);
  await a.shot(`picker-many-${theme}-${lang}`);
  record("CR-57", "at most five rows, then it scrolls", many.list[0] === 240 && many.list[1] === 384, many.list);
  record("CR-57", "unplugged: first, warning icon", many.rows[1].icon === "warn" && many.rows[1].text[0] === "Logi Z207", many.rows[1]);
  record("CR-57", "same names: the full Windows name, one line", many.rows[6].text.length === 1 && many.rows[6].text[0] === "Speakers (USB Audio)" && many.rows[7].text[0] === "2- Speakers (USB Audio)", many.rows.slice(6, 8));
  record("CR-57", "no adapter: one line, cut with the full text on hover", many.rows[8].text.length === 1 && many.rows[8].cut && many.rows[8].tip.startsWith("Living room"), many.rows[8]);
  record("N22", "icons follow Windows' type", many.rows.map((r) => r.icon).join() === "follow-system,warn,speaker,headphones,monitor,digital-out,speaker,speaker,speaker", many.rows.map((r) => r.icon));
  await a.key("End");
  await a.key("Enter");
  record("CR-57", "Audio settings opens Settings › Audio", await js(() => !document.querySelector(".op") && !!document.querySelector(".xc-dialog, dialog[open], [role=dialog]")));
};

/* ---------- CR-58: the menu ---------- */
const modes = (lang) => async (a) => {
  const { app, js, record } = a;
  const theme = lang === "ar" ? "dark" : "light";
  await a.prefs({ lang, theme, lmArtLast: true });
  await a.size(1440);
  const button = ".pb-right > .xc-icon-btn";
  const open = async () => (await js((s) => document.querySelector(s).focus(), button), await a.click(button));
  const items = () => js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem]")].map((e) => ({ text: e.innerText.split("\n"), on: e.ariaChecked, off: e.ariaDisabled })));
  await open();
  const list = await items();
  await a.shot(`modes-${theme}-${lang}`);
  record("CR-58", "Mini player, Full screen, Ambient, the switch", list.length === 4 && list[0].text.includes("Ctrl M") && list[1].text.includes("F11") && list[2].text.includes("Shift F11") && list[3].on === "true", list);
  await a.key("End");
  await a.key("Enter");
  record("CR-58", "the switch turns off and is saved; focus back", !(await js(() => window.__p15.get().lmArtLast)) && (await js((s) => document.activeElement === document.querySelector(s), button)));
  await open();
  record("CR-58", "the switch shows it", (await items())[3].on === "false");
  await a.key("Home");
  await a.key("ArrowDown");
  await a.key("Enter");
  await app.sleep(800);
  record("CR-58", "Full screen opens", await js(() => !!document.querySelector("dialog.fs[open]")));
  await a.key("F11");
  await app.sleep(600);
  record("CR-58", "F11 closes it", await js(() => !document.querySelector("dialog.fs[open]")));
  // the mini player is a window of its own; its last button closes it
  const mini = async () => {
    const page = await app.attach("?mini");
    await page.until("!!document.querySelector('.mini-art')", 15_000);
    await page.evaluate("document.querySelectorAll('.mini-tools button')[3].click()").catch(() => undefined);
    await app.sleep(1000);
    return true;
  };
  await open();
  await a.key("Home");
  await a.key("Enter");
  record("CR-58", "Mini player opens", await mini());
  for (const type of ["rawKeyDown", "keyUp"]) await app.cdp("Input.dispatchKeyEvent", { type, key: "m", code: "KeyM", windowsVirtualKeyCode: 77, modifiers: 2 });
  record("CR-58", "Ctrl M opens it too", await mini());
};

/* ---------- CR-60: the marker on covers ---------- */
const covers = (lang) => async (a) => {
  const { app, js, record } = a;
  const theme = lang === "ar" ? "dark" : "light";
  await a.prefs({ lang, theme, pinsAll: true });
  await a.size(1440, 1000);
  const marks = () =>
    js(() => [...document.querySelectorAll(".art-now")].map((x) => {
      const b = x.getBoundingClientRect(), p = x.parentElement.getBoundingClientRect(), s = getComputedStyle(x.querySelector(".eq-bars span"));
      return { spread: !!x.dataset.spread, fits: b.width === p.width && b.height === p.height, bars: s.backgroundColor, run: s.animationPlayState };
    }));
  const play = async (where, sel, count = 1) => {
    await js((s) => document.querySelector(s)?.scrollIntoView({ block: "center" }), sel);
    await app.sleep(500);
    if (!(await a.at(sel))) return record("CR-60", `${where}: found`, false, sel);
    await a.click(`${sel} .box-art`);
    await app.sleep(500);
    await a.mouse("mouseMoved", 720, 20);
    await app.sleep(400);
    const m = await marks();
    record("CR-60", `${where}: white bars over the whole cover`, m.length >= count && m.every((x) => x.fits && x.bars === "rgb(255, 255, 255)"), m);
    await a.shot(`marker-${where}-${theme}-${lang}`);
  };
  await a.go("albums");
  for (const [view, sel] of [["grid", ".al-card"], ["list", ".al-list-album"], ["split", ".al-split-row"]]) (await a.prefs({ albumsView: view }), await play(view, sel));
  await a.go("favorites");
  await play("favorites", ".fv-tile");
  await app.invoke("player_toggle");
  await app.sleep(300);
  const still = await marks();
  record("CR-60", "paused: the bars stand still", still.length > 0 && still.every((x) => x.run === "paused"), still);
};

/* ---------- CR-59: the last pinned tile ---------- */
const pins = (n) => async (a) => {
  const { js, record } = a;
  await a.size(1440);
  await a.prefs({ sidebarW: 200, pinsAll: false });
  await a.app.sleep(1200);
  const st = () => js(() => ({ tiles: document.querySelectorAll(".pin-tile:not(.pin-more)").length, peeks: document.querySelectorAll(".pin-peek").length, more: document.querySelector(".pin-more")?.ariaLabel, less: !!document.querySelector(".pin-less") }));
  const closed = await st();
  await a.shot(`pins-${n}`);
  if (n <= 4) return record("CR-59", `${n} pins: all in the grid, no tile`, closed.tiles === n && !closed.more, closed);
  record("CR-59", `${n} pins: three, and a tile with the next ones`, closed.tiles === 3 && !!closed.more && closed.peeks > 1, closed);
  await a.click(".pin-more");
  const open = await st();
  await a.shot(`pins-${n}-open`);
  record("CR-59", `${n} pins: the tile opens them all, Show less under the grid`, open.tiles === n && !open.more && open.less, open);
  await js(() => document.querySelector(".pin-less").scrollIntoView({ block: "center" }));
  await a.click(".pin-less");
  record("CR-59", `${n} pins: Show less closes, focus on the tile`, (await st()).tiles === 3 && (await js(() => document.activeElement.classList.contains("pin-more"))));
};

/* ---------- F-6 ---------- */
const plays = async (a) => {
  await a.size(1440);
  for (const lang of ["en", "ar"]) {
    await a.prefs({ lang });
    await a.go("favorites");
    await a.js(() => document.querySelector("[data-plays-word] .tk-plays")?.scrollIntoView({ block: "center" }));
    await a.app.sleep(500);
    const r = await a.js((text) => {
      const e = document.querySelector("[data-plays-word] .tk-row .tk-plays, [data-plays-word] .tk-plays");
      if (!e) return null;
      const w = e.clientWidth;
      e.textContent = text;
      return { room: w, needed: e.scrollWidth, lines: Math.round(e.getClientRects().length) };
    }, lang === "ar" ? "99,999 تشغيل" : "99,999 plays");
    a.record("F-6", `${lang}: "99,999 plays" fits on one line`, r && r.needed <= r.room, r);
  }
};

const PARTS = { "bar-en": [0, bar("en")], "bar-ar": [0, bar("ar")], "picker-en": [0, picker("en")], "picker-ar": [0, picker("ar")], "modes-en": [0, modes("en")], "modes-ar": [0, modes("ar")], "covers-en": [6, covers("en")], "covers-ar": [6, covers("ar")], "pins-4": [4, pins(4)], "pins-5": [5, pins(5)], "pins-20": [20, pins(20)], plays: [0, plays] };
const only = process.env.XCMP_ONLY?.split(",");
const todo = Object.entries(PARTS).filter(([k]) => !only || only.includes(k));
const ports = Object.fromEntries(Object.keys(PARTS).map((k, i) => [k, Number(process.env.XCMP_PORT ?? 9520) + i]));
const run = async () => {
  for (let next; (next = todo.shift()); ) await session(next[0], ports[next[0]], ...next[1]).catch((e) => recorder(next[0])("all", "ran to the end", false, String(e?.stack ?? e).slice(0, 400)));
};
await Promise.all([run(), run(), run()]);
if (!only) writeFileSync(resolve(out, "results.json"), `${JSON.stringify({ numbers, table }, null, 1)}\n`);
else console.log(JSON.stringify(numbers, null, 1));
console.log(`${table.filter((r) => r.ok).length} of ${table.length} passed`);
process.exit(table.every((r) => r.ok) ? 0 : 1);
