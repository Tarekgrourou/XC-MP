// 1.3-P gate (CR-26 Playlist pages, N9) on the release bench build: band meta "Made by you · n tracks · length ·
// edited …", actions Play · Shuffle · Play next · Add to queue + pin + ⋯ with no Sort in the band; Tracks heading
// with "n · length" and Sort · Columns · Filter; artwork rows with "added …"; grip only in Playlist order with no
// filter; the filter narrows the rows and the note; Columns hides Album (persisted); Stats tiles (Most played here
// with plays · Top artist · Quality · Created) and no About row; an empty playlist (glyph tile, only ⋯, A5 empty
// state, drop target); 1100 + panel, dark and Arabic screenshots; console clean.
//   XCMP_WORK=<folder with library.db (a copy) holding playlist 1 with tracks and playlist 2 empty> [XCMP_OUT=<folder>]
//   node scripts/playlists-13p-gate.mjs
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.3-p");
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe")), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2p-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const inv = (cmd, args = {}) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args);
const table = [];
const problems = [];
const record = (page, check, ok, detail = "") => {
  table.push({ page, check, ok, detail: String(detail) });
  if (!ok) problems.push(`${page} · ${check}: ${detail}`);
};
const shot = async (file) => app.screenshot(resolve(out, file));
const size = (w) => app.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
const open = async (id) => {
  await js((id) => window.__xcmpNavigate("playlist", { playlistId: id }), id);
  await app.sleep(1800);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
};
const page = () =>
  js(() => {
    const p = document.querySelector(".pl-page");
    const band = p?.querySelector("header.dh");
    const sec = p?.querySelector("#pl-tracks-h")?.closest("section");
    const rows = [...(p?.querySelectorAll('[role="row"]:not(.tm-head):not(.tk-head-row)') ?? [])];
    const stats = p?.querySelector("#pl-stats")?.closest("section");
    return {
      meta: band?.querySelector(".dh-meta")?.textContent ?? "",
      actions: [...(band?.querySelectorAll(".dh-actions button") ?? [])].map((b) => b.textContent.trim() || b.getAttribute("aria-label")),
      mosaic: !!band?.querySelector(".pl-mosaic"),
      glyph: !!band?.querySelector(".pl-glyph-tile"),
      div: !!band?.querySelector(".dh-div"),
      bandSort: !!band?.querySelector(".pl-sort, .dh-extra"),
      heading: sec?.querySelector("h2")?.textContent ?? null,
      note: sec?.querySelector(".dt-section-note")?.textContent ?? "",
      tools: [...(sec?.querySelectorAll(".dt-section-tools button, .dt-section-tools input") ?? [])].map((b) => (b.tagName === "INPUT" ? `input:${b.placeholder}` : b.textContent.trim() || b.getAttribute("aria-label"))),
      rows: rows.length,
      firstRow: rows[0]?.textContent ?? "",
      firstCells: [...(rows[0]?.querySelectorAll('[role="gridcell"]') ?? [])].map((c) => c.textContent.trim()),
      grips: p?.querySelectorAll(".tk-grip").length ?? 0,
      stats: stats ? [...stats.querySelectorAll(".dt-tile")].map((d) => `${d.querySelector("dt").textContent}=${d.querySelector("dd").textContent}`) : null,
      statsHeading: stats?.querySelector("h2")?.textContent ?? null,
      about: !!p?.querySelector(".dh-about, .pl-qbar"),
      empty: p?.querySelector(".pl-empty") ? { text: p.querySelector(".pl-empty").textContent, drop: p.querySelector(".pl-empty").dataset.drop, btn: p.querySelector(".pl-empty button")?.textContent } : null,
      sideways: (() => {
        const w = document.querySelector(".workspace");
        return w.scrollWidth > w.clientWidth;
      })(),
    };
  });
const setFilter = (v) =>
  js((v) => {
    const el = document.querySelector(".pl-page .dt-section-tools input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, v);
const menuPick = async (opener, label) => {
  await js((o) => [...document.querySelectorAll(".pl-page .dt-section-tools button")].find((b) => (b.textContent.trim() || b.getAttribute("aria-label")).startsWith(o))?.click(), opener);
  await app.sleep(400);
  await js((l) => [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].find((b) => b.textContent.trim().startsWith(l))?.click(), label);
  await app.sleep(1200);
};

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await size(1440);
  for (let k = 0; k < 10; k++) {
    await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced", playlistHide: [] }));
    await app.sleep(500);
    if (await js(() => document.documentElement.dir !== "rtl" && document.documentElement.lang.startsWith("en"))) break;
  }
  const extra = await inv("playlist_extra", { id: 1 });
  const first = (await inv("playlist_rows", { id: 1, start: 0, n: 1 }))[0];
  record("setup", "playlist 1 has tracks and a most played track", !!extra.mostPlayed && !!first, `most played ${extra.mostPlayed?.title} · ${extra.mostPlayed?.plays}`);

  // ---------- band + Tracks ----------
  await open(1);
  const a = await page();
  record("Band", 'meta "Made by you · n tracks · length · edited …"', /^Made by you · \d+ tracks · .*min.* · edited /.test(a.meta), a.meta);
  record("Band", "Play · Shuffle · Play next · Add to queue, pin, ⋯", ["Play", "Shuffle", "Play next", "Add to queue"].every((x) => a.actions.includes(x)) && a.actions.length >= 6, a.actions.join(" | "));
  record("Band", "mosaic, no Sort in the band", a.mosaic && !a.bandSort, `mosaic ${a.mosaic} sort ${a.bandSort}`);
  record("Tracks", 'heading "Tracks" with "n · length"', a.heading === "Tracks" && /^\d+ · \d/.test(a.note), `${a.heading} · ${a.note}`);
  record("Tracks", "Sort (Playlist order) · Columns · Filter on the heading", a.tools[0] === "Sort: Playlist order" && a.tools.includes("Choose columns") && a.tools.some((x) => x.startsWith("input:")), a.tools.join(" | "));
  record("Tracks", 'artwork rows with "added …" (once) and an Album cell', a.rows > 0 && /added (?!added)/.test(a.firstRow) && !a.firstRow.includes("added added") && (!first.album || a.firstCells.includes(first.album)), a.firstCells.join(" | "));
  record("Tracks", "grip in Playlist order", a.grips > 0, a.grips);
  record("Stats", 'heading "Stats", four tiles, plays on Most played', a.statsHeading === "Stats" && a.stats?.length === 4 && /Most played here=.*\d+ plays?/.test(a.stats[0]) && a.stats.some((s) => s.startsWith("Quality=")) && a.stats.some((s) => s.startsWith("Created=")), (a.stats ?? []).join(" | "));
  record("Stats", "no About row", !a.about, a.about);
  await shot("playlist-1440.png");
  await js(() => { const w = document.querySelector(".workspace"); w.scrollTop = w.scrollHeight; });
  await app.sleep(500);
  await shot("playlist-stats-1440.png");
  await js(() => (document.querySelector(".workspace").scrollTop = 0));

  // ---------- filter ----------
  const word = (first.title.match(/[\p{L}\p{N}]{3,}/u) ?? [first.title])[0];
  await setFilter(word);
  await app.sleep(1200);
  const f = await page();
  record("Filter", "narrows rows; note says filtered; no grip", f.rows >= 1 && f.rows <= a.rows && /^Filtered · \d+ of \d+$/.test(f.note) && f.grips === 0, `"${word}": ${f.rows} rows · ${f.note} · grips ${f.grips}`);
  await shot("playlist-filtered.png");
  await setFilter("zzqqxx-no-match");
  await app.sleep(1200);
  const nm = await js(() => document.querySelector(".pl-nomatch")?.textContent ?? null);
  record("Filter", "no match: a line, no rows", !!nm, nm);
  await setFilter("");
  await app.sleep(1200);
  record("Filter", "cleared: all rows and the grip back", (await page()).grips > 0);

  // ---------- sort + columns ----------
  await menuPick("Sort:", "Title");
  const s = await page();
  record("Sort", "Title: the button says so; no grip", s.tools[0] === "Sort: Title" && s.grips === 0, `${s.tools[0]} · grips ${s.grips}`);
  await menuPick("Sort:", "Playlist order");
  await menuPick("Choose columns", "Album");
  const c = await page();
  record("Columns", "Album off: no Album cell (the album folds under the title)", !first.album || !c.firstCells.includes(first.album), c.firstCells.join(" | "));
  await menuPick("Choose columns", "Album");
  const c2 = await page();
  record("Columns", "Album back on", !first.album || c2.firstCells.includes(first.album), c2.firstCells.join(" | "));

  // ---------- 1100 + panel ----------
  await size(1100);
  await js(() => window.__xcmpSetPrefs({ panelOpen: true }));
  await app.sleep(1500);
  const n = await page();
  record("Narrow", "1100 + panel: no sideways scroll, tools present", !n.sideways && n.tools.length >= 3, JSON.stringify({ sideways: n.sideways, tools: n.tools.length }));
  await shot("playlist-1100-panel.png");
  await js(() => window.__xcmpSetPrefs({ panelOpen: false }));
  await size(1440);
  await app.sleep(800);

  // ---------- empty playlist ----------
  await open(2);
  const e = await page();
  record("Empty", "glyph tile, no mosaic", e.glyph && !e.mosaic, `glyph ${e.glyph} mosaic ${e.mosaic}`);
  record("Empty", "only ⋯ in the action row, no divider", e.actions.length === 1 && !e.div, e.actions.join(" | "));
  record("Empty", 'meta "Made by you · no tracks · created …"', /^Made by you · no tracks · created /.test(e.meta), e.meta);
  record("Empty", "A5: No tracks yet, body, Browse songs, drop target", !!e.empty && e.empty.text.includes("No tracks yet") && e.empty.text.includes("Drag songs here") && e.empty.btn === "Browse songs" && e.empty.drop === "playlist:2", JSON.stringify(e.empty));
  record("Empty", "no Tracks or Stats sections", e.heading === null && e.stats === null);
  await shot("playlist-empty.png");

  // ---------- dark, Arabic ----------
  await open(1);
  await js(() => window.__xcmpSetPrefs({ theme: "dark" }));
  await app.sleep(900);
  await shot("playlist-dark.png");
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "ar" }));
  await app.sleep(1500);
  const r = await js(() => {
    const sec = document.querySelector("#pl-tracks-h").closest("section");
    const h2 = sec.querySelector("h2").getBoundingClientRect();
    const tools = sec.querySelector(".dt-section-tools").getBoundingClientRect();
    return { dir: document.documentElement.dir, headingRight: h2.right > tools.right };
  });
  record("RTL", "Tracks heading on the right, tools on the left", r.dir === "rtl" && r.headingRight, JSON.stringify(r));
  await shot("rtl-playlist.png");
  await open(2);
  await shot("rtl-playlist-empty.png");
  await js(() => window.__xcmpSetPrefs({ lang: "en" }));
  await app.sleep(1500); // let the prefs file save before the app closes
  const errs = await js(() => (window.__xcmpErrors ?? []).length).catch(() => 0);
  record("Console", "no page errors", !errs, errs);
} catch (e) {
  problems.push(`crash: ${e.stack ?? e}`);
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify({ table, problems }, null, 2));
  const ok = table.filter((r) => r.ok).length;
  console.log(table.map((r) => `${r.ok ? "ok  " : "FAIL"} ${r.page} · ${r.check}${r.detail ? `  (${r.detail})` : ""}`).join("\n"));
  console.log(`\n${ok}/${table.length} ok${problems.length ? `\n${problems.join("\n")}` : ""}`);
  await app.close();
}
