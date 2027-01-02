// 1.3-H gate (CR-29 Most played + Recently added, CR-32 Home › Recently played; N4, N5, N8) on the release bench build:
// Home (Recently played P3 rows with "… min ago" beside Heavy rotation P5 rows; See all links to Most played and
// Recently added), Most played (glyph band, Tracks top 100 as ranked rows with the Period dropdown, Albums and Artists
// ranked rows, Home lit in the sidebar), Recently added (glyph band, Today · This week · Earlier this month, Sort on the
// first heading, rows loaded by block), 1100 + panel, dark and Arabic screenshots, console clean.
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] node scripts/home-13h-gate.mjs
// The copy should hold plays in the last hour and tracks added today (the gate's setup note says what it found).
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.3-h");
mkdirSync(out, { recursive: true });
// the pages need something added today: the three newest tracks of the copy
{
  const db = new DatabaseSync(resolve(work, "library.db"));
  db.exec(`UPDATE tracks SET added_at = ${Date.now()} WHERE id IN (SELECT id FROM tracks ORDER BY id DESC LIMIT 3)`);
  db.close();
}
const app = await launch({ exe: process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe"), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2h-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const inv = (cmd, args = {}) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args);
const table = [];
const problems = [];
const record = (page, check, ok, detail = "") => {
  table.push({ page, check, ok, detail: String(detail) });
  if (!ok) problems.push(`${page} · ${check}: ${detail}`);
};
const shot = async (file) => app.screenshot(resolve(out, file));
const size = (w) => app.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
const go = async (page, init) => {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init);
  await app.sleep(1800);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
};
const rowsOf = (sel) =>
  js((sel) => [...document.querySelectorAll(`[id^="${sel.slice(1)}-row-"]`)].map((r) => [...r.querySelectorAll('[role="gridcell"]')].map((c) => c.textContent.trim())), sel);
const band = () =>
  js(() => {
    const b = document.querySelector(".ls-page header.dh");
    return {
      glyph: !!b?.querySelector(".ls-glyph-tile svg"),
      eyebrow: b?.querySelector(".dh-eyebrow")?.textContent ?? "",
      title: b?.querySelector("h1")?.textContent ?? "",
      meta: b?.querySelector(".dh-meta")?.textContent ?? "",
      buttons: [...(b?.querySelectorAll(".dh-actions button") ?? [])].map((x) => `${x.textContent.trim()}${x.disabled ? "(off)" : ""}`),
      homeLit: document.querySelector('.nav-item[aria-current="page"]')?.textContent?.trim() ?? "",
    };
  });
const sections = () =>
  js(() =>
    [...document.querySelectorAll(".ls-page section.dt-section")].map((s) => ({
      h: s.querySelector("h2")?.textContent ?? "",
      note: s.querySelector(".dt-section-note")?.textContent ?? "",
      tools: [...s.querySelectorAll(".dt-section-tools button")].map((b) => b.textContent.trim()),
      rows: s.querySelectorAll('[role="row"]:not(.tm-head), .hb-rank-row').length,
    })),
  );
const pick = async (opener, label) => {
  await js((o) => [...document.querySelectorAll(".dt-section-tools button")].find((b) => b.textContent.trim().startsWith(o))?.click(), opener);
  // wait for the menu (it opens a frame or two after the click)
  for (let k = 0; k < 20 && !(await js(() => !!document.querySelector('[role="menu"] [role^="menuitem"]'))); k++) await app.sleep(100);
  await js((l) => [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].find((b) => b.textContent.trim().startsWith(l))?.click(), label);
  await app.sleep(1500);
};

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await size(1440);
  for (let k = 0; k < 10; k++) {
    await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced" }));
    await app.sleep(500);
    if (await js(() => document.documentElement.dir !== "rtl" && document.documentElement.lang.startsWith("en"))) break;
  }
  const home = await inv("home_data", { tzMin: new Date().getTimezoneOffset() });
  const ra = await inv("recently_added", { tzMin: new Date().getTimezoneOffset() });
  record("setup", "recent plays, rotation and recent additions", home.recent.length === 8 && home.rotation.length > 0 && ra.today.length > 0, `recent ${home.recent.length}, rotation ${home.rotation.length}, added ${ra.today.length} · ${ra.week.length} · ${ra.earlier.length}`);

  // ---------- Home ----------
  await go("home");
  await js(() => document.getElementById("ho-recent")?.scrollIntoView({ block: "center" }));
  await app.sleep(600);
  const h = await js(() => {
    const pair = document.querySelector(".ho-pair");
    const secs = [...(pair?.querySelectorAll("section") ?? [])];
    const r = secs.map((s) => s.getBoundingClientRect());
    return { heads: secs.map((s) => s.querySelector("h2")?.textContent), sideBySide: r.length === 2 && Math.abs(r[0].top - r[1].top) < 2 && r[0].left !== r[1].left, rotLinks: [...(secs[1]?.querySelectorAll("button.section-action") ?? [])].map((b) => b.textContent.trim()) };
  });
  record("Home", "Recently played beside Heavy rotation", h.heads?.[0] === "Recently played" && h.heads?.[1] === "Heavy rotation" && h.sideBySide, JSON.stringify(h));
  const rec = await rowsOf("#ho-recent");
  record("Home", 'Recently played: 8 rows, newest "… ago" / "now"', rec.length === 8 && /(min|h) ago|^now$/.test(rec[0].find((c) => /ago|now/.test(c)) ?? ""), rec[0]?.join(" | "));
  const rot = await rowsOf("#ho-rot");
  record("Home", 'Heavy rotation: ranked rows, leader "n plays"', rot.length > 0 && rot[0][0] === "1" && /plays?$/.test(rot[0][rot[0].length - 2] ?? ""), rot[0]?.join(" | "));
  await shot("home-1440.png");

  // See all → Most played (30 days)
  await js(() => [...document.querySelectorAll(".ho-pair section")][1]?.querySelector("button.section-action")?.click());
  await app.sleep(1800);
  const cur = await js(() => document.querySelector(".ls-page header.dh h1")?.textContent);
  record("Home", "Heavy rotation See all opens Most played", cur === "Most played", cur);

  // ---------- Most played ----------
  const b = await band();
  record("Most played", "glyph band, Your music, meta, 4 actions", b.glyph && b.eyebrow === "Your music" && b.meta === "Counted from your plays" && ["Play", "Shuffle", "Play next", "Add to queue"].every((x) => b.buttons.includes(x)), JSON.stringify(b));
  record("Most played", "Home stays lit in the sidebar", b.homeLit === "Home", b.homeLit);
  let s = await sections();
  record("Most played", 'Tracks "top 100", Period on the heading (30 days from Home)', s[0]?.h === "Tracks" && s[0].note === "top 100" && s[0].tools[0] === "Period: 30 days", JSON.stringify(s[0]));
  await pick("Period:", "All time");
  s = await sections();
  const mp = await rowsOf("#mp-tracks");
  record("Most played", "All time: ranked rows (rank, bar, leader n plays)", s[0].tools[0] === "Period: All time" && mp.length > 0 && mp[0][0] === "1" && /plays?$/.test(mp[0][mp[0].length - 2]) && (await js(() => document.querySelectorAll('[id^="mp-tracks-row-"] .tk-bar[data-lead]').length)) === 1, mp[0]?.join(" | "));
  record("Most played", "Albums and Artists, top 50", s.length === 3 && s[1].h === "Albums" && s[2].h === "Artists" && s[1].note === "top 50" && s[1].rows > 0 && s[2].rows > 0, s.map((x) => `${x.h} ${x.rows}`).join(" · "));
  await shot("most-played-1440.png");
  await js(() => document.getElementById("mp-albums-h")?.scrollIntoView({ block: "start" }));
  await app.sleep(500);
  await shot("most-played-albums.png");
  await pick("Period:", "This year");
  s = await sections();
  record("Most played", "This year", s[0].tools[0] === "Period: This year", s[0].tools[0]);

  // ---------- Recently added (from Home › New in library See all) ----------
  await go("home");
  await js(() => [...document.querySelectorAll("section")].find((x) => x.querySelector("h2")?.textContent === "New in library")?.querySelector("button.section-action:last-of-type")?.click());
  await app.sleep(1800);
  const r = await band();
  record("Recently added", "New in library See all opens it; glyph band and meta", r.title === "Recently added" && r.glyph && /^\d[\d,]* tracks? in the last 30 days · \d+ albums/.test(r.meta), `${r.title} · ${r.meta}`);
  s = await sections();
  const order = ["Today", "This week", "Earlier this month"];
  record("Recently added", "groups in order with counts; Sort on the first", s.length >= 1 && s.every((x, k) => order.indexOf(x.h) >= 0 && (k === 0 || order.indexOf(x.h) > order.indexOf(s[k - 1].h)) && /^\d/.test(x.note)) && s[0].tools[0] === "Sort: Date added" && s.slice(1).every((x) => !x.tools.length), s.map((x) => `${x.h} ${x.note} [${x.tools}]`).join(" · "));
  const first = await rowsOf("#ra-today");
  record("Recently added", 'rows say "added …"', first.length > 0 && first[0].some((c) => /^added /.test(c)), first[0]?.join(" | "));
  const big = s.find((x) => x.h === "Earlier this month");
  record("Recently added", "a long group renders only what is in view", !big || big.rows < Number(big.note.replace(/\D/g, "")), big ? `${big.rows} rows of ${big.note}` : "no Earlier group");
  await shot("recently-added-1440.png");
  const before = first[0]?.[1];
  await pick("Sort:", "Oldest first");
  const after = (await rowsOf("#ra-today"))[0]?.[1];
  const tools = (await sections())[0].tools[0];
  record("Recently added", "Oldest first reorders", tools === "Sort: Oldest first" && (first.length < 2 || before !== after), `${tools}: ${before} → ${after}`);
  await pick("Sort:", "Date added");

  // ---------- 1100 + panel, dark, Arabic ----------
  await go("most-played", { period: "all" });
  await size(1100);
  await js(() => window.__xcmpSetPrefs({ panelOpen: true }));
  await app.sleep(1500);
  const side = await js(() => {
    const w = document.querySelector(".workspace");
    return w.scrollWidth > w.clientWidth;
  });
  record("Narrow", "1100 + panel: no sideways scroll", !side, side);
  await shot("most-played-1100-panel.png");
  await go("home");
  await js(() => document.getElementById("ho-recent")?.scrollIntoView({ block: "center" }));
  await app.sleep(600);
  await shot("home-1100-panel.png");
  await js(() => window.__xcmpSetPrefs({ panelOpen: false }));
  await size(1440);
  await go("most-played", { period: "all" });
  await js(() => window.__xcmpSetPrefs({ theme: "dark" }));
  await app.sleep(900);
  await shot("most-played-dark.png");
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "ar" }));
  await app.sleep(1500);
  const rtl = await js(() => {
    const row = document.getElementById("mp-tracks-row-0");
    const cells = row ? [...row.querySelectorAll('[role="gridcell"]')].map((c) => c.getBoundingClientRect()) : [];
    return { dir: document.documentElement.dir, rankRight: cells.length > 1 && cells[0].left > cells[cells.length - 1].left };
  });
  record("RTL", "ranked rows mirror (rank on the right)", rtl.dir === "rtl" && rtl.rankRight, JSON.stringify(rtl));
  await shot("rtl-most-played.png");
  await go("recently-added");
  await shot("rtl-recently-added.png");
  await go("home");
  await js(() => document.getElementById("ho-recent")?.scrollIntoView({ block: "center" }));
  await app.sleep(600);
  await shot("rtl-home.png");
  await js(() => window.__xcmpSetPrefs({ lang: "en" }));
  await app.sleep(1500);
  const errs = await js(() => (window.__xcmpErrors ?? []).length).catch(() => 0);
  record("Console", "no page errors", !errs, errs);
} catch (e) {
  problems.push(`crash: ${e.stack ?? e}`);
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify({ table, problems }, null, 2));
  const ok = table.filter((r) => r.ok).length;
  console.log(table.map((r) => `${r.ok ? "ok  " : "FAIL"} ${r.page} · ${r.check}${r.detail ? `  (${r.detail})` : ""}`).join("\n"));
  console.log(`\n${ok}/${table.length} ok${problems.length ? `\n${problems.join("\n")}` : ""}`);
  await app.close();
}
