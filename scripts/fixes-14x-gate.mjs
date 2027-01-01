// 1.4-X gate (F-1 to F-5, docs/design/v1.4/BUGS.md), in the real app on copies of a real library:
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] [XCMP_EXE=<xcmp.exe>] node scripts/fixes-14x-gate.mjs
// The bench build by default. A debug build (cargo build) with the Vite dev server running works too: pass it as XCMP_EXE
// (start the server after the last edit, or the script and the app get two copies of an edited module).
// Two apps run side by side, each on its own copy of the library (about 45 s):
//   layout: F-5 (app as wide as the window with every column on), F-4 (the open queue covers the page), F-1 (handles)
//   text:   F-2 (nothing selects outside fields, fields and lists still do, Copy buttons, dragging tracks), F-3 (cursors)
import { launch } from "./webview-cdp.mjs";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const exe = resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe"));
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.4-fix");
mkdirSync(out, { recursive: true });

const table = [];
const record = (bug, check, ok, detail = "") => {
  table.push({ bug, check, ok: !!ok, detail: typeof detail === "string" ? detail : JSON.stringify(detail) });
  if (!ok) console.log(`FAIL ${bug} · ${check}: ${table.at(-1).detail}`);
};

async function session(tag, port, body) {
  const dir = resolve(work, `fix-${tag}-${Date.now()}`);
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

// ---------- layout ----------
async function layout(a) {
  const { app, js } = a;
  const columns = (cols, widths) => ({ allMusic: { v: 2, active: "default", current: { cols, widths, sort: { key: "artist", dir: 1 }, density: null }, saved: [] } });
  const ALL = ["artist", "album", "year", "genre", "format", "bitrate", "sampleRate", "plays", "added", "lastPlayed", "filename", "path", "size", "rating"];
  const measure = () =>
    js(() => {
      const x = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; };
      const ws = document.querySelector(".workspace");
      const last = [...document.querySelectorAll(".workspace .cmdbar button")].at(-1);
      return { title: x(".titlebar"), main: x(".shell-main"), play: x(".playbar"), ws: x(".workspace"), over: ws.scrollWidth - ws.clientWidth, columnsButton: Math.round(last.getBoundingClientRect().right), barRight: x(".workspace .cmdbar")[1], heads: document.querySelectorAll(".workspace [role=columnheader]").length };
    });
  for (const [name, cols, widths] of [["Sample rate and Bitrate on", ["artist", "album", "format", "plays", "sampleRate", "bitrate"], {}], ["every column on, custom widths", ALL, { artist: 260, album: 300, path: 400, filename: 300 }]]) {
    // the column set is read once per page load
    await a.prefs(columns(cols, widths));
    await a.settle(700);
    await app.evaluate("void location.reload()");
    await a.settle(1500);
    await a.ready();
    await a.size(1920);
    await a.go("browse", { tab: "songs" });
    for (const w of [1366, 1100, 960, 1100, 1366, 1920]) {
      await a.size(w);
      const r = await measure();
      const fits = [r.title, r.main, r.play].every(([l, e]) => l === 0 && e === w) && r.ws[1] <= w && r.over === 0 && r.columnsButton <= r.ws[1];
      record("F-5", `${name}: ${w}`, fits && r.heads > 0, r);
      if (w === 960) await a.shot(`f5-${cols === ALL ? "all-columns" : "rate-bitrate"}-960.png`);
    }
  }

  await a.size(960);
  const isOpen = () => js(() => document.querySelector(".rpanel").hasAttribute("data-open"));
  const drawer = async (open) => {
    if ((await isOpen()) !== open) await js(() => document.querySelector(".titlebar .icon-btn[aria-pressed], .titlebar [aria-pressed]").click());
    await a.settle(500);
  };
  const uncovered = () =>
    js(() => {
      const p = document.querySelector(".rpanel"), r = p.getBoundingClientRect();
      let bad = 0, n = 0;
      for (let y = r.top + 4; y < r.bottom - 4; y += 8) for (let x = r.left + 8; x < r.right - 6; x += 12) { n++; if (!p.contains(document.elementFromPoint(x, y))) bad++; }
      return { bad, n };
    });
  const key = async (kind) => (await app.invoke("browse_groups", { kind, quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.find((r) => r.key > 0).key;
  const genre = await key("genres"), decade = await key("decades");
  const album = await js(async () => (await window.__TAURI_INTERNALS__.invoke("albums_query", { sort: "artist", dir: 1, format: "all", source: null, blockStart: 0, n: 200 })).rows.find((x) => x.tracks >= 15).id);
  const pages = [["Browse Songs", "browse", { tab: "songs" }], ["Browse Artists", "browse", { tab: "artists" }], ["Browse Genres", "browse", { tab: "genres" }], ["Browse Decades", "browse", { tab: "decades" }], ["Genre", "genre", { genre }], ["Decade", "decade", { decade }], ["Albums Grid", "albums", {}, "grid"], ["Albums List", "albums", {}, "list"], ["Albums Split", "albums", {}, "split"], ["Album, scrolled", "album", { albumId: album }]];
  for (const lang of ["en", "ar"]) {
    await a.prefs({ lang });
    for (const [name, page, init, view] of lang === "en" ? pages : pages.filter((p) => /Artists|scrolled/.test(p[0]))) {
      if (view) await a.prefs({ albumsView: view });
      await drawer(false);
      await a.go(page, init);
      if (page === "album") await js(() => document.querySelector(".workspace").scrollTo(0, 500)), await a.settle();
      const pinned = page !== "album" || (await js(() => !!document.querySelector(".dh-bar")));
      await drawer(true);
      const c = await uncovered();
      record("F-4", `${name} (${lang}): the queue covers the page`, (await isOpen()) && pinned && c.n > 500 && c.bad === 0, { ...c, pinned });
      if (name === "Browse Artists") await a.shot(`f4-artists-960-${lang}.png`);
    }
  }
  await a.prefs({ lang: "en" });
  await drawer(false);
  await a.go("browse", { tab: "artists" });
  await drawer(true);
  await a.click(300, 140); // on the command bar, beside the drawer
  record("F-4", "a press beside the drawer, on the command bar, closes it", !(await isOpen()));
  await drawer(true);
  const top = (sel) => js((s) => { const d = document.querySelector(s); if (!d) return "not open"; const r = d.getBoundingClientRect(); return [0.1, 0.5, 0.9].every((k) => d.contains(document.elementFromPoint(r.left + r.width * k, r.top + 20))) ? "on top" : "covered"; }, sel);
  await js(() => void window.__xcmpOpenSettings("general"));
  await app.until("!!document.querySelector('.xc-dialog')", 8000);
  await a.settle(400);
  record("F-4", "a dialog opens above the drawer", (await top(".xc-dialog")) === "on top", await top(".xc-dialog"));
  await a.key("Escape", "Escape", 27);
  await a.settle(400);
  await drawer(false);
  await js(() => [...document.querySelectorAll(".workspace .cmdbar button[aria-haspopup]")].at(-1).click());
  await a.settle(300);
  record("F-4", "a page menu opens above the page", (await top(".xc-menu")) === "on top", await top(".xc-menu"));
  await a.key("Escape", "Escape", 27);

  await a.size(1920, 1040);
  const shade = () => js(() => ({ on: document.querySelector(".shell").hasAttribute("data-resizing"), cursor: [...document.querySelectorAll(".shell, .titlebar button, .workspace h1")].map((e) => getComputedStyle(e).cursor), handles: [...document.querySelectorAll(".resize-handle")].map((e) => ({ kind: e.dataset.kind, width: e.offsetWidth, left: e.getBoundingClientRect().left, panel: e.parentElement.getBoundingClientRect().toJSON(), line: getComputedStyle(e, "::after").backgroundColor !== "rgba(0, 0, 0, 0)" })) }));
  for (const lang of ["en", "ar"]) {
    await a.prefs({ lang });
    for (const kind of ["sidebar", "panel"]) {
      await a.prefs({ sidebarW: 256, panelW: 320 });
      const h = await a.at(`.resize-handle[data-kind=${kind}]`);
      for (const dx of [30, h[0] < 960 ? 700 : -700]) {
        const s = await a.drag(h, [h[0] + dx, h[1]], async () => (Math.abs(dx) > 100 && lang === "en" ? await a.shot(`f1-${kind}.png`) : null, await shade()));
        const me = s.handles.find((x) => x.kind === kind), other = s.handles.find((x) => x.kind !== kind);
        // the handle fills the 8 px gap right beside its panel
        const beside = Math.min(Math.abs(me.left - me.panel.right), Math.abs(me.left + 8 - me.panel.left)) <= 1;
        record("F-1", `${kind} (${lang}), pointer ${dx} px: 8 px, one line, at the edge, resize cursor`, s.on && me.width === 8 && other.width === 8 && me.line && !other.line && beside && s.cursor.every((c) => c === "col-resize"), { me: [me.width, me.left, me.line], other: [other.width, other.line], cursor: s.cursor });
        await a.mouse("mouseMoved", 960, 20);
        await a.prefs({ sidebarW: 256, panelW: 320 });
      }
    }
  }
}

// ---------- text ----------
async function text(a) {
  const { app, js } = a;
  await a.size(1440, 900);
  const blur = () => js(() => { document.activeElement?.blur?.(); getSelection().removeAllRanges(); });
  const selected = () => js(() => getSelection().toString().length);
  const ctrlA = async () => (await a.key("a", "KeyA", 65, true), selected());
  const nothing = async (where, from) => {
    await blur();
    const keys = await ctrlA();
    await blur();
    const drag = from ? await a.drag(from, [from[0] + 260, from[1] + 220], selected) : 0;
    record("F-2", `${where}: Ctrl A${from ? " and a drag" : ""} select nothing`, keys === 0 && drag === 0, { keys, drag });
  };
  const album = await js(async () => (await window.__TAURI_INTERNALS__.invoke("albums_query", { sort: "artist", dir: 1, format: "all", source: null, blockStart: 0, n: 200 })).rows.find((x) => x.tracks >= 8).id);
  for (const [name, page, init] of [["Home", "home"], ["Browse", "browse", { tab: "genres" }], ["Album", "album", { albumId: album }]]) {
    await a.go(page, init);
    const h = await js(() => { const r = document.querySelector(".workspace h1").getBoundingClientRect(); return [r.left + 3, r.top + r.height / 2]; });
    await nothing(name, h);
  }
  for (const tab of ["queue", "info", "lyrics"]) {
    await a.prefs({ panelTab: tab });
    await a.settle();
    const h = await js(() => { const r = document.querySelector("#rp-panel").getBoundingClientRect(); return [r.left + 20, r.bottom - 30]; });
    await nothing(`Panel ${tab}`, [h[0], h[1] - 230]);
  }
  const fake = () => js(() => { window.__copied = null; navigator.clipboard.writeText = (t) => ((window.__copied = t), Promise.resolve()); });
  await fake(); // the real clipboard is the user's
  const copy = async (where, scope, n) => {
    const r = await js(async (s, n) => {
      const btns = [...document.querySelectorAll(s + " button")].filter((b) => /^(Copy path|Copied)$/.test(b.getAttribute("aria-label") ?? ""));
      const b = btns[n];
      if (!b) return null;
      const path = (b.closest(".path-copy, .info-path")?.querySelector(".path-copy-text, .info-path-val"))?.textContent;
      window.__copied = null;
      b.click();
      await new Promise((r) => setTimeout(r, 150));
      const box = b.getBoundingClientRect();
      return { path, copied: window.__copied, says: b.getAttribute("aria-label"), size: [box.width, box.height] };
    }, scope, n);
    record("F-2", `${where}: Copy copies the path`, r && r.path && r.copied === r.path && r.says === "Copied" && Math.min(...r.size) >= 24, r ? { same: r.copied === r.path, says: r.says, size: r.size } : "no button");
  };
  // the selection checks take the focus off the dialog, so Esc would not reach it
  const closeDialog = async () => {
    await js(() => document.querySelector(".xc-dialog button").focus());
    await a.key("Escape", "Escape", 27);
    await app.until("!document.querySelector('.xc-dialog')", 5000);
  };
  await a.prefs({ panelTab: "info" });
  await a.settle();
  await copy("Info", ".rpanel", 0);
  await a.prefs({ panelTab: "queue" });
  await js(() => void window.__xcmpOpenSettings("about"));
  await app.until("document.querySelectorAll('.set-about .path-copy button').length === 2", 8000);
  await a.settle(300);
  await nothing("Settings dialog", await js(() => { const r = document.querySelector(".set-about h3").getBoundingClientRect(); return [r.left, r.top + 5]; }));
  await a.shot("f2-about.png");
  await copy("Settings › About, library data", ".set-about", 0);
  await copy("Settings › About, logs", ".set-about", 1);
  await closeDialog();

  // fields still select and take text
  const field = async (name, sel, value = "abba road") => {
    const c = await a.at(sel);
    if (!c) return record("F-2", `${name}: field found`, false);
    await js((s) => { const e = document.querySelector(s); e.focus(); e.select(); }, sel);
    await app.cdp("Input.insertText", { text: value });
    await a.settle(150);
    const range = () => js((s) => { const e = document.querySelector(s); return [e.value, e.selectionStart, e.selectionEnd, getComputedStyle(e).cursor]; }, sel);
    await js((s) => document.querySelector(s).setSelectionRange(0, 0), sel);
    await a.key("a", "KeyA", 65, true);
    const all = await range();
    const box = await js((s) => { const e = document.querySelector(s), r = e.getBoundingClientRect(), c = getComputedStyle(e); return [r.left + parseFloat(c.paddingLeft), r.top + r.height / 2]; }, sel);
    await a.mouse("mouseMoved", box[0] + 12, box[1]);
    for (const count of [1, 2]) for (const t of ["mousePressed", "mouseReleased"]) await a.mouse(t, box[0] + 12, box[1], { count });
    await a.settle(150);
    const word = await range();
    await js((s) => document.querySelector(s).setSelectionRange(0, 0), sel);
    await a.settle(600); // not a triple click
    await a.drag([box[0] + 1, box[1]], [box[0] + 45, box[1]]);
    const drag = await range();
    record("F-2", `${name}: typing, Ctrl A, double-click and drag work`, all[0] === value && all[1] === 0 && all[2] === value.length && word[2] - word[1] >= 4 && word[2] - word[1] < value.length && drag[2] > drag[1], { all, word: word.slice(1, 3), drag: drag.slice(1, 3) });
    record("F-3", `${name}: text cursor`, all[3] === "text", all[3]);
  };
  await a.go("browse", { tab: "artists" });
  const cursors = await js(() => Object.fromEntries([["heading", ".workspace h1"], ["label", ".workspace .t-meta"], ["button", ".workspace .cmdbar button"], ["slider", "[role=slider]"], ["panel edge", ".resize-handle"]].map(([k, s]) => [k, getComputedStyle(document.querySelector(s)).cursor])));
  record("F-3", "labels show the arrow; buttons, sliders and edges keep theirs", cursors.heading === "default" && cursors.label === "default" && cursors.button === "pointer" && cursors.slider === "pointer" && cursors["panel edge"] === "col-resize", cursors);
  const textCursor = await js(() => [...document.querySelectorAll("body *")].filter((e) => { const c = getComputedStyle(e).cursor; return (c === "text" || c === "auto") && !e.matches("input, textarea"); }).map((e) => e.className).slice(0, 5));
  record("F-3", "nothing but fields can show the text cursor", textCursor.length === 0, textCursor);
  await field("Filter", ".workspace .cmdbar input");
  await js(() => document.querySelector(".tb-search").click());
  await a.settle();
  await field("Search", ".sp-field input");
  await a.key("Escape", "Escape", 27);
  await a.key("Escape", "Escape", 27);
  await a.settle();
  const ids = (await app.invoke("album_detail", { id: album })).tracksList.map((t) => t.id);
  const playlist = await app.invoke("playlist_create", { name: "Gate", ids: ids.slice(0, 4) });
  await a.settle(500);
  await a.go("playlist", { playlistId: playlist, rename: true });
  await field("Playlist rename", ".pl-edit");
  await a.key("Escape", "Escape", 27);
  await a.go("playlists");
  await js(() => [...document.querySelectorAll(".workspace button")].find((b) => /^New smart playlist/.test(b.innerText.trim())).click());
  await a.settle(500);
  await field("Rule editor, name", ".sm-ed .xc-field input");
  await closeDialog();

  // Ctrl A in the lists still takes every row, and no text
  const list = async (name, page, init, sel, rows, view) => {
    if (view) await a.prefs({ albumsView: view });
    await a.go(page, init);
    await blur();
    await js((s) => document.querySelector(s).focus({ preventScroll: true }), sel);
    await a.key("a", "KeyA", 65, true);
    const r = await js((rows) => { const e = [...document.querySelectorAll(rows)]; return { rows: e.length, picked: e.filter((x) => x.getAttribute("aria-selected") === "true" || x.hasAttribute("data-selected")).length, text: getSelection().toString().length }; }, rows);
    record("F-2", `${name}: Ctrl A selects every row`, r.rows > 0 && r.picked === r.rows && r.text === 0, r);
    await a.key("Escape", "Escape", 27);
  };
  const GRID = ".workspace [role=grid]";
  await list("Songs", "browse", { tab: "songs" }, GRID, ".workspace .tk-row");
  await list("Album", "album", { albumId: album }, GRID, ".workspace .tk-row");
  await list("Playlist", "playlist", { playlistId: playlist }, GRID, ".workspace .tk-row");
  await list("Albums Grid", "albums", {}, '.workspace .al-card[tabindex="0"]', ".workspace .al-card", "grid");

  // dragging a track by its title
  await a.go("album", { albumId: album });
  await js(() => document.querySelectorAll(".sidebar [role=tab]")[1].click());
  await a.settle(500);
  const title = async () => { const r = await js(() => { const e = document.querySelectorAll(".workspace .tk-row")[5].getBoundingClientRect(); return [e.left, e.top + e.height / 2]; }); return [r[0] + 80, r[1]]; };
  const queued = async () => (await app.invoke("queue_view")).upNext.length;
  const q0 = await queued();
  const dq = await a.drag(await title(), await js(() => { const r = document.querySelector(".rpanel [data-drop=queue]").getBoundingClientRect(); return [r.left + 100, r.bottom - 60]; }), async () => [await selected(), await js(() => document.documentElement.hasAttribute("data-dragging"))]);
  await a.settle(500);
  record("F-2", "a track dragged to the queue is added", (await queued()) === q0 + 1 && dq[0] === 0 && dq[1], { before: q0, after: await queued(), during: dq });
  const count = async () => (await app.invoke("playlist_detail", { id: playlist })).tracks;
  const target = await a.at(`.sidebar [data-drop="playlist:${playlist}"]`);
  if (target) await a.drag(await title(), target);
  await a.settle(500);
  record("F-2", "a track dragged to a playlist is added", (await count()) === 5, { after: await count(), target });

  // Properties: nothing selects, the path has its Copy button
  for (const [lang, theme] of [["en", "light"], ["ar", "dark"]]) {
    await a.prefs({ lang, theme });
    const p = await title();
    if (lang === "ar") p[0] = await js(() => { const r = document.querySelectorAll(".workspace .tk-row")[5].getBoundingClientRect(); return r.right - 80; });
    await js(([x, y]) => document.elementFromPoint(x, y).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 })), p);
    await a.settle(300);
    await js(() => [...document.querySelectorAll(".xc-menu [role=menuitem]")].find((b) => /Properties|خصائص/.test(b.textContent))?.click());
    await a.settle(600);
    await a.shot(`f2-properties-${lang}-${theme}.png`);
    if (lang === "en") {
      await nothing("Properties", await js(() => { const r = document.querySelector(".xc-props dd").getBoundingClientRect(); return [r.left + 2, r.top + 5]; }));
      await copy("Properties", ".xc-dialog", 0);
    } else {
      const g = await js(() => { const p = document.querySelector(".path-copy").getBoundingClientRect(), t = document.querySelector(".path-copy-text").getBoundingClientRect(), b = document.querySelector(".path-copy button").getBoundingClientRect(); return { starts: Math.round(p.right - t.right), buttonAfter: b.right <= t.left + 1 }; });
      record("F-2", "Properties in Arabic: the path starts at the interface edge, Copy after it", g.starts === 0 && g.buttonAfter, g);
    }
    await closeDialog();
  }
}

const only = process.env.XCMP_ONLY;
const port = Number(process.env.XCMP_PORT ?? 9560);
await Promise.all([only !== "text" && session("layout", port, layout), only !== "layout" && session("text", port + 10, text)]);
const bad = table.filter((r) => !r.ok);
if (!only) writeFileSync(resolve(out, "results.json"), JSON.stringify({ table }, null, 1) + "\n");
console.log(`${table.length - bad.length}/${table.length} passed`);
process.exit(bad.length ? 1 : 0);
