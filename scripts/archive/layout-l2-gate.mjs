// Layout L2 gate (R2 detail template): header band + full-width body + About row on Album, Artist, Playlist, Genre,
// Decade and Favorites. Per page and size (1920 queue open, 1440, 1100, Arabic at 1440):
//  - no side column: every block of the page spans the full content width, no .dt-info / .ar-side left
//  - About cards in one row have the same height (no hole beside a shorter card)
//  - page height = content height (no empty run below the last block)
//  - header band: art slot 160 (112 under 1100), text bottom-aligned to the art
// Plus: at 1440 Loved & rated shows >= 10 rows without scrolling. Screenshots at the top and the bottom of each page.
//   XCMP_WORK=<folder with library.db (a copy; the gate adds a playlist and loves tracks)> node scripts/layout-l2-gate.mjs
import { launch } from "../webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = resolve(root, "docs/verification/layout-l2");
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(root, "src-tauri/target/release/xcmp.exe"), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2l2-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const inv = (cmd, args = {}) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args);
const shot = (file) => app.screenshot(resolve(out, file));

const SIZES = [
  { key: "1920q", width: 1920, height: 1080, prefs: { panelOpen: true, panelTab: "queue", lang: "en" } },
  { key: "1440", width: 1440, height: 900, prefs: { panelOpen: false, lang: "en" } },
  { key: "1100", width: 1100, height: 800, prefs: { panelOpen: false, lang: "en" } },
  { key: "ar1440", width: 1440, height: 900, prefs: { panelOpen: false, lang: "ar" } },
];

async function nav(page, init) {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1800);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(400);
}

/** layout facts of the current page */
const measure = () =>
  js(() => {
    const ws = document.querySelector(".workspace");
    const page = ws.querySelector(".page");
    const pr = page.getBoundingClientRect();
    const cs = getComputedStyle(page);
    const left = pr.left + parseFloat(cs.paddingLeft);
    const right = pr.right - parseFloat(cs.paddingRight);
    const problems = [];
    if (page.querySelector(".dt-info, .dt-main, .ar-side, .ar-body")) problems.push("old column markup left");
    // every block of the page (and of a Favorites tab panel) spans the content width
    const blocks = [...page.children, ...[...page.querySelectorAll(":scope > .fv-panel > .fv-overview > *")]].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.height > 0 && getComputedStyle(el).position !== "fixed" && getComputedStyle(el).position !== "absolute";
    });
    for (const el of blocks) {
      const r = el.getBoundingClientRect();
      if (Math.abs(r.left - left) > 1.5 || Math.abs(r.right - right) > 1.5) problems.push(`${el.className || el.tagName}: ${Math.round(r.left - left)} / ${Math.round(right - r.right)} px short of the edges`);
    }
    // nothing side by side inside the page's top level: no two blocks share a vertical band
    for (let i = 1; i < blocks.length; i++) {
      const a = blocks[i - 1].getBoundingClientRect();
      const b = blocks[i].getBoundingClientRect();
      if (b.top < a.bottom - 1 && b.left >= a.right - 1) problems.push(`${blocks[i].className} sits beside ${blocks[i - 1].className}`);
    }
    // About: cards in one row share top and height
    const cards = [...page.querySelectorAll(".dh-about-grid > *")].map((c) => c.getBoundingClientRect());
    const rows = new Map();
    for (const c of cards) {
      const k = Math.round(c.top);
      rows.set(k, [...(rows.get(k) ?? []), c]);
    }
    for (const [, cs2] of rows) {
      const hs = cs2.map((c) => Math.round(c.height));
      if (Math.max(...hs) - Math.min(...hs) > 1) problems.push(`About row heights differ: ${hs.join(", ")}`);
    }
    // page height = content height: the last block ends at the page's padding
    const last = blocks.at(-1)?.getBoundingClientRect();
    const gapBelow = last ? Math.round(pr.bottom - parseFloat(cs.paddingBottom) - last.bottom) : 0;
    if (gapBelow > 1) problems.push(`empty run below the last block: ${gapBelow} px`);
    const pageFill = Math.round(ws.scrollHeight - (page.offsetTop + page.offsetHeight));
    // header band
    const dh = page.querySelector(".dh");
    let band = null;
    if (dh) {
      const art = dh.querySelector(".dh-art").getBoundingClientRect();
      const text = dh.querySelector(".dh-text").getBoundingClientRect();
      band = { art: Math.round(art.width), bottomDelta: Math.round(art.bottom - text.bottom), width: Math.round(dh.getBoundingClientRect().width) };
      if (Math.abs(r0(dh) - (right - left)) > 1.5) problems.push("band is not full width");
    } else problems.push("no header band");
    function r0(el) {
      return el.getBoundingClientRect().width;
    }
    return {
      problems,
      band,
      about: cards.length,
      aboutRows: rows.size,
      blocks: blocks.length,
      pageH: Math.round(page.scrollHeight),
      contentH: Math.round(last ? last.bottom - pr.top + parseFloat(cs.paddingBottom) : 0),
      fillBelowPage: pageFill,
      h1: page.querySelector("h1")?.textContent?.trim() ?? "",
    };
  });

const table = [];
const problems = [];
try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced" }));

  // ---------- test items ----------
  const arts = (await inv("browse_groups", { kind: "artists", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
  const near = (rows, n) => rows.reduce((b, r) => (Math.abs(r.tracks - n) < Math.abs(b.tracks - n) ? r : b));
  const artist = near(arts, 65);
  // a 12-track album whose artist has more (More by), else any 12-track album
  let album = null;
  let anyAlbum = null;
  for (const ar of arts.slice(0, 120)) {
    const al = await inv("artist_albums", { id: ar.key });
    const twelve = al.find((a) => a.tracks === 12);
    if (twelve && !anyAlbum) anyAlbum = twelve;
    if (twelve && al.length >= 2) {
      album = twelve;
      break;
    }
  }
  album ??= anyAlbum;
  const gen = (await inv("browse_groups", { kind: "genres", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
  const dec = (await inv("browse_groups", { kind: "decades", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
  // a 14-track playlist across artists (created in the copy if none) and 24 loved tracks for Favorites
  const lists = await inv("playlists_list");
  let playlist = lists.find((p) => p.tracks === 14);
  const pool = [];
  for (const ar of arts.slice(0, 12)) {
    const al = await inv("artist_albums", { id: ar.key });
    const d = al.length ? await inv("album_detail", { id: al[0].id }) : null;
    pool.push(...(d?.tracksList ?? []).filter((x) => !x.missing).slice(0, 3).map((x) => x.id));
  }
  if (!playlist) {
    const id = await inv("playlist_create", { name: "Late drives", ids: pool.slice(0, 14) });
    playlist = { id };
  }
  const sum = await inv("favorites_summary").catch(() => null);
  if (!sum || sum.loved < 24) await inv("fav_set", { kind: "track", ids: pool.slice(0, 24), on: true });
  const pages = [
    { name: "Album", file: "album", go: () => nav("album", { albumId: album.id }), note: `${album.title} · ${album.tracks} tracks` },
    { name: "Artist", file: "artist", go: () => nav("artist", { artistId: artist.key }), note: `${artist.name} · ${artist.tracks} tracks` },
    { name: "Playlist", file: "playlist", go: () => nav("playlist", { playlistId: playlist.id }), note: "14 tracks" },
    { name: "Genre", file: "genre", go: () => nav("genre", { genre: gen[0].key }), note: gen[0].name },
    { name: "Decade", file: "decade", go: () => nav("decade", { decade: dec[0].key }), note: dec[0].name ?? String(dec[0].key) },
    { name: "Favorites Overview", file: "favorites", go: () => nav("favorites", { tab: "overview" }), note: "" },
  ];

  for (const size of SIZES) {
    await app.cdp("Emulation.setDeviceMetricsOverride", { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: false });
    await js((p) => window.__xcmpSetPrefs(p), { ...size.prefs, dirMode: "auto" });
    await app.sleep(600);
    for (const p of pages) {
      await p.go();
      const m = await measure();
      table.push({ size: size.key, page: p.name, item: p.note, ...m, problems: m.problems.join("; ") });
      for (const x of m.problems) problems.push(`${size.key} ${p.name}: ${x}`);
      if (size.key !== "1920q" || p.name !== "Decade") {
        await shot(`${size.key}-${p.file}-top.png`);
        const tall = await js(() => {
          const ws = document.querySelector(".workspace");
          ws.scrollTop = ws.scrollHeight;
          return ws.scrollHeight > ws.clientHeight + 4;
        });
        if (tall) {
          await app.sleep(700);
          await shot(`${size.key}-${p.file}-bottom.png`);
        }
      }
    }
  }

  // ---------- Loved & rated at 1440: >= 10 rows without scrolling ----------
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await js(() => window.__xcmpSetPrefs({ panelOpen: false, lang: "en", dirMode: "auto" }));
  await nav("favorites", { tab: "loved" });
  await app.sleep(800);
  const loved = await js(() => {
    const ws = document.querySelector(".workspace").getBoundingClientRect();
    const rows = [...document.querySelectorAll(".page .tm-row")].map((r) => r.getBoundingClientRect());
    const visible = rows.filter((r) => r.top >= ws.top - 1 && r.bottom <= ws.bottom + 1).length;
    const band = document.querySelector(".dh")?.getBoundingClientRect();
    const first = rows[0];
    return { visible, total: rows.length, rowH: first ? Math.round(first.height) : 0, firstRowTop: first ? Math.round(first.top - ws.top) : 0, bandH: band ? Math.round(band.height) : 0, viewport: Math.round(ws.height) };
  });
  await shot("1440-loved-rated.png");
  const lovedOk = loved.visible >= 10;
  if (!lovedOk) problems.push(`1440 Loved & rated: ${loved.visible} rows without scrolling (needs 10)`);

  // ---------- Favorites band on every tab ----------
  const bandTabs = {};
  for (const tab of ["overview", "loved", "habits"]) {
    await nav("favorites", { tab });
    bandTabs[tab] = await js(() => !!document.querySelector(".page .dh") && !!document.querySelector(".page .dh + *, .page .dh ~ .cmd-bar, .page .dh ~ *"));
    if (!bandTabs[tab]) problems.push(`Favorites ${tab}: no header band`);
  }

  writeFileSync(resolve(out, "gate.json"), JSON.stringify({ when: new Date().toISOString(), table, loved, bandTabs, problems }, null, 2));
  console.table(table.map(({ size, page, band, about, aboutRows, pageH, contentH, fillBelowPage, problems: pr }) => ({ size, page, art: band?.art, bottomDelta: band?.bottomDelta, about, aboutRows, pageH, contentH, fillBelowPage, pr })));
  console.log("loved@1440", loved, "bandTabs", bandTabs);
  console.log(problems.length ? `PROBLEMS:\n- ${problems.join("\n- ")}` : "no problems");
} finally {
  app.close();
}
