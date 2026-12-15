// Stage F8 benches on the 100k copy (10,000 loved, 20,000 rated, 100,000 play events). No playback.
// IPC times (Rust ms + round trip), then UI at 1× and 4× CPU: open Home, open Favorites, Loved & rated
// (open, scroll, each sort, each chip, filter typing), Habits (each period).
import { writeFileSync } from "node:fs";
import { launch } from "file:///D:/Projects/XC-MP/scripts/webview-cdp.mjs";
// work folder: fbench/f.db (100k copy seeded with favorites, ratings, plays), fgate/, flook/
const S = process.env.XCMP_WORK ?? "C:/Users/Tarek/AppData/Local/Temp/claude/s/057928401667/scratchpad";
const app = await launch({ exe: "D:/Projects/XC-MP/src-tauri/target/release/xcmp.exe", env: { XCMP_DB: `${S}/fbench/f.db`, WEBVIEW2_USER_DATA_FOLDER: `${S}/fbench/wv2` } });
const js = (f, ...a) => app.evaluate(`(${f})(...${JSON.stringify(a)})`);
const st = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1);
  return { n: s.length, p50: q(0.5), p95: q(0.95), max: +s[s.length - 1].toFixed(1) };
};
const ipc = async (cmd, args, n = 5) => {
  const rt = [];
  const ms = [];
  let last;
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    last = await app.invoke(cmd, args);
    rt.push(performance.now() - t0);
    const m = last?.ms ?? last?.view?.ms;
    if (typeof m === "number") ms.push(m);
  }
  return { roundTrip: st(rt), rust: ms.length ? st(ms) : null, last };
};
// in-page helpers: painted = two rAFs after no skeleton rows in the selector
await app.until("typeof window.__xcmpSetPrefs === 'function'");
await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await js((p) => window.__xcmpSetPrefs(p), { theme: "light", lang: "en", panelOpen: false, density: "balanced", favFrom: "loved" });
await app.sleep(4000);
await app.evaluate(`{ window.__fbDone = {}; performance.setResourceTimingBufferSize(100000); new PerformanceObserver((l) => { for (const e of l.getEntries()) { const p = e.name.split("ipc.localhost/")[1]; if (p) { const c = p.split("?")[0]; window.__fbDone[c] = Math.max(window.__fbDone[c] ?? 0, e.responseEnd); } } }).observe({ type: "resource" }); }`);
await app.evaluate(`window.__fb = {
  async answered(cmd, t0, t = 8000) { await this.until(() => (window.__fbDone[cmd] ?? 0) > t0, t); await this.frame(); return this.frame(); },
  frame: () => new Promise((r) => requestAnimationFrame(() => r(performance.now()))),
  async until(c, t = 15000) { const t0 = performance.now(); while (!c()) { if (performance.now() - t0 > t) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 4)); } },
  async painted(sel) { await this.until(() => document.querySelector(sel) && !document.querySelector('.tm-skeleton, .tm-row[aria-busy]')); await this.frame(); return this.frame(); },
  scroller(el) { while (el && el !== document.body) { const s = getComputedStyle(el); if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight) return el; el = el.parentElement; } return document.scrollingElement; },
  async scroll(sel, pxPerSec, seconds, dir) {
    const el = this.scroller(document.querySelector(sel)); const d = []; let t = 0; let last = await this.frame();
    while (t < seconds * 1000) { const now = await this.frame(); const dt = now - last; last = now; d.push(dt); t += dt; el.scrollTop += dir * pxPerSec * dt / 1000; }
    const over = d.filter((x) => x > 16.7).length; d.sort((a, b) => a - b);
    return { pxPerSec, over16_7: +(over / d.length * 100).toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1), rows: document.querySelectorAll(sel + ' .tm-row').length, scrollH: el.scrollHeight };
  },
};`);
const res = { db: "100k copy: 99,946 tracks · 10,000 loved · 20,000 rated · 100,000 play events" };
try {
  // ---- IPC ----
  const tz = new Date().getTimezoneOffset();
  res.ipc = {
    favoritesSummary: await ipc("favorites_summary", {}),
    homeData: await ipc("home_data", { tzMin: tz }),
    habitsForgottenIds: await ipc("habits_forgotten_ids", {}),
  };
  for (const p of ["days7", "days30", "months12", "all"]) res.ipc[`habits_${p}`] = await ipc("habits", { period: p, tzMin: tz });
  for (const chip of ["all", "loved", "five", "fourUp", "rated", "notRated"]) res.ipc[`loved_${chip}`] = await ipc("favorites_loved", { chip, sort: null, filter: "", blockStart: 0, n: 64, withDates: false });
  res.ipc.loved_all_withDates = await ipc("favorites_loved", { chip: "all", sort: null, filter: "", blockStart: 0, n: 64, withDates: true });
  for (const key of ["rating", "title", "artist", "album", "plays", "duration", "added"]) res.ipc[`loved_sort_${key}`] = await ipc("favorites_loved", { chip: "all", sort: { key, dir: 1 }, filter: "", blockStart: 0, n: 64, withDates: false });
  for (const q of ["l", "la", "lan", "lantern"]) res.ipc[`loved_filter_${q}`] = await ipc("favorites_loved", { chip: "all", sort: null, filter: q, blockStart: 0, n: 64, withDates: false });
  res.ipcCounts = { summary: res.ipc.favoritesSummary.last, lovedAll: res.ipc.loved_all.last.count, forgotten: res.ipc.habitsForgottenIds.last.length, habitsAll: { plays: res.ipc.habits_all.last.now.plays, tracks: res.ipc.habits_all.last.now.tracks } };
  for (const k of Object.keys(res.ipc)) delete res.ipc[k].last;

  // ---- UI ----
  res.ui = {};
  for (const rate of [1, 4]) {
    await app.cdp("Emulation.setCPUThrottlingRate", { rate });
    const u = (res.ui[`${rate}x`] = {});
    await js(() => window.__xcmpNavigate("all-music"));
    await app.sleep(1500);
    u.homeOpen = await js(async () => { const t0 = performance.now(); window.__xcmpNavigate("home"); await __fb.answered("home_data", t0, 3000).catch(() => {}); await __fb.until(() => document.querySelectorAll(".ho-section, .ho-hero").length >= 3); await __fb.frame(); return +((await __fb.frame()) - t0).toFixed(1); });
    await app.sleep(800);
    u.favoritesOpen = await js(async () => { const t0 = performance.now(); window.__xcmpNavigate("favorites"); await __fb.answered("favorites_summary", t0, 3000).catch(() => {}); await __fb.until(() => !!document.querySelector(".fv-hero") && document.querySelectorAll(".fv-top .ho-row, .fv-top li").length > 0); await __fb.frame(); return +((await __fb.frame()) - t0).toFixed(1); });
    await app.sleep(800);
    u.lovedOpen = await js(async () => { const t0 = performance.now(); document.querySelector("#fv-tab-loved").click(); await __fb.answered("favorites_loved", t0); await __fb.until(() => document.querySelectorAll(".fv-table .tm-row[id]").length > 8); const t1 = await __fb.painted(".fv-table"); return +(t1 - t0).toFixed(1); });
    await app.sleep(800);
    u.lovedScroll = [];
    for (const [v, s, d] of [[1000, 4, 1], [3000, 4, 1], [8000, 3, -1]]) u.lovedScroll.push(await js((v, s, d) => __fb.scroll(".fv-table", v, s, d), v, s, d));
    await js(() => { __fb.scroller(document.querySelector(".fv-table")).scrollTop = 0; });
    await app.sleep(500);
    // each sort: menu item click → first row changed and painted
    u.lovedSort = [];
    for (let i = 1; i <= 8; i++) {
      const r = await js(async (i) => {
        const first = () => document.querySelector(".fv-table .tm-row[id]")?.innerText ?? "";
        const btn = [...document.querySelectorAll(".fv-toolbar button[aria-haspopup=menu]")].pop();
        btn.click();
        await __fb.until(() => document.querySelectorAll(".xc-menu [role^=menuitem]").length >= 8);
        const it = document.querySelectorAll(".xc-menu [role^=menuitem]")[i % 8];
        const label = it.innerText.trim();
        const before = first();
        const t0 = performance.now();
        it.click();
        const t1 = await __fb.answered("favorites_loved", t0);
        return { label, ms: +(t1 - t0).toFixed(1), changed: first() !== before };
      }, i);
      u.lovedSort.push(r);
      await app.sleep(250);
    }
    // each chip: click → count line changed and painted
    u.lovedChips = [];
    for (const i of [1, 2, 3, 4, 5, 0]) {
      u.lovedChips.push(await js(async (i) => {
        const b = document.querySelectorAll(".fv-chips .bz-chip")[i];
        const line = () => (document.querySelector(".fv-filtered")?.innerText ?? "") + document.querySelector(".fv-table .tm-row[id]")?.innerText;
        const before = line();
        const t0 = performance.now();
        b.click();
        const t1 = await __fb.answered("favorites_loved", t0);
        return { chip: b.innerText.replace(/\s+/g, " ").trim(), ms: +(t1 - t0).toFixed(1) };
      }, i));
      await app.sleep(250);
    }
    // filter typing, one key at a time
    u.lovedFilter = [];
    await js(() => document.querySelector(".fv-filter input").focus());
    for (const ch of "lantern") {
      const before = await js(() => document.querySelector(".fv-filtered")?.innerText ?? "");
      const t0 = await js(() => performance.now());
      await app.cdp("Input.insertText", { text: ch });
      const t1 = await js((t0) => __fb.answered("favorites_loved", t0), t0);
      u.lovedFilter.push({ ch, ms: +(t1 - t0).toFixed(1), line: await js(() => document.querySelector(".fv-filtered, .fv-nomatch")?.innerText) });
    }
    await js(() => { const i = document.querySelector(".fv-filter input"); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, ""); i.dispatchEvent(new Event("input", { bubbles: true })); });
    await app.sleep(500);
    // Habits: open, then each period
    u.habitsOpen = await js(async () => { const t0 = performance.now(); document.querySelector("#fv-tab-habits").click(); await __fb.answered("habits", t0); await __fb.until(() => document.querySelectorAll(".hb-cell").length === 168); await __fb.frame(); return +((await __fb.frame()) - t0).toFixed(1); });
    await app.sleep(500);
    u.habitsPeriod = [];
    for (const i of [0, 2, 3, 1]) {
      u.habitsPeriod.push(await js(async (i) => {
        const b = document.querySelectorAll(".hb-head .xc-seg button, .xc-seg [role=radio], .xc-seg button")[i];
        const t0 = performance.now();
        b.click();
        const t1 = await __fb.answered("habits", t0);
        return { period: b.innerText.trim(), ms: +(t1 - t0).toFixed(1) };
      }, i));
      await app.sleep(300);
    }
    await js(() => document.querySelector("#fv-tab-overview").click());
    await app.sleep(500);
  }
  await app.cdp("Emulation.setCPUThrottlingRate", { rate: 1 });
  res.errors = await app.evaluate("(window.__xcmpErrors ?? []).length");
  writeFileSync(`${S}/fbench/bench.json`, JSON.stringify(res, null, 2));
  console.log(JSON.stringify(res, null, 1));
} finally {
  app.close();
}
