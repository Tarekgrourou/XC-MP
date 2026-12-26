// Stage H gate (1.1): one RTL (Arabic) screenshot per new 1.1 screen, plus a few RTL checks per screen:
// transport, progress and times stay LTR; no element sticks out of the window on the inline-start side.
//   XCMP_WORK=<folder with library.db (a copy)> node scripts/stage-h-gate.mjs
import { launch } from "../webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = resolve(root, "docs/verification/1.1-h");
mkdirSync(out, { recursive: true });
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const app = await launch({ exe, env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2h-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const size = (width, height) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const settleArt = () => app.until("![...document.querySelectorAll('.xc-art')].some(a => a.dataset.state === 'loading')", 20_000).catch(() => {});
const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
const go = async (page, init) => {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1500);
};
const results = { screens: {} };
const check = () =>
  js(() => {
    const ltr = (sel) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).direction : "absent";
    };
    // elements whose box starts beyond the right edge or ends before the left edge of the window (layout escaped)
    const W = window.innerWidth;
    const escaped = [...document.querySelectorAll("main *")].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (r.left < -2 || r.right > W + 2) && getComputedStyle(e).position !== "fixed" && !e.closest("[aria-hidden=true], .al-sizer");
    }).length;
    return { dir: document.documentElement.dir, lang: document.documentElement.lang, transport: ltr(".pb-transport, .playbar [class*=transport]"), seek: ltr(".playbar [role=slider]"), escaped };
  });
const shot = async (name) => {
  await app.sleep(600);
  await settleArt();
  await app.sleep(200);
  await app.screenshot(resolve(out, `${name}.png`));
  results.screens[name] = await check();
};

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await prefs({ theme: "light", lang: "ar", dirMode: "auto", panelOpen: false, density: "balanced", albumsView: "grid", albumsFormat: "all" });
  await size(1440, 900);
  await app.until("document.documentElement.dir === 'rtl'", 10_000);
  await js(() => window.__TAURI_INTERNALS__.invoke("player_set_paused", { paused: true }));

  const ids = await js(async () => {
    const inv = window.__TAURI_INTERNALS__.invoke;
    let album = null;
    for (let id = 1; id <= 200 && !album; id++) {
      const d = await inv("album_detail", { id }).catch(() => null);
      if (d && d.tracks >= 8 && d.artistId) album = d;
    }
    const pls = (await inv("playlists_list")).sort((a, b) => b.tracks - a.tracks);
    const g = await inv("browse_groups", { kind: "genres", quality: 0, sort: "albums", dir: -1, filter: "" });
    const d = await inv("browse_groups", { kind: "decades", quality: 0, sort: "albums", dir: -1, filter: "" });
    const genre = g.rows.find((r) => r.key > 0);
    return { album: album?.id, artist: album?.artistId, playlist: pls[0]?.id, genre: genre?.key, genreName: genre?.name, decade: d.rows.find((r) => r.key >= 0)?.key };
  });
  results.ids = ids;

  await go("home");
  await shot("01-home-rtl");
  const bz = async (i, name) => {
    await js((i) => document.querySelectorAll(".bz-tabs .xc-tab")[i]?.click(), i);
    await app.sleep(800);
    await shot(name);
  };
  await go("browse", { tab: "songs" });
  await bz(0, "02-browse-songs-rtl");
  await bz(1, "03-browse-artists-rtl");
  await bz(2, "04-browse-genres-rtl");
  await bz(3, "05-browse-decades-rtl");
  await go("albums");
  await shot("06-albums-grid-rtl");
  await js(() => document.querySelectorAll(".al-card:not(.al-card-skel)")[1]?.click());
  await app.sleep(1200);
  await shot("06b-albums-grid-preview-rtl");
  await prefs({ albumsView: "list" });
  await shot("07-albums-list-rtl");
  await prefs({ albumsView: "split" });
  await shot("08-albums-split-rtl");
  await prefs({ albumsView: "grid" });
  await go("playlists");
  await shot("09-playlists-rtl");
  await go("album", { albumId: ids.album });
  await shot("10-album-page-rtl");
  await go("artist", { artistId: ids.artist });
  await shot("11-artist-page-rtl");
  await go("playlist", { playlistId: ids.playlist });
  await shot("12-playlist-page-rtl");
  await go("genre", { genre: ids.genre, narrowName: ids.genreName });
  await shot("13-genre-page-rtl");
  await go("decade", { decade: ids.decade });
  await shot("14-decade-page-rtl");
  await go("favorites");
  for (const [id, name] of [["overview", "15-favorites-overview-rtl"], ["loved", "16-favorites-loved-rtl"], ["habits", "17-favorites-habits-rtl"]]) {
    await js((id) => document.querySelector(`#fv-tab-${id}`)?.click(), id);
    await app.sleep(1500);
    await shot(name);
  }
  await js(() => [...document.querySelectorAll(".titlebar button")].find((b) => b.querySelector("use[href$='settings'], use[href*='i-settings']"))?.click());
  await app.until("!!document.querySelector('.set-shell')", 5000).catch(() => {});
  await js(() => document.querySelectorAll(".set-cat")[0]?.click());
  await shot("18-settings-general-rtl");
  results.errors = await app.evaluate("(window.__xcmpErrors ?? []).length");
} catch (e) {
  results.error = String(e?.stack ?? e);
} finally {
  writeFileSync(resolve(out, "rtl-checks.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 1));
  app.close();
}
