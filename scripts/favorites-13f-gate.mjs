// 1.3-F gate (CR-28 Favorites redesign, N12) on the release bench build: page header (no band or mosaic; From ·
// Shuffle · Play favorites), Overview (Top rated P3 5 rows with Album and "n plays", headings with meta, Recently loved
// 8 two-line covers, Loved artists 8), Loved & rated (artwork rows + H1 header, "loved …" / "rated …" cells, no tab
// play buttons), Habits (period + range in the command bar, light stat cards, square heat cells in 5 steps with a key,
// P5 ranked rows with "n albums", 6 album covers, greyscale), narrow, dark and Arabic screenshots, console clean.
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] node scripts/favorites-13f-gate.mjs
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.3-f");
mkdirSync(out, { recursive: true });
const app = await launch({ exe: process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe"), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2f13-${Date.now()}`) } });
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
async function tab(k) {
  await js((k) => document.getElementById(`fv-tab-${k}`)?.click(), k);
  await app.sleep(1500);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
}
const header = () =>
  js(() => {
    const h = document.querySelector(".fv-page header.ph");
    const h1 = h?.querySelector("h1");
    return {
      title: h1?.textContent,
      type: h1 ? `${getComputedStyle(h1).fontSize}/${getComputedStyle(h1).fontWeight}` : "",
      meta: h?.querySelector(".ph-meta, .t-meta")?.textContent ?? "",
      buttons: [...(h?.querySelectorAll("button") ?? [])].map((b) => b.textContent.trim()),
      band: !!document.querySelector(".fv-page .dh, .fv-mosaic"),
    };
  });
const cssPx = (name) => js((n) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n)), name);

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await size(1440);
  for (let k = 0; k < 10; k++) {
    await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced", favFrom: "loved" }));
    await app.sleep(500);
    if (await js(() => document.documentElement.dir !== "rtl" && document.documentElement.lang.startsWith("en"))) break;
  }
  const sum = await inv("favorites_summary");
  record("setup", "library has favorites", sum.all > 0 && sum.topRated.length > 0, `all ${sum.all}, loved ${sum.loved}, rated ${sum.rated}, 5★ ${sum.from[2].tracks}, week ${sum.lovedWeek}`);
  await js(() => window.__xcmpNavigate("favorites", { tab: "overview" }));
  await app.sleep(2000);

  // ---------- header ----------
  const hd = await header();
  record("Header", "title Favorites 22/600", hd.title === "Favorites" && hd.type === "22px/600", `${hd.title} ${hd.type}`);
  record("Header", "no band, no mosaic", !hd.band);
  record("Header", "meta: loved · rated · length · artists", new RegExp(`^${sum.loved} loved · ${sum.rated} rated · .+ · ${sum.lovedArtistsTotal} artists?$`).test(hd.meta), hd.meta);
  record("Header", "actions From · Shuffle · Play favorites", hd.buttons.length === 3 && hd.buttons[0].startsWith("From") && hd.buttons[1] === "Shuffle" && hd.buttons[2] === "Play favorites", hd.buttons.join(" | "));
  const variants = await js(() => [...document.querySelectorAll(".fv-page header.ph button")].map((b) => b.getAttribute("data-variant")));
  record("Header", "Play favorites is the primary button", variants.join(",") === "secondary,secondary,primary", variants.join(","));

  // ---------- Overview ----------
  const ov = await js(() => {
    const sec = (id) => document.querySelector(`section[aria-labelledby="ho-${id}"]`);
    const top = sec("fv-top");
    const rows = [...(top?.querySelectorAll(".tm-row") ?? [])];
    const h2s = [...document.querySelectorAll(".fv-overview section h2")].map((h) => `${getComputedStyle(h).fontSize}/${getComputedStyle(h).fontWeight}`);
    const tiles = [...document.querySelectorAll(".fv-tiles .fv-tile")];
    return {
      topRows: rows.length,
      topHead: !!top?.querySelector(".tm-head"),
      topPattern: top?.querySelector(".tm-table")?.getAttribute("data-pattern"),
      topAlbum: rows.every((r) => [...r.querySelectorAll("[role=gridcell]")].some((c) => c.classList.contains("tm-sub") && c.getAttribute("dir") === "auto")),
      plays: rows.map((r) => r.querySelector(".tm-end")?.textContent ?? ""),
      topNote: top?.querySelector(".ho-head-text .t-meta")?.textContent ?? "",
      topAll: top?.querySelector(".section-action")?.textContent ?? "",
      recentNote: sec("fv-recent")?.querySelector(".ho-head-text .t-meta")?.textContent ?? null,
      tiles: tiles.length,
      tileLines: tiles.map((t) => t.querySelectorAll(".box-text > span, .fv-line").length),
      artists: document.querySelectorAll(".fv-artists > li").length,
      artistsNote: sec("fv-artists")?.querySelector(".ho-head-text .t-meta")?.textContent ?? "",
      artistLoved: [...document.querySelectorAll(".fv-artist .t-meta")].map((x) => x.textContent),
      h2s,
    };
  });
  record("Overview", "Top rated: P3, 5 rows max, no header row", ov.topPattern === "artwork" && !ov.topHead && ov.topRows > 0 && ov.topRows <= 5, `${ov.topPattern} rows ${ov.topRows} head ${ov.topHead}`);
  record("Overview", "Top rated: Album column at 1440", ov.topAlbum);
  record("Overview", "Top rated: plays cell says \"n plays\"", ov.plays.filter((p) => /\d/.test(p)).every((p) => /^\d[\d,]* plays?$/.test(p)), ov.plays.join(" | "));
  record("Overview", "Top rated meta: n tracks at 5★ + All 5★", sum.from[2].tracks ? ov.topNote === `${sum.from[2].tracks} track${sum.from[2].tracks === 1 ? "" : "s"} at 5★` && ov.topAll.startsWith("All 5★") : true, `${ov.topNote} · ${ov.topAll}`);
  record("Overview", "Recently loved: n this week", sum.lovedWeek ? ov.recentNote === `${sum.lovedWeek} this week` : ov.recentNote === null || ov.recentNote === "", ov.recentNote);
  record("Overview", "Recently loved: up to 8 covers, two lines", ov.tiles > 0 && ov.tiles <= 8 && ov.tileLines.every((n) => n <= 2), `${ov.tiles} tiles, lines ${ov.tileLines.join(",")}`);
  record("Overview", "Loved artists: up to 8, n loved, by loved tracks", ov.artists > 0 && ov.artists <= 8 && ov.artistLoved.every((x) => /^\d[\d,]* loved$/.test(x)) && /loved tracks/i.test(ov.artistsNote), `${ov.artists} · ${ov.artistsNote}`);
  record("Overview", "headings 15/600", ov.h2s.every((x) => x === "15px/600"), ov.h2s.join(" "));
  await shot("overview-1440.png");

  // ---------- Loved & rated ----------
  await tab("loved");
  const lr = await js(() => {
    const t = document.querySelector("#fv-panel .tm-table");
    const rows = [...(t?.querySelectorAll(".tm-row") ?? [])];
    const css = (n) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n));
    const cells = rows.map((r) => [...r.querySelectorAll(".t-tech.tm-text")].map((c) => c.textContent).join(""));
    return {
      pattern: t?.getAttribute("data-pattern"),
      head: [...(t?.querySelectorAll(".tm-head [role=columnheader]") ?? [])].map((h) => h.textContent),
      headType: (() => { const h = t?.querySelector(".tm-head .tm-hcell"); return h ? `${getComputedStyle(h).fontSize}/${getComputedStyle(h).fontWeight}` : ""; })(),
      rowH: [...new Set(rows.map((r) => Math.round(r.getBoundingClientRect().height)))],
      want: css("--row-settings-min"),
      covers: rows.filter((r) => r.querySelector(".tk-art")).length,
      nums: rows.filter((r) => r.querySelector(".tk-lead")).length,
      rendered: rows.length,
      dates: cells.filter(Boolean).slice(0, 8),
      buttons: [...document.querySelectorAll(".fv-page header.ph button")].map((b) => b.textContent.trim()),
      bar: [...document.querySelectorAll(".cmdbar button, .cmdbar input")].map((b) => b.getAttribute("placeholder") ?? b.textContent.trim()).join(" | "),
    };
  });
  record("Loved & rated", "artwork rows with the H1 header", lr.pattern === "artwork" && lr.head.length > 0, `${lr.pattern} · ${lr.head.join("|")} · ${lr.headType}`);
  record("Loved & rated", "header # · Title · Album · Loved/rated · Rating · Plays · Duration", ["#", "Title", "Album", "Loved/rated", "Rating"].every((x) => lr.head.includes(x)), lr.head.join("|"));
  record("Loved & rated", "every row: number + cover", lr.rendered > 0 && lr.covers === lr.rendered && lr.nums === lr.rendered, `${lr.nums}/${lr.covers}/${lr.rendered}`);
  record("Loved & rated", "rows at --tl-h-p3", lr.rowH.length === 1 && lr.rowH[0] === lr.want, JSON.stringify({ h: lr.rowH, want: lr.want }));
  record("Loved & rated", "date cells say loved … / rated …", lr.dates.length > 0 && lr.dates.every((d) => /^(loved|rated) /.test(d)), lr.dates.join(" | "));
  record("Loved & rated", "no tab play buttons (header From · Shuffle · Play favorites)", lr.buttons.length === 3 && lr.buttons[2] === "Play favorites", lr.buttons.join(" | "));
  record("Loved & rated", "command bar: filter, Show, Sort", /Filter favorites/.test(lr.bar) && /Show/.test(lr.bar) && /Sort/.test(lr.bar), lr.bar);
  await shot("loved-1440.png");

  // ---------- Habits ----------
  await tab("habits");
  await app.sleep(800);
  const hb = async () =>
    js(() => {
      const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
      const px = (n) => parseFloat(css(n));
      const cells = [...document.querySelectorAll(".hb-cell")];
      const stats = [...document.querySelectorAll(".hb-stat")];
      const ranked = [...document.querySelectorAll(".hb-rank-row")];
      const fills = [...document.querySelectorAll(".hb-track > span")].map((s) => getComputedStyle(s).backgroundColor);
      const probe = (v) => { const d = document.createElement("span"); d.style.color = `var(${v})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; };
      return {
        segInBar: !!document.querySelector(".cmdbar .xc-seg"),
        rangeInBar: document.querySelector(".cmdbar .hb-range")?.textContent ?? null,
        looseRow: !!document.querySelector(".hb-bar"),
        stats: stats.length,
        statLook: stats.map((s) => `${getComputedStyle(s).backgroundColor === probe("--surface-raised") ? "raised" : getComputedStyle(s).backgroundColor}/${getComputedStyle(s).boxShadow}`),
        statLabels: stats.map((s) => s.querySelector(".hb-stat-label")?.textContent ?? ""),
        cells: cells.length,
        square: cells.every((c) => { const r = c.getBoundingClientRect(); return Math.abs(r.width - r.height) < 0.6; }),
        steps: [...new Set(cells.map((c) => c.getAttribute("data-step")))].sort(),
        key: document.querySelectorAll(".hb-key-cell").length,
        keyText: document.querySelector(".hb-key")?.textContent ?? "",
        ranked: ranked.length,
        rankH: [...new Set(ranked.map((r) => Math.round(r.getBoundingClientRect().height)))],
        p5: px("--control-lg") + px("--space-200"), // --tl-h-p5 (set on the density scope, not the root)
        subs: ranked.map((r) => r.querySelector(".hb-rank-sub")?.textContent ?? ""),
        albums: document.querySelectorAll(".hb-albums > li").length,
        h2s: [...document.querySelectorAll(".hb-sec h2")].map((h) => `${h.textContent}=${getComputedStyle(h).fontSize}/${getComputedStyle(h).fontWeight}`),
        accent: fills.some((f) => f === probe("--accent")),
        fills: [...new Set(fills)].length,
      };
    });
  const h1 = await hb();
  const habits = await inv("habits", { period: "days30", tzMin: new Date().getTimezoneOffset() });
  record("Habits", "period switch + range in the command bar, no loose row", h1.segInBar && !!h1.rangeInBar && !h1.looseRow, `${h1.rangeInBar}`);
  record("Habits", "four light stat cards (raised, no border)", h1.stats === 4 && h1.statLook.every((x) => x === "raised/none"), h1.statLook.join(" "));
  record("Habits", "sentence-case stat labels", h1.statLabels.join("|") === "Listening time|Plays|Different tracks|From favorites", h1.statLabels.join("|"));
  record("Habits", "heat: 7 × 24 square cells, steps 0–4", h1.cells === 168 && h1.square && h1.steps.every((s) => ["0", "1", "2", "3", "4"].includes(s)), `${h1.cells} square ${h1.square} steps ${h1.steps.join(",")}`);
  record("Habits", "less / more key with 5 steps", h1.key === 5 && /less.*more/.test(h1.keyText), h1.keyText);
  record("Habits", "P5 ranked rows at --tl-h-p5", h1.ranked > 0 && h1.rankH.length === 1 && h1.rankH[0] === h1.p5, JSON.stringify({ n: h1.ranked, h: h1.rankH, want: h1.p5 }));
  const wantSubs = [...habits.topArtists.slice(0, 5).map((a) => a.albums), ...habits.topGenres.slice(0, 5).map((g) => g.albums)].map((n) => `${n} album${n === 1 ? "" : "s"}`);
  record("Habits", "artists and genres say n albums (N12)", JSON.stringify(h1.subs) === JSON.stringify(wantSubs), h1.subs.join(" | "));
  record("Habits", "Top albums: up to 6 covers", h1.albums > 0 && h1.albums <= 6, h1.albums);
  record("Habits", "headings 15/600", h1.h2s.every((x) => x.endsWith("15px/600")), h1.h2s.join(" "));
  record("Habits", "greyscale bars, no accent", !h1.accent && h1.fills <= 2, `fills ${h1.fills}`);
  await shot("habits-1440.png");
  // period switch: the range follows
  await js(() => [...document.querySelectorAll(".cmdbar .xc-seg button")].find((b) => b.textContent.trim() === "7 days")?.click());
  await app.sleep(1200);
  const h7 = await hb();
  record("Habits", "7 days: the range changes", !!h7.rangeInBar && h7.rangeInBar !== h1.rangeInBar, `${h1.rangeInBar} → ${h7.rangeInBar}`);
  await js(() => [...document.querySelectorAll(".cmdbar .xc-seg button")].find((b) => b.textContent.trim() === "30 days")?.click());
  await app.sleep(1000);
  // narrow: 1100 with the panel open
  await size(1100);
  await js(() => window.__xcmpSetPrefs({ panelOpen: true }));
  await app.sleep(1500);
  const hn = await js(() => ({ stats: document.querySelectorAll(".hb-stat").length, sideways: (() => { const w = document.querySelector(".workspace"); return w.scrollWidth > w.clientWidth; })(), bar: (() => { const b = document.querySelector(".cmdbar"); return b.scrollWidth <= b.clientWidth + 1; })() }));
  record("Habits", "1100 + panel: 3 stats, bar fits, no sideways scroll", hn.stats === 3 && hn.bar && !hn.sideways, JSON.stringify(hn));
  await shot("habits-1100-panel.png");
  await js(() => window.__xcmpSetPrefs({ panelOpen: false }));
  await size(1440);
  await app.sleep(800);

  // ---------- dark, Arabic ----------
  await js(() => window.__xcmpSetPrefs({ theme: "dark" }));
  await app.sleep(900);
  await shot("habits-dark.png");
  await tab("overview");
  await shot("overview-dark.png");
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "ar" }));
  await app.sleep(1200);
  const rtl = await js(() => {
    const h = document.querySelector(".fv-page header.ph");
    const h1 = h.querySelector("h1").getBoundingClientRect();
    const btn = h.querySelector("button").getBoundingClientRect();
    return { dir: document.documentElement.dir, titleRight: h1.right > btn.right };
  });
  record("RTL", "header mirrors (title on the right)", rtl.dir === "rtl" && rtl.titleRight, JSON.stringify(rtl));
  await shot("rtl-overview.png");
  await tab("loved");
  await shot("rtl-loved.png");
  await tab("habits");
  const rh = await js(() => ({ heatDir: document.querySelector(".hb-heat")?.getAttribute("dir"), rank: (() => { const r = document.querySelector(".hb-rank-row"); if (!r) return null; return r.querySelector(".hb-rank").getBoundingClientRect().left > r.querySelector(".hb-n").getBoundingClientRect().left; })() }));
  record("RTL", "ranked rows mirror, heatmap stays ltr", rh.heatDir === "ltr" && rh.rank === true, JSON.stringify(rh));
  await shot("rtl-habits.png");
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
