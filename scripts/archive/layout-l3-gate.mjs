// Layout L3 gate (R3 One TrackList), real mouse and key events on the release build:
//  - one screenshot per track list at 1440 (Album, Artist top tracks, Artist all tracks, Playlist, Favorites Top rated,
//    Loved & rated, All Music) + measured header / divider / row height per list → sheet.png
//  - keyboard on each: ArrowDown moves focus, Shift+ArrowDown selects 2, Enter plays, Menu key opens the row menu
//  - clicks on each: number / art zone plays, text selects, double-click plays, Ctrl-click adds, right-click menu
//    has "Remove from library…"; Playlist Custom order: drag row 1 below row 3 reorders
//  - Loved & rated at 1440: rows visible without scrolling (needs >= 10)
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] node scripts/layout-l3-gate.mjs
import { launch } from "../webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/layout-l3");
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(root, "src-tauri/target/release/xcmp.exe"), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2l3-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const inv = (cmd, args = {}) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args);
const mouse = (type, p, opts = {}) =>
  app.cdp("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: opts.button ?? (type === "mouseMoved" ? "none" : "left"), buttons: opts.buttons ?? 0, clickCount: opts.clickCount ?? 1, modifiers: opts.modifiers ?? 0 });
const click = async (p, { button = "left", modifiers = 0, clickCount = 1 } = {}) => {
  await mouse("mouseMoved", p, { modifiers });
  await app.sleep(60);
  await mouse("mousePressed", p, { button, buttons: button === "right" ? 2 : 1, modifiers, clickCount });
  await mouse("mouseReleased", p, { button, modifiers, clickCount });
};
const dbl = async (p) => {
  await click(p, { clickCount: 1 });
  await mouse("mousePressed", p, { button: "left", buttons: 1, clickCount: 2 });
  await mouse("mouseReleased", p, { button: "left", clickCount: 2 });
};
const KEYS = { ArrowDown: ["ArrowDown", 40], Enter: ["Enter", 13, "\r"], ContextMenu: ["ContextMenu", 93], Escape: ["Escape", 27] };
const key = async (k, modifiers = 0) => {
  const [code, vk, text] = KEYS[k];
  await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers });
  if (text) await app.cdp("Input.dispatchKeyEvent", { type: "char", key: k, text, modifiers });
  await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers });
};
const SHIFT = 8;
const CTRL = 2;
async function nav(page, init) {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1800);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
}
const playing = () => js(async () => (await window.__TAURI_INTERNALS__.invoke("player_state")).state === "playing");
const pause = () => inv("player_set_paused", { paused: true }).catch(() => {});
const menuItems = () => js(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((m) => m.textContent.trim()));
const closeMenu = async () => {
  await key("Escape");
  await app.sleep(250);
};

/** grid of a list by its row id prefix; scrolls the list's first rows into view under the sticky head */
const gridSel = (id) => `[role="grid"]:has([id^="${id}-row-"])`;
const toList = (id) =>
  js((sel) => {
    const g = document.querySelector(sel);
    if (!g) return false;
    const ws = document.querySelector(".workspace");
    const head = g.querySelector(".tm-head");
    const r = g.getBoundingClientRect();
    ws.scrollTop += r.top - ws.getBoundingClientRect().top - 120;
    return !!head;
  }, gridSel(id));
/** points in row n of the list: the number / art zone and the text zone */
const rowPoints = (id, n) =>
  js(
    (id, n) => {
      const row = document.getElementById(`${id}-row-${n}`);
      if (!row) return null;
      const lead = (row.querySelector(".tk-art .box-art") ?? row.querySelector(".tm-lead .box-art") ?? row.querySelector(".tm-lead")).getBoundingClientRect();
      const title = row.querySelector(".box-title")?.getBoundingClientRect() ?? row.getBoundingClientRect();
      return { art: { x: Math.round(lead.x + lead.width / 2), y: Math.round(lead.y + lead.height / 2) }, text: { x: Math.round(title.x + Math.min(title.width / 2, 40)), y: Math.round(title.y + title.height / 2) } };
    },
    id,
    n,
  );
const selected = (id) => js((id) => [...document.querySelectorAll(`[id^="${id}-row-"][aria-selected="true"]`)].map((r) => Number(r.id.split("-row-")[1])), id);
const metrics = (id) =>
  js((sel) => {
    const g = document.querySelector(sel);
    const head = g.querySelector(".tm-head");
    const hs = getComputedStyle(head);
    const cap = getComputedStyle(head.querySelector(".tm-hcell"));
    const rows = [...g.querySelectorAll('.tm-row[role="row"]')].slice(0, 3);
    const rs = rows[0] ? getComputedStyle(rows[0]) : null;
    return {
      headH: Math.round(head.getBoundingClientRect().height),
      headLine: `${hs.borderBottomWidth} ${hs.borderBottomColor}`,
      headPos: hs.position,
      headBg: hs.backgroundColor,
      caption: `${cap.fontSize} ${cap.textTransform} ${cap.color}`,
      rowH: rows[0] ? Math.round(rows[0].getBoundingClientRect().height) : 0,
      divider: rs ? `${rs.borderBottomWidth} ${rs.borderBottomColor}` : "",
      radius: rs?.borderRadius ?? "",
    };
  }, gridSel(id));
async function clip(id, file, rows = 6) {
  const r = await js(
    (sel, rows) => {
      const g = document.querySelector(sel);
      const a = g.getBoundingClientRect();
      const last = g.querySelectorAll('.tm-row[role="row"]')[rows - 1] ?? g.querySelector('.tm-row[role="row"]:last-of-type');
      const b = last ? last.getBoundingClientRect().bottom : a.bottom;
      return { x: Math.round(a.x), y: Math.round(a.y), width: Math.round(a.width), height: Math.round(Math.min(b, window.innerHeight) - a.y) };
    },
    gridSel(id),
    rows,
  );
  const shot = await app.cdp("Page.captureScreenshot", { format: "png", clip: { ...r, scale: 1 } });
  writeFileSync(resolve(out, file), Buffer.from(shot.data, "base64"));
}

const table = [];
const problems = [];
const record = (list, check, ok, detail = "") => {
  table.push({ list, check, ok, detail });
  if (!ok) problems.push(`${list} · ${check}: ${detail}`);
};

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "default" }));
  // an artist with a top-tracks list and an album
  const arts = (await inv("browse_groups", { kind: "artists", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
  let artistId = 0;
  let albumId = 0;
  for (const ar of arts.slice(0, 40)) {
    const ex = await inv("artist_extra", { id: ar.key }).catch(() => null);
    const al = await inv("artist_albums", { id: ar.key });
    if (al.length && (!ex || ex.top?.length)) {
      artistId = ar.key;
      albumId = al[0].id;
      break;
    }
  }
  const playlist = (await inv("playlists_list")).filter((p) => p.tracks >= 4).sort((a, b) => a.tracks - b.tracks)[0];

  const LISTS = [
    { name: "Album", id: "al-tracks", size: "single", go: () => nav("album", { albumId }) },
    { name: "Artist · Top tracks", id: "ar-top", size: "double", go: () => nav("artist", { artistId }) },
    { name: "Artist · All tracks", id: "ar", size: "single", go: () => nav("artist", { artistId }) },
    { name: "Playlist (Custom order)", id: "pl", size: "double", go: () => nav("playlist", { playlistId: playlist.id }), drag: true },
    { name: "Favorites · Top rated", id: "fv-top", size: "double", go: () => nav("favorites", { tab: "overview" }) },
    { name: "Favorites · Loved & rated", id: "fv", size: "double", go: () => nav("favorites", { tab: "loved" }) },
    { name: "All Music", id: "tm", size: "single", go: () => nav("all-music") },
  ];
  const sheet = [];
  for (const L of LISTS) {
    await pause();
    await L.go();
    await app.until(`!!document.getElementById(${JSON.stringify(`${L.id}-row-2`)})`, 15_000).catch(() => {});
    if (!(await toList(L.id))) {
      record(L.name, "list present", false, "not found");
      continue;
    }
    await app.sleep(400);
    const m = await metrics(L.id);
    const file = `list-${L.id}.png`;
    await clip(L.id, file);
    sheet.push({ name: L.name, file, size: L.size, ...m });

    // keyboard: focus the grid on row 0, ↓, Shift ↓, Enter, Menu key
    await js((sel) => document.querySelector(sel).focus(), gridSel(L.id));
    await app.sleep(150);
    const f0 = await js((sel) => document.querySelector(sel).getAttribute("aria-activedescendant"), gridSel(L.id));
    await key("ArrowDown");
    await app.sleep(150);
    const f1 = await js((sel) => document.querySelector(sel).getAttribute("aria-activedescendant"), gridSel(L.id));
    record(L.name, "key ↓", !!f1 && f1 !== f0, `${f0} → ${f1}`);
    await key("ArrowDown", SHIFT);
    await app.sleep(150);
    const s2 = await selected(L.id);
    record(L.name, "key Shift ↓", s2.length === 2, `selected ${JSON.stringify(s2)}`);
    await key("Enter");
    await app.sleep(900);
    record(L.name, "key Enter plays", await playing());
    await pause();
    await key("ContextMenu");
    await app.sleep(400);
    const km = await menuItems();
    record(L.name, "key Menu", km.some((x) => x.startsWith("Remove from library")), km.length ? `${km.length} items` : "no menu");
    await closeMenu();

    // clicks (row 1: clear of the sticky head)
    await toList(L.id);
    await app.sleep(200);
    let p = await rowPoints(L.id, 1);
    await click(p.text);
    await app.sleep(250);
    const s1 = await selected(L.id);
    record(L.name, "click text selects", s1.length === 1 && s1[0] === 1, JSON.stringify(s1));
    const was = await playing();
    p = await rowPoints(L.id, 2);
    await click(p.text, { modifiers: CTRL });
    await app.sleep(250);
    const sc = await selected(L.id);
    record(L.name, "Ctrl-click adds", sc.length === 2 && sc.includes(1) && sc.includes(2), JSON.stringify(sc));
    record(L.name, "text click does not play", !was && !(await playing()));
    await pause();
    await mouse("mouseMoved", p.art);
    await app.sleep(300);
    p = await rowPoints(L.id, 2);
    await click(p.art);
    await app.sleep(900);
    record(L.name, "number / art zone plays", await playing());
    await pause();
    await app.sleep(300);
    p = await rowPoints(L.id, 1);
    await dbl(p.text);
    await app.sleep(900);
    record(L.name, "double-click plays", await playing());
    await pause();
    p = await rowPoints(L.id, 1);
    await click(p.text, { button: "right" });
    await app.sleep(400);
    const rm = await menuItems();
    record(L.name, "right-click: Remove from library…", rm.some((x) => x.startsWith("Remove from library")), rm.length ? `${rm.length} items` : "no menu");
    await closeMenu();

    if (L.drag) {
      const before = (await inv("group_track_ids", { kind: "playlist", id: playlist.id, quality: 0 })).slice(0, 4);
      await click((await rowPoints(L.id, 0)).text);
      await app.sleep(200);
      const a = await rowPoints(L.id, 0);
      const b = await rowPoints(L.id, 2);
      const to = { x: b.text.x, y: b.text.y + 10 };
      await mouse("mouseMoved", a.text);
      await mouse("mousePressed", a.text, { button: "left", buttons: 1 });
      for (let k = 1; k <= 8; k++) {
        await mouse("mouseMoved", { x: a.text.x, y: Math.round(a.text.y + ((to.y - a.text.y) * k) / 8) }, { buttons: 1 });
        await app.sleep(40);
      }
      await mouse("mouseReleased", to, { button: "left" });
      await app.sleep(900);
      const after = (await inv("group_track_ids", { kind: "playlist", id: playlist.id, quality: 0 })).slice(0, 4);
      const moved = after[0] === before[1] && after.indexOf(before[0]) === 2;
      record(L.name, "drag row 1 below row 3", moved, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);
      if (moved) await inv("playlist_move", { id: playlist.id, from: [2], to: 0 }).catch(() => {});
    }
  }

  // Loved & rated at 1440: rows without scrolling
  await nav("favorites", { tab: "loved" });
  await app.sleep(800);
  const loved = await js(() => {
    const ws = document.querySelector(".workspace").getBoundingClientRect();
    const rows = [...document.querySelectorAll('[id^="fv-row-"]')].map((r) => r.getBoundingClientRect());
    const visible = rows.filter((r) => r.top >= ws.top - 1 && r.bottom <= ws.bottom + 1).length;
    return { visible, rowH: rows[0] ? Math.round(rows[0].height) : 0, firstRowTop: rows[0] ? Math.round(rows[0].top - ws.top) : 0, viewport: Math.round(ws.height) };
  });
  await app.screenshot(resolve(out, "1440-loved-rated.png"));
  if (loved.visible < 10) problems.push(`1440 Loved & rated: ${loved.visible} rows without scrolling (needs 10)`);

  writeFileSync(resolve(out, "gate.json"), JSON.stringify({ sheet, loved, table, problems }, null, 2));
  console.log(JSON.stringify({ sheet, loved, problems }, null, 2));
  console.log(`${table.filter((x) => x.ok).length}/${table.length} checks pass`);
} finally {
  await app.close();
}
