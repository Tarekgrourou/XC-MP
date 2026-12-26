// Stage 5D gate: Favorites (08), Favorite control everywhere, Playlist detail (09), queue moves, pins, drag and drop,
// against the real backend (release bench app, throwaway database with `scanbench collections` data).
//   node scripts/stage5d-gate.mjs <db> [--only favorites]
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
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

  results.underline = await js(() => getComputedStyle(document.querySelector('.fv-tabs [role=tab][aria-selected=true]')).borderBottomColor);

  if (only !== "favorites") {
    // ---------- 09 Playlist detail: keyboard moves, remove + Undo ----------
    const lists = await app.invoke("playlists_list");
    const big = lists.find((p) => p.name === "Bench 10k") ?? lists[0];
    const order = async () => (await app.invoke("playlist_rows", { id: big.id, start: 0, n: 3 })).map((r) => r.id);
    await go("playlist", { playlistId: big.id });
    await app.until("document.querySelectorAll('.pl-page .tm-row[id^=pl-row-]').length > 8", 20_000);
    await settleArt();
    results.playlist = { name: await js(() => document.querySelector(".pl-head h1")?.textContent), facts: await js(() => [...document.querySelectorAll(".pl-head .fv-meta")].map((p) => p.textContent)) };
    await shot("09-playlist-1440-light");
    await size(1100, 700);
    await settleArt();
    await shot("09-playlist-1100-light");
    await size(1440, 900);
    const before = await order();
    await js(() => document.querySelector("#pl-row-0").click());
    await js(() => document.querySelector(".pl-page .tm-grid").focus());
    await key("ArrowDown", { altKey: true });
    await app.sleep(700);
    const afterDown = await order();
    results.playlist.altDown = afterDown[0] === before[1] && afterDown[1] === before[0];
    await key("ArrowUp", { altKey: true });
    await app.sleep(700);
    results.playlist.altUpRestores = JSON.stringify(await order()) === JSON.stringify(before);
    await key("Delete");
    await app.sleep(700);
    results.playlist.deleteToast = await toast();
    results.playlist.afterDelete = (await order())[0] === before[1];
    await clickUndo();
    await app.sleep(700);
    results.playlist.undoRestores = JSON.stringify(await order()) === JSON.stringify(before);
    // sidebar Playlists tab
    await js(() => document.getElementById("lib-tab-playlists")?.click());
    await app.sleep(500);
    results.sidebarPlaylists = await js(() => [...document.querySelectorAll(".pl-side-list .nav-item .nav-label")].map((e) => e.textContent));
    await shot("sidebar-playlists");

    // ---------- queue: Up next moves ----------
    await app.invoke("player_set_volume", { volume: 0, muted: true });
    const ids = (await app.invoke("playlist_rows", { id: big.id, start: 0, n: 4 })).map((r) => r.id);
    await app.invoke("queue_clear");
    await app.invoke("player_play_ids", { ids: [ids[0]], index: 0, name: "Gate" });
    await app.invoke("queue_add", { ids: ids.slice(1, 4), next: false });
    await app.invoke("player_set_paused", { paused: true });
    await prefs({ panelTab: "queue" });
    await app.until("document.querySelectorAll('[data-q]').length === 3", 10_000);
    await js(() => document.querySelector("[data-q='0']").focus());
    await key("ArrowDown", { altKey: true });
    await app.sleep(600);
    const q = await app.invoke("queue_view");
    results.queue = { altDownMoves: q.upNext[0].id === ids[2] && q.upNext[1].id === ids[1], focusFollows: await js(() => document.activeElement?.dataset.q) };

    // ---------- pins: header button, Pinned section, Alt reorder ----------
    const pinAlbum = (await app.invoke("favorites_overview")).recentAlbums[1]?.id;
    await go("album", { albumId: pinAlbum });
    await app.until("!!document.querySelector('.al-actions [aria-label=\"Pin to sidebar\"]')", 10_000);
    await js(() => document.querySelector('.al-actions [aria-label="Pin to sidebar"]').click());
    await app.sleep(800);
    results.pins = { pressed: await js(() => document.querySelector('.al-actions [aria-label="Pin to sidebar"]').getAttribute("aria-pressed")) };
    results.pins.sidebar = await js(() => [...document.querySelectorAll("[data-pin] .nav-label")].map((e) => e.textContent));
    await js(() => document.querySelector("[data-pin='0']").focus());
    await key("ArrowDown", { altKey: true });
    await app.sleep(800);
    results.pins.afterAltDown = await js(() => [...document.querySelectorAll("[data-pin] .nav-label")].map((e) => e.textContent));
    await shot("sidebar-pinned");

    // ---------- drag and drop (real mouse input) ----------
    const mouse = async (type, x, y) => app.cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    const center = (sel) => js((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
    const drag = async (fromSel, toSel, { esc = false, shotName } = {}) => {
      const [x1, y1] = await center(fromSel);
      const [x2, y2] = await center(toSel);
      await mouse("mousePressed", x1, y1);
      for (let k = 1; k <= 8; k++) await mouse("mouseMoved", x1 + ((x2 - x1) * k) / 8, y1 + ((y2 - y1) * k) / 8);
      await app.sleep(150);
      if (shotName) await shot(shotName);
      const shown = await js(() => ({ chip: !!document.querySelector(".drag-chip"), ring: !!document.querySelector(".drag-ring"), line: !!document.querySelector(".drag-line"), dim: !!document.querySelector("[data-drag-source]") }));
      if (esc) await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await mouse("mouseReleased", x2, y2);
      await app.sleep(700);
      return shown;
    };
    await js(() => document.getElementById("lib-tab-playlists")?.click());
    const small = lists.find((p) => p.name !== big.name);
    const smallBefore = (await app.invoke("playlist_detail", { id: small.id })).tracks;
    await go("all-music");
    await app.until("document.querySelectorAll('.tm-row[id^=tm-row-]').length > 8", 20_000);
    results.drag = { toPlaylist: await drag("#tm-row-3", `[data-drop="playlist:${small.id}"]`, { shotName: "drag-to-playlist" }) };
    results.drag.playlistGrew = (await app.invoke("playlist_detail", { id: small.id })).tracks === smallBefore + 1;
    results.drag.escCancels = await drag("#tm-row-4", `[data-drop="playlist:${small.id}"]`, { esc: true });
    results.drag.escLeftUnchanged = (await app.invoke("playlist_detail", { id: small.id })).tracks === smallBefore + 1;
    await go("playlist", { playlistId: big.id });
    await app.until("document.querySelectorAll('.pl-page .tm-row[id^=pl-row-]').length > 8", 20_000);
    const before2 = await order();
    results.drag.reorderShown = await drag("#pl-row-0", "#pl-row-2", { shotName: "drag-reorder-line" });
    const after2 = await order();
    results.drag.reordered = after2[0] === before2[1] && after2.includes(before2[0]) && after2[0] !== before2[0];
    // put it back
    await app.invoke("playlist_move", { id: big.id, from: [after2.indexOf(before2[0])], to: 0 });

    // ---------- dark and RTL ----------
    await go("favorites");
    await app.until("!!document.querySelector('.fv-overview')", 20_000);
    // ---------- dark and RTL ----------
    await prefs({ theme: "dark" });
    await app.sleep(800);
    await settleArt();
    await shot("08-favorites-1440-dark");
    await prefs({ theme: "light", lang: "ar" });
    await go("playlist", { playlistId: big.id });
    await app.until("document.querySelectorAll('.pl-page .tm-row[id^=pl-row-]').length > 8", 20_000);
    await settleArt();
    await shot("09-playlist-1440-rtl");
    await prefs({ lang: "en" });
  }
} catch (e) {
  results.error = String(e);
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  app.close();
}
