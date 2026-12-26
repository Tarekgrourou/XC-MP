// 1.1 Stage D gate: Album, Artist and Playlist pages (G4 01–07) against the real backend (release bench app, a
// throwaway database copy with sample playlists: run stage-c-gate.mjs on it first, or any copy that has playlists).
//   node scripts/stage-d-gate.mjs <db> [only]      only: comma list of shot names to take (quick looks)
// No playback: starting it would play audio on this machine.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const out = resolve(root, "docs/verification/1.1-d");
mkdirSync(out, { recursive: true });
const [dbPath, onlyArg] = process.argv.slice(2);
const only = onlyArg ? new Set(onlyArg.split(",")) : null;
const results = { lang: {} };

const app = await launch({ exe, env: { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(dbPath, "..", "wv2-d") } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const size = (width, height) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const settleArt = () => app.until("![...document.querySelectorAll('.xc-art')].some(a => a.dataset.state === 'loading')", 20_000).catch(() => {});
const shot = async (name) => {
  if (only && !only.has(name)) return;
  await app.sleep(700);
  await settleArt();
  await app.sleep(200);
  await app.screenshot(resolve(out, `${name}.png`));
  results.lang[name] = await js(() => document.documentElement.lang);
};
const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
const go = async (page, init) => {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1200);
};
const pick = (sel) => js((sel) => document.querySelector(sel)?.click(), sel);
const menuItems = () => js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem]")].map((e) => e.innerText.trim()));
const escape = async () => {
  await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await app.sleep(200);
};

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.until("!/Scanning/.test(document.querySelector('.tb-health')?.innerText ?? '')", 600_000).catch(() => {});
  await prefs({ theme: "light", lang: "en", panelOpen: false, panelTab: "queue", density: "balanced" });
  await size(1440, 900);

  // subjects: an album with art, many tracks and a playlist that holds it; its artist; the largest playlist
  const ids = await js(async () => {
    const inv = window.__TAURI_INTERNALS__.invoke;
    let album = null;
    for (let id = 1; id <= 200 && !album; id++) {
      const d = await inv("album_detail", { id }).catch(() => null);
      if (!d || d.tracks < 8 || !d.artistId) continue;
      const e = await inv("album_extra", { id });
      if (e?.more?.length && e.playlists.length) album = d;
    }
    const pls = (await inv("playlists_list")).sort((a, b) => b.tracks - a.tracks);
    return { album: album?.id, artist: album?.artistId, playlist: pls[0]?.id };
  });
  results.ids = ids;

  const set = async (suffix) => {
    await go("album", { albumId: ids.album });
    await shot(`01-album-${suffix}`);
    await go("artist", { artistId: ids.artist });
    await shot(`04-artist-${suffix}`);
    await go("playlist", { playlistId: ids.playlist });
    await shot(`06-playlist-${suffix}`);
  };

  // ---------- wide, queue closed (G4 01, 04, 06) ----------
  await set("light");
  await go("album", { albumId: ids.album });
  results.album = await js(() => ({
    cards: [...document.querySelectorAll(".dt-card-title")].map((e) => e.innerText),
    cols: [...document.querySelectorAll(".tl-head [role=columnheader]")].map((e) => e.innerText),
    foot: document.querySelector(".tl-foot")?.innerText,
    more: document.querySelectorAll(".al-sgrid .al-card, .al-sgrid [data-album-index]").length,
    infoW: document.querySelector(".dt-info")?.getBoundingClientRect().width,
  }));
  // sticky header: scroll the page, the header stays at the top of the workspace
  results.albumSticky = await js(async () => {
    const sc = document.querySelector(".tl").closest("[class*=scroll], main") ?? document.scrollingElement;
    const head = document.querySelector(".tl-head");
    const before = head.getBoundingClientRect().top;
    let el = head.parentElement;
    while (el && el.scrollHeight <= el.clientHeight) el = el.parentElement;
    el?.scrollBy(0, 200);
    await new Promise((r) => setTimeout(r, 200));
    const after = head.getBoundingClientRect().top;
    const top = el?.getBoundingClientRect().top;
    el?.scrollTo(0, 0);
    return { before, after, scrollerTop: top, sticky: Math.abs(after - top) < 2 || after === before - 200 ? after - top : null };
  });
  await go("artist", { artistId: ids.artist });
  results.artist = await js(() => ({
    meta: document.querySelector(".ar-counts")?.innerText,
    sections: [...document.querySelectorAll(".ar-disc .ar-year-head")].map((e) => e.innerText),
    songs: document.querySelectorAll(".ar-song").length,
    side: [...document.querySelectorAll(".ar-side .dt-card-title")].map((e) => e.innerText),
    rows: document.querySelectorAll(".ar-table .tm-row").length,
  }));
  // artist All tracks sort menu
  await pick(".ar-sort");
  await app.sleep(300);
  results.artistSortMenu = await menuItems();
  await escape();
  await go("playlist", { playlistId: ids.playlist });
  results.playlist = await js(() => ({
    cards: [...document.querySelectorAll(".dt-card-title")].map((e) => e.innerText),
    cols: [...document.querySelectorAll(".pl-table .tm-head [role=columnheader]")].map((e) => e.innerText),
    grip: !!document.querySelector(".pl-grip"),
  }));
  // playlist Sort: Title → no handle, rows A→Z
  await pick(".pl-sort");
  await app.sleep(300);
  results.playlistSortMenu = await menuItems();
  await js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem]")].find((e) => /^Title/.test(e.innerText.trim()))?.click());
  await app.sleep(1200);
  results.playlistByTitle = await js(() => ({
    grip: !!document.querySelector(".pl-grip"),
    titles: [...document.querySelectorAll(".pl-table .tm-row")].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).slice(0, 6).map((r) => r.querySelector(".pl-two .tm-text")?.innerText),
  }));
  await shot("06b-playlist-sorted-title-light");

  // ---------- queue open (G4 02, 05, 07) ----------
  await prefs({ panelOpen: true });
  await go("album", { albumId: ids.album });
  await shot("02-album-queue-light");
  results.albumQueue = await js(() => ({ narrow: !!document.querySelector(".dt[data-narrow]"), infoW: document.querySelector(".dt-info")?.getBoundingClientRect().width }));
  await go("artist", { artistId: ids.artist });
  await shot("05-artist-queue-light");
  results.artistQueue = await js(() => ({ narrow: !!document.querySelector(".ar-body[data-narrow]"), songCols: getComputedStyle(document.querySelector(".ar-songs") ?? document.body).gridTemplateColumns }));
  await go("playlist", { playlistId: ids.playlist });
  await shot("07-playlist-queue-light");
  results.playlistQueue = await js(() => ({ narrow: !!document.querySelector(".pl-table[data-narrow]"), cols: [...document.querySelectorAll(".pl-table .tm-head [role=columnheader]")].map((e) => e.innerText) }));

  // ---------- 1100, panel closed (G4 03) ----------
  await prefs({ panelOpen: false });
  await size(1100, 800);
  await go("album", { albumId: ids.album });
  await shot("03-album-1100-light");
  await go("artist", { artistId: ids.artist });
  await shot("04-artist-1100-light");
  await go("playlist", { playlistId: ids.playlist });
  await shot("06-playlist-1100-light");

  // ---------- dark ----------
  await size(1440, 900);
  await prefs({ theme: "dark" });
  await set("dark");

  // ---------- RTL ----------
  await prefs({ theme: "light", lang: "ar" });
  await app.until("document.documentElement.dir === 'rtl'", 10_000).catch(() => {});
  await set("rtl");
  await prefs({ lang: "en" });

  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
} finally {
  app.close();
}
