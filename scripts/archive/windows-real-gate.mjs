// Windows checks on a COPY of the user's library database with the user's real folders (release bench app), at 1100 and 1440:
// Albums preview + viewport restore (sidebar, Back/Forward, a rescan that inserts albums before the preview),
// Home → New → See all, the sidebar A–Z rail, the play bar at 960, and every Settings menu.
//   XCMP_REAL_COPY=<copy of library.db> node scripts/windows-real-gate.mjs
// The copy is made beforehand (sqlite backup of the live file, read only); the user's database is never opened.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { resolve, dirname } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe");
const db = process.env.XCMP_REAL_COPY;
if (!db || !existsSync(db)) throw new Error("XCMP_REAL_COPY must point at a copy of library.db");
if (/AppData[\\/]Roaming[\\/]com\.xcmp\.desktop/i.test(db)) throw new Error("refusing the real library database");
const out = resolve(root, "docs/verification/windows-real");
mkdirSync(out, { recursive: true });
const ALBUM = process.env.XCMP_ALBUM ?? "ZUSHI";

const app = await launch({ exe, env: { XCMP_DB: db, WEBVIEW2_USER_DATA_FOLDER: resolve(dirname(db), "wv2") } });
const ev = (f, ...a) => app.evaluate(`(${f})(...${JSON.stringify(a)})`);
const size = (width, height) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const shot = async (name) => (await app.sleep(300), app.screenshot(resolve(out, `${name}.png`)));
const prefs = (p) => ev((p) => window.__xcmpSetPrefs(p), p);
const r = {};
const fails = [];
const check = (ok, msg, detail) => {
  if (!ok) fails.push({ msg, detail });
  return ok;
};
const sidebar = (label) =>
  ev((label) => {
    const el = [...document.querySelectorAll(".sb-nav *")].find((e) => e.children.length === 0 && e.textContent.trim() === label);
    el?.closest("button, a, [role]")?.click();
  }, label);
const idle = () => app.until("window.__TAURI_INTERNALS__.invoke('library_status').then(s => !s.scanning && s.sources.every(x => x.status !== 'scanning'))", 240_000);
const albumsReady = () => app.until("document.querySelectorAll('.al-card:not(.al-card-skel)').length > 4", 30_000);

// card rows rendered now: [{index, top}] relative to the workspace scroll origin
const cards = () =>
  ev(() => {
    const ws = document.querySelector(".workspace");
    return [...document.querySelectorAll("[data-album-index]")].map((e) => ({ index: Number(e.dataset.albumIndex), top: e.getBoundingClientRect().top - ws.getBoundingClientRect().top + ws.scrollTop }));
  });
const wsTop = () => ev(() => document.querySelector(".workspace").scrollTop);
const setTop = async (y) => (await ev((y) => (document.querySelector(".workspace").scrollTop = y), y), app.sleep(350));

/** Scroll the grid until the card with this index is rendered. */
async function reveal(index) {
  for (let i = 0; i < 12; i++) {
    const cs = await cards();
    const hit = cs.find((c) => c.index === index);
    if (hit) return hit;
    const rows = [...new Set(cs.map((c) => Math.round(c.top)))].sort((a, b) => a - b);
    const rowH = rows.length > 1 ? rows[1] - rows[0] : 240;
    const cols = cs.filter((c) => Math.round(c.top) === rows[0]).length || 1;
    const here = cs[0];
    const dRows = Math.floor(index / cols) - Math.floor(here.index / cols);
    await setTop((await wsTop()) + dRows * rowH);
  }
  throw new Error(`could not bring album card ${index} into view`);
}
const previewState = () =>
  ev(() => {
    const ws = document.querySelector(".workspace");
    const p = ws.querySelector(".al-preview");
    return { title: p?.getAttribute("aria-label") ?? null, top: ws.scrollTop, rel: p ? Math.round(p.getBoundingClientRect().top - ws.getBoundingClientRect().top) : null };
  });
const sameView = (a, b, what) => {
  check(a.title && a.title === b.title, `${what}: the same preview is open`, { a, b });
  check(Math.abs(a.top - b.top) <= 2, `${what}: same viewport offset`, { a, b });
  check(a.rel !== null && b.rel !== null && Math.abs(a.rel - b.rel) <= 2, `${what}: preview at the same place in the viewport`, { a, b });
};

try {
  await app.until("document.querySelector('.shell') !== null", 30_000);
  await app.until("typeof window.__xcmpSetPrefs === 'function' && typeof window.__xcmpNavigate === 'function'");
  await prefs({ theme: "light", lang: "en", panelOpen: true, panelTab: "queue", albumsSort: "artist", albumsDir: 1, albumsFormat: "all", albumsSource: null });
  await size(1440, 900);
  await app.sleep(1500);
  await idle();

  const st = await app.invoke("library_status");
  r.total = st.total;
  r.sources = st.sources.map((s) => `${s.id} ${s.path} ${s.status} ${s.tracks}`);
  const hit = await app.invoke("library_search", { query: ALBUM, perGroup: 5 });
  const found = (hit.albums?.items ?? hit.albums ?? []).find((a) => a.name?.toUpperCase().startsWith(ALBUM)) ?? (hit.albums?.items ?? hit.albums ?? [])[0];
  assert(found, `no album named ${ALBUM} in the library copy`);
  r.album = { id: found.id, name: found.name };

  r.widths = {};
  for (const [w, h] of [[1440, 900], [1100, 700]]) {
    const R = (r.widths[w] = {});
    await size(w, h);
    await app.sleep(600);

    // ---------- Albums: expand the preview, scroll into it, Home, back through the sidebar ----------
    await sidebar("Home");
    await app.sleep(600);
    // a fresh Albums entry: Home → New → See all lands at the top, newest first
    await ev(() => {
      const acts = [...document.querySelectorAll(".section-action")];
      acts[acts.length - 1]?.click();
    });
    await albumsReady();
    await app.sleep(500);
    R.seeAll = await ev(async () => ({ top: document.querySelector(".workspace").scrollTop, preview: !!document.querySelector(".al-preview"), first: document.querySelector('[data-album-index="0"]')?.innerText?.split("\n")[0] ?? null }));
    const added = await app.invoke("albums_query", { sort: "added", dir: -1, format: "all", source: null, blockStart: 0, n: 3 });
    R.seeAll.expectedFirst = added.rows[0]?.title ?? null;
    check(R.seeAll.top <= 2 && !R.seeAll.preview, "See all opens Albums at the top with no preview", R.seeAll);
    check(R.seeAll.first === R.seeAll.expectedFirst, "See all sorts newest first", R.seeAll);
    await shot(`see-all-${w}`);

    // back to the title order the library is browsed in
    await prefs({ albumsSort: "artist", albumsDir: 1 });
    await sidebar("Home");
    await sidebar("Albums");
    await albumsReady();
    await setTop(0);
    const pos = (await app.invoke("albums_query", { sort: "artist", dir: 1, format: "all", source: null, blockStart: 0, n: 1, locate: [found.id, null] })).positions[0];
    assert(pos !== null && pos !== undefined, "ZUSHI is not in the artist-sorted view");
    const card = await reveal(pos);
    await ev((i) => document.querySelector(`[data-album-index="${i}"]`).dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })), pos);
    await app.until("document.querySelectorAll('.al-preview [data-tl-row]').length > 0", 15_000);
    await app.sleep(500);
    await setTop((await wsTop()) + 140);
    const before = await previewState();
    R.before = before;
    check(before.title?.includes(found.name.split(" ")[0]), "the ZUSHI preview is open", before);
    await shot(`albums-preview-${w}`);

    await sidebar("Home");
    await app.sleep(700);
    await sidebar("Albums");
    await app.until("document.querySelectorAll('.al-preview [data-tl-row]').length > 0", 15_000);
    await app.sleep(700);
    R.afterSidebar = await previewState();
    sameView(before, R.afterSidebar, "Home → Albums (sidebar)");
    await shot(`albums-restored-${w}`);

    const back = () => ev(() => document.querySelector(".titlebar button[aria-label^=Back]")?.click());
    const fwd = () => ev(() => document.querySelector(".titlebar button[aria-label^=Forward]")?.click());
    await back();
    await app.sleep(600);
    R.backPage = await ev(() => document.querySelector(".al-preview") === null);
    await fwd();
    await app.until("document.querySelectorAll('.al-preview [data-tl-row]').length > 0", 15_000);
    await app.sleep(700);
    R.afterForward = await previewState();
    sameView(before, R.afterForward, "Back then Forward");

    // ---------- a rescan that inserts albums before the preview ----------
    // Remove a source (copy only, files untouched) then add it back: its albums leave and are inserted again while the
    // preview stays open. Pick a source that does not hold the ZUSHI album.
    const live = await app.invoke("library_status");
    let other;
    for (const s of live.sources.filter((s) => s.status === "ok").sort((a, b) => b.tracks - a.tracks)) {
      const v = await app.invoke("albums_query", { sort: "artist", dir: 1, format: "all", source: s.id, blockStart: 0, n: 1, locate: [found.id, null] });
      if (v.positions[0] === null && v.count > 20) (other ??= s);
    }
    R.rescanSource = other ? `${other.path} (${other.tracks} tracks)` : null;
    if (other) {
      await app.invoke("source_remove", { id: other.id });
      await app.sleep(1500);
      const mid = await previewState();
      R.afterRemove = mid;
      check(mid.title === before.title, "preview stays open when albums before it are removed", { mid, before });
      await app.invoke("source_add", { path: other.path });
      await app.sleep(1200);
      await idle();
      await app.sleep(1500);
      R.afterRescan = await previewState();
      check(R.afterRescan.title === before.title, "the same preview is open after the rescan inserted albums before it", { before, after: R.afterRescan });
      // the anchor is an album id: the album that was at the top of the viewport is still there
      R.afterRescanAnchorCheck = R.afterRescan.rel;
      check(Math.abs(R.afterRescan.rel - before.rel) <= 4, "preview keeps its place in the viewport across the rescan", { before, after: R.afterRescan });
      await shot(`albums-after-rescan-${w}`);
    }
    await ev(() => document.querySelector(".al-preview")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await sidebar("Home");

    // ---------- sidebar A–Z: J with some artist rows expanded ----------
    await ev(() => document.getElementById("lib-tab-artists")?.click());
    await app.sleep(800);
    await ev(() => {
      const tree = document.querySelector(".lib-tree");
      for (const b of [...tree.querySelectorAll("[role=treeitem][aria-expanded=false] .tree-toggle")].slice(0, 4)) b.click();
    });
    await app.sleep(600);
    R.expanded = await ev(() => document.querySelectorAll(".lib-tree [role=treeitem][aria-expanded=true]").length);
    await ev(() => [...document.querySelectorAll(".az-rail .az-letter")].find((e) => e.textContent.trim() === "J")?.click());
    await app.sleep(700);
    R.rail = await ev(() => {
      const tree = document.querySelector(".lib-tree");
      const heading = [...tree.querySelectorAll(".lib-letter")].find((e) => e.textContent.trim() === "J");
      const items = [...tree.querySelectorAll("[role=treeitem]")].filter((e) => !heading || e.getBoundingClientRect().top >= heading.getBoundingClientRect().bottom - 2);
      const first = items.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
      return {
        offset: heading ? Math.round(heading.getBoundingClientRect().top - tree.getBoundingClientRect().top) : null,
        below: first?.innerText?.split("\n")[0] ?? null,
        end: Math.abs(tree.scrollHeight - tree.clientHeight - tree.scrollTop) <= 2,
      };
    });
    check(R.rail.offset !== null && (Math.abs(R.rail.offset) <= 2 || R.rail.end), "J aligns to the top of the sidebar list", R.rail);
    check(/james ferraro/i.test(R.rail.below ?? ""), "James Ferraro is directly below J", R.rail);
    await shot(`sidebar-az-${w}`);
  }

  // ---------- play bar at 960 ----------
  r.playbar = {};
  await ev(() => document.getElementById("lib-tab-sources")?.click());
  for (const [w, h] of [[960, 700], [1100, 700], [1440, 900]]) {
    await size(w, h);
    await app.sleep(700);
    r.playbar[w] = await ev(() => {
      const Q = (q) => document.querySelector(q)?.getBoundingClientRect();
      const seek = Q(".pb-seek"), center = Q(".pb-center"), o = Q(".pb-output"), q = Q(".pb-right [aria-label=Queue]");
      return {
        seek: Math.round(Q("[aria-label=Seek]")?.width ?? 0),
        seekOverflow: Math.round(Math.max(center.left - seek.left, seek.right - center.right, 0)),
        outputOverlap: !!o && !!q && o.right > q.left,
      };
    });
    check(r.playbar[w].seekOverflow === 0 && !r.playbar[w].outputOverlap, `play bar fits at ${w}`, r.playbar[w]);
    await shot(`playbar-${w}`);
  }

  // ---------- every Settings menu ----------
  await size(1440, 900);
  await ev(() => document.querySelector(".titlebar button[aria-label=Settings]").click());
  await app.until("!!document.querySelector('.set-shell')", 10_000);
  const cats = await ev(() => document.querySelectorAll(".set-cat").length);
  r.settingsMenus = [];
  for (let c = 0; c < cats; c++) {
    await ev((c) => document.querySelectorAll(".set-cat")[c].click(), c);
    await app.sleep(350);
    const n = await ev(() => document.querySelectorAll(".set-body .tm-tbtn").length);
    for (let m = 0; m < n; m++) {
      await ev((m) => document.querySelectorAll(".set-body .tm-tbtn")[m].click(), m);
      await app.sleep(350);
      const res = await ev(() => {
        const menu = document.querySelector("[role=menu]");
        if (!menu) return { opened: false };
        const items = [...menu.querySelectorAll("[role^=menuitem]")];
        const mr = menu.getBoundingClientRect();
        const covered = items.filter((it) => {
          const b = it.getBoundingClientRect();
          return !it.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
        }).length;
        return { opened: true, items: items.length, covered, inDialog: !!menu.closest(".xc-dialog"), inViewport: mr.bottom <= innerHeight && mr.right <= innerWidth && mr.left >= 0 };
      });
      res.category = c;
      res.index = m;
      r.settingsMenus.push(res);
      check(res.opened && res.covered === 0 && res.inViewport, `Settings menu ${c}.${m} opens with every option reachable`, res);
      if (r.settingsMenus.length === 1 || m === 0) await shot(`settings-menu-${c}-${m}`);
      await app.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await app.sleep(250);
      check(await ev(() => !!document.querySelector(".set-shell") && !document.querySelector("[role=menu]")), `Escape closes only the menu ${c}.${m}`, null);
    }
  }
  // Settings has three menus today: Language, Date format (Language & region) and Output device (Audio).
  check(r.settingsMenus.length === 3, "every Settings menu was exercised (Language, Date format, Output device)", { found: r.settingsMenus.length });
} catch (e) {
  fails.push({ msg: "script error", detail: String(e?.stack ?? e) });
} finally {
  app.close();
  r.fails = fails;
  writeFileSync(resolve(out, "windows-real.json"), JSON.stringify(r, null, 1));
  console.log(JSON.stringify(r, null, 1));
  process.exitCode = fails.length ? 1 : 0;
}
