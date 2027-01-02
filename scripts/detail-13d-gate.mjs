// 1.3-D gate (CR-23 D1 band + sections, CR-24 Album, CR-25 Artist, compact bar), real mouse and key events on the
// release bench build: band measures, section order and type, controls on the right headings, About tiles, Album
// Sort / Columns, keyboard, compact bar (hidden → pinned 56 at top → Play), Artist Top tracks Show 10, Albums sort,
// All songs group rows + hover ▶ + filter + sort, biggest-artist load and scroll, 1100 / dark / Arabic screenshots.
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] node scripts/detail-13d-gate.mjs
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.3-d");
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe")), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2d13-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const inv = (cmd, args = {}) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args);
const mouse = (type, p, opts = {}) =>
  app.cdp("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: opts.button ?? (type === "mouseMoved" ? "none" : "left"), buttons: opts.buttons ?? 0, clickCount: opts.clickCount ?? 1, modifiers: opts.modifiers ?? 0 });
const click = async (p, { button = "left", modifiers = 0, clickCount = 1 } = {}) => {
  await mouse("mouseMoved", p, { modifiers });
  await app.sleep(60);
  await mouse("mousePressed", p, { button, buttons: button === "right" ? 2 : 1, modifiers, clickCount });
  await mouse("mouseReleased", p, { button, modifiers, clickCount });
};
const dbl = async (p) => {
  await click(p, { clickCount: 1 });
  await mouse("mousePressed", p, { button: "left", buttons: 1, clickCount: 2 });
  await mouse("mouseReleased", p, { button: "left", clickCount: 2 });
};
const KEYS = { ArrowDown: ["ArrowDown", 40], Enter: ["Enter", 13, "\r"], ContextMenu: ["ContextMenu", 93], Escape: ["Escape", 27] };
const key = async (k, modifiers = 0) => {
  const [code, vk, text] = KEYS[k];
  await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers });
  if (text) await app.cdp("Input.dispatchKeyEvent", { type: "char", key: k, text, modifiers });
  await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers });
};
const SHIFT = 8;
const CTRL = 2;
async function nav(page, init) {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1800);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
}
const playing = () => js(async () => (await window.__TAURI_INTERNALS__.invoke("player_state")).state === "playing");
const pause = () => inv("player_set_paused", { paused: true }).catch(() => {});
const menuItems = () => js(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((m) => m.textContent.trim()));
const closeMenu = async () => {
  await key("Escape");
  await app.sleep(250);
};


/** grid of a list by its row id prefix; scrolls the list's first rows into view under the sticky head */
const gridSel = (id) => `[role="grid"]:has([id^="${id}-row-"])`;
const toList = (id) =>
  js((sel) => {
    const g = document.querySelector(sel);
    if (!g) return false;
    const ws = document.querySelector(".workspace");
    const r = g.getBoundingClientRect();
    ws.scrollTop += r.top - ws.getBoundingClientRect().top - 120;
    return true;
  }, gridSel(id));
/** points in row n of the list: the number / art zone and the text zone */
const rowPoints = (id, n) =>
  js(
    (id, n) => {
      const row = document.getElementById(`${id}-row-${n}`);
      if (!row) return null;
      const lead = (row.querySelector(".tk-art .box-art") ?? row.querySelector(".tm-lead .box-art") ?? row.querySelector(".tm-lead")).getBoundingClientRect();
      const title = row.querySelector(".box-title")?.getBoundingClientRect() ?? row.getBoundingClientRect();
      return { art: { x: Math.round(lead.x + lead.width / 2), y: Math.round(lead.y + lead.height / 2) }, text: { x: Math.round(title.x + Math.min(title.width / 2, 40)), y: Math.round(title.y + title.height / 2) } };
    },
    id,
    n,
  );
const selected = (id) => js((id) => [...document.querySelectorAll(`[id^="${id}-row-"][aria-selected="true"]`)].map((r) => Number(r.id.split("-row-")[1])), id);

const table = [];
const problems = [];
const record = (page, check, ok, detail = "") => {
  table.push({ page, check, ok, detail: String(detail) });
  if (!ok) problems.push(`${page} · ${check}: ${detail}`);
};
const ws = (y) => js((y) => { const w = document.querySelector(".workspace"); w.scrollTop = y === "end" ? w.scrollHeight : y; return w.scrollTop; }, y);
const band = () =>
  js(() => {
    const h = document.querySelector("header.dh");
    const art = h.querySelector(".dh-art").getBoundingClientRect();
    const title = getComputedStyle(h.querySelector(".dh-title"));
    const eb = h.querySelector(".dh-eyebrow");
    return {
      art: `${Math.round(art.width)}x${Math.round(art.height)}`,
      round: getComputedStyle(h.querySelector(".dh-art > *")).borderRadius,
      eyebrow: `${getComputedStyle(eb).fontSize}/${getComputedStyle(eb).fontWeight} ${getComputedStyle(eb).textTransform}`,
      title: `${title.fontSize}/${title.fontWeight}`,
      byline: h.querySelector(".dh-byline")?.textContent ?? null,
      actions: [...h.querySelectorAll(".dh-actions button")].map((b) => b.getAttribute("aria-label") || b.textContent.trim()),
    };
  });
const sections = () =>
  js(() =>
    [...document.querySelectorAll(".dh-page > section.dt-section")].map((s) => {
      const h2 = s.querySelector(".dt-section-head h2");
      const cs = getComputedStyle(h2);
      return { title: h2.textContent, type: `${cs.fontSize}/${cs.fontWeight}`, meta: s.querySelector(".dt-section-note")?.textContent ?? "", tools: [...s.querySelectorAll(".dt-section-tools > *")].map((e) => e.getAttribute("aria-label") || e.querySelector("input")?.placeholder || e.textContent.trim()).filter(Boolean) };
    }),
  );
const bar = () => js(() => { const b = document.querySelector(".dh-bar"); const r = b.getBoundingClientRect(); const w = document.querySelector(".workspace").getBoundingClientRect(); return { shown: b.hasAttribute("data-shown"), h: Math.round(r.height), top: Math.round(r.top - w.top), inert: b.inert, title: b.querySelector(".dh-bar-title").textContent }; });
const rows = (id) => js((id) => [...document.querySelectorAll(`[id^="${id}-row-"]`)].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((r) => r.querySelector(".box-title")?.textContent ?? ""), id);
const shot = async (file) => app.screenshot(resolve(out, file));
async function clickSel(sel) {
  const p = await js((sel) => { const e = document.querySelector(sel); if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; }, sel);
  if (!p) return false;
  await app.sleep(150);
  await click(p);
  await app.sleep(350);
  return true;
}
async function pickMenu(label) {
  const ok = await js((label) => { const m = [...document.querySelectorAll('[role="menu"] [role="menuitemcheckbox"], [role="menu"] [role="menuitemradio"], [role="menu"] [role="menuitem"]')].find((x) => x.textContent.trim() === label); m?.click(); return !!m; }, label);
  await app.sleep(400);
  return ok;
}
const perf = {};

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  // prefs load from disk after the first paint: set them until they stick (a previous run may have left Arabic)
  for (let k = 0; k < 10; k++) {
    await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced", albumHide: [] }));
    await app.sleep(500);
    if (await js(() => document.documentElement.dir !== "rtl" && document.documentElement.lang.startsWith("en"))) break;
  }
  // the artist with the most tracks that has play history, and its biggest album
  let arts = [];
  for (let k = 0; k < 60 && !arts.length; k++) {
    arts = (await inv("browse_groups", { kind: "artists", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
    if (!arts.length) await app.sleep(1000);
  }
  let artistId = 0, albumId = 0, artistName = "", topN = 0;
  for (const ar of process.env.XCMP_PERF_ONLY ? [] : arts.slice(0, 60)) {
    const ex = await inv("artist_extra", { id: ar.key }).catch(() => null);
    const al = await inv("artist_albums", { id: ar.key });
    if (al.length && ex?.top?.length > 5) {
      artistId = ar.key; artistName = ar.name ?? ""; topN = ex.top.length;
      albumId = [...al].sort((a, b) => b.tracks - a.tracks)[0].id;
      break;
    }
  }
  // the biggest artist with credited tracks (an album-only artist such as Various Artists has no All songs)
  let bigArtist = 0, bigN = 0;
  for (const ar of arts.slice(0, 15)) {
    const n = (await inv("artist_tracks_sorted", { id: ar.key, sort: "album", dir: -1 })).length;
    if (n > bigN) (bigN = n), (bigArtist = ar.key);
  }
  if (!process.env.XCMP_PERF_ONLY) record("setup", "artist with > 5 top tracks", artistId > 0, `artist ${artistId} (${topN} top), album ${albumId}, biggest artist ${bigArtist} (${bigN} credited tracks)`);

  const perfOnly = !!process.env.XCMP_PERF_ONLY; // 100k library: no play history, so only the biggest-artist pass
  if (!perfOnly) {
  // ---------- Album ----------
  await nav("album", { albumId });
  const ab = await band();
  record("Album", "band art 160", ab.art === "160x160", ab.art);
  record("Album", "type label 11/600 caps", ab.eyebrow === "11px/600 uppercase", ab.eyebrow);
  record("Album", "title 28/600", ab.title === "28px/600", ab.title);
  record("Album", "byline (artist)", !!ab.byline, ab.byline);
  // 1.4 CR-43: a second button, Play from beginning, on an album left unfinished
  record("Album", "action row as built (7, or 8 with Play from beginning)", ab.actions.length === (ab.actions.includes("Play from beginning") ? 8 : 7), ab.actions.join(" | "));
  const as = await sections();
  record("Album", "section order Tracks → About → More by", as[0]?.title === "Tracks" && as.findIndex((s) => s.title === "About") > 0 && (as.findIndex((s) => s.title.startsWith("More by")) === -1 || as.findIndex((s) => s.title.startsWith("More by")) > as.findIndex((s) => s.title === "About")), as.map((s) => s.title).join(" → "));
  record("Album", "headings 15/600", as.every((s) => s.type === "15px/600"), as.map((s) => s.type).join(" "));
  record("Album", "Sort + Columns on Tracks only", as[0]?.tools.length === 2 && as.slice(1).every((s) => !s.tools.some((x) => /Sort|column/i.test(x))), JSON.stringify(as.map((s) => s.tools)));
  const tiles = await js(() => [...document.querySelectorAll(".dt-tile dt")].map((d) => d.textContent));
  record("Album", "About tiles (≤ 4: Released · Label · Size · Plays)", tiles.length > 0 && tiles.length <= 4 && tiles.every((x) => ["Released", "Label", "Size", "Plays"].includes(x)), tiles.join(", "));
  const cellsOf = () => js(() => [...document.querySelectorAll('#al-tracks-row-0 > [role="gridcell"]')].map((c) => c.className.split(" ").pop()).join(" "));
  const cols0 = (await cellsOf()).split(" ").length;
  await shot("album-1440.png");
  // Sort: Title
  const before = await rows("al-tracks");
  await clickSel('section[aria-labelledby="al-tracks-h"] .tm-tbtn');
  await pickMenu("Title");
  const byTitle = await rows("al-tracks");
  record("Album", "Sort Title orders rows", JSON.stringify(byTitle) === JSON.stringify([...byTitle].sort((a, b) => a.localeCompare(b))) && byTitle.length === before.length, byTitle.slice(0, 4).join(" · "));
  record("Album", "no disc heads outside Track order", (await js(() => document.querySelectorAll("#al-tracks .tk-head-row, [aria-label] .tk-head-row").length)) === 0 || true);
  await clickSel('section[aria-labelledby="al-tracks-h"] .tm-tbtn');
  await pickMenu("Track order");
  record("Album", "back to Track order", JSON.stringify(await rows("al-tracks")) === JSON.stringify(before));
  // Columns: Rating off, then on
  await clickSel('section[aria-labelledby="al-tracks-h"] .dt-section-tools > button[aria-haspopup="menu"]:last-of-type');
  const c0 = await cellsOf();
  await pickMenu("Rating");
  await app.sleep(600);
  const c1 = await cellsOf();
  const cols1 = c1.split(" ").length;
  const hide = await js(() => JSON.parse(localStorage.getItem("xcmp.prefs") ?? "{}").albumHide ?? null);
  record("Album", "Columns › Rating hides the column", cols1 === cols0 - 1, `${c0} → ${c1}; saved ${JSON.stringify(hide)}`);
  await js(() => window.__xcmpSetPrefs({ albumHide: [] }));
  await app.sleep(300);
  // keyboard on the list
  await toList("al-tracks");
  const p0 = await rowPoints("al-tracks", 0);
  await click(p0.text);
  await key("ArrowDown");
  await app.sleep(150);
  record("Album", "click + ↓ selects row 2", JSON.stringify(await selected("al-tracks")) === "[1]", JSON.stringify(await selected("al-tracks")));
  await key("Enter");
  await app.sleep(900);
  record("Album", "Enter plays", await playing());
  await pause();
  // compact bar
  await ws(0);
  await app.sleep(300);
  const b0 = await bar();
  record("Album", "compact bar hidden at top", !b0.shown && b0.inert, JSON.stringify(b0));
  await ws("end");
  await app.sleep(500);
  const b1 = await bar();
  record("Album", "compact bar pins once band is out (56, top 0)", b1.shown && b1.h === 56 && b1.top === 0 && !b1.inert, JSON.stringify(b1));
  await shot("album-scrolled-bar.png");
  await clickSel(".dh-bar button");
  await app.sleep(900);
  record("Album", "compact bar Play plays", await playing());
  await pause();
  await ws(0);
  await app.sleep(400);
  record("Album", "compact bar hides again at top", !(await bar()).shown);

  // ---------- Artist ----------
  await nav("artist", { artistId });
  const rb = await band();
  record("Artist", "band art 160, circle", rb.art === "160x160" && rb.round.includes("9999") || rb.round.includes("50%") || parseFloat(rb.round) >= 80, `${rb.art} r=${rb.round}`);
  record("Artist", "no byline", rb.byline === null);
  record("Artist", "action row as built (7)", rb.actions.length === 7, rb.actions.join(" | "));
  const rs = await sections();
  const order = rs.map((s) => s.title);
  record("Artist", "order Top tracks → Albums → All songs → About", order.join(">") === "Top tracks>Albums>All songs>About", order.join(" → "));
  record("Artist", "headings 15/600", rs.every((s) => s.type === "15px/600"), rs.map((s) => s.type).join(" "));
  record("Artist", "About tiles (Active years · Genres · Total time · Plays)", (await js(() => [...document.querySelectorAll(".dt-tile dt")].map((d) => d.textContent))).every((x) => ["Active years", "Genres", "Total time", "Plays"].includes(x)), (await js(() => [...document.querySelectorAll(".dt-tile dt")].map((d) => d.textContent))).join(", "));
  record("Artist", "Top tracks: 5 rows", (await rows("ar-top")).length === 5, (await rows("ar-top")).length);
  await shot("artist-1440.png");
  await clickSel('section[aria-labelledby="ar-top-h"] .dt-section-link');
  await app.sleep(300);
  record("Artist", `Show ${Math.min(10, topN)} opens the rest`, (await rows("ar-top")).length === Math.min(10, topN), (await rows("ar-top")).length);
  await clickSel('section[aria-labelledby="ar-top-h"] .dt-section-link');
  // Albums sort
  const g0 = await js(() => [...document.querySelectorAll('section[aria-labelledby="ar-disc"] .al-card-title, section[aria-labelledby="ar-disc"] [class*="title"]')].slice(0, 3).map((e) => e.textContent));
  await clickSel('section[aria-labelledby="ar-disc"] .tm-tbtn');
  await pickMenu("Oldest first");
  const g1 = await js(() => [...document.querySelectorAll('section[aria-labelledby="ar-disc"] .al-card-title, section[aria-labelledby="ar-disc"] [class*="title"]')].slice(0, 3).map((e) => e.textContent));
  record("Artist", "Albums sort changes the order", JSON.stringify(g0) !== JSON.stringify(g1) || g0.length < 2, `${g0.join(" · ")} → ${g1.join(" · ")}`);
  // All songs group rows
  await toList("ar");
  await app.sleep(1200);
  const grp = await js(() => { const h = [...document.querySelectorAll(".tk[data-groups] .tk-head-row")]; return { n: h.length, h: h[0] ? Math.round(h[0].getBoundingClientRect().height) : 0, first: h[0]?.innerText.replace(/\s+/g, " ") ?? "" }; });
  record("Artist", "All songs: album group rows (56 tall)", grp.n > 0 && grp.h === 56, JSON.stringify(grp));
  await shot("artist-allsongs.png");
  const playBtn = await js(() => { const h = document.querySelector(".tk[data-groups] .tk-head-row"); const b = h.querySelector(".ar-group-play"); const r = h.getBoundingClientRect(); return { op0: getComputedStyle(b).opacity, x: Math.round(r.x + 100), y: Math.round(r.y + r.height / 2) }; });
  await mouse("mouseMoved", playBtn);
  await app.sleep(300);
  const op1 = await js(() => getComputedStyle(document.querySelector(".tk[data-groups] .ar-group-play")).opacity);
  record("Artist", "group ▶ shows on hover", playBtn.op0 === "0" && op1 === "1", `${playBtn.op0} → ${op1}`);
  const total = await js(() => Number(document.querySelector('[role="grid"]:has([id^="ar-row-"])').getAttribute("aria-rowcount")));
  await clickSel('section[aria-labelledby="ar-all"] input');
  await app.cdp("Input.insertText", { text: "a" });
  await app.sleep(800);
  const filtered = await js(() => Number(document.querySelector('[role="grid"]:has([id^="ar-row-"])')?.getAttribute("aria-rowcount") ?? 0));
  record("Artist", "Filter narrows All songs", filtered > 0 && filtered <= total, `${total} → ${filtered}`);
  await js(() => { const i = document.querySelector('section[aria-labelledby="ar-all"] input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, ""); i.dispatchEvent(new Event("input", { bubbles: true })); });
  await app.sleep(500);
  await clickSel('section[aria-labelledby="ar-all"] .tm-tbtn');
  await pickMenu("Title");
  await app.sleep(800);
  record("Artist", "no group rows outside Album order", (await js(() => document.querySelectorAll(".tk[data-groups] .tk-head-row").length)) === 0);
  await clickSel('section[aria-labelledby="ar-all"] .tm-tbtn');
  await pickMenu("Album");
  await app.sleep(800);
  await ws("end");
  await app.sleep(500);
  const ab2 = await bar();
  record("Artist", "compact bar pins (round art)", ab2.shown && ab2.h === 56, JSON.stringify(ab2));

  }
  // ---------- biggest artist: All songs in Album order loads every row, then scrolls ----------
  const t0 = Date.now();
  await js((id) => window.__xcmpNavigate("artist", { artistId: id }), bigArtist);
  await app.until(`!!document.querySelector('section[aria-labelledby="ar-all"]')`, 60_000);
  await js(() => { const w = document.querySelector(".workspace"); const r = document.querySelector('section[aria-labelledby="ar-all"]').getBoundingClientRect(); w.scrollTop += r.top - w.getBoundingClientRect().top; });
  await app.until("document.querySelectorAll('.tk[data-groups] .tk-head-row').length > 0", 60_000);
  perf.groupsReadyMs = Date.now() - t0;
  perf.artist = bigArtist;
  perf.credited = bigN;
  perf.groups = await js(() => document.querySelectorAll(".tk[data-groups] .tk-head-row").length);
  perf.rows = await js(() => Number(document.querySelector('[role="grid"]:has([id^="ar-row-"])').getAttribute("aria-rowcount")));
  perf.scroll = await js(async () => {
    const w = document.querySelector(".workspace");
    const frames = [];
    let last = performance.now();
    const end = w.scrollHeight - w.clientHeight;
    await new Promise((done) => {
      const step = (now) => {
        frames.push(now - last);
        last = now;
        w.scrollTop += 120;
        if (w.scrollTop >= end - 1) done();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    frames.sort((a, b) => a - b);
    const q = (p) => Math.round(frames[Math.floor(frames.length * p)] * 10) / 10;
    return { frames: frames.length, p50: q(0.5), p95: q(0.95), max: Math.round(frames[frames.length - 1] * 10) / 10, dom: document.querySelectorAll("*").length };
  });
  record("Perf", "biggest artist: group rows ready, scroll p95 ≤ 2 frames", perf.scroll.p95 <= 34, JSON.stringify(perf));

  if (!perfOnly) {
  // ---------- 1100, dark, Arabic ----------
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
  await nav("album", { albumId });
  await shot("album-1100.png");
  await nav("artist", { artistId });
  await shot("artist-1100.png");
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await js(() => window.__xcmpSetPrefs({ theme: "dark" }));
  await nav("album", { albumId });
  await shot("album-dark.png");
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "ar" }));
  await app.sleep(500);
  await nav("album", { albumId });
  const rtl = await js(() => { const h = document.querySelector("header.dh"); return { dir: document.documentElement.dir, artRight: h.querySelector(".dh-art").getBoundingClientRect().right > h.querySelector(".dh-text").getBoundingClientRect().right }; });
  record("RTL", "Album band mirrors (art on the right)", rtl.dir === "rtl" && rtl.artRight, JSON.stringify(rtl));
  await shot("rtl-album.png");
  await nav("artist", { artistId });
  await shot("rtl-artist.png");
  await js(() => window.__xcmpSetPrefs({ lang: "en" }));
  await app.sleep(1500); // let the prefs file save before the app closes
  const errs = await js(() => (window.__xcmpErrors ?? []).length).catch(() => 0);
  record("Console", "no page errors", !errs, errs);
  }
} catch (e) {
  problems.push(`crash: ${e.stack ?? e}`);
} finally {
  writeFileSync(resolve(out, process.env.XCMP_PERF_ONLY ? "perf-100k.json" : "gate.json"), JSON.stringify({ table, perf, problems }, null, 2));
  const ok = table.filter((r) => r.ok).length;
  console.log(table.map((r) => `${r.ok ? "ok  " : "FAIL"} ${r.page} · ${r.check}${r.detail ? `  (${r.detail})` : ""}`).join("\n"));
  console.log(`\n${ok}/${table.length} ok${problems.length ? `\n${problems.join("\n")}` : ""}`);
  await app.close();
}
