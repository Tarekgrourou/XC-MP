// Layout L4 gate (R4 Shelf), release build, real mouse events:
//  - Browse Decades and Genres (Grouped) at 1920 with the queue open, 1440, 1100: in every group on screen whose shelf
//    is full, the last column's end edge = the Shuffle button's end edge (±1 px); every shelf's end edge too
//  - the same edge check on Album More by, Artist Discography, Home rows, Favorites Recently loved (1440)
//  - More by with 4 albums: cards keep the shelf's computed card width (no stretch)
//  - clicks on one shelf of each type: Browse strip tile, album card (More by), Recently loved tile:
//    ▶ plays · art / text click · double-click · right-click menu with "Remove … from library"
//  (album card preview toggling on More by, Discography, Home: scripts/layout-l1-3-fix2-gate.mjs with XCMP_ONLY)
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] node scripts/layout-l4-gate.mjs
import { launch } from "../webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/layout-l4");
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(root, "src-tauri/target/release/xcmp.exe"), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2l4-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const inv = (cmd, args = {}) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args);
const mouse = (type, p, opts = {}) => app.cdp("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: opts.button ?? (type === "mouseMoved" ? "none" : "left"), buttons: opts.buttons ?? 0, clickCount: opts.clickCount ?? 1 });
const click = async (p, button = "left") => {
  await mouse("mouseMoved", p);
  await app.sleep(80);
  await mouse("mousePressed", p, { button, buttons: button === "right" ? 2 : 1 });
  await mouse("mouseReleased", p, { button });
};
const dbl = async (p) => {
  await click(p);
  await mouse("mousePressed", p, { buttons: 1, clickCount: 2 });
  await mouse("mouseReleased", p, { clickCount: 2 });
};
const shot = (file) => app.screenshot(resolve(out, file));
async function nav(page, init) {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1800);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
}
const state = () =>
  js(async () => ({
    playing: (await window.__TAURI_INTERNALS__.invoke("player_state")).state === "playing",
    h1: document.querySelector(".workspace h1")?.textContent?.trim() ?? "",
    preview: !!document.querySelector(".page .al-preview"),
    selected: !!document.querySelector(".page [data-selected]"),
  }));
const pause = () => inv("player_set_paused", { paused: true }).catch(() => {});
const menuItems = () => js(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((m) => m.textContent.trim()));
const esc = async () => {
  await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await app.sleep(250);
};

/** end edges of every shelf on screen: the row, its last item, the section action; full = no empty column */
const edges = (rowSel, sectionSel, actionSel) =>
  js(
    (rowSel, sectionSel, actionSel) => {
      const rtl = document.documentElement.dir === "rtl";
      const end = (r) => (rtl ? -r.left : r.right);
      const ws = document.querySelector(".workspace").getBoundingClientRect();
      return [...document.querySelectorAll(rowSel)]
        .filter((row) => {
          const r = row.getBoundingClientRect();
          return r.bottom > ws.top && r.top < ws.bottom && r.width > 0;
        })
        .map((row) => {
          const cols = getComputedStyle(row).gridTemplateColumns.split(" ").length;
          const items = [...row.children].filter((c) => c.getBoundingClientRect().width > 0);
          const last = items[items.length - 1]?.getBoundingClientRect();
          const action = row.closest(sectionSel)?.querySelector(actionSel)?.getBoundingClientRect();
          const cardW = items[0] ? Math.round(items[0].getBoundingClientRect().width * 10) / 10 : 0;
          return { cols, items: items.length, full: items.length === cols, rowEnd: Math.round(end(row.getBoundingClientRect()) * 10) / 10, lastEnd: last ? Math.round(end(last) * 10) / 10 : 0, actionEnd: action ? Math.round(end(action) * 10) / 10 : null, cardW };
        });
    },
    rowSel,
    sectionSel,
    actionSel,
  );

const problems = [];
const align = [];
const clicks = [];

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", density: "default" }));

  // ---------- Browse groups: three sizes ----------
  for (const size of [
    { name: "1920 queue open", w: 1920, h: 1080, panelOpen: true },
    { name: "1440", w: 1440, h: 900, panelOpen: false },
    { name: "1100", w: 1100, h: 800, panelOpen: false },
  ]) {
    await app.cdp("Emulation.setDeviceMetricsOverride", { width: size.w, height: size.h, deviceScaleFactor: 1, mobile: false });
    await js((p) => window.__xcmpSetPrefs({ panelOpen: p }), size.panelOpen);
    for (const tab of ["decades", "genres"]) {
      await js(() => window.__xcmpSetPrefs({}));
      await nav("browse", { tab });
      await js((tab) => {
        // Grouped view
        const b = [...document.querySelectorAll(".page button, .page [role=radio], .page [role=tab]")].find((x) => x.textContent.trim() === "Grouped");
        if (b && b.getAttribute("aria-pressed") !== "true" && b.getAttribute("aria-checked") !== "true") b.click();
        return tab;
      }, tab);
      await app.sleep(900);
      const e = await edges(".bz-strip", ".bz-group", ".bz-group-head .xc-btn");
      const full = e.filter((x) => x.full && x.actionEnd !== null);
      const bad = e.filter((x) => x.actionEnd !== null && (Math.abs(x.rowEnd - x.actionEnd) > 1 || (x.full && Math.abs(x.lastEnd - x.actionEnd) > 1)));
      align.push({ where: `Browse ${tab} · ${size.name}`, shelves: e.length, full: full.length, cols: e[0]?.cols, cardW: e[0]?.cardW, worst: Math.max(0, ...full.map((x) => Math.abs(x.lastEnd - x.actionEnd))), ok: !bad.length && full.length > 0 });
      if (bad.length || !full.length) problems.push(`Browse ${tab} ${size.name}: ${JSON.stringify(bad.length ? bad : e)}`);
      await shot(`browse-${tab}-${size.w}${size.panelOpen ? "-queue" : ""}.png`);
    }
  }
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await js(() => window.__xcmpSetPrefs({ panelOpen: false }));

  // ---------- ids: an artist with exactly 5 albums (More by shows 4), one with many ----------
  const arts = (await inv("browse_groups", { kind: "artists", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
  let four = null;
  let many = null;
  for (const ar of arts) {
    if (four && many) break;
    if (!four && ar.albums === 5) four = { artist: ar.key, album: (await inv("artist_albums", { id: ar.key }))[0].id, name: ar.name };
    if (!many && ar.albums >= 12) many = { artist: ar.key, album: (await inv("artist_albums", { id: ar.key }))[0].id, name: ar.name };
  }

  // ---------- other shelves at 1440: edges ----------
  const others = [
    { where: "Album More by (many)", go: () => nav("album", { albumId: many.album }), row: ".page .al-srow", section: "section", action: ".dt-section-link" },
    { where: "Artist Discography", go: () => nav("artist", { artistId: many.artist }), row: ".page .al-srow", section: "section", action: ".dt-section-head" },
    { where: "Home rows", go: () => nav("home"), row: ".page .al-srow", section: ".ho-section", action: ".ho-head-actions" },
    { where: "Favorites Recently loved", go: () => nav("favorites", { tab: "overview" }), row: ".page .fv-tiles", section: "section", action: ".section-action" },
  ];
  for (const o of others) {
    await o.go();
    await app.sleep(900);
    await js((sel) => document.querySelector(sel)?.scrollIntoView({ block: "center" }), o.row);
    await app.sleep(400);
    const e = await edges(o.row, o.section, o.action);
    const bad = e.filter((x) => x.actionEnd !== null && (Math.abs(x.rowEnd - x.actionEnd) > 1 || (x.full && Math.abs(x.lastEnd - x.actionEnd) > 1)));
    align.push({ where: `${o.where} · 1440`, shelves: e.length, full: e.filter((x) => x.full).length, cols: e[0]?.cols, cardW: e[0]?.cardW, worst: Math.max(0, ...e.filter((x) => x.full && x.actionEnd !== null).map((x) => Math.abs(x.lastEnd - x.actionEnd))), ok: e.length > 0 && !bad.length });
    if (!e.length || bad.length) problems.push(`${o.where}: ${JSON.stringify(bad.length ? bad : e)}`);
    await shot(`${o.where.toLowerCase().replace(/[^a-z]+/g, "-")}-1440.png`);
  }

  // ---------- More by with 4 albums: normal card width ----------
  let moreBy4 = null;
  if (four) {
    await nav("album", { albumId: four.album });
    await app.sleep(900);
    await js(() => document.querySelector(".page .al-srow")?.scrollIntoView({ block: "center" }));
    await app.sleep(400);
    const e = (await edges(".page .al-srow", "section", ".dt-section-link"))[0];
    const want = await js(() => {
      const row = document.querySelector(".page .al-srow");
      const css = (n) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n));
      const w = row.getBoundingClientRect().width;
      const gap = css("--space-300");
      const cols = Math.max(1, Math.floor((w + gap) / (css("--album-card-min") + gap)));
      return Math.round(((w - gap * (cols - 1)) / cols) * 10) / 10;
    });
    moreBy4 = { artist: four.name, cards: e?.items, cols: e?.cols, cardW: e?.cardW, expected: want, ok: !!e && e.items === 4 && Math.abs(e.cardW - want) <= 1 && e.cols > 4 };
    if (!moreBy4.ok) problems.push(`More by with 4: ${JSON.stringify(moreBy4)}`);
    await shot("album-more-by-4-1440.png");
  } else problems.push("no artist with exactly 5 albums for the More by 4 check");

  // ---------- clicks: one shelf of each type ----------
  const types = [
    { type: "Browse strip tile (Decades)", go: () => nav("browse", { tab: "decades" }), card: ".bz-strip .bz-tile", text: "opens", dbl: "opens", menu: "Remove album from library" },
    { type: "Album card (More by)", go: () => nav("album", { albumId: many.album }), card: ".page .al-srow .al-card:not(.al-card-skel)", text: "preview", dbl: "opens", menu: "Remove album from library" },
    { type: "Recently loved tile", go: () => nav("favorites", { tab: "overview" }), card: ".fv-tiles .fv-tile", text: "opens or selects", dbl: "opens or plays", menu: "Remove" },
  ];
  const pts = (sel) =>
    js((sel) => {
      const c = document.querySelector(sel);
      if (!c) return null;
      c.scrollIntoView({ block: "center" });
      const a = c.querySelector(".box-art").getBoundingClientRect();
      const tx = c.querySelector(".box-text, .box-title").getBoundingClientRect();
      return { art: { x: Math.round(a.x + a.width * 0.2), y: Math.round(a.y + a.height * 0.25) }, circle: { x: Math.round(a.x + a.width / 2), y: Math.round(a.y + a.height / 2) }, text: { x: Math.round(tx.x + Math.min(tx.width / 2, 30)), y: Math.round(tx.y + 8) }, kind: c.dataset.box ?? "album" };
    }, sel);
  for (const T of types) {
    const r = { type: T.type };
    // ▶
    await pause();
    await T.go();
    await app.sleep(600);
    let p = await pts(T.card);
    if (!p) {
      problems.push(`${T.type}: not found`);
      continue;
    }
    await mouse("mouseMoved", p.art);
    await app.sleep(350);
    const playAt = await js((sel) => {
      const b = document.querySelector(sel)?.querySelector(".box-play")?.getBoundingClientRect();
      return b ? { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) } : null;
    }, T.card);
    let a = await state();
    await click(playAt ?? p.circle);
    await app.sleep(1200);
    let b = await state();
    r["▶"] = b.playing && b.h1 === a.h1 && !b.preview ? "plays" : JSON.stringify(b);
    await pause();
    // text click
    await T.go();
    await app.sleep(600);
    p = await pts(T.card);
    a = await state();
    await click(p.text);
    await app.sleep(900);
    b = await state();
    r.text = b.preview && !a.preview ? "preview" : b.h1 !== a.h1 ? "opens" : b.selected ? "selects" : b.playing ? "PLAYS" : "nothing";
    // double-click
    await T.go();
    await app.sleep(600);
    p = await pts(T.card);
    a = await state();
    await dbl(p.text);
    await app.sleep(1100);
    b = await state();
    r.double = b.h1 !== a.h1 ? "opens" : b.playing ? "plays" : "nothing";
    await pause();
    // right-click
    await T.go();
    await app.sleep(600);
    p = await pts(T.card);
    await click(p.text, "right");
    await app.sleep(700);
    const m = await menuItems();
    r.menu = m.find((x) => x.startsWith(T.menu)) ?? (m.length ? `no remove item (${m.length})` : "no menu");
    await esc();
    r.ok = r["▶"] === "plays" && T.text.includes(r.text) && T.dbl.includes(r.double) && r.menu.startsWith(T.menu);
    if (!r.ok) problems.push(`${T.type}: ${JSON.stringify(r)}`);
    clicks.push(r);
  }

  writeFileSync(resolve(out, "gate.json"), JSON.stringify({ align, moreBy4, clicks, problems }, null, 2));
  console.log(JSON.stringify({ align, moreBy4, clicks, problems }, null, 2));
} finally {
  await app.close();
}
