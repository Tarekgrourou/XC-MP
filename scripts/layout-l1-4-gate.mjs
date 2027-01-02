// Layout L1.4 gate: the command bar is pinned on Browse, Genre and Decade only.
//  - Browse, 4 tabs (and Artists / Genres in Table view): scrolled 2,000 px the bar sits at the workspace top with
//    its rule, the table head right under it, the letter rail just below it
//  - every letter on every Browse rail (Artists, Genres; Grouped and Table): the letter's first row lands fully
//    visible right under the bar (Grouped) or under the bar + table head (Table), and it is that letter's row
//  - Songs: keyboard focus moved above the view scrolls the row back in fully under the bar + head
//  - every other R1 page: the bar still scrolls away, except Genre and Decade (cleanup T8b): barKept there
//   XCMP_WORK=<folder with library.db (a copy)> node scripts/layout-l1-4-gate.mjs
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = resolve(root, "docs/verification/layout-l1-4");
mkdirSync(out, { recursive: true });
const exe = resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe"));
const app = await launch({ exe, env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2l14-${Date.now()}`) } });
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
  js(
    (sel, re) => {
      const r = new RegExp(re, "i");
      const all = [...document.querySelectorAll(sel)];
      const el = all.find((e) => r.test(e.textContent.trim())) ?? all.find((e) => r.test(e.getAttribute("aria-label") ?? ""));
      el?.click();
      return !!el;
    },
    sel,
    re,
  );

/** bar, head and rail positions relative to the workspace top */
const where = () =>
  js(() => {
    const ws = document.querySelector(".workspace");
    const w = ws.getBoundingClientRect().top;
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el || !el.getClientRects().length) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top - w), bottom: Math.round(r.bottom - w) };
    };
    return {
      scrollTop: Math.round(ws.scrollTop),
      maxScroll: ws.scrollHeight - ws.clientHeight,
      bar: box(".cmdbar"),
      stick: box(".cmdbar-stick"),
      pinned: !!document.querySelector(".cmdbar-stick[data-pinned]"),
      head: box(".page .tm-head") ?? box(".page .bz-thead"),
      rail: box(".page .bz-rail"),
    };
  });

const results = { browse: {}, rails: {}, songsFocus: null, others: {} };
const landedProbe = `(table) => {
  const stick = document.querySelector(".cmdbar-stick")?.getBoundingClientRect().bottom ?? 0;
  const line = table ? (document.querySelector(".page .bz-thead")?.getBoundingClientRect().bottom ?? stick) : stick;
  return [...document.querySelectorAll(table ? ".page .bz-trow" : ".page .bz-letter")].some((e) => Math.abs(e.getBoundingClientRect().top - line) < 60);
}`;

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await js(() => window.__TAURI_INTERNALS__.invoke("player_set_paused", { paused: true }));
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced", albumsView: "grid" }));
  await app.sleep(800);

  // ---------- Browse: pinned bar, head under it ----------
  const views = [
    ["songs", null],
    ["artists", "grouped"],
    ["artists", "table"],
    ["genres", "grouped"],
    ["genres", "table"],
    ["decades", "grouped"],
    ["decades", "table"],
  ];
  for (const [tab, view] of views) {
    await go("browse", { tab });
    if (view) {
      await clickText(".cmdbar button", `^\\s*${view}\\s*$`);
      await app.sleep(900);
    }
    await setTop(0);
    await app.sleep(300);
    const before = await where();
    await setTop(Math.min(2000, before.maxScroll));
    await app.sleep(700);
    const after = await where();
    const key = view ? `${tab}-${view}` : tab;
    results.browse[key] = {
      before,
      after,
      pinnedAtTop: after.pinned && after.stick?.top === 0,
      headUnderBar: after.head ? after.head.top === after.stick?.bottom : null,
      railUnderBar: after.rail ? after.rail.top >= (after.stick?.bottom ?? 0) : null,
    };
    await shot(`browse-${key}`);
  }

  // ---------- every letter jump on the Browse rails ----------
  // after a jump: the first item showing under the bar (and table head) and its letter
  const landed = (table) =>
    js((table) => {
      const stick = document.querySelector(".cmdbar-stick").getBoundingClientRect().bottom;
      const head = table ? document.querySelector(".page .bz-thead")?.getBoundingClientRect().bottom : null;
      const line = head ?? stick;
      const sel = table ? ".bz-trow" : ".bz-letter";
      const items = [...document.querySelectorAll(`.page ${sel}`)]
        .map((e) => ({ e, top: e.getBoundingClientRect().top - line }))
        .filter((x) => x.top > -60 && x.top < 400)
        .sort((a, b) => a.top - b.top);
      const firstFull = items.find((x) => x.top >= -1);
      const above = items.filter((x) => x.top < -1).pop();
      // the letter of an item: Grouped = the letter header's text; Table = the mark (first text) of the row
      const letterOf = (e) => (e ? e.innerText.trim().split(/\s|\n/)[0] : null);
      return { gap: firstFull ? Math.round(firstFull.top) : null, letter: letterOf(firstFull?.e), hiddenAbove: above ? letterOf(above.e) : null };
    }, table);
  for (const tab of ["artists", "genres"]) {
    for (const view of ["grouped", "table"]) {
      await go("browse", { tab });
      await clickText(".cmdbar button", `^\\s*${view}\\s*$`);
      await app.sleep(900);
      // the rail shows when sorted by name: Grouped through the Sort menu, Table through the name column
      if (view === "grouped" && !(await js(() => !!document.querySelector(".page .az-letter")))) {
        await js(() => document.querySelector(".cmdbar-sort .tm-tbtn")?.click());
        await app.sleep(300);
        await clickText("[role=menuitemradio],[role=menuitemcheckbox],[role=menuitem]", "^\\s*(name|a.z)");
        await app.sleep(900);
      }
      if (view === "table") {
        for (let i = 0; i < 2 && !(await js(() => !!document.querySelector(".page .az-letter"))); i++) {
          await clickText(".page .bz-thead .tm-sort", tab === "artists" ? "^artist$" : "^genre$");
          await app.sleep(800);
        }
      }
      const letters = await js(() => [...document.querySelectorAll(".page .az-letter")].map((b) => b.textContent.trim()));
      const rows = [];
      for (const L of letters) {
        await setTop(0);
        await app.sleep(250);
        if (!(await clickText(".page .az-letter", `^${L.replace(/[.*+?^${}()|[\]\\#]/g, "\\$&")}$`))) {
          rows.push({ pressed: L, clicked: false });
          continue;
        }
        // a long jump renders its rows a frame or two after the scroll: wait until something shows under the bar
        await app.until(`(${landedProbe})(${view === "table"})`, 3000).catch(() => {});
        await app.sleep(300);
        const r = await landed(view === "table");
        const atEnd = await js(() => {
          const ws = document.querySelector(".workspace");
          return ws.scrollTop >= ws.scrollHeight - ws.clientHeight - 1;
        });
        rows.push({ pressed: L, landedOn: r.letter, gap: r.gap, hiddenAbove: r.hiddenAbove, atEnd, ok: r.gap === 0 && r.letter === L });
      }
      results.rails[`${tab}-${view}`] = { letters: letters.length, bad: rows.filter((x) => !x.ok && !x.atEnd), endOfList: rows.filter((x) => x.atEnd).map((x) => x.pressed), rows };
    }
  }

  // ---------- Songs: keyboard focus above the view comes back fully under bar + head ----------
  await go("browse", { tab: "songs" });
  await setTop(0);
  await app.sleep(400);
  await js(() => document.querySelector(".page .tm-row")?.click());
  await app.sleep(200);
  for (let i = 0; i < 30; i++) await app.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
  await app.sleep(300);
  await setTop(3000);
  await app.sleep(500);
  await app.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowUp", code: "ArrowUp", windowsVirtualKeyCode: 38 });
  await app.sleep(600);
  results.songsFocus = await js(() => {
    const row = document.querySelector(".page .tm-row[data-focused]");
    const head = document.querySelector(".page .tm-head").getBoundingClientRect();
    const r = row?.getBoundingClientRect();
    return r ? { rowTop: Math.round(r.top), headBottom: Math.round(head.bottom), fullyVisible: r.top >= head.bottom - 1 } : null;
  });

  // ---------- every other page: the bar scrolls away; on Genre and Decade it stays (cleanup T8b) ----------
  const ids = await js(async () => {
    const inv = window.__TAURI_INTERNALS__.invoke;
    const g = await inv("browse_groups", { kind: "genres", quality: 0, sort: "tracks", dir: -1, filter: "" });
    const d = await inv("browse_groups", { kind: "decades", quality: 0, sort: "tracks", dir: -1, filter: "" });
    const gr = g.rows.find((r) => r.key > 0);
    return { genre: gr?.key, genreName: gr?.name, decade: d.rows.find((r) => r.key >= 0)?.key };
  });
  const pages = [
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
    await app.sleep(600);
    const after = await where();
    results.others[name] = {
      sticky: after.stick !== null,
      barGone: after.bar !== null && after.bar.bottom <= 0,
      barKept: after.pinned && after.bar !== null && after.bar.top >= 0,
      scrollable: before.maxScroll > (before.bar?.bottom ?? 0),
      head: after.head?.top ?? null,
    };
  }
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  app.close();
}
