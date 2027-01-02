// 1.4-R: the lines of docs/design/v1.4 that no stage script covers, in the real app:
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] [XCMP_EXE=<xcmp.exe>] [XCMP_RELEASE=1] node scripts/rest-14r-gate.mjs
// XCMP_RELEASE=1 for the installer's own build, which has no test hooks (webview-cdp.mjs). About 30 s.
import { launch } from "./webview-cdp.mjs";
import { DatabaseSync } from "node:sqlite";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const exe = resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe"));
const out = resolve(process.env.XCMP_OUT ?? resolve(work, "out"));
mkdirSync(out, { recursive: true });
const version = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).version;
const port = Number(process.env.XCMP_PORT ?? 9700);

const table = [];
const record = (cr, check, ok, detail = "") => {
  table.push({ cr, check, ok: !!ok, detail: typeof detail === "string" ? detail : JSON.stringify(detail) });
  if (!ok) console.log(`FAIL ${cr} · ${check}: ${table.at(-1).detail.slice(0, 600)}`);
};

async function session(tag, n, real, body) {
  const dir = resolve(work, `r-${tag}-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const db = resolve(dir, "library.db");
  if (real) copyFileSync(resolve(work, "library.db"), db);
  const app = await launch({ exe, port: port + n, env: { XCMP_DB: db, WEBVIEW2_USER_DATA_FOLDER: resolve(dir, "wv") } });
  const js = (f, ...a) => app.evaluate(`(${f})(...${JSON.stringify(a)})`);
  const until = async (f, ms = 8000, ...a) => {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await app.sleep(60)) if (await js(f, ...a)) return true;
    return false;
  };
  const go = async (page, entry, sel) => (await js((p, e) => void window.__xcmpNavigate(p, e ?? undefined), page, entry ?? null), await until((s) => !!document.querySelector(s), 8000, sel), await app.sleep(500));
  try {
    await app.until("!!document.querySelector('.playbar') && typeof window.__xcmpNavigate === 'function'");
    await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await js(() => void window.__xcmpSetPrefs({ lang: "en", theme: "light", volume: 0, panelOpen: false }));
    await app.sleep(600);
    await body({ app, js, until, go, db, dir });
  } catch (e) {
    record("all", `${tag}: ran to the end`, false, String(e?.stack ?? e));
  } finally {
    await app.close();
  }
}

/** a new user: no library, nothing loaded */
async function empty({ js, app }) {
  const s = await js(() => {
    const q = document.querySelector(".pb-queue");
    return {
      search: document.querySelector(".tb-search").disabled, drag: document.querySelector(".tb-drag").hasAttribute("data-tauri-drag-region"), dragW: document.querySelector(".tb-drag").offsetWidth,
      queue: q.disabled, tip: q.title, name: q.ariaLabel,
    };
  });
  record("CR-34", "no library: search is disabled; the free space drags the window", s.search && s.drag && s.dragW > 100, s);
  // 1.5 (CR-56, CR-58): one button with a menu
  await js(() => document.querySelector('.playbar button[aria-label="Listening modes"]').click());
  await app.sleep(300);
  const modes = await js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem]")].map((e) => [e.innerText.split("\n")[0], e.disabled || e.ariaDisabled === "true"]));
  record("CR-58", "nothing loaded: the modes are disabled, the artwork switch is not", modes.length === 4 && modes.slice(0, 3).every((m) => m[1]) && !modes[3][1], modes);
  record("CR-56", "nothing in the queue: no number", s.name === "Queue", s.name);
  await js(() => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await app.sleep(200);
  await js(() => document.querySelector(".pb-queue").click());
  await app.sleep(400);
  const open = await js(() => ({ tip: document.querySelector(".pb-queue").title, pressed: document.querySelector(".pb-queue").ariaPressed }));
  record("CR-36", "the Queue button's tooltip says show, then hide", s.tip === "Show the queue panel" && open.tip === "Hide the queue panel" && open.pressed === "true", { s: s.tip, open });
}

/** a copy of a real library */
async function full({ app, js, until, go, db, dir }) {
  const d = new DatabaseSync(db, { readOnly: true });
  const one = (sql) => d.prepare(sql).get();
  const artist = one("SELECT artist_id AS id, COUNT(*) AS n FROM albums WHERE artist_id IS NOT NULL GROUP BY artist_id ORDER BY n DESC LIMIT 1");
  const album = one(`SELECT id FROM albums WHERE artist_id = ${artist.id} LIMIT 1`);
  const bad = one("SELECT title FROM tracks WHERE unsupported = 1 AND album_id IS NOT NULL AND missing = 0 LIMIT 1");
  d.close();
  const more = () => js(() => [...document.querySelectorAll(".shelf-more")].filter((e) => e.offsetWidth).map((e) => e.textContent));

  await go("browse", { tab: "genres" }, ".shelf-more");
  const g = await more();
  const size = (width) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await size(1100); // at 1440 all six albums fit, with no tile
  await go("album", { albumId: album.id }, ".dh-actions");
  await until(() => !!document.querySelector(".shelf-more"), 5000);
  const al = await more();
  await size(1440);
  record("CR-33", "Browse and the album page keep their +N more tile", g.length > 0 && al.length > 0, { g: g.slice(0, 2), al, albums: artist.n });
  await go("home", null, ".home, .page");
  await until(() => /View all \d/.test(document.querySelector(".page").textContent), 5000);
  const h = await js(() => ({ text: [...document.querySelectorAll(".page button")].map((b) => b.textContent.trim()).filter((t) => /^(View|See) all/.test(t)), tiles: document.querySelectorAll(".page .shelf-more").length }));
  record("CR-33", "Home: View all with the total, See all for Rediscover, no tile", h.text.some((t) => /^View all [\d,]+$/.test(t)) && h.text.includes("See all") && h.tiles === 0, h);

  if (bad) {
    await go("browse", { tab: "songs", filter: bad.title }, ".tk, .tm-table");
    await until(() => !!document.querySelector(".tm-badge-warn"), 5000);
    const b = await js(() => ({ badge: [...document.querySelectorAll(".tm-badge-warn")].map((e) => e.textContent).slice(0, 2), heads: document.querySelectorAll("[data-group], .tm-group, .tk-group").length }));
    await app.screenshot(resolve(out, "cant-play-grouped.png"));
    record("CR-42", "Songs, Grouped: a file that can't play keeps its badge", b.badge.some((t) => /^Can.t play/.test(t)), b);
  } else record("CR-42", "Songs, Grouped: a file that can't play keeps its badge", false, "no such track in this library");

  // Repeat one: announced, and there at once
  const ids = await js(async () => (await window.__TAURI_INTERNALS__.invoke("play_history", { limit: 3 })).map((t) => t.id));
  await app.invoke("player_set_volume", { volume: 0, muted: true });
  await app.invoke("player_play_ids", { ids, index: 0, name: "Gate" });
  await js(() => void window.__xcmpSetPrefs({ panelOpen: true, panelTab: "queue" }));
  await app.sleep(500);
  await app.invoke("player_set_repeat", { repeat: "one" });
  await until(() => !!document.querySelector(".q-one"), 4000);
  const r = await js(() => { const e = document.querySelector(".q-one"), c = getComputedStyle(e); return { role: e.parentElement.getAttribute("role"), anim: c.animationName, trans: parseFloat(c.transitionDuration) }; });
  record("CR-38", "the notice is a status message and comes without animation", r.role === "status" && r.anim === "none" && r.trans === 0, r);

  await js(() => void window.__xcmpSetPrefs({ recentSearches: ["gate words qxz"] }));
  await app.sleep(900);
  const file = resolve(dir, "export.json");
  await app.invoke("userdata_export", { path: file });
  const text = readFileSync(file, "utf8");
  record("CR-48", "recent searches are saved on this computer, not in an export", !text.includes("qxz") && text.length > 200 && readFileSync(db.replace(/\.db$/, ".prefs.json"), "utf8").includes("qxz"), { size: text.length });

  await js(() => void window.__xcmpOpenSettings("about"));
  await until(() => !!document.querySelector(".set-about .t-meta"), 4000);
  const v = await js(() => document.querySelector(".set-about .t-meta")?.textContent.replace(/[\u2066\u2069]/g, ""));
  await app.screenshot(resolve(out, "about.png"));
  record("all", `Settings › About says ${version}`, v === `Version ${version}`, v);
  const errors = (await js(() => window.__xcmpErrors)).filter((e) => !/ResizeObserver loop/.test(e));
  record("all", "console clean", !errors.length, errors.slice(0, 3).join(" || "));
}

await Promise.all([session("empty", 0, false, empty), session("full", 10, true, full)]);
writeFileSync(resolve(out, "results.json"), JSON.stringify(table, null, 1));
const ok = table.filter((t) => t.ok).length;
console.log(`${ok}/${table.length} passed`);
process.exit(ok === table.length ? 0 : 1);
