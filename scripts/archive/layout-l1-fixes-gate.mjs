// Layout L1 fixes gate (fix 4: command bar not sticky; fix 3: Decade year jump marks the pressed year).
//  - every R1 page: scrolled, the bar has left the view; table heads sit at the workspace top, rails at top + 8
//  - letter rails (Albums grid, Artists grouped and table): the jumped-to row lands at the top (under the head)
//  - Decade page, Albums, sort Year: press every year → that year is marked and its first row is at the top; then
//    wheel down and up by hand → the mark follows the row at the top
//   XCMP_WORK=<folder with library.db (a copy)> node scripts/layout-l1-fixes-gate.mjs
import { launch } from "../webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = resolve(root, "docs/verification/layout-l1-fixes");
mkdirSync(out, { recursive: true });
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const app = await launch({ exe, env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2fix-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const go = async (page, init) => {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1500);
};
const settleArt = () => app.until("![...document.querySelectorAll('.xc-art')].some(a => a.dataset.state === 'loading')", 15_000).catch(() => {});
const shot = async (name) => {
  await app.sleep(400);
  await settleArt();
  await app.screenshot(resolve(out, `${name}.png`));
};
const setTop = (y) => js((y) => (document.querySelector(".workspace").scrollTop = y), y);
/** click the first match whose visible text (or else aria-label) matches; returns whether one was found */
const clickText = (sel, re) =>
  js((sel, re) => {
    const r = new RegExp(re, "i");
    const all = [...document.querySelectorAll(sel)];
    const el = all.find((e) => r.test(e.textContent.trim())) ?? all.find((e) => r.test(e.getAttribute("aria-label") ?? ""));
    el?.click();
    return !!el;
  }, sel, re);

/** bar, sticky head and rail positions relative to the workspace top */
const where = () =>
  js(() => {
    const ws = document.querySelector(".workspace");
    const w = ws.getBoundingClientRect().top;
    const rel = (sel) => {
      const el = document.querySelector(sel);
      return el && el.getClientRects().length ? Math.round(el.getBoundingClientRect().top - w) : null;
    };
    const bar = document.querySelector(".cmdbar");
    return {
      scrollTop: Math.round(ws.scrollTop),
      maxScroll: ws.scrollHeight - ws.clientHeight,
      barTop: rel(".cmdbar"),
      barBottom: bar ? Math.round(bar.getBoundingClientRect().bottom - w) : null,
      head: rel(".tm-head") ?? rel(".bz-thead"),
      rail: rel(".bz-rail") ?? rel(".al-rail"),
    };
  });

const results = { away: {}, rails: {}, decade: { presses: [], hand: [] } };

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await js(() => window.__TAURI_INTERNALS__.invoke("player_set_paused", { paused: true }));
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced", albumsView: "grid" }));
  await app.sleep(800);

  const ids = await js(async () => {
    const inv = window.__TAURI_INTERNALS__.invoke;
    const g = await inv("browse_groups", { kind: "genres", quality: 0, sort: "tracks", dir: -1, filter: "" });
    const d = await inv("browse_groups", { kind: "decades", quality: 0, sort: "tracks", dir: -1, filter: "" });
    const gr = g.rows.find((r) => r.key > 0);
    return { genre: gr?.key, genreName: gr?.name, decade: d.rows.find((r) => r.key >= 0)?.key };
  });

  // ---------- fix 4: the bar scrolls away; heads and rails stay ----------
  const pages = [
    ["browse-songs", "browse", { tab: "songs" }],
    ["browse-artists", "browse", { tab: "artists" }],
    ["browse-genres", "browse", { tab: "genres" }],
    ["browse-decades", "browse", { tab: "decades" }],
    ["albums", "albums"],
    ["playlists", "playlists"],
    ["favorites-overview", "favorites", { tab: "overview" }],
    ["favorites-loved", "favorites", { tab: "loved" }],
    ["favorites-habits", "favorites", { tab: "habits" }],
    ["genre", "genre", { genre: ids.genre, narrowName: ids.genreName }],
    ["decade", "decade", { decade: ids.decade }],
  ];
  for (const [name, page, init] of pages) {
    await go(page, init);
    await setTop(0);
    await app.sleep(300);
    const before = await where();
    await setTop(Math.min(1500, before.maxScroll));
    await app.sleep(700);
    const after = await where();
    results.away[name] = { before, after, barGone: after.barBottom !== null && after.barBottom <= 0, scrollable: before.maxScroll > (before.barBottom ?? 0) };
    await shot(`away-${name}`);
  }
  // Browse tables: Genres and Artists in Table view (sticky head)
  for (const tab of ["genres", "artists"]) {
    await go("browse", { tab });
    await clickText(".cmdbar .bz-seg-btn, .cmdbar [role=radio], .cmdbar button", "^\\s*table\\s*$");
    await app.sleep(1000);
    await setTop(1500);
    await app.sleep(700);
    const w = await where();
    results.away[`browse-${tab}-table`] = { after: w, barGone: w.barBottom !== null && w.barBottom <= 0 };
    await shot(`away-browse-${tab}-table`);
  }

  // ---------- letter rails land the row at the top ----------
  const firstRowUnder = (headSel) =>
    js((headSel) => {
      const ws = document.querySelector(".workspace");
      const w = ws.getBoundingClientRect().top;
      const head = headSel ? document.querySelector(headSel) : null;
      const line = head ? head.getBoundingClientRect().bottom : w;
      const rows = [...document.querySelectorAll(".al-card, .bz-letter, .bz-trow, .bz-group")]
        .map((e) => ({ e, top: e.getBoundingClientRect().top - line }))
        .filter((x) => x.top > -4 && x.top < 300)
        .sort((a, b) => a.top - b.top);
      const r = rows[0];
      return r ? { gap: Math.round(r.top), text: r.e.innerText.split("\n").filter(Boolean).slice(0, 2).join(" · ") } : null;
    }, headSel);
  // Albums grid (sort Title: letter rail)
  await go("albums");
  for (const letter of ["B", "M", "S"]) {
    await setTop(0);
    results.rails[`albums-${letter}-clicked`] = await clickText(".page .al-rail-btn", `^${letter}$`);
    await app.sleep(900);
    results.rails[`albums-${letter}`] = await firstRowUnder(null);
  }
  // Artists grouped (letter rail) and table (letter rail under the sticky head)
  await go("browse", { tab: "artists" });
  await clickText(".cmdbar button", "^\\s*grouped\\s*$");
  await app.sleep(1000);
  for (const letter of ["B", "M", "S"]) {
    await setTop(0);
    results.rails[`artists-${letter}-clicked`] = await clickText(".page .az-letter", `^${letter}$`);
    await app.sleep(900);
    results.rails[`artists-grouped-${letter}`] = await firstRowUnder(null);
  }
  await clickText(".cmdbar button", "^\\s*table\\s*$");
  await app.sleep(1000);
  // the rail shows when the table is sorted by name: click the Artist column until it sorts A–Z
  for (let i = 0; i < 2 && !(await js(() => !!document.querySelector(".page .az-letter"))); i++) {
    await clickText(".bz-thead .tm-sort", "^artist$");
    await app.sleep(800);
  }
  for (const letter of ["B", "M", "S"]) {
    await setTop(0);
    results.rails[`artists-table-${letter}-clicked`] = await clickText(".page .az-letter", `^${letter}$`);
    await app.sleep(900);
    results.rails[`artists-table-${letter}`] = await firstRowUnder(".bz-thead");
  }
  await clickText(".cmdbar button", "^\\s*grouped\\s*$");

  // ---------- fix 3: decade year jump ----------
  await go("decade", { decade: ids.decade });
  await clickText(".cmdbar .xc-tab", "album");
  await app.sleep(800);
  await js(() => document.querySelector(".cmdbar-sort .tm-tbtn").click());
  await app.sleep(300);
  await clickText("[role=menuitemradio],[role=menuitemcheckbox],[role=menuitem]", "^\\s*year");
  await app.sleep(1500);
  const state = () =>
    js(() => {
      const ws = document.querySelector(".workspace");
      const w = ws.getBoundingClientRect().top;
      const cards = [...document.querySelectorAll(".al-card")].map((c) => ({ c, top: c.getBoundingClientRect().top - w })).filter((x) => x.top > -150 && x.top < 400);
      // the top row: the row whose top edge is the highest one still showing at least half a card
      const rowTops = [...new Set(cards.map((x) => Math.round(x.top)))].sort((a, b) => a - b);
      const tops = [...new Set(cards.map((x) => Math.round(x.top)))].sort((a, b) => a - b);
      const h = tops.length > 1 ? tops[1] - tops[0] : (cards[0]?.c.getBoundingClientRect().height ?? 0);
      const topRowY = rowTops.find((y) => y + h / 2 > 0);
      const row = cards.filter((x) => Math.round(x.top) === topRowY).sort((a, b) => a.c.getBoundingClientRect().left - b.c.getBoundingClientRect().left);
      // the card's year is the last "· yyyy" on it (a title may hold a number too)
      const year = (c) => (c.innerText.match(/·\s*((?:19|20)\d\d)\b(?![\s\S]*·\s*(?:19|20)\d\d)/) ?? [null, null])[1];
      return {
        marked: document.querySelector(".gp-year[aria-current]")?.textContent ?? null,
        scrollTop: Math.round(ws.scrollTop),
        maxScroll: ws.scrollHeight - ws.clientHeight,
        rowTop: topRowY ?? null,
        rowYears: row.map((x) => year(x.c)),
      };
    });
  results.decade.decade = ids.decade;
  results.decade.years = await js(() => [...document.querySelectorAll(".gp-year")].map((b) => ({ y: b.textContent, on: !b.disabled })));
  for (const { y, on } of results.decade.years) {
    if (!on) continue;
    await setTop(0);
    await app.sleep(300);
    if (!(await clickText(".gp-year", `^${y}$`))) throw new Error("year button not found " + y);
    const now = await state();
    await app.sleep(900);
    const later = await state();
    const full = "20" + y.slice(1);
    results.decade.presses.push({
      pressed: y,
      markedNow: now.marked,
      markedLater: later.marked,
      rowTop: later.rowTop,
      rowYears: later.rowYears,
      firstAlbumAtTop: later.rowYears.includes(full) && later.rowYears.indexOf(full) === later.rowYears.findIndex((v) => v === full),
      atEnd: later.scrollTop >= later.maxScroll - 1,
    });
    if (y === "’13") await shot("decade-press-13");
  }
  // by hand
  await setTop(0);
  await app.sleep(400);
  for (const dy of [400, 400, 400, 400, 400, 400, -400, -400, -400]) {
    await app.cdp("Input.dispatchMouseEvent", { type: "mouseWheel", x: 800, y: 500, deltaX: 0, deltaY: dy });
    await app.sleep(600);
    const s = await state();
    const last = s.rowYears[s.rowYears.length - 1];
    results.decade.hand.push({ dy, ...s, follows: last ? s.marked === "’" + last.slice(2) : null });
  }
  // a jump, then hand scroll: the mark leaves the pressed year once the wheel moves the view
  await clickText(".gp-year", "^’15$");
  await app.sleep(800);
  const held = await state();
  await app.cdp("Input.dispatchMouseEvent", { type: "mouseWheel", x: 800, y: 500, deltaX: 0, deltaY: -900 });
  await app.sleep(700);
  const released = await state();
  results.decade.afterJump = { held, released, followsAfterRelease: released.rowYears.length ? released.marked === "’" + released.rowYears[released.rowYears.length - 1].slice(2) : null };
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  app.close();
}
