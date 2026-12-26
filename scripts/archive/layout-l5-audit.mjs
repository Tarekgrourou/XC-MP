// Layout L5 sweep audit: every page × 1920 queue open · 1440 · 1100 (queue closed) · Arabic 1440. Screenshot each and
// measure R1 / R5: page padding, header height, header → bar, bar (48 tall, one line, raised, radius lg), bar →
// content, section → section, section title → content, horizontal overflow. Writes audit.json + PNGs.
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] [XCMP_ONLY=<regex>] node scripts/layout-l5-audit.mjs
import { launch } from "../webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/layout-after");
const only = process.env.XCMP_ONLY ? new RegExp(process.env.XCMP_ONLY) : null;
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(root, "src-tauri/target/release/xcmp.exe"), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2l5-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const inv = (cmd, args = {}) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args);
async function nav(page, init, prefs) {
  if (prefs) await js((p) => window.__xcmpSetPrefs(p), prefs);
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1800);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(400);
}

/** R1 / R5 measures of the current page */
const measure = () =>
  js(() => {
    const css = (n) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n));
    const ws = document.querySelector(".workspace");
    const page = document.querySelector(".workspace .page");
    if (!page) return { error: "no .page" };
    const W = ws.getBoundingClientRect();
    const P = page.getBoundingClientRect();
    const ps = getComputedStyle(page);
    const kids = [...page.children].filter((c) => c.getBoundingClientRect().height > 0 && getComputedStyle(c).position !== "absolute" && getComputedStyle(c).position !== "fixed");
    const label = (el) => (el.className && typeof el.className === "string" ? el.className.split(" ").filter(Boolean).slice(0, 2).join(".") : el.tagName.toLowerCase());
    const blocks = kids.map((c) => {
      const r = c.getBoundingClientRect();
      return { el: label(c), top: Math.round(r.top - P.top), h: Math.round(r.height) };
    });
    const gaps = [];
    for (let i = 1; i < kids.length; i++) {
      const a = kids[i - 1].getBoundingClientRect();
      const b = kids[i].getBoundingClientRect();
      gaps.push({ between: `${blocks[i - 1].el} → ${blocks[i].el}`, px: Math.round(b.top - a.bottom) });
    }
    const bar = page.querySelector(".cmdbar, .cmd-bar, [class*='cmdbar']:not(.cmdbar-stick)") ?? null;
    const barInfo = bar
      ? (() => {
          const s = getComputedStyle(bar);
          const r = bar.getBoundingClientRect();
          const items = [...bar.querySelectorAll("button, input, [role=tab], [role=radio]")].filter((x) => x.getBoundingClientRect().width > 0);
          const tops = new Set(items.map((x) => Math.round(x.getBoundingClientRect().top / 8)));
          return { el: label(bar), h: Math.round(r.height), bg: s.backgroundColor, radius: s.borderRadius, lines: tops.size, overflow: bar.scrollWidth > bar.clientWidth + 1 };
        })()
      : null;
    const head = page.querySelector(".page-header, .ph, .dh, header");
    const titles = [...page.querySelectorAll("section h2, .section-head h2, .dt-section-head h2")].slice(0, 6).map((h) => {
      const sec = h.closest("section") ?? h.parentElement;
      const headEl = h.closest(".section-head, .dt-section-head, .ho-head") ?? h;
      const next = headEl.nextElementSibling;
      return next ? { title: h.textContent.trim().slice(0, 28), px: Math.round(next.getBoundingClientRect().top - headEl.getBoundingClientRect().bottom) } : null;
    }).filter(Boolean);
    return {
      tokens: { page: css("--gap-page"), headerBar: css("--gap-header-bar"), barContent: css("--gap-bar-content"), section: css("--gap-section"), sectionTitle: css("--gap-section-title"), titlebar: css("--titlebar-h") },
      pad: { start: Math.round(P.left - W.left), top: Math.round(P.top - W.top), padStart: ps.paddingInlineStart, padTop: ps.paddingTop, padEnd: ps.paddingInlineEnd },
      header: head ? { el: label(head), h: Math.round(head.getBoundingClientRect().height) } : null,
      bar: barInfo,
      blocks,
      gaps,
      titles,
      hOverflow: ws.scrollWidth > ws.clientWidth + 1,
    };
  });

const results = [];
try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  const arts = (await inv("browse_groups", { kind: "artists", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
  let artistId = 0;
  let albumId = 0;
  for (const ar of arts.slice(0, 40)) {
    const al = await inv("artist_albums", { id: ar.key });
    if (al.length >= 3) {
      artistId = ar.key;
      albumId = al[0].id;
      break;
    }
  }
  const gen = (await inv("browse_groups", { kind: "genres", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
  const dec = (await inv("browse_groups", { kind: "decades", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
  const playlist = (await inv("playlists_list")).filter((p) => p.tracks > 0).sort((a, b) => b.tracks - a.tracks)[0];
  const PAGES = [
    { id: "home", go: () => nav("home") },
    { id: "browse-songs", go: () => nav("browse", { tab: "songs" }) },
    { id: "browse-artists", go: () => nav("browse", { tab: "artists" }) },
    { id: "browse-genres", target: "S1", go: () => nav("browse", { tab: "genres" }) },
    { id: "browse-decades", target: "S2", go: () => nav("browse", { tab: "decades" }) },
    { id: "albums-grid", go: () => nav("albums", undefined, { albumsView: "grid" }) },
    { id: "albums-list", go: () => nav("albums", undefined, { albumsView: "list" }) },
    { id: "albums-split", go: () => nav("albums", undefined, { albumsView: "split" }) },
    { id: "playlists", go: () => nav("playlists") },
    { id: "album", target: "S3", go: () => nav("album", { albumId }) },
    { id: "artist", target: "S4", go: () => nav("artist", { artistId }) },
    { id: "playlist", target: "S5", go: () => nav("playlist", { playlistId: playlist.id }) },
    { id: "genre", target: "S6", go: () => nav("genre", { genre: gen[0].key }) },
    { id: "decade", go: () => nav("decade", { decade: dec[0].key }) },
    { id: "favorites-overview", target: "S7", go: () => nav("favorites", { tab: "overview" }) },
    { id: "favorites-loved", go: () => nav("favorites", { tab: "loved" }) },
    { id: "favorites-habits", go: () => nav("favorites", { tab: "habits" }) },
  ];
  const VARIANTS = [
    { id: "1920q", w: 1920, h: 1080, prefs: { panelOpen: true, lang: "en", dirMode: "auto" } },
    { id: "1440", w: 1440, h: 900, prefs: { panelOpen: false, lang: "en", dirMode: "auto" } },
    { id: "1100", w: 1100, h: 800, prefs: { panelOpen: false, lang: "en", dirMode: "auto" } },
    { id: "ar1440", w: 1440, h: 900, prefs: { panelOpen: false, lang: "ar", dirMode: "auto" } },
  ];
  await js(() => window.__xcmpSetPrefs({ theme: "light", density: "default" }));
  for (const v of VARIANTS) {
    await app.cdp("Emulation.setDeviceMetricsOverride", { width: v.w, height: v.h, deviceScaleFactor: 1, mobile: false });
    await js((p) => window.__xcmpSetPrefs(p), v.prefs);
    await app.sleep(600);
    for (const p of PAGES) {
      if (only && !only.test(`${p.id}-${v.id}`)) continue;
      await p.go();
      const m = await measure();
      const file = `${p.id}-${v.id}.png`;
      await app.screenshot(resolve(out, file));
      results.push({ page: p.id, variant: v.id, target: p.target, file, ...m });
    }
  }
  await js(() => window.__xcmpSetPrefs({ lang: "en", panelOpen: false, albumsView: "grid" }));
  writeFileSync(resolve(out, "audit.json"), JSON.stringify(results, null, 2));
  console.log(`${results.length} page shots`);
} finally {
  await app.close();
}
