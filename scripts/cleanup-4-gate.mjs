// Cleanup phase 4 gate in the real app (dev or bench build: it needs window.__xcmpNavigate), on a COPY of a library.
// Drawers that stay open, the lit sidebar item and the pinned bar, in light / dark, English / Arabic, wide / narrow
// sidebar; then failed row requests and failed actions.
//   node scripts/cleanup-4-gate.mjs <library.db copy> [--exe path] [--port n] [--part 0..3|rest] [--shots dir]
// --part: 2 of the 8 combinations (four runs side by side, each on its own copy and port); "rest": only the failed requests and actions.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { launch } from "./webview-cdp.mjs";

const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const db = resolve(process.argv[2]);
const real = join(process.env.APPDATA, "com.xcmp.desktop");
if (db.toLowerCase().startsWith(real.toLowerCase())) throw new Error("that is the real library: pass a copy");
const exe = resolve(arg("exe", process.env.XCMP_EXE ?? resolve(import.meta.dirname, "../src-tauri/target/release/xcmp.exe")));
const part = arg("part", null);
const shots = arg("shots", null);
if (shots) mkdirSync(shots, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), "xcmp-c4g-"));
const places = join(real, ".window-state.json");
const kept = join(dir, "window-state.json");
if (existsSync(places)) copyFileSync(places, kept);

let failed = 0;
let passed = 0;
const check = (name, ok, extra = "") => {
  if (ok) passed++;
  else failed++;
  if (!ok || process.argv.includes("--verbose")) console.log(ok ? "ok  " : "FAIL", name, extra);
};
const app = await launch({ exe, env: { XCMP_DB: db, WEBVIEW2_USER_DATA_FOLDER: join(dir, "webview") }, port: Number(arg("port", 9381)) });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const until = (f, ms = 6000) => app.until(`(${f})()`, ms).then(() => true, () => false);
const go = async (page, init) => {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init);
  await app.sleep(450);
};
const back = async () => {
  await js(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true, bubbles: true })));
  await app.sleep(700);
};
const drawer = () => js(() => document.querySelector(".al-preview .al-peek-title")?.textContent ?? null);
const lit = () => js(() => [...document.querySelectorAll('.sidebar [aria-current="page"], nav [aria-current="page"]')].filter((e) => e.getClientRects().length).map((e) => e.getAttribute("aria-label") || e.textContent.trim()).filter((x, i, a) => a.indexOf(x) === i));
const top = () => js(() => Math.round(document.querySelector(".workspace").scrollTop));

/** Opens the drawer of a card that is in view, inside `grid`; the title of its album. */
async function openCard(grid) {
  if (!(await until(`() => document.querySelectorAll(${JSON.stringify(`${grid} .al-card:not(.al-card-skel)`)}).length > 0`))) return null;
  // still open from the last combination (T2): close it, so this one opens its own
  if (await drawer()) {
    await js(() => document.querySelector(".al-preview").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await until(() => !document.querySelector(".al-preview"));
    await app.sleep(300);
  }
  // a real press: the cards ignore a click made by script
  const at = await js((grid) => {
    const cards = [...document.querySelectorAll(`${grid} .al-card:not(.al-card-skel)`)];
    cards[0].scrollIntoView({ block: "center" });
    const r = (cards[1] ?? cards[0]).querySelector(".al-card-art").getBoundingClientRect();
    return { x: r.left + r.width / 4, y: r.top + r.height / 4 };
  }, grid);
  await app.sleep(250);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await app.cdp("Input.dispatchMouseEvent", { type, ...at, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
  await until(() => !!document.querySelector(".al-preview .al-peek-title"));
  await app.sleep(350);
  return drawer();
}

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function' && typeof window.__xcmpNavigate === 'function'", 40_000);
  for (let i = 0; i < 150 && (await app.invoke("library_status")).scanning; i++) await app.sleep(200);
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const at = await js(async () => {
    const inv = window.__TAURI_INTERNALS__.invoke;
    const rows = async (kind) => (await inv("browse_groups", { kind, quality: 0, sort: "albums", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
    const [g, d, a] = [await rows("genres"), await rows("decades"), await rows("artists")];
    return { genre: g[0].key, genreName: g[0].name, decade: d[0].key, artist: a[0].key };
  });
  const pages = [
    ["home", undefined, ".page", "home"],
    ["albums", undefined, ".al-page-grid", "albums"],
    ["artist", { artistId: at.artist }, ".page", "browse"],
    ["genre", { genre: at.genre, narrowName: at.genreName }, ".al-page-grid", "browse"],
    ["decade", { decade: at.decade }, ".al-page-grid", "browse"],
  ];
  const combos = ["light", "dark"].flatMap((theme) => ["en", "ar"].flatMap((lang) => [1440, 1000].map((w) => ({ theme, lang, w }))));
  for (const [n, c] of combos.entries()) {
    if (part !== null && (part === "rest" || n >> 1 !== Number(part))) continue;
    const tag = `${c.theme}-${c.lang}-${c.w < 1100 ? "narrow" : "wide"}`;
    await app.cdp("Emulation.setDeviceMetricsOverride", { width: c.w, height: 900, deviceScaleFactor: 1, mobile: false });
    await js((c) => window.__xcmpSetPrefs({ theme: c.theme, lang: c.lang, dirMode: "auto", panelOpen: false, albumsView: "grid" }), c);
    await app.sleep(900);
    const names = {};
    for (const p of ["home", "browse", "albums", "favorites"]) {
      await go(p);
      names[p] = (await lit())[0];
    }
    check(`${tag}: four sections light four items`, new Set(Object.values(names)).size === 4, JSON.stringify(names));
    for (const [page, init, grid, section] of pages) {
      await go("favorites");
      await go(page, init);
      check(`${tag} ${page}: lights ${section}`, (await lit()).join() === names[section], JSON.stringify(await lit()));
      const open = await openCard(grid);
      const y = await top();
      check(`${tag} ${page}: a drawer opens`, !!open);
      if (shots) await app.screenshot(join(shots, `${tag}-${page}.png`));
      await go("favorites");
      check(`${tag} ${page}: no drawer on Favorites`, (await drawer()) === null);
      if (page === "albums") await go("albums"); // the sidebar item
      else await back();
      await until(() => !!document.querySelector(".al-preview .al-peek-title"), 4000);
      await app.sleep(400);
      check(`${tag} ${page}: the drawer is open again`, (await drawer()) === open, `${open} → ${await drawer()}`);
      if (page !== "home") check(`${tag} ${page}: the page is where it was`, Math.abs((await top()) - y) < 40, `${y} → ${await top()}`);
      if (page === "genre" || page === "decade") {
        for (const tab of ["albums", "songs"]) {
          await js((tab) => document.querySelector(`[id$="tab-${tab}"], [id*="-tab-${tab}"]`)?.click(), tab);
          await app.sleep(600);
          await js(() => (document.querySelector(".workspace").scrollTop = 1500));
          await app.sleep(450);
          const p = await js(() => {
            const w = document.querySelector(".workspace").getBoundingClientRect();
            const b = document.querySelector(".cmdbar")?.getBoundingClientRect();
            const head = document.querySelector(".page .tm-head")?.getBoundingClientRect();
            const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
            return { scrolled: document.querySelector(".workspace").scrollTop, top: Math.round(b.top - w.top), bottom: Math.round(b.bottom - w.top), head: head ? Math.round(head.top - w.top) : null, onTop: !!hit?.closest(".cmdbar-stick, .cmdbar") };
          });
          check(`${tag} ${page} ${tab}: the bar stays`, p.scrolled > 300 && p.top >= 0 && p.top < 24 && p.onTop && (p.head === null || p.head >= p.bottom - 1), JSON.stringify(p));
          if (shots) await app.screenshot(join(shots, `${tag}-${page}-${tab}-scrolled.png`));
        }
        await js(() => document.querySelector('[id$="tab-albums"], [id*="-tab-albums"]')?.click());
      }
    }
  }

  if (part === null || part === "rest") {
  // ---------- a row request that fails once ----------
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await js(() => window.__xcmpSetPrefs({ lang: "en", theme: "light" }));
  await js(() => {
    // Tauri's own `invoke` can't be replaced: answer the request behind it with an error
    const was = window.fetch;
    window.__block = {}; // command → how many times it still fails
    window.__blocked = [];
    window.fetch = (url, ...rest) => {
      const cmd = /^http:\/\/ipc\.localhost\/([^?]+)/.exec(String(url))?.[1];
      if (window.__block[cmd] > 0) {
        window.__block[cmd]--;
        window.__blocked.push(cmd);
        return Promise.resolve(new Response('"gate: blocked"', { headers: { "Tauri-Response": "error", "Content-Type": "application/json" } }));
      }
      return was(url, ...rest);
    };
  });
  const block = (cmd, n = 1) => js((cmd, n) => ((window.__blocked = []), (window.__block = { [cmd]: n })), cmd, n);
  const blocked = () => js(() => window.__blocked.length);
  const blank = () => js(() => {
    const w = document.querySelector(".workspace").getBoundingClientRect();
    return [...document.querySelectorAll(".page .tm-row, .page .al-card")].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.bottom > w.top && r.top < w.bottom && (e.getAttribute("aria-busy") !== null || !e.textContent.trim());
    }).length;
  });
  for (const [name, page, init, cmd] of [["Songs", "browse", { tab: "songs" }, "library_rows_bin"], ["Albums", "albums", undefined, "albums_rows"]]) {
    await go("favorites");
    await go(page, init);
    await app.sleep(500);
    await block(cmd);
    await js(() => (document.querySelector(".workspace").scrollTop = document.querySelector(".workspace").scrollHeight * 0.75));
    await app.sleep(200);
    const n = await blocked();
    const gaps = await blank();
    await app.sleep(1500);
    check(`${name}: a failed row request is asked again`, n === 1 && (await blank()) === 0, `blocked ${n}, blank ${gaps} → ${await blank()}`);
  }

  // ---------- a failed action ----------
  const toast = async () => (await until(() => !!document.querySelector(".ls-toast .ls-toast-icon"), 3000), js(() => document.querySelector(".ls-toast .ls-toast-icon")?.closest(".ls-toast").textContent ?? null));
  const clearToasts = () => js(() => document.querySelectorAll(".ls-toast button:last-child").forEach((b) => b.click()));
  const acts = {
    fav_set: () => js(() => document.querySelector('.pb-now [aria-pressed]')?.click()),
    player_toggle: () => js(() => document.querySelector(".pb-transport .xc-icon-btn:nth-child(3)")?.click()),
    player_set_shuffle: () => js(() => document.querySelector(".pb-transport .pb-mode")?.click()),  // 1.4 CR-35: a pill of its own
  };
  await go("browse", { tab: "songs" });
  await app.sleep(600);
  for (const [cmd, run] of Object.entries(acts)) {
    await clearToasts();
    await block(cmd);
    await run();
    const text = await toast();
    check(`${cmd} fails: a toast says so`, (await blocked()) === 1 && /didn.t work/.test(text ?? ""), `${await blocked()} ${text}`);
  }
  }
} finally {
  app.close();
  await app.sleep(500);
  if (existsSync(kept)) copyFileSync(kept, places);
}
console.log(failed ? `${failed} FAILED, ${passed} passed` : `all ${passed} passed`);
process.exit(failed ? 1 : 0);
