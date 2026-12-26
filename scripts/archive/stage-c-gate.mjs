// 1.1 Stage C gate: Albums Grid / List / Split and Playlists (G3 10–14, 18) against the real backend
// (release bench app, throwaway database copy: the script adds sample playlists to it).
//   node scripts/stage-c-gate.mjs <db> [only]      only: comma list of shot names to take (quick looks)
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const out = resolve(root, "docs/verification/1.1-c");
mkdirSync(out, { recursive: true });
const [dbPath, onlyArg] = process.argv.slice(2);
const only = onlyArg ? new Set(onlyArg.split(",")) : null;
const results = { lang: {} };

const app = await launch({ exe, env: { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(dbPath, "..", "wv2-c") } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const size = (width, height) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const settleArt = () => app.until("![...document.querySelectorAll('.xc-art')].some(a => a.dataset.state === 'loading')", 20_000).catch(() => {});
const shot = async (name) => {
  if (only && !only.has(name)) return;
  await app.sleep(500);
  await settleArt();
  await app.sleep(200);
  await app.screenshot(resolve(out, `${name}.png`));
  results.lang[name] = await js(() => document.documentElement.lang);
};
const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
const go = (page, init) => js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
const view = async (i) => {
  await js((i) => document.querySelectorAll(".al-views [role=radio]")[i]?.click(), i);
  await app.sleep(800);
};
const escape = async () => {
  await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await app.sleep(200);
};
const mouse = (type, x, y, extra = {}) => app.cdp("Input.dispatchMouseEvent", { type, x, y, button: "none", ...extra });
const cardCenters = () =>
  js(() => [...document.querySelectorAll(".al-card:not(.al-card-skel)")].slice(0, 8).map((c) => {
    const b = c.getBoundingClientRect();
    return [b.x + b.width / 2, b.y + b.width / 2];
  }));

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.until("!/Scanning/.test(document.querySelector('.tb-health')?.innerText ?? '')", 600_000).catch(() => {});
  await prefs({ theme: "light", lang: "en", panelOpen: true, panelTab: "queue", density: "balanced", albumsView: "grid", albumsAcross: null, albumsTipSeen: false, albumsSort: "artist", albumsDir: 1, albumsFormat: "all" });
  await size(1440, 900);
  await app.until("document.documentElement.dir !== 'rtl'", 10_000).catch(() => {});

  // sample playlists (throwaway copy): mixed sizes, one empty, some played, one pinned
  results.playlists = await js(async () => {
    const inv = window.__TAURI_INTERNALS__.invoke;
    const have = await inv("playlists_list");
    if (have.length >= 6) return have.length;
    const tracks = [];
    for (let id = 1; id <= 60 && tracks.length < 30; id++) {
      const d = await inv("album_detail", { id }).catch(() => null);
      if (d?.tracksList?.length) tracks.push(d.tracksList.slice(0, 6).map((x) => x.id));
    }
    const make = async (name, groups, played, pin) => {
      const ids = groups.flatMap((g) => tracks[g] ?? []);
      const id = await inv("playlist_create", { name, ids });
      if (played) await inv("playlist_played", { id });
      if (pin) await inv("pin_set", { kind: "playlist", id, on: true });
    };
    await make("Late night", [0, 3, 6, 9, 12], true, true);
    await make("Road trip", [1, 4, 7, 10], true, false);
    await make("Sunday morning", [2], false, false);
    await make("Focus", [5, 8, 11, 14, 17, 20], true, false);
    await make("Running", [13, 16], false, false);
    await make("To sort", [], false, false);
    await make("Covers", [15, 18, 21, 24], false, false);
    return (await inv("playlists_list")).length;
  });

  // ---------- Albums Grid (G3 10, 11) ----------
  await go("albums");
  await app.until("document.querySelectorAll('.al-card:not(.al-card-skel)').length > 8", 20_000).catch(() => {});
  await shot("10-albums-grid-light"); // first visit: the one-time tip
  results.gridDefault = await js(() => document.querySelector(".al-grid")?.getAttribute("aria-colcount"));
  // Ctrl + scroll: 7 → 3 across, the readout shows while resizing
  const g = await js(() => {
    const b = document.querySelector(".al-grid").getBoundingClientRect();
    return [b.x + b.width / 2, b.y + 200];
  });
  results.ctrlWheel = [];
  for (let i = 0; i < 5; i++) {
    await app.cdp("Input.dispatchMouseEvent", { type: "mouseWheel", x: g[0], y: g[1], deltaX: 0, deltaY: -100, modifiers: 2 });
    await app.sleep(250);
    results.ctrlWheel.push(await js(() => document.querySelector(".al-grid")?.getAttribute("aria-colcount")));
  }
  results.zoomAfterCtrlWheel = await js(() => window.devicePixelRatio);
  if (!only || only.has("11-albums-grid-3across-readout")) {
    await app.screenshot(resolve(out, "11-albums-grid-3across-readout.png"));
    results.lang["11-albums-grid-3across-readout"] = "en";
  }
  await app.sleep(1500);
  results.acrossPref = await js(() => JSON.parse(localStorage.getItem("xcmp.prefs") ?? "{}").albumsAcross ?? null);
  await prefs({ albumsAcross: 7 });
  await app.sleep(800);
  await shot("10b-albums-grid-7across-light");
  // selection: Ctrl click two covers, hover a third (Play + More)
  const cards = await cardCenters();
  for (const [x, y] of cards.slice(1, 3)) {
    await mouse("mousePressed", x, y, { button: "left", clickCount: 1, modifiers: 2 });
    await mouse("mouseReleased", x, y, { button: "left", clickCount: 1, modifiers: 2 });
  }
  await mouse("mouseMoved", cards[4][0], cards[4][1]);
  await app.sleep(300);
  results.selection = await js(() => ({ meta: document.querySelector(".page-meta")?.innerText, selected: document.querySelectorAll(".al-card[aria-selected=true]").length, hoverMore: !!document.querySelector(".al-card-more") }));
  await shot("10c-albums-grid-selected-light");
  await mouse("mousePressed", cards[1][0], cards[1][1], { button: "right", clickCount: 1 });
  await mouse("mouseReleased", cards[1][0], cards[1][1], { button: "right", clickCount: 1 });
  await app.sleep(400);
  results.selectionMenu = await js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem], .xc-menu [role=presentation]")].map((e) => e.innerText.trim()).filter(Boolean));
  await shot("10d-albums-selection-menu-light");
  await escape(); // closes the menu
  await escape(); // clears the selection
  // the grid menu (CR-12): right click between covers
  await js(() => {
    const el = document.querySelector(".al-grid");
    const b = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: b.x + b.width / 2, clientY: b.y + 20, button: 2 }));
  });
  await app.sleep(400);
  results.gridMenu = await js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem]")].map((e) => e.innerText.trim()).filter(Boolean));
  await shot("10e-albums-grid-menu-light");
  await escape();
  await prefs({ albumsAcross: null });
  await app.sleep(500);
  // CR-13: a Quality filter with no albums
  await prefs({ albumsFormat: "hiRes" });
  await app.sleep(1200);
  results.hiResCount = await js(() => document.querySelector(".page-meta")?.innerText);
  await shot("10f-albums-quality-hires-light");
  await prefs({ albumsFormat: "all" });
  await app.sleep(800);

  // ---------- List and Split (G3 12–14) ----------
  await view(1);
  await shot("12-albums-list-light");
  await view(2);
  await app.until("document.querySelector('.al-split-detail .al-head') !== null", 10_000).catch(() => {});
  await shot("13-albums-split-light");
  // ↓ moves the current album, the detail follows
  await js(() => document.querySelector(".al-split-list")?.focus());
  for (let i = 0; i < 3; i++) await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
  await app.sleep(800);
  results.splitAfterDown = await js(() => ({ current: document.querySelector(".al-split-row[data-current] .al-split-title")?.innerText, detail: document.querySelector(".al-split-detail .al-title")?.innerText }));

  // ---------- Playlists (G3 18) ----------
  await go("playlists");
  await app.until("document.querySelectorAll('.pls-tile').length > 0", 10_000).catch(() => {});
  await js(() => document.querySelector("#lib-tab-playlists")?.click());
  await shot("18-playlists-light");

  // ---------- dark ----------
  await prefs({ theme: "dark" });
  await go("albums");
  await view(0);
  await shot("10-albums-grid-dark");
  await view(1);
  await shot("12-albums-list-dark");
  await view(2);
  await shot("13-albums-split-dark");
  await go("playlists");
  await shot("18-playlists-dark");

  // ---------- 1100 (panel closed) ----------
  await prefs({ theme: "light", panelOpen: false });
  await size(1100, 800);
  await go("albums");
  await view(2);
  await shot("14-albums-split-1100");
  results.splitNarrow = await js(() => ({ listW: document.querySelector(".al-split-list")?.getBoundingClientRect().width, narrow: document.querySelector(".al-split-list")?.dataset.narrow ?? null }));
  await view(0);
  await shot("10-albums-grid-1100");

  // ---------- RTL ----------
  await size(1440, 900);
  await prefs({ lang: "ar", panelOpen: true });
  await app.until("document.documentElement.dir === 'rtl'", 10_000).catch(() => {});
  await go("albums");
  await view(0);
  await shot("10-albums-grid-rtl");
  await view(2);
  await shot("13-albums-split-rtl");
  await go("playlists");
  await shot("18-playlists-rtl");
  await prefs({ lang: "en" });

  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
} finally {
  app.close();
}
