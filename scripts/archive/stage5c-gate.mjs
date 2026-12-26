// Stage 5C gate: Home (01), Artists (06), Artist detail (07), sidebar Artists tree, Lyrics tab, against the real
// backend (release bench app, throwaway database with seeded play history).
//   node scripts/stage5c-gate.mjs <db> <artistId> <featuredOnlyArtistId> <lrcTrackId> <noLyricsTrackId>
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const out = resolve(root, "docs/verification/stage-5c");
mkdirSync(out, { recursive: true });
const [dbPath, artistId, featuredId, lrcId, plainId] = process.argv.slice(2).map((x, i) => (i === 0 ? x : Number(x)));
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
const inv = (cmd, args) => app.invoke(cmd, args);
const settleArt = () => app.until("![...document.querySelectorAll('.xc-art')].some(a => a.dataset.state === 'loading')", 20_000).catch(() => {});
const key = (k, extra = {}) => js((k, extra) => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...extra })), k, extra);

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.until("!/Scanning/.test(document.querySelector('.tb-health')?.innerText ?? '')", 120_000).catch(() => {});
  await prefs({ theme: "light", lang: "en", panelOpen: true, panelTab: "queue", artistsSort: "name", artistsDir: 1 });
  await size(1440, 900);

  // ---------- numbers through IPC ----------
  results.ipc = await js(async (aid) => {
    const inv = window.__TAURI_INTERNALS__.invoke;
    const time = async (f, n = 10) => {
      const ms = [];
      for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        await f();
        ms.push(performance.now() - t0);
      }
      ms.sort((a, b) => a - b);
      return { p50: +ms[Math.floor(n / 2)].toFixed(2), max: +ms[n - 1].toFixed(2) };
    };
    return {
      home: await time(() => inv("home_data")),
      artistsName: await time(() => inv("artists_query", { sort: "name", dir: 1, filter: "", blockStart: 0, n: 200 })),
      artistsPlays: await time(() => inv("artists_query", { sort: "plays", dir: -1, filter: "", blockStart: 0, n: 200 })),
      artistsFilter: await time(() => inv("artists_query", { sort: "name", dir: 1, filter: "har", blockStart: 0, n: 200 })),
      artistDetail: await time(() => inv("artist_detail", { id: aid })),
      artistAlbums: await time(() => inv("artist_albums", { id: aid })),
    };
  }, artistId);

  // ---------- 01 Home ----------
  await go("home");
  await app.until("!!document.querySelector('.ho-section')", 20_000);
  await settleArt();
  results.home = await js(() => [...document.querySelectorAll(".ho-cont .ho-eyebrow, .ho-section h2")].map((e) => e.textContent));
  await shot("01-home-1440-light");
  await size(1100, 700);
  await settleArt();
  await shot("01-home-1100-light");
  await size(1440, 900);

  // ---------- 06 Artists + keyboard ----------
  await go("artists");
  await app.until("document.querySelectorAll('.ar-row:not(.ar-row-skel)').length > 8", 20_000);
  await shot("06-artists-1440-light");
  await js(() => document.querySelector('[data-artist-index="0"]').focus());
  await key("ArrowDown");
  await app.sleep(200);
  await key("m");
  await app.sleep(800);
  results.artistsKeyboard = { afterM: await js(() => document.activeElement?.getAttribute("aria-label")) };
  await key("Enter");
  await app.sleep(1200);
  results.artistsKeyboard.enterOpens = await js(() => document.querySelector("h1")?.textContent);

  // ---------- 07 Artist detail (own albums) and a featured-only artist ----------
  await go("artist", { artistId });
  await app.until("!!document.querySelector('.ar-head')", 10_000);
  await settleArt();
  results.artist = await js(() => ({
    name: document.querySelector("h1")?.textContent,
    counts: document.querySelector(".ar-counts")?.textContent,
    years: [...document.querySelectorAll(".ar-year-head")].map((e) => e.textContent),
    list: document.querySelector("#ar-top")?.textContent,
    rows: document.querySelectorAll(".tl-compact [data-tl-row]").length,
  }));
  await shot("07-artist-1440-light");
  await go("artist", { artistId: featuredId });
  await app.until("!!document.querySelector('.ar-head')", 10_000);
  results.featuredOnly = await js(() => ({ name: document.querySelector("h1")?.textContent, counts: document.querySelector(".ar-counts")?.textContent, discography: !!document.querySelector("#ar-disc"), list: document.querySelector("#ar-top")?.textContent }));
  await shot("07-artist-featured-only");

  // ---------- sidebar Artists tree ----------
  await js(() => document.querySelector(".lib-tree .tree-toggle")?.click());
  await app.until("!!document.querySelector('.lib-tree [aria-level=\"2\"]')", 5000);
  await js(() => document.querySelector('.lib-tree [aria-level="1"]').focus());
  await key("ArrowRight");
  await app.sleep(300);
  results.tree = { focusLevelAfterRight: await js(() => document.activeElement?.getAttribute("aria-level")) };
  await key("ArrowLeft");
  await app.sleep(300);
  results.tree.focusLevelAfterLeft = await js(() => document.activeElement?.getAttribute("aria-level"));
  results.tree.rowsInDom = await js(() => document.querySelectorAll(".lib-tree [role=treeitem]").length);
  await shot("sidebar-artists-tree");
  const letter = await js(() => {
    const letters = document.querySelectorAll(".az-rail .az-letter");
    const target = letters[Math.floor(letters.length / 2)];
    target.click();
    return target.textContent.trim();
  });
  await app.sleep(500);
  results.tree.rail = await js((letter) => {
    const tree = document.querySelector(".lib-tree");
    const heading = [...tree.querySelectorAll(".lib-letter")].find((e) => e.textContent.trim() === letter);
    return {
      letter,
      offset: heading ? Math.round(heading.getBoundingClientRect().top - tree.getBoundingClientRect().top) : null,
      end: Math.abs(tree.scrollHeight - tree.clientHeight - tree.scrollTop) <= 2,
    };
  }, letter);
  assert(results.tree.rail.offset !== null && (Math.abs(results.tree.rail.offset) <= 2 || results.tree.rail.end),
    "The sidebar rail should bring the heading to the top or reach the natural scroll limit");

  // ---------- Lyrics: timed, then a track without lyrics ----------
  await inv("player_set_volume", { volume: 0, muted: true });
  await inv("player_play_ids", { ids: [lrcId], index: 0, name: "Gate" });
  await app.sleep(800);
  await inv("player_seek", { ms: 15500 });
  await prefs({ panelTab: "lyrics" });
  await app.until("!!document.querySelector('.lyr-line[data-state=\"on\"]')", 10_000);
  await app.sleep(1500);
  results.lyrics = { active: await js(() => document.querySelector('.lyr-line[data-state="on"]')?.textContent), caption: await js(() => document.querySelector(".lyr-caption")?.textContent) };
  await shot("lyrics-synced");
  await inv("player_play_ids", { ids: [plainId], index: 0, name: "Gate" });
  await app.until("!!document.querySelector('.rp-empty') || !!document.querySelector('.lyr-plain')", 10_000);
  results.lyrics.otherTrack = await js(() => document.querySelector(".rp-empty .t-heading")?.textContent ?? "plain text");
  await shot("lyrics-empty");
  await inv("player_set_paused", { paused: true });
  await prefs({ panelTab: "queue" });

  // ---------- dark (Home) and RTL (artist page with the lyrics tab) ----------
  await prefs({ theme: "dark" });
  await go("home");
  await app.until("!!document.querySelector('.ho-section')", 20_000);
  await settleArt();
  await shot("01-home-1440-dark");
  await prefs({ theme: "light", lang: "ar" });
  await go("artist", { artistId });
  await app.until("!!document.querySelector('.ar-head')", 10_000);
  await settleArt();
  await shot("07-artist-1440-rtl");
  await prefs({ lang: "en" });
} catch (e) {
  results.error = String(e);
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  app.close();
}
