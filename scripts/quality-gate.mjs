// Quality dropdown gate: counts on Albums, Genre and Decade pages, and the Quality filter of Favorites › Loved & rated.
// Every menu count must equal what the list shows after choosing it; clear ×, empty result, Back, separate from Browse,
// the command bar at 1440 and 1100 with the queue open and in Arabic, console clean. Timings: medians of 60 calls.
// Needs the bench build and a folder with a COPY of library.db (with hearts, ratings and mixed formats).
//   XCMP_WORK=<folder> [XCMP_OUT=<folder>] [XCMP_BEFORE=<older bench exe to time first>] node scripts/quality-gate.mjs
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = resolve(process.env.XCMP_OUT ?? resolve(root, "docs/verification/quality-counts"));
mkdirSync(out, { recursive: true });
const NAMES = ["all", "lossless", "hi-res", "lossy"];
const FORMATS = ["all", "lossless", "hiRes", "lossy"];
const table = [];
const record = (page, check, ok, detail = "") => table.push({ page, check, ok, detail: String(detail) });

async function start(exe, tag) {
  const app = await launch({ exe, env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2-${tag}-${Date.now()}`) } });
  await app.until("typeof window.__xcmpSetPrefs === 'function' && typeof window.__xcmpNavigate === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 60_000);
  return app;
}
/** median ms of each query, one at a time in the page (IPC included) */
const time = (app, genre) =>
  app.evaluate(`(async () => {
    const calls = {
      albums: ["albums_query", { sort: "artist", dir: 1, format: "all", source: null, blockStart: 0, n: 200 }],
      albumsLossless: ["albums_query", { sort: "artist", dir: 1, format: "lossless", source: null, blockStart: 0, n: 200 }],
      genrePage: ["browse_group", { kind: "genres", key: ${genre} }],
      loved: ["favorites_loved", { chip: "all", quality: 0, sort: null, filter: "", blockStart: 0, n: 200, withDates: false }],
    };
    const res = {};
    for (const [k, [cmd, args]] of Object.entries(calls)) {
      const ms = [];
      for (let i = 0; i < 70; i++) { const t = performance.now(); await window.__TAURI_INTERNALS__.invoke(cmd, args); if (i >= 10) ms.push(performance.now() - t); }
      res[k] = +ms.sort((a, b) => a - b)[30].toFixed(2);
    }
    return res;
  })()`);
const biggest = async (app, kind) => (await app.invoke("browse_groups", { kind, quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.find((r) => r.key > 0);

const timings = {};
if (process.env.XCMP_BEFORE) {
  const old = await start(resolve(process.env.XCMP_BEFORE), "before");
  timings.before = await time(old, (await biggest(old, "genres")).key);
  old.close();
  await new Promise((r) => setTimeout(r, 1500));
}

const app = await start(resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe")), "after");
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const size = (w) => app.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
const shot = (f) => app.screenshot(resolve(out, f));
const settle = () => app.sleep(450);
const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
const go = async (page, init = {}) => {
  await js((p, i) => window.__xcmpNavigate(p, i), page, init);
  await app.until("!!document.querySelector('.workspace .cmdbar')", 10_000);
  await settle();
};
const QUALITY = ".workspace .cmdbar-quality";
/** open a bar menu, read its entries, optionally choose one */
const menu = async (selector, pick) => {
  await js((s) => document.querySelector(s).click(), selector);
  await app.until("!!document.querySelector('.xc-menu:not([data-closing])')", 5000);
  const items = await js(() => [...document.querySelectorAll(".xc-menu:not([data-closing]) [role=menuitemcheckbox]")].map((b) => ({ label: b.querySelector(".xc-menu-label").textContent, count: b.querySelector(".xc-menu-shortcut")?.textContent ?? null, on: b.getAttribute("aria-checked") === "true" })));
  if (pick === undefined) await js(() => document.querySelector(".xc-menu").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  else await js((i) => document.querySelectorAll(".xc-menu:not([data-closing]) [role=menuitemcheckbox]")[i].click(), pick);
  await app.until("!document.querySelector('.xc-menu')", 5000);
  await settle();
  return items;
};
const quality = (pick) => menu(`${QUALITY} button`, pick);
const show = (pick) => menu(".workspace .cmdbar button:has(.tm-tbtn-key):not(.cmdbar-quality button)", pick);
const nums = (items) => items.map((i) => (i.count === null ? NaN : Number(i.count.replace(/[^\d]/g, ""))));
const countText = () => js(() => document.querySelector(".workspace .cmdbar [aria-live=polite]")?.textContent ?? "");
const first = (s) => Number((/[\d,]+/.exec(s)?.[0] ?? "NaN").replace(/,/g, ""));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

try {
  await size(1440);
  await prefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced", albumsFormat: "all", albumsSource: null, albumsView: "grid" });
  await settle();
  const genre = await biggest(app, "genres");
  const decade = await biggest(app, "decades");

  // ---------- Albums ----------
  await go("albums");
  const want = [];
  for (const format of FORMATS) want.push((await app.invoke("albums_query", { sort: "artist", dir: 1, format, source: null, blockStart: 0, n: 1 })).count);
  const got = nums(await quality());
  record("Albums", "menu counts = albums each filter lists", same(got, want), `${got} / ${want}`);
  for (const q of [2, 0]) {
    await quality(q);
    const text = await countText();
    record("Albums", `${NAMES[q]}: the page lists that many`, first(text.replace(/^\D*/, "")) === want[q], text);
  }

  // ---------- Genre and Decade ----------
  for (const [kind, g] of [["genre", genre], ["decade", decade]]) {
    await go(kind, { [kind]: g.key });
    for (const tab of ["albums", "songs"]) {
      await js((t) => document.getElementById(`gp-tab-${t}`).click(), tab);
      await app.sleep(700);
      const counts = nums(await quality());
      const listed = [];
      for (let q = 0; q < 4; q++) {
        listed.push(
          tab === "albums"
            ? (await app.invoke("albums_query", { sort: "artist", dir: 1, format: FORMATS[q], source: null, blockStart: 0, n: 1, scope: { kind, key: g.key } })).count
            : (await app.invoke("group_track_ids", { kind, id: g.key, quality: q })).length,
        );
      }
      record(kind, `${tab}: menu counts = what each filter lists`, same(counts, listed), `${counts} / ${listed}`);
      if (kind === "genre" && tab === "songs") {
        await quality(2);
        record(kind, "songs: Hi-Res lists that many", first(await countText()) === counts[2], await countText());
        await quality(0);
      }
    }
  }

  // ---------- Loved & rated ----------
  await go("browse", { tab: "songs" });
  await quality(3); // Browse keeps its own quality
  await go("favorites", { tab: "loved" });
  await app.sleep(500);
  const all = nums(await quality());
  const total = (await app.invoke("favorites_summary")).all;
  record("Loved & rated", "opens on All, whatever Browse has", first(await countText()) === total && all[0] === total, `${await countText()} · ${all}`);
  const order = await js(() => [...document.querySelectorAll(".workspace .cmdbar .tm-tbtn-key")].map((x) => x.textContent));
  record("Loved & rated", "bar order Quality · Show · Sort", same(order, ["Quality", "Show", "Sort"]), order);
  await shot("loved-1440.png");
  for (const q of [1, 2, 3]) {
    await quality(q);
    const [text, chips] = [await countText(), nums(await show())];
    const empty = await js(() => !!document.querySelector(".fv-nomatch"));
    record("Loved & rated", `${NAMES[q]}: list, Show counts and "n of N" agree`, first(text.replace(/^\D*/, "")) === all[q] && chips[0] === all[q] && text.includes(String(total)) && empty === (all[q] === 0), `${text} · Show ${chips}`);
  }
  await quality(1);
  const loved = nums(await show(1)); // Show: Loved
  const crossed = nums(await quality());
  const listed = first((await countText()).replace(/^\D*/, ""));
  record("Loved & rated", "with Show = Loved both menus and the list agree", listed === loved[1] && crossed[1] === listed, `${await countText()} · Quality ${crossed}`);
  await js(() => {
    const i = document.querySelector(".workspace .cmdbar input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "zzqqxx");
    i.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await app.sleep(700);
  record("Loved & rated", "no match: message, menu counts stay", (await js(() => !!document.querySelector(".fv-nomatch"))) && same(nums(await quality()), crossed));
  await shot("loved-empty.png");
  await js(() => {
    const i = document.querySelector(".workspace .cmdbar input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "");
    i.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
  // Back restores Quality and Show
  const before = await countText();
  await go("albums");
  await js(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true, bubbles: true })));
  await settle();
  if (!(await js(() => !!document.querySelector(".fv-loved")))) await js(() => [...document.querySelectorAll("button")].find((b) => /^Back/.test(b.getAttribute("aria-label") ?? "")).click());
  await app.sleep(800);
  const vals = await js(() => [...document.querySelectorAll(".workspace .cmdbar .tm-tbtn-val")].map((x) => x.textContent));
  record("Loved & rated", "Back restores Quality and Show", (await countText()) === before && vals[0] === "Lossless" && vals[1] === "Loved", `${await countText()} · ${vals}`);
  await js((s) => document.querySelectorAll(`${s} button`)[1].click(), QUALITY);
  await settle();
  record("Loved & rated", "clear × goes back to All", (await js(() => document.querySelector(".cmdbar-quality .tm-tbtn-val").textContent)) === "All" && (await js((s) => document.querySelectorAll(`${s} button`).length, QUALITY)) === 1);

  // ---------- the bar when narrow, with the queue, in Arabic: everything inside, on one line ----------
  await quality(2); // the widest state: a value and the clear ×
  for (const [lang, w, panelOpen] of [["en", 1440, true], ["en", 1100, false], ["en", 1100, true], ["ar", 1440, true], ["ar", 1100, false], ["ar", 1100, true]]) {
    await size(w);
    await prefs({ lang, panelOpen });
    await app.sleep(900);
    const b = await js(() => {
      const bar = document.querySelector(".workspace .cmdbar");
      const r = bar.getBoundingClientRect();
      const kids = [...bar.querySelectorAll("button, input")].map((x) => x.getBoundingClientRect()).filter((x) => x.width).sort((a, b) => a.left - b.left);
      return { h: Math.round(r.height), out: kids.filter((k) => k.left < r.left - 0.5 || k.right > r.right + 0.5).length, overlap: kids.filter((k, i) => i && k.left < kids[i - 1].right - 0.5).length, scroll: bar.scrollWidth - bar.clientWidth };
    });
    const name = `${lang} ${w}${panelOpen ? " queue" : ""}`;
    record("Bar", `${name}: fits, no overlap`, b.h <= 50 && !b.out && !b.overlap && b.scroll <= 1, JSON.stringify(b));
    await shot(`bar-${name.replaceAll(" ", "-")}.png`);
  }
  timings.after = await time(app, genre.key);
  const errors = await js(() => window.__xcmpErrors);
  record("App", "console clean", !errors.length, errors.join(" | "));
} catch (e) {
  record("Gate", "ran to the end", false, e.stack);
  await shot("failed.png").catch(() => {});
} finally {
  app.close();
}
const bad = table.filter((r) => !r.ok);
writeFileSync(resolve(out, "results.json"), JSON.stringify({ table, timings }, null, 1));
for (const r of table) console.log(r.ok ? "ok  " : "FAIL", r.page, "·", r.check, "·", r.detail);
console.log(timings, `${table.length - bad.length}/${table.length}`);
process.exitCode = bad.length ? 1 : 0;
