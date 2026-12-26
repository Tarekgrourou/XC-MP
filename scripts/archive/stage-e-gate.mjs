// 1.1 Stage E gate: Genre and Decade pages (G4 08–09) against the real backend (release bench app, a throwaway
// database copy).
//   node scripts/stage-e-gate.mjs <db> [only]      only: comma list of shot names to take (quick looks)
// No playback: starting it would play audio on this machine.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const out = resolve(root, "docs/verification/1.1-e");
mkdirSync(out, { recursive: true });
const [dbPath, onlyArg] = process.argv.slice(2);
const only = onlyArg ? new Set(onlyArg.split(",")) : null;
const results = {};

const app = await launch({ exe, env: { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(dbPath, "..", "wv2-e") } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const size = (width, height) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const settleArt = () => app.until("![...document.querySelectorAll('.xc-art')].some(a => a.dataset.state === 'loading')", 20_000).catch(() => {});
const shot = async (name) => {
  if (only && !only.has(name)) return;
  await app.sleep(700);
  await settleArt();
  await app.sleep(200);
  await app.screenshot(resolve(out, `${name}.png`));
};
const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
const go = async (page, init) => {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1200);
};
const click = (sel) => js((sel) => document.querySelector(sel)?.click(), sel);
const pickView = (label) => js((l) => [...document.querySelectorAll(".gp-bar .bz-seg-btn")].find((b) => b.innerText.trim() === l)?.click(), label);
const facts = () =>
  js(() => ({
    eyebrow: document.querySelector(".gp-head .ar-eyebrow")?.innerText,
    title: document.querySelector(".gp-head .ar-title")?.innerText,
    meta: document.querySelector(".gp-head .ar-counts")?.innerText,
    cards: document.querySelectorAll(".al-card:not(.al-card-skel)").length,
    rail: !!document.querySelector(".al-rail"),
    years: [...document.querySelectorAll(".gp-year")].map((b) => (b.disabled ? `(${b.innerText})` : b.getAttribute("aria-current") ? `[${b.innerText}]` : b.innerText)).join(" "),
    rows: document.querySelectorAll(".tm-row").length,
  }));

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.until("!/Scanning/.test(document.querySelector('.tb-health')?.innerText ?? '')", 600_000).catch(() => {});
  await prefs({ theme: "light", lang: "en", panelOpen: false, panelTab: "queue", density: "balanced", albumsAcross: null, albumsTipSeen: true });
  await size(1440, 900);

  // subjects: the largest genre, the decade with the most albums
  const ids = await js(async () => {
    const inv = window.__TAURI_INTERNALS__.invoke;
    const g = await inv("browse_groups", { kind: "genres", quality: 0, sort: "albums", dir: -1, filter: "" });
    const d = await inv("browse_groups", { kind: "decades", quality: 0, sort: "albums", dir: -1, filter: "" });
    return { genre: g.rows.find((r) => r.key > 0)?.key, genreName: g.rows.find((r) => r.key > 0)?.name, decade: d.rows.find((r) => r.key >= 0)?.key };
  });
  results.ids = ids;
  const genre = () => go("genre", { genre: ids.genre, narrowName: ids.genreName });
  const decade = () => go("decade", { decade: ids.decade });
  const set = async (suffix) => {
    await genre();
    await shot(`08-genre-${suffix}`);
    await decade();
    await shot(`09-decade-${suffix}`);
  };

  // ---------- wide, queue closed ----------
  await set("light");
  await genre();
  results.genre = await facts();
  await pickView("Songs");
  await app.sleep(1500);
  results.genreSongs = await facts();
  await shot("08b-genre-songs-light");
  await pickView("Albums");
  await decade();
  results.decade = await facts();
  // year jump: the last enabled year → it becomes the current one
  results.decadeJump = await js(async () => {
    const enabled = [...document.querySelectorAll(".gp-year:not(:disabled)")];
    const b = enabled[enabled.length - 1];
    b?.click();
    await new Promise((r) => setTimeout(r, 600));
    return { clicked: b?.innerText, current: document.querySelector(".gp-year[aria-current]")?.innerText, firstCard: [...document.querySelectorAll(".al-card")].sort((a, c) => a.getBoundingClientRect().top - c.getBoundingClientRect().top)[0]?.innerText };
  });
  await shot("09b-decade-jump-light");
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  // Title sort hides the year row and shows the letter rail
  await click(".gp-bar .tm-tbtn");
  await app.sleep(300);
  await js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem]")].find((e) => /^Title/.test(e.innerText.trim()))?.click());
  await app.sleep(1200);
  results.decadeByTitle = await facts();
  await click(".gp-bar .tm-tbtn");
  await app.sleep(300);
  await js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem]")].find((e) => /^Year/.test(e.innerText.trim()))?.click());
  await app.sleep(800);
  // pins: pin both, read the sidebar, unpin
  await genre();
  await click(".gp-head [aria-pressed]");
  await decade();
  await click(".gp-head [aria-pressed]");
  await app.sleep(800);
  results.pins = await js(() => [...document.querySelectorAll("[data-pin]")].map((b) => b.getAttribute("aria-label")));
  await shot("09c-decade-pinned-light");
  await click(".gp-head [aria-pressed=true]");
  await genre();
  await click(".gp-head [aria-pressed=true]");
  // No genre tag and Unknown year
  await go("genre", { genre: 0 });
  results.noGenre = await facts();
  await shot("08c-no-genre-light");
  await go("decade", { decade: -1 });
  results.unknownYear = await facts();

  // ---------- queue open ----------
  await prefs({ panelOpen: true });
  await genre();
  await shot("08-genre-queue-light");
  await decade();
  await shot("09-decade-queue-light");
  results.decadeQueue = await facts();

  // ---------- 1100 ----------
  await prefs({ panelOpen: false });
  await size(1100, 800);
  await genre();
  await shot("08-genre-1100-light");
  await decade();
  await shot("09-decade-1100-light");

  // ---------- dark, RTL ----------
  await size(1440, 900);
  await prefs({ theme: "dark" });
  await set("dark");
  await prefs({ theme: "light", lang: "ar" });
  await app.until("document.documentElement.dir === 'rtl'", 10_000).catch(() => {});
  await set("rtl");
  await prefs({ lang: "en" });

  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
} finally {
  app.close();
}
