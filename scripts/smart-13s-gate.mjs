// 1.3-S gate (CR-27 · N1 smart playlists) on the release bench build, on a copy of a real library:
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] node scripts/smart-13s-gate.mjs
// Sidebar "New smart playlist…" → editor (genre picker, live count = backend count) → Create opens the page; band
// (AUTO chip, eyebrow, meta, actions), Rule chips + "match all", Results "N · updates live" in the stored order; Sort
// (kept); Edit rule (match any + Loved) → Save; live update on a rating; Play → queue "Then from <name>"; pin → Pinned
// tile; Ctrl K → Playlists group; All playlists tile; Delete + Undo; 1100 + panel, dark, Arabic; console clean.
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.3-s");
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe")), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2s-${Date.now()}`) } });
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
const tz = new Date().getTimezoneOffset();
const go = async (page, init) => {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init);
  await app.sleep(1500);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
};
const until = async (f, ms = 5000, ...args) => {
  for (let k = 0; k < ms / 100; k++) {
    if (await js(f, ...args)) return true;
    await app.sleep(100);
  }
  return false;
};
const click = (sel, text) =>
  js((sel, text) => {
    const el = [...document.querySelectorAll(sel)].find((x) => (text === null ? true : x.textContent.trim() === text));
    el?.click();
    return !!el;
  }, sel, text ?? null);
/** types into a React-controlled input */
const type = (sel, value) =>
  js((sel, value) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }, sel, value);
const key = (sel, k) => js((sel, k) => document.querySelector(sel)?.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })), sel, k);
const menuPick = async (label) => {
  await until(() => !!document.querySelector('[role="menu"] [role^="menuitem"]'));
  await js((l) => [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].find((b) => b.textContent.trim().startsWith(l))?.click(), label);
  await app.sleep(900);
};
const page = () =>
  js(() => {
    const b = document.querySelector(".sm-page header.dh");
    const secs = [...document.querySelectorAll(".sm-page section.dt-section")].map((s) => ({ h: s.querySelector("h2")?.textContent ?? "", note: s.querySelector(".dt-section-note")?.textContent ?? "", tools: [...s.querySelectorAll(".dt-section-tools button")].map((x) => x.textContent.trim()) }));
    return {
      eyebrow: b?.querySelector(".dh-eyebrow")?.textContent ?? "",
      title: b?.querySelector("h1")?.textContent ?? "",
      meta: b?.querySelector(".dh-meta")?.textContent ?? "",
      auto: b?.querySelector(".sm-auto")?.textContent ?? "",
      mosaic: b?.querySelectorAll(".fv-mosaic > *").length ?? 0,
      buttons: [...(b?.querySelectorAll(".dh-actions button") ?? [])].map((x) => x.textContent.trim()).filter(Boolean),
      chips: [...document.querySelectorAll(".sm-chip")].map((c) => c.textContent.trim()),
      secs,
      lit: document.querySelector('.pl-side-list .nav-item[aria-current="page"]')?.textContent?.trim() ?? "",
    };
  });
const resultTitles = () => js(() => [...document.querySelectorAll('[id^="sm-row-"]')].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((r) => r.querySelector(".tl-title, .tm-title, [data-col='title']")?.textContent?.trim() ?? r.textContent.trim().slice(0, 40)));
const rowsByIds = async (ids) => (ids.length ? (await inv("library_rows_by_ids", { ids }).catch(() => [])) : []);

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await size(1440);
  for (let k = 0; k < 10; k++) {
    await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced", pinsAll: true }));
    await app.sleep(500);
    if (await js(() => document.documentElement.dir !== "rtl" && document.documentElement.lang.startsWith("en"))) break;
  }
  // the library's biggest genre, from the backend
  const genres = (await inv("browse_groups", { kind: "genres", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0 && r.name);
  const genre = genres[0];

  // ---------- create from the sidebar ----------
  await go("home");
  await js(() => document.getElementById("lib-tab-playlists")?.click());
  await app.sleep(600);
  const opened = (await click(".pl-side-new button", "New smart playlist…")) && (await until(() => !!document.querySelector('[role="dialog"] .sm-ed')));
  record("Editor", "sidebar New smart playlist… opens the editor", opened);
  await type('[role="dialog"] .xc-field input', `${genre.name}, Hi-Res`);
  await type('[role="dialog"] .sm-ed-pick input', genre.name.slice(0, 4));
  const listed = await until((g) => [...document.querySelectorAll(".sm-ed-hit")].some((h) => h.textContent === g), 4000, genre.name);
  await js((g) => [...document.querySelectorAll(".sm-ed-hit")].find((h) => h.textContent === g)?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })), genre.name);
  record("Editor", "genre picker lists and picks the genre", listed, genre.name);
  // second condition: Format · Hi-Res
  await click('[role="dialog"] button', "Add condition");
  await app.sleep(300);
  await js(() => document.querySelectorAll('[role="dialog"] .sm-ed-row')[1]?.querySelector(".tm-tbtn, button")?.click());
  await menuPick("Format");
  const want = await inv("smart_count", { matchAny: false, rules: [{ field: "genre", op: "is", value: genre.key }, { field: "format", op: "hiRes" }], tzMin: tz });
  const counted = await until((n) => document.querySelector(".sm-ed-count")?.textContent?.startsWith(`${n.toLocaleString("en")} track`), 4000, want.tracks);
  const countText = await js(() => document.querySelector(".sm-ed-count")?.textContent);
  record("Editor", "live count equals the backend count", counted, `${countText} vs ${want.tracks}`);
  await shot("smart-editor.png");
  await click('[role="dialog"] button', "Create");
  await until(() => !!document.querySelector(".sm-page h1"), 5000);
  await app.sleep(1200);
  const p1 = await page();
  const smartId = await js(() => Number(new URLSearchParams(location.hash.slice(1)).get("smartId")) || 0).catch(() => 0);
  const list = await inv("smart_list", { tzMin: tz });
  const mine = list.find((x) => x.name === `${genre.name}, Hi-Res`);
  record("Editor", "Create opens the new smart playlist", !!mine && p1.title === mine.name, `${p1.title} · ${smartId}`);
  if (!mine) throw new Error("no smart playlist was created");

  // ---------- page ----------
  record("Band", "eyebrow, AUTO chip, mosaic", p1.eyebrow === "Smart playlist" && p1.auto === "Auto" && (want.tracks === 0 || p1.mosaic === 4), JSON.stringify({ e: p1.eyebrow, a: p1.auto, m: p1.mosaic }));
  record("Band", "meta: tracks · length", new RegExp(`^${want.tracks.toLocaleString("en")} tracks? · \\d`).test(p1.meta) || want.tracks === 0, p1.meta);
  record("Band", "Play · Shuffle · Play next · Add to queue", JSON.stringify(p1.buttons) === JSON.stringify(["Play", "Shuffle", "Play next", "Add to queue"]), JSON.stringify(p1.buttons));
  record("Rule", "chips and match all", JSON.stringify(p1.chips) === JSON.stringify([`Genre is${genre.name}`, "Format isHi-Res"]) && p1.secs[0]?.note === "match all", JSON.stringify(p1.chips) + " " + p1.secs[0]?.note);
  record("Rule", "Sort and Edit rule on the heading", p1.secs[0]?.tools.some((x) => x.startsWith("Sort")) && p1.secs[0]?.tools.includes("Edit rule"), JSON.stringify(p1.secs[0]?.tools));
  record("Results", "N · updates live", p1.secs[1]?.h === "Results" && p1.secs[1]?.note === `${want.tracks.toLocaleString("en")} · updates live`, p1.secs[1]?.note);
  record("Sidebar", "lit in the Playlists tab", p1.lit.startsWith(mine?.name ?? "?"), p1.lit);
  const ids = await inv("smart_track_ids", { id: mine.id, tzMin: tz });
  const shown = await js(() => document.querySelectorAll('[id^="sm-row-"]').length);
  record("Results", "rows rendered (virtualized) for the results", ids.length === want.tracks && shown > 0 && shown <= ids.length, `${shown} of ${ids.length}`);
  await shot("smart-page.png");

  // ---------- Sort ----------
  await js(() => [...document.querySelectorAll(".sm-page .dt-section-tools button")].find((b) => b.textContent.trim().startsWith("Sort"))?.click());
  await menuPick("Title");
  await app.sleep(800);
  const d2 = await inv("smart_detail", { id: mine.id, tzMin: tz });
  const sortedIds = await inv("smart_track_ids", { id: mine.id, tzMin: tz });
  const firstTitles = (await inv("tracks_rows_bin", { ids: sortedIds.slice(0, 3) }).then(() => null).catch(() => null)) ?? null;
  const heading = await js(() => [...document.querySelectorAll(".sm-page .dt-section-tools button")].find((b) => b.textContent.trim().startsWith("Sort"))?.textContent.trim());
  record("Sort", "Title is kept as the playlist's order", d2.sort.key === "title" && heading === "Sort: Title", `${d2.sort.key} · ${heading}`);
  void firstTitles;

  // ---------- Edit rule: match any + Loved ----------
  await click(".sm-page .dt-section-tools button", "Edit rule");
  await until(() => !!document.querySelector('[role="dialog"] .sm-ed'));
  const nameKept = await js(() => document.querySelector('[role="dialog"] .xc-field input')?.value);
  await js(() => [...document.querySelectorAll('[role="dialog"] [role="radio"]')].find((r) => r.textContent.trim() === "Any condition")?.click());
  await click('[role="dialog"] button', "Add condition");
  await app.sleep(300);
  await js(() => document.querySelectorAll('[role="dialog"] .sm-ed-row')[2]?.querySelector("button")?.click());
  await menuPick("Loved");
  const any = await inv("smart_count", { matchAny: true, rules: [{ field: "genre", op: "is", value: genre.key }, { field: "format", op: "hiRes" }, { field: "loved", op: "yes" }], tzMin: tz });
  await until((n) => document.querySelector(".sm-ed-count")?.textContent?.startsWith(`${n.toLocaleString("en")} track`), 4000, any.tracks);
  await click('[role="dialog"] button', "Save");
  await app.sleep(1500);
  const p2 = await page();
  record("Edit", "editor opens with the rules; Save updates the page", nameKept === mine.name && p2.secs[0]?.note === "match any" && p2.chips.length === 3 && p2.secs[1]?.note === `${any.tracks.toLocaleString("en")} · updates live`, `${p2.secs[0]?.note} · ${p2.chips.length} chips · ${p2.secs[1]?.note}`);

  // ---------- live update: a rating rule follows a rating change ----------
  const rated = await inv("smart_create", { name: "Gate 4★+", matchAny: false, rules: [{ field: "rating", op: "atLeast", value: 4 }] });
  await go("smart", { smartId: rated });
  const r0 = (await inv("smart_detail", { id: rated, tzMin: tz })).tracks;
  const unrated = await inv("smart_create", { name: "Gate unrated", matchAny: false, rules: [{ field: "rating", op: "unrated" }] });
  const victim = (await inv("smart_track_ids", { id: unrated, tzMin: tz }))[0] ?? null;
  await inv("smart_delete", { id: unrated, deleted: true });
  const prev = victim ? await inv("rating_set", { ids: [victim], rating: 5 }) : null;
  const liveOk = await until((n) => document.querySelector(".sm-page section:nth-of-type(2) .dt-section-note")?.textContent?.startsWith(`${(n + 1).toLocaleString("en")} ·`) || [...document.querySelectorAll(".sm-page .dt-section-note")].some((x) => x.textContent.startsWith(`${(n + 1).toLocaleString("en")} ·`)), 5000, r0);
  record("Live", "rating a track moves it into a 4★+ smart playlist without reopening", !!victim && liveOk, `${r0} → ${await js(() => [...document.querySelectorAll(".sm-page .dt-section-note")].map((x) => x.textContent).join(" | "))}`);
  if (victim && prev) await inv("rating_restore", { prev });
  await inv("smart_delete", { id: rated, deleted: true });

  // ---------- Play → "Then from" ----------
  await go("smart", { smartId: mine.id });
  await js(() => window.__xcmpSetPrefs({ panelOpen: true, panelTab: "queue" }));
  await app.sleep(600);
  await click(".sm-page .dh-actions button", "Play");
  await app.sleep(1500);
  const ctx = await inv("player_state");
  if ((await inv("player_state")).state === "playing") await inv("player_toggle");
  const from = await js(() => document.querySelector(".q-source")?.textContent ?? "");
  record("Queue", "Play: the queue says From: <name> (1.4 CR-37)", (ctx.contextName ?? ctx.queue?.contextName) === mine.name || from.startsWith(`From: ${mine.name}`), `${from || JSON.stringify(ctx).slice(0, 120)}`);
  await js(() => window.__xcmpSetPrefs({ panelOpen: false }));
  await app.sleep(500);

  // ---------- pin ----------
  await js(() => document.querySelector('.sm-page .dh button[aria-pressed]')?.click());
  await app.sleep(1000);
  // more pins than two rows fold behind "Show n more"
  const unfold = () => js(() => [...document.querySelectorAll(".pin-tile, .pin-grid button, .pin-grid [role='button']")].find((x) => /^Show \d+ more$/.test(x.getAttribute("aria-label") ?? ""))?.click());
  await unfold();
  await app.sleep(600);
  const tile = await js((n) => [...document.querySelectorAll(".pin-tile")].find((x) => x.getAttribute("aria-label") === `${n} · Smart playlist`)?.getAttribute("aria-label") ?? "", mine.name);
  record("Pins", "pin: a Pinned tile labelled Smart playlist", !!tile, tile);
  await go("home");
  await unfold();
  await app.sleep(600);
  // a click on the art opens (only the ▶ circle plays)
  await js((n) => [...document.querySelectorAll(".pin-tile")].find((x) => x.getAttribute("aria-label") === `${n} · Smart playlist`)?.querySelector(".pin-face")?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })), mine.name);
  await app.sleep(1200);
  record("Pins", "the tile opens the page", (await page()).title === mine.name, (await page()).title);

  // ---------- Ctrl K ----------
  await js(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true })));
  await until(() => !!document.querySelector(".sp-field input"));
  await type(".sp-field input", mine.name.split(",")[0]);
  const found = await until((n) => [...document.querySelectorAll('.sp-opt[data-kind="list"]')].some((o) => o.textContent.includes(n) && o.textContent.includes("Smart playlist")), 4000, mine.name);
  const groupLabel = await js(() => [...document.querySelectorAll(".sp-group")].map((g) => g.textContent).join(","));
  await js((n) => [...document.querySelectorAll('.sp-opt[data-kind="list"]')].find((o) => o.textContent.includes(n))?.click(), mine.name);
  await app.sleep(1200);
  record("Search", "Ctrl K lists it under Playlists and opens it", found && groupLabel.includes("Playlists") && (await page()).title === mine.name, groupLabel);

  // ---------- All playlists ----------
  await go("playlists");
  const pls = await js((n) => {
    const t = [...document.querySelectorAll(".pls-row")].find((x) => x.querySelector(".pls-name-text")?.textContent === n);
    return { found: !!t, marked: !!t?.querySelector(".pls-smart") /* 1.4 CR-46: a label */, btn: [...document.querySelectorAll(".ph-actions button, header button")].some((b) => b.textContent.trim() === "New smart playlist") };
  }, mine.name);
  record("Playlists", "tile with the smart mark; New smart playlist in the header", pls.found && pls.marked && pls.btn, JSON.stringify(pls));
  await shot("playlists-with-smart.png");

  // ---------- widths, theme, RTL ----------
  await go("smart", { smartId: mine.id });
  await size(1100);
  await js(() => window.__xcmpSetPrefs({ panelOpen: true }));
  await app.sleep(1500);
  const side = await js(() => {
    const w = document.querySelector(".workspace");
    return w.scrollWidth > w.clientWidth;
  });
  record("Narrow", "1100 + panel: no sideways scroll", !side, side);
  await shot("smart-1100-panel.png");
  await js(() => window.__xcmpSetPrefs({ panelOpen: false }));
  await size(1440);
  await js(() => window.__xcmpSetPrefs({ theme: "dark" }));
  await app.sleep(900);
  await shot("smart-dark.png");
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "ar" }));
  await app.sleep(1500);
  const rtl = await js(() => {
    const a = document.querySelector(".sm-auto")?.getBoundingClientRect();
    const art = document.querySelector(".sm-art")?.getBoundingClientRect();
    return { dir: document.documentElement.dir, autoLeft: !!a && !!art && a.left - art.left < art.right - a.right };
  });
  record("RTL", "AUTO chip sits at the inline end (left in Arabic)", rtl.dir === "rtl" && rtl.autoLeft, JSON.stringify(rtl));
  await shot("rtl-smart.png");
  await js(() => window.__xcmpSetPrefs({ lang: "en" }));
  await app.sleep(1200);

  // ---------- Delete + Undo ----------
  await js(() => document.querySelector('.sm-page .dh button[aria-haspopup="menu"]')?.click());
  await menuPick("Delete smart playlist");
  await app.sleep(800);
  const gone = await js(() => !!document.querySelector(".fv-empty"));
  const undo = await until(() => [...document.querySelectorAll(".ls-toast button")].some((x) => x.textContent.trim() === "Undo"), 4000);
  await js(() => [...document.querySelectorAll(".ls-toast button")].find((x) => x.textContent.trim() === "Undo")?.click());
  await app.sleep(1200);
  const back = (await inv("smart_list", { tzMin: tz })).some((x) => x.id === mine.id);
  record("Delete", "Delete shows Undo; Undo brings it back", gone && undo && back, `${gone} · ${undo} · ${back}`);

  const errors = await js(() => window.__xcmpErrors ?? []).catch(() => []);
  const errs = errors.length;
  if (errs) console.log(errors.join("\n"));
  record("Console", "no page errors", !errs, errs);
} catch (e) {
  problems.push(`crash: ${e.stack ?? e}`);
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify({ table, problems }, null, 2));
  console.log(table.map((r) => `${r.ok ? "ok  " : "FAIL"} ${r.page} · ${r.check}${r.detail ? `  (${r.detail})` : ""}`).join("\n"));
  console.log(`\n${table.filter((r) => r.ok).length}/${table.length} ok`);
  if (problems.length) console.log(problems.join("\n"));
  await app.close();
}
