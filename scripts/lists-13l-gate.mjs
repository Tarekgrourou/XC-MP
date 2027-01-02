// 1.3-L gate (CR-22 one list system), real mouse and key events on the release bench build:
//  - every track-list host at 1440 in Compact / Balanced / Comfortable: row height per pattern, the row otherwise
//    identical (inset 8, radius 6, no divider, same cells), H1 header only on P1 tables → list-<id>-<density>.png
//  - W1: Album (P2) and Playlist (P3) columns at 1440 and at 1000 wide
//  - keyboard and clicks on each list (as L3): ↓, Shift ↓, Enter, Menu key, click / Ctrl-click / double-click,
//    number or art plays, right-click menu; Playlist Custom order drag
//  - a button reached with Tab (Songs column head, album title) keeps Enter and Space
//  - Arabic (RTL) screenshot of Album and Playlist
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] node scripts/lists-13l-gate.mjs
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.3-l");
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe")), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2l13-${Date.now()}`) } });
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
const KEYS = { ArrowDown: ["ArrowDown", 40], Enter: ["Enter", 13, "\r"], ContextMenu: ["ContextMenu", 93], Escape: ["Escape", 27], " ": ["Space", 32, " "] };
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
    // notes every reload of the Songs list, for the message in rowPoints
    const lib = window.__xcmpLibrary;
    if (lib && !window.__reloads) {
      const log = (window.__reloads = []);
      const query = lib.query;
      lib.query = function (...a) { log.push(Math.round(performance.now())); return query.apply(this, a); };
    }
    const ws = document.querySelector(".workspace");
    const r = g.getBoundingClientRect();
    ws.scrollTop += r.top - ws.getBoundingClientRect().top - 120;
    return true;
  }, gridSel(id));
/** points in row n of the list: the number / art zone and the text zone */
const rowPoints = async (id, n) => {
  for (let k = 0; k < 60; k++) {
    const p = await rowPointsNow(id, n);
    if (p) return p;
    // seen twice on 2026-12-26 in All Music, never again in seven runs: say what the list showed
    if (!k) console.log(`row ${id} ${n} is not there:`, await js(() => JSON.stringify({ rows: [...document.querySelectorAll("[id*=-row-]")].map((e) => e.id).slice(0, 12), skeletons: document.querySelectorAll(".tm-skeleton").length, loading: [...document.querySelectorAll(".tm-row[data-row]")].map((e) => e.dataset.row).slice(0, 12), reloads: (window.__reloads ?? []).slice(-3).map((x) => `${Math.round(performance.now()) - x} ms ago`), scroll: document.querySelector(".workspace")?.scrollTop, toast: document.querySelector(".ls-toast")?.innerText })));
    await app.sleep(50);
  }
  return null;
};
const rowPointsNow = (id, n) =>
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
    const rows = [...g.querySelectorAll('.tm-row.tk-row[role="row"], .tm-row[role="row"][id]')].slice(0, 3);
    const r0 = rows[0];
    const rs = r0 ? getComputedStyle(r0) : null;
    const list = g.querySelector(".tm-list").getBoundingClientRect();
    const hcell = head?.querySelector(".tm-hcell");
    const hc = hcell ? getComputedStyle(hcell) : null;
    return {
      header: head ? { h: Math.round(head.getBoundingClientRect().height), line: getComputedStyle(head).borderBottomWidth, type: `${hc.fontSize}/${hc.fontWeight} ${hc.textTransform}`, sticky: getComputedStyle(head).position } : null,
      rowH: r0 ? Math.round(r0.getBoundingClientRect().height) : 0,
      inset: r0 ? Math.round(r0.getBoundingClientRect().left - list.left) : -1,
      divider: rs ? rs.borderBottomWidth : "",
      radius: rs?.borderRadius ?? "",
      cells: r0 ? r0.querySelectorAll(':scope > [role="gridcell"]').length : 0,
      maxWidth: getComputedStyle(g.closest(".tm-table")).maxWidth,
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
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced" }));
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

  const H = { compact: [32, 44], balanced: [36, 48], comfortable: [40, 52] };
  const LISTS = [
    { name: "Album (P2)", id: "al-tracks", p: "tracklist", go: () => nav("album", { albumId }) },
    { name: "Artist · Top tracks (P3)", id: "ar-top", p: "artwork", go: () => nav("artist", { artistId }) },
    { name: "Artist · All tracks (P2)", id: "ar", p: "tracklist", go: () => nav("artist", { artistId }) },
    { name: "Playlist (P3, Custom order)", id: "pl", p: "artwork", go: () => nav("playlist", { playlistId: playlist.id }), drag: true },
    { name: "Favorites · Top rated (P3)", id: "fv-top", p: "artwork", go: () => nav("favorites", { tab: "overview" }) },
    { name: "Favorites · Loved & rated (P3 with a header since 1.3-F)", id: "fv", p: "artwork", head: true, go: () => nav("favorites", { tab: "loved" }) },
    { name: "All Music (P1)", id: "tm", p: "table", go: () => nav("all-music") },
  ];
  // density: the same row at every density except its height
  const dens = {};
  for (const L of LISTS) {
    const seen = [];
    for (const d of ["compact", "balanced", "comfortable"]) {
      await js((d) => window.__xcmpSetPrefs({ density: d }), d);
      await L.go();
      await app.until(`!!document.getElementById(${JSON.stringify(`${L.id}-row-1`)})`, 15_000).catch(() => {});
      if (!(await toList(L.id))) {
        record(L.name, `present (${d})`, false, "not found");
        continue;
      }
      await app.sleep(400);
      const m = await metrics(L.id);
      await clip(L.id, `list-${L.id}-${d}.png`);
      seen.push({ d, ...m });
      const want = H[d][L.p === "artwork" ? 1 : 0];
      record(L.name, `row height ${d}`, m.rowH === want, `${m.rowH} (want ${want})`);
    }
    dens[L.id] = seen;
    const base = seen[0];
    if (!base) continue;
    const same = seen.every((m) => m.inset === base.inset && m.radius === base.radius && m.divider === base.divider && m.cells === base.cells && m.maxWidth === base.maxWidth && JSON.stringify(m.header) === JSON.stringify(base.header));
    record(L.name, "same row at every density except height", same, JSON.stringify(seen.map(({ d, inset, radius, divider, cells, maxWidth }) => ({ d, inset, radius, divider, cells, maxWidth }))));
    record(L.name, "inset 8 · radius 6 · no divider", base.inset === 8 && base.radius === "6px" && base.divider === "0px", `${base.inset} · ${base.radius} · ${base.divider}`);
    record(L.name, (L.p === "table" || L.head) ? "H1 header" : "no header row", (L.p === "table" || L.head) ? !!base.header && base.header.h === 36 && base.header.line === "1px" && base.header.type.startsWith("12px/500 none") && base.header.sticky === "sticky" : !base.header, JSON.stringify(base.header));
  }
  await js(() => window.__xcmpSetPrefs({ density: "balanced" }));

  // W1: columns follow the list's width
  const w1 = {};
  for (const [L, at] of [[LISTS[0], [1440, 820]], [LISTS[3], [1440, 1000]]]) {
    w1[L.id] = {};
    for (const w of at) {
      await app.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
      await L.go();
      await app.until(`!!document.getElementById(${JSON.stringify(`${L.id}-row-1`)})`, 15_000).catch(() => {});
      await app.sleep(500);
      w1[L.id][w] = await js((sel) => {
        const g = document.querySelector(sel);
        const r = g.querySelector('.tm-row[role="row"][id]');
        return { listW: Math.round(g.getBoundingClientRect().width), cells: r.querySelectorAll(':scope > [role="gridcell"]').length, text: [...r.querySelectorAll(':scope > [role="gridcell"]')].map((c) => c.textContent.trim()).filter(Boolean).slice(-4) };
      }, gridSel(L.id));
      await clip(L.id, `w1-${L.id}-${w}.png`);
    }
    const [a, b] = Object.values(w1[L.id]);
    record(L.name, "W1: fewer columns on a narrow list", a.listW >= 760 ? a.cells > b.cells || b.listW >= 760 : true, JSON.stringify(w1[L.id]));
  }
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  // N11: fresh prefs show the new Browse defaults (# · Title · Artist · Album · Format · Plays · Time);
  // 1.4 CR-42: Grouped, the default, leaves Album out: it is in the heading
  await nav("all-music");
  await app.sleep(800);
  const heads = await js(() => [...document.querySelectorAll(".tm-head .tm-hcell")].map((h) => h.textContent.trim()).filter(Boolean));
  record("All Music", "N11 default columns", ["Title", "Artist", "Format", "Plays", "Time"].every((x) => heads.includes(x)) && !heads.includes("Album") && !heads.includes("Year"), JSON.stringify(heads));

  // RTL
  await js(() => window.__xcmpSetPrefs({ lang: "ar" }));
  for (const L of [LISTS[0], LISTS[3]]) {
    await L.go();
    await app.until(`!!document.getElementById(${JSON.stringify(`${L.id}-row-1`)})`, 15_000).catch(() => {});
    await app.sleep(600);
    await app.screenshot(resolve(out, `rtl-${L.id}.png`));
  }
  await js(() => window.__xcmpSetPrefs({ lang: "en" }));

  // WebView2's own menu must not open: it stays on the screen, and a click on its Refresh reloads the page. The
  // listener notes each time it would have, then stops it. The gate ran into this on 1.3.1 (a jump to Home).
  await js(() => {
    window.__browserMenu = [];
    window.addEventListener("contextmenu", (e) => {
      if (!e.defaultPrevented) window.__browserMenu.push(`${e.target.tagName}.${e.target.className?.baseVal ?? e.target.className}`);
      e.preventDefault();
    });
  });
  const browserMenus = () => js(() => window.__browserMenu.splice(0));
  const sheet = [];
  for (const L of LISTS) {
    await pause();
    await L.go();
    await app.until(`!!document.getElementById(${JSON.stringify(`${L.id}-row-2`)})`, 15_000).catch(() => {});
    if (!(await toList(L.id))) continue;
    await app.sleep(400);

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

  const inLists = await browserMenus();
  record("Lists", "no browser menu from the Menu key or a right-click", !inLists.length, JSON.stringify(inLists));
  for (const [sel, want] of [["nav", 0], [".workspace", 0], [".tb-health", 0], ["input", 1]]) {
    const at = await js((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { x: Math.round(r.left + 6), y: Math.round(r.top + r.height / 2) }; }, sel);
    if (at) await click(at, { button: "right" });
    await app.sleep(250);
    const seen = await browserMenus();
    record("Window", `browser menu on ${sel}: ${want ? "kept" : "none"}`, !!at && seen.length === want, JSON.stringify(seen));
    await closeMenu();
  }

  // a button reached with Tab keeps Enter and Space; the row gets them back once ↓ moves to it
  await nav("all-music");
  await pause();
  const HEAD = '.tm-head .tm-hcell:nth-child(2) .tm-sort'; // Title
  const headNow = () => js((sel) => ({ sort: `${document.querySelector("[aria-sort]")?.innerText.trim()} ${document.querySelector("[aria-sort]")?.getAttribute("aria-sort")}`, focus: document.activeElement === document.querySelector(sel), selected: document.querySelectorAll('[id^="tm-row-"][aria-selected="true"]').length }), HEAD);
  await click((await rowPoints("tm", 0)).text);
  await key("Escape");
  await js((sel) => document.querySelector(sel).focus(), HEAD);
  const seen = [];
  for (const k of ["Enter", " "]) {
    await key(k);
    await app.sleep(700);
    seen.push(await headNow());
  }
  const title = /^Title (ascending|descending)$/;
  record("All Music (P1)", "Enter, then Space on the Title head: sorts, then flips", title.test(seen[0].sort) && title.test(seen[1].sort) && seen[0].sort !== seen[1].sort, JSON.stringify(seen));
  record("All Music (P1)", "keys on a head: focus stays, nothing plays or is selected", seen.every((s) => s.focus && s.selected === 0) && !(await playing()), JSON.stringify(seen));
  await key("ArrowDown");
  await key("Enter");
  await app.sleep(900);
  const moved = await headNow();
  record("All Music (P1)", "↓ from a head, then Enter plays the row", !moved.focus && moved.sort === seen[1].sort && (await playing()), JSON.stringify(moved));
  await pause();
  await nav("artist", { artistId });
  await toList("ar");
  await app.sleep(400);
  const group = await js(() => { const b = document.querySelector(".ar-group .dt-link:not(:disabled)"); b?.focus({ preventScroll: true }); return !!b; });
  if (group) {
    await key("Enter");
    await app.sleep(1500);
    record("Artist · All tracks (P2)", "Enter on an album title opens the album", (await js(() => !!document.querySelector('[id^="al-tracks-row-"]'))) && !(await playing()));
  } else record("Artist · All tracks (P2)", "Enter on an album title opens the album", false, "no album title in the list");

  writeFileSync(resolve(out, "gate.json"), JSON.stringify({ dens, w1, table, problems }, null, 2));
  console.log(JSON.stringify({ problems }, null, 2));
  console.log(`${table.filter((x) => x.ok).length}/${table.length} checks pass`);
  if (table.some((x) => !x.ok)) process.exitCode = 1;
} finally {
  await app.close();
}
