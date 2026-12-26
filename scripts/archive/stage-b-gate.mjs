// 1.1 Stage B gate: Browse (G3 03–09, 15–17) against the real backend (release bench app, throwaway database).
//   node scripts/stage-b-gate.mjs <db> [only]      only: comma list of shot names to take (quick looks)
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const out = resolve(root, "docs/verification/1.1-b");
mkdirSync(out, { recursive: true });
const [dbPath, onlyArg] = process.argv.slice(2);
const only = onlyArg ? new Set(onlyArg.split(",")) : null;
const results = {};

const app = await launch({ exe, env: { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(dbPath, "..", "wv2") } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const size = (width, height) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const settleArt = () => app.until("![...document.querySelectorAll('.xc-art')].some(a => a.dataset.state === 'loading')", 20_000).catch(() => {});
const shot = async (name) => {
  if (only && !only.has(name)) return;
  await app.sleep(500);
  await settleArt();
  await app.sleep(200);
  await app.screenshot(resolve(out, `${name}.png`));
  (results.lang ??= {})[name] = await js(() => document.documentElement.lang);
};
const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
const go = (page, init) => js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
const click = (sel) => js((sel) => document.querySelector(sel)?.click(), sel);

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.until("!/Scanning/.test(document.querySelector('.tb-health')?.innerText ?? '')", 600_000).catch(() => {});
  await prefs({ theme: "light", lang: "en", panelOpen: true, panelTab: "queue", density: "balanced" });
  await size(1440, 900);
  await app.until("document.documentElement.dir !== 'rtl'", 10_000).catch(() => {});

  // by position, so the same script drives English and Arabic
  const TABS = { Songs: 0, Artists: 1, Genres: 2, Decades: 3, "الأغاني": 0 };
  const VIEWS = { Grouped: 0, Flat: 1, Table: 1 };
  const tab = async (name) => {
    await js((i) => document.querySelectorAll(".bz-tabs .xc-tab")[i]?.click(), TABS[name]);
    await app.sleep(400);
  };
  const view = async (label) => {
    await js((i) => document.querySelectorAll(".bz-seg-btn")[i]?.click(), VIEWS[label]);
    await app.sleep(400);
  };

  await go("browse", { tab: "songs" });
  await app.until("document.querySelector('.bz-head') !== null", 20_000).catch(() => {});
  await view("Grouped");
  await app.until("document.querySelector('.bz-head .bz-head-title') !== null", 20_000).catch(() => {});
  await shot("03-songs-grouped-light");
  await view("Flat");
  await shot("04-songs-flat-light");
  await view("Grouped");
  await tab("Artists");
  await view("Grouped");
  await app.until("document.querySelector('.bz-rail') !== null", 10_000).catch(() => {});
  await shot("05-artists-grouped-light");
  // the letter rail stays put while the list scrolls
  results.railSticky = await js(async () => {
    const rail = document.querySelector(".bz-rail");
    const sc = document.querySelector(".bz-list")?.closest(".workspace");
    if (!rail) return null;
    const before = rail.getBoundingClientRect().top;
    sc.scrollTop += 2000;
    await new Promise((r) => setTimeout(r, 300));
    const after = rail.getBoundingClientRect().top;
    sc.scrollTop = 0;
    return { before, after, scroller: sc.className };
  });
  await view("Table");
  await shot("06-artists-table-light");
  await tab("Genres");
  await view("Grouped");
  await shot("07-genres-grouped-light");
  await view("Table");
  await shot("08-genres-table-light");
  await view("Grouped");
  await tab("Decades");
  await shot("09-decades-light");

  await prefs({ theme: "dark" });
  await tab("Songs");
  await shot("03-songs-grouped-dark");
  await tab("Genres");
  await shot("07-genres-grouped-dark");

  await prefs({ theme: "light", panelOpen: false });
  await size(1100, 800);
  await tab("Songs");
  await shot("15-songs-grouped-1100");
  await tab("Genres");
  await shot("16-genres-grouped-1100");
  await tab("Artists");
  await view("Grouped");
  await shot("17-artists-grouped-1100");

  await prefs({ lang: "ar", panelOpen: true });
  await size(1440, 900);
  await tab("الأغاني");
  await shot("03-songs-grouped-rtl");
  await prefs({ lang: "en" });

  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
} finally {
  app.close();
}
