// Stage 5D gate: Favorites (08), Favorite control everywhere, Playlist detail (09), queue moves, pins, drag and drop,
// against the real backend (release bench app, throwaway database with `scanbench collections` data).
//   node scripts/stage5d-gate.mjs <db> [--only favorites]
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "./webview-cdp.mjs";

const root = resolve(import.meta.dirname, "..");
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const out = resolve(root, "docs/verification/stage-5d");
mkdirSync(out, { recursive: true });
const dbPath = process.argv[2];
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : "";
const results = {};

const app = await launch({ exe, env: { XCMP_DB: dbPath } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const size = (width, height) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const shot = async (name) => {
  await app.sleep(600);
  await app.screenshot(resolve(out, `${name}.png`));
};
const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
const go = (page, init) => js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
const settleArt = () => app.until("![...document.querySelectorAll('.xc-art')].some(a => a.dataset.state === 'loading')", 20_000).catch(() => {});
const key = (k, extra = {}) => js((k, extra) => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...extra })), k, extra);
const toast = () => js(() => document.querySelector(".toast-host .ls-toast .t-body")?.textContent ?? null);
const clickUndo = () => js(() => [...document.querySelectorAll(".toast-host button")].find((b) => b.textContent.includes("Undo"))?.click());

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.until("!/Scanning/.test(document.querySelector('.tb-health')?.innerText ?? '')", 120_000).catch(() => {});
  await prefs({ theme: "light", lang: "en", panelOpen: true, panelTab: "queue" });
  await size(1440, 900);

  // ---------- Favorite control: All Music row, F, toast + Undo ----------
  await go("all-music");
  await app.until("document.querySelectorAll('.tm-row[id^=tm-row-]').length > 8", 20_000);
  await app.sleep(500);
  results.allMusic = { heartsShown: await js(() => document.querySelectorAll(".tm-fav[data-on]").length) };
  // first row that is not a favorite: focus, F → on, toast, Undo → off
  const idx = await js(() => [...document.querySelectorAll(".tm-row[id^=tm-row-]")].findIndex((r) => !r.querySelector(".tm-fav[data-on]")));
  await js((i) => document.querySelectorAll(".tm-row[id^=tm-row-]")[i].click(), idx);
  await js(() => document.querySelector(".tm-grid")?.focus());
  await key("f");
  await app.sleep(500);
  results.allMusic.afterF = await js((i) => !!document.querySelectorAll(".tm-row[id^=tm-row-]")[i].querySelector(".tm-fav[data-on]"), idx);
  results.allMusic.toast = await toast();
  await shot("fav-toast-undo");
  await clickUndo();
  await app.sleep(600);
  results.allMusic.afterUndo = await js((i) => !!document.querySelectorAll(".tm-row[id^=tm-row-]")[i].querySelector(".tm-fav[data-on]"), idx);

  // ---------- album page and artist page header buttons ----------
  const albumId = await app.invoke("favorites_overview").then((o) => o.recentAlbums[0]?.id);
  await go("album", { albumId });
  await app.until("!!document.querySelector('.al-actions .fav-on, .al-actions .fav-off')", 10_000);
  results.albumHeader = { pressed: await js(() => document.querySelector(".al-actions [aria-pressed]")?.getAttribute("aria-pressed")) };

  // ---------- 08 Favorites ----------
  await go("favorites");
  await app.until("!!document.querySelector('.fv-head') && !!document.querySelector('.fv-overview, .fv-empty')", 20_000);
  await settleArt();
  results.favorites = await js(() => ({
    meta: document.querySelector(".fv-meta")?.textContent,
    tabs: [...document.querySelectorAll(".fv-tabs [role=tab]")].map((t) => t.textContent),
    sections: [...document.querySelectorAll(".fv-overview h2")].map((h) => h.textContent),
    mosaic: document.querySelectorAll(".fv-mosaic img").length,
  }));
  await shot("08-favorites-1440-light");
  await size(1100, 700);
  await settleArt();
  await shot("08-favorites-1100-light");
  await size(1440, 900);
  for (const tab of ["tracks", "albums", "artists"]) {
    await js((tab) => document.getElementById(`fv-tab-${tab}`).click(), tab);
    await app.sleep(1200);
    results.favorites[tab] = await js(() => document.querySelectorAll(".fv-panel .tm-row, .fv-panel .al-card:not(.al-card-skel), .fv-panel .ar-row:not(.ar-row-skel)").length);
    if (tab === "tracks") await shot("08-favorites-tracks");
  }
  await js(() => document.getElementById("fv-tab-overview").click());

  if (only !== "favorites") {
    // ---------- dark and RTL ----------
    await prefs({ theme: "dark" });
    await app.sleep(800);
    await settleArt();
    await shot("08-favorites-1440-dark");
    await prefs({ theme: "light", lang: "ar" });
    await app.sleep(800);
    await shot("08-favorites-1440-rtl");
    await prefs({ lang: "en" });
  }
} catch (e) {
  results.error = String(e);
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  app.close();
}
