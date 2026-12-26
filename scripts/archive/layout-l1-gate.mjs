// Layout Stage L1 gate (R1 + R5): the four Browse tabs at 1440 with the queue closed (tab labels) and open (icons
// only), light + dark + Arabic; header and command bar measured on every tab; the bar pinned after a scroll; 1100
// (nothing wraps); the other R1 pages once each. Writes PNGs, contact sheets and gate.json.
//   XCMP_WORK=<folder with library.db (a copy)> node scripts/layout-l1-gate.mjs
import { launch } from "../webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = resolve(root, "docs/verification/layout-l1");
mkdirSync(out, { recursive: true });
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const app = await launch({ exe, env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2l1-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const size = (width, height) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const settleArt = () => app.until("![...document.querySelectorAll('.xc-art')].some(a => a.dataset.state === 'loading')", 20_000).catch(() => {});
const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
const go = async (page, init) => {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1500);
};
const top0 = () => js(() => (document.querySelector(".workspace").scrollTop = 0));

/** header + bar geometry, fit step, wrap check */
const measure = () =>
  js(() => {
    const r = (el) => (el ? (({ top, height, left, width }) => ({ top: Math.round(top), height: Math.round(height), left: Math.round(left), width: Math.round(width) }))(el.getBoundingClientRect()) : null);
    const bar = document.querySelector(".cmdbar");
    const tabs = [...document.querySelectorAll(".cmdbar .xc-tab")];
    const labelsShown = tabs.some((t) => {
      const s = t.querySelector("span:not(.xc-tab-count)");
      return s && getComputedStyle(s).display !== "none";
    });
    // every direct slot on one line: same vertical centre as the bar
    const slots = bar ? [...bar.children].filter((c) => c.getBoundingClientRect().height > 0) : [];
    const bc = bar ? bar.getBoundingClientRect() : null;
    const oneLine = bc ? slots.every((c) => Math.abs(c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2 - (bc.top + bc.height / 2)) < 2) : false;
    return {
      header: r(document.querySelector(".ph")),
      bar: r(bar),
      step: bar ? ["iconcols", "trunc", "shrink", "nolabels", "nocount", "nowords"].filter((k) => bar.hasAttribute(`data-${k}`)) : null,
      labelsShown,
      overflow: bar ? bar.scrollWidth - bar.clientWidth : null,
      oneLine,
      workspace: r(document.querySelector(".workspace")),
      dir: document.documentElement.dir,
    };
  });

const results = { browse: {}, sticky: {}, narrow: {}, pages: {} };
const shot = async (name) => {
  await app.sleep(500);
  await settleArt();
  await app.sleep(200);
  await app.screenshot(resolve(out, `${name}.png`));
};
const TABS = ["songs", "artists", "genres", "decades"];

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await js(() => window.__TAURI_INTERNALS__.invoke("player_set_paused", { paused: true }));
  await size(1440, 900);

  const runs = [
    { theme: "light", lang: "en", queue: false },
    { theme: "light", lang: "en", queue: true },
    { theme: "dark", lang: "en", queue: false },
    { theme: "light", lang: "ar", queue: false },
  ];
  for (const run of runs) {
    await prefs({ theme: run.theme, lang: run.lang, dirMode: "auto", panelOpen: run.queue, density: "balanced" });
    await app.sleep(800);
    const key = `${run.theme}-${run.lang}-${run.queue ? "queue" : "noqueue"}`;
    results.browse[key] = {};
    for (const tab of TABS) {
      await go("browse", { tab });
      await top0();
      await app.sleep(300);
      results.browse[key][tab] = await measure();
      await shot(`browse-${tab}-${key}`);
    }
  }

  // sticky: Songs and Genres, scrolled 2,000 px (light, queue closed)
  await prefs({ theme: "light", lang: "en", panelOpen: false });
  for (const tab of ["songs", "genres"]) {
    await go("browse", { tab });
    await js(() => (document.querySelector(".workspace").scrollTop = 2000));
    await app.sleep(600);
    results.sticky[tab] = {
      ...(await measure()),
      pinned: await js(() => document.querySelector(".cmdbar-stick")?.hasAttribute("data-pinned")),
      workspaceTop: await js(() => Math.round(document.querySelector(".workspace").getBoundingClientRect().top)),
      headUnderBar: await js(() => {
        const h = document.querySelector(".tm-head, .bz-thead");
        const s = document.querySelector(".cmdbar-stick");
        return h && s ? Math.round(h.getBoundingClientRect().top - s.getBoundingClientRect().bottom) : null;
      }),
    };
    await shot(`sticky-${tab}`);
  }

  // 1100: queue closed and open
  await size(1100, 800);
  for (const queue of [false, true]) {
    await prefs({ panelOpen: queue });
    await app.sleep(600);
    const key = queue ? "queue" : "noqueue";
    results.narrow[key] = {};
    for (const tab of TABS) {
      await go("browse", { tab });
      await top0();
      results.narrow[key][tab] = await measure();
      await shot(`narrow-${tab}-${key}`);
    }
  }

  // the other R1 pages once (1440, queue closed, light)
  await size(1440, 900);
  await prefs({ panelOpen: false });
  const ids = await js(async () => {
    const inv = window.__TAURI_INTERNALS__.invoke;
    const g = await inv("browse_groups", { kind: "genres", quality: 0, sort: "tracks", dir: -1, filter: "" });
    const d = await inv("browse_groups", { kind: "decades", quality: 0, sort: "tracks", dir: -1, filter: "" });
    const gr = g.rows.find((r) => r.key > 0);
    const dr = d.rows.find((r) => r.key >= 0);
    return { genre: gr?.key, genreName: gr?.name, decade: dr?.key };
  });
  const pages = [
    ["albums", "albums"],
    ["playlists", "playlists"],
    ["favorites", "favorites", { tab: "overview" }],
    ["favorites-loved", "favorites", { tab: "loved" }],
    ["favorites-habits", "favorites", { tab: "habits" }],
    ["genre", "genre", { genre: ids.genre, narrowName: ids.genreName }],
    ["decade", "decade", { decade: ids.decade }],
  ];
  for (const [name, page, init] of pages) {
    await go(page, init);
    await top0();
    results.pages[name] = await measure();
    await shot(`page-${name}`);
  }
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  app.close();
}
