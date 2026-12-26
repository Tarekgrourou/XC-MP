// Layout L2 click check (pages moved onto the R2 template), real mouse and key events:
//  - right-click a track row on Album, Playlist, Artist and Loved & rated: the menu has "Remove from library…"
//  - right-click an album card (Albums grid, Album "More by", Artist discography): "Remove album from library…"
//  - Playlist band: click the name → rename field, type, Enter; ⋯ → Edit description → field, type, Enter
// (album-card preview / ▶ / double-click: scripts/layout-l1-3-fix2-gate.mjs with XCMP_ONLY)
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] node scripts/layout-l2-click-check.mjs
import { launch } from "../webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/layout-l2");
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(root, "src-tauri/target/release/xcmp.exe"), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2l2c-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const inv = (cmd, args = {}) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args);
const mouse = (type, p, button = "left", clickCount = 1) => app.cdp("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button, buttons: type === "mousePressed" ? (button === "right" ? 2 : 1) : 0, clickCount });
const click = async (p, button = "left") => {
  await mouse("mouseMoved", p);
  await mouse("mousePressed", p, button);
  await mouse("mouseReleased", p, button);
};
const key = async (k, code, vk, text) => {
  await app.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, ...(text ? { text } : {}) });
  await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
};
const type = (text) => app.cdp("Input.insertText", { text });
async function nav(page, init) {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1800);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
}
/** centre of the nth element matching sel, scrolled into view */
const point = (sel, nth = 0) =>
  js(
    (sel, nth) => {
      const el = document.querySelectorAll(sel)[nth];
      if (!el) return null;
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x + Math.min(r.width / 2, 120)), y: Math.round(r.y + r.height / 2) };
    },
    sel,
    nth,
  );
const menuItems = () => js(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"], [role="menu"] [role="menuitemcheckbox"]')].map((m) => m.textContent.trim()));

const table = [];
const problems = [];
const record = (check, where, ok, detail = "") => {
  table.push({ check, where, ok, detail });
  if (!ok) problems.push(`${check} · ${where}: ${detail}`);
};

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, albumsView: "grid" }));
  const arts = (await inv("browse_groups", { kind: "artists", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
  let albumId = 0;
  let artistId = 0;
  for (const ar of arts.slice(0, 40)) {
    const al = await inv("artist_albums", { id: ar.key });
    if (al.length >= 2) {
      albumId = al[0].id;
      artistId = ar.key;
      break;
    }
  }
  const playlist = (await inv("playlists_list")).find((p) => p.tracks > 0);

  // ---------- right-click menus ----------
  const rightClick = async (check, where, go, sel, want) => {
    await go();
    await app.until(`!!document.querySelector(${JSON.stringify(sel)})`, 15_000).catch(() => {});
    await app.sleep(400);
    const p = await point(sel);
    if (!p) return record(check, where, false, `nothing matches ${sel}`);
    await click(p, "right");
    await app.sleep(500);
    const items = await menuItems();
    record(check, where, items.includes(want), items.includes(want) ? `"${want}" in a ${items.length}-item menu` : `menu: ${items.join(" | ") || "(none)"}`);
    await key("Escape", "Escape", 27);
    await app.sleep(200);
  };
  const track = "Remove from library…";
  const album = "Remove album from library…";
  await rightClick("Track menu", "Album", () => nav("album", { albumId }), ".page .tl-row:not(.tl-head)", track);
  await rightClick("Track menu", "Playlist", () => nav("playlist", { playlistId: playlist.id }), ".page .tm-row:not(.tm-skeleton)", track);
  await rightClick("Track menu", "Artist", () => nav("artist", { artistId }), ".page .ar-trow", track);
  await rightClick("Track menu", "Loved & rated", () => nav("favorites", { tab: "loved" }), ".page .tm-row:not(.tm-skeleton)", track);
  await rightClick("Album-card menu", "Albums grid", () => nav("albums"), ".page .al-card:not(.al-card-skel) .box-text", album);
  await rightClick("Album-card menu", "Album More by", () => nav("album", { albumId }), ".page .al-sgrid .al-card:not(.al-card-skel) .box-text", album);
  await rightClick("Album-card menu", "Artist discography", () => nav("artist", { artistId }), ".page .al-sgrid .al-card:not(.al-card-skel) .box-text", album);

  // ---------- playlist band: rename and description ----------
  await nav("playlist", { playlistId: playlist.id });
  const before = await inv("playlist_detail", { id: playlist.id });
  {
    await click(await point(".page .dh .pl-name"));
    await app.sleep(400);
    const field = await js(() => document.activeElement?.getAttribute("aria-label") ?? "");
    await key("a", "KeyA", 65); // the field selects its text on open; typing replaces it
    await js(() => document.execCommand("selectAll"));
    await type("L2 rename check");
    await key("Enter", "Enter", 13, "\r");
    await app.sleep(700);
    const h1 = await js(() => document.querySelector(".page .dh h1")?.textContent?.trim() ?? "");
    const saved = (await inv("playlist_detail", { id: playlist.id })).name;
    const ok = field === "Playlist name" && h1 === "L2 rename check" && saved === "L2 rename check";
    record("Playlist rename", "band name button", ok, `field "${field}", title "${h1}", saved "${saved}"`);
  }
  {
    await click(await point('.page .dh [aria-haspopup="menu"][aria-label="More"], .page .dh .dh-actions [aria-haspopup="menu"]'));
    await app.sleep(400);
    const items = await menuItems();
    const at = await js(() => {
      const m = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((x) => x.textContent.trim() === "Edit description");
      if (!m) return null;
      const r = m.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    });
    if (!at) record("Playlist description", "band ⋯ menu", false, `menu: ${items.join(" | ")}`);
    else {
      await click(at);
      await app.sleep(400);
      const field = await js(() => document.activeElement?.getAttribute("aria-label") ?? "");
      await js(() => document.execCommand("selectAll"));
      await type("Night drives, check");
      await key("Enter", "Enter", 13, "\r");
      await app.sleep(700);
      const shown = await js(() => document.querySelector(".page .dh .pl-desc")?.textContent?.trim() ?? "");
      const saved = (await inv("playlist_detail", { id: playlist.id })).description ?? "";
      const ok = field === "Playlist description" && shown === "Night drives, check" && saved === "Night drives, check";
      record("Playlist description", "band ⋯ → Edit description", ok, `field "${field}", shown "${shown}", saved "${saved}"`);
    }
  }
  await inv("playlist_rename", { id: playlist.id, name: before.name, description: before.description ?? null });

  writeFileSync(resolve(out, "click-check.json"), JSON.stringify({ when: new Date().toISOString(), table, problems }, null, 2));
  console.table(table);
  console.log(problems.length ? `PROBLEMS:\n- ${problems.join("\n- ")}` : "no problems");
} finally {
  app.close();
}
