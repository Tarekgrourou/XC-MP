// 1.3-R gate (CR-30 · N6, option A "Removed from library") on the release bench build, in two passes on a library copy:
//   XCMP_WORK=<folder with library.db (a copy)> XCMP_SETUP=1 node scripts/removed-13r-gate.mjs
//     removes two whole albums and a track of seven others through the app, then spreads `excluded_at` over the last
//     weeks and points one row ("zz-gone") at a file that isn't there, in the copy only, and stops;
//   XCMP_WORK=<same> [XCMP_OUT=<folder>] node scripts/removed-13r-gate.mjs
//     band (trash tile, Library, meta, Restore all only), Tracks newest first with "… ago", Albums removed whole,
//     Sort, Restore on hover / focus, Restore a track / an album / a missing file, ⋯ menu, Settings › Show and the
//     removal notice's View open the page, Browse lit; 1100 + panel, dark and Arabic screenshots; console clean.
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const setup = !!process.env.XCMP_SETUP;
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.3-r");
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe")), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2r-${Date.now()}`) } });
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
const go = async (page, init) => {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init);
  await app.sleep(1500);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
};
const until = async (f, ms = 5000) => {
  for (let k = 0; k < ms / 100; k++) {
    if (await js(f)) return true;
    await app.sleep(100);
  }
  return false;
};
const rows = (id) =>
  js((id) => [...document.querySelectorAll(`#${id} .rb-row`)].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((r) => ({ title: r.querySelector(".rb-title")?.textContent ?? "", sub: r.querySelector(".rb-sub")?.textContent ?? "", when: r.querySelector(".rb-when")?.textContent ?? "" })), id);
const band = () =>
  js(() => {
    const b = document.querySelector(".ls-page header.dh");
    return {
      glyph: !!b?.querySelector(".ls-glyph-tile svg"),
      eyebrow: b?.querySelector(".dh-eyebrow")?.textContent ?? "",
      title: b?.querySelector("h1")?.textContent ?? "",
      meta: b?.querySelector(".dh-meta")?.textContent ?? "",
      buttons: [...(b?.querySelectorAll(".dh-actions button") ?? [])].map((x) => x.textContent.trim()),
      lit: document.querySelector('.nav-item[aria-current="page"]')?.textContent?.trim() ?? "",
    };
  });
const sections = () =>
  js(() => [...document.querySelectorAll(".ls-page section.dt-section")].map((s) => ({ h: s.querySelector("h2")?.textContent ?? "", note: s.querySelector(".dt-section-note")?.textContent ?? "", tools: [...s.querySelectorAll(".dt-section-tools button")].map((b) => b.textContent.trim()) })));
const toast = () => js(() => [...document.querySelectorAll(".ls-toast")].map((x) => x.textContent.trim()).join(" | "));
const menuPick = async (label) => {
  await until(() => !!document.querySelector('[role="menu"] [role^="menuitem"]'));
  await js((l) => [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].find((b) => b.textContent.trim().startsWith(l))?.click(), label);
  await app.sleep(1200);
};
const total = async () => (await inv("library_removed_page", { sort: "recent" })).total;

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  if (setup) {
    const db = new DatabaseSync(resolve(work, "library.db"), { timeout: 10_000 });
    const albums = db.prepare("SELECT album_id id FROM tracks WHERE missing = 0 AND album_id IS NOT NULL GROUP BY album_id HAVING COUNT(*) BETWEEN 6 AND 12 ORDER BY album_id LIMIT 9").all();
    const of = db.prepare("SELECT id FROM tracks WHERE album_id = ? ORDER BY id");
    const picked = albums.map((a, k) => of.all(a.id).slice(0, k < 2 ? undefined : 1).map((x) => x.id));
    const ids = picked.flat();
    await inv("library_remove", { ids });
    console.log(`removed ${ids.length}; now ${await total()} on the list`);
    const last = db.prepare("SELECT MAX(excluded_at) n FROM excluded").get().n;
    const age = db.prepare("UPDATE excluded SET excluded_at = ? WHERE track_id = ?");
    picked.forEach((list, k) => list.forEach((id) => age.run(last - k * 3 * 86_400_000, id)));
    db.prepare("UPDATE excluded SET path = path || '.gone', title = 'zz-gone' WHERE track_id = ?").run(ids.at(-1));
    db.close();
  } else {
    await size(1440);
    for (let k = 0; k < 10; k++) {
      await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced" }));
      await app.sleep(500);
      if (await js(() => document.documentElement.dir !== "rtl" && document.documentElement.lang.startsWith("en"))) break;
    }
    const p0 = await inv("library_removed_page", { sort: "recent" });
    record("setup", "removed tracks and albums on the copy", p0.total >= 20 && p0.albums.length >= 2, `${p0.total} total · ${p0.tracks} tracks · ${p0.albums.length} albums`);

    // ---------- page ----------
    await go("removed");
    const b = await band();
    record("Band", "trash tile, Library, title, meta", b.glyph && b.eyebrow === "Library" && b.title === "Removed from library" && b.meta === `${p0.total} tracks · the files stay on disk`, JSON.stringify(b));
    record("Band", "Restore all is the only action (no Empty)", b.buttons.length === 1 && b.buttons[0] === "Restore all", b.buttons.join(", "));
    record("Band", "Browse stays lit", b.lit === "Browse", b.lit);
    const s = await sections();
    record("Sections", "Tracks (count, Sort) then Albums (count)", s.length === 2 && s[0].h === "Tracks" && s[0].note === String(p0.tracks) && s[0].tools[0] === "Sort: Recently removed" && s[1].h === "Albums" && s[1].note === String(p0.albums.length) && !s[1].tools.length, JSON.stringify(s));
    const tr = await rows("rb-tracks");
    const days = tr.map((r) => (r.when === "today" ? 0 : r.when === "yesterday" ? 1 : Number(r.when.match(/^(\d+) days? ago$/)?.[1] ?? (/weeks? ago/.test(r.when) ? 14 * Number(r.when.match(/\d+/)?.[0] ?? 1) : NaN))));
    record("Tracks", 'rows say "… ago", newest first (rows in view)', tr.length > 0 && tr.length <= p0.tracks && days.every((d, k) => !Number.isNaN(d) && (k === 0 || d >= days[k - 1])), tr.map((r) => r.when).join(", "));
    record("Tracks", "title, and artist · album when kept (v10)", tr.every((r) => r.title) && tr.some((r) => r.sub.includes(" · ")), `${tr[0]?.title} — ${tr[0]?.sub}`);
    const al = await rows("rb-albums");
    record("Albums", 'album title, "artist · n tracks"', al.length >= 2 && al.every((r) => /\d+ tracks?$/.test(r.sub)), al.map((r) => `${r.title} — ${r.sub} — ${r.when}`).join(" | "));
    const covers = await js(() => ({ live: document.querySelectorAll("#rb-tracks .rb-cover img").length, b: document.querySelectorAll("#rb-albums .rb-cover img").length }));
    record("Covers", "tracks show their album's cover; whole albums cover B", covers.live > 0 && covers.b === 0, JSON.stringify(covers));
    const hidden = await js(() => getComputedStyle(document.querySelector("#rb-tracks .rb-restore")).opacity);
    await js(() => document.querySelector("#rb-tracks .rb-restore").focus());
    await app.sleep(200);
    const shown = await js(() => getComputedStyle(document.querySelector("#rb-tracks .rb-restore")).opacity);
    record("Rows", "Restore shows on focus (hidden otherwise)", hidden === "0" && shown === "1", `${hidden} → ${shown}`);
    await js(() => document.activeElement?.blur());
    await shot("removed-1440.png");

    // ⋯ menu
    await js(() => document.querySelector("#rb-tracks .rb-row button[aria-haspopup='menu']").click());
    await until(() => !!document.querySelector('[role="menu"]'));
    const items = await js(() => [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].map((x) => x.textContent.trim()));
    record("Rows", "⋯: Restore, Show in folder", items.join(",") === "Restore,Show in folder", items.join(", "));
    await js(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await app.sleep(300);

    // Sort: Title
    await js(() => [...document.querySelectorAll(".dt-section-tools button")].find((x) => x.textContent.startsWith("Sort:"))?.click());
    await menuPick("Title");
    const tt = (await rows("rb-tracks")).map((r) => r.title.toLowerCase());
    record("Sort", "Title orders A to Z", tt.length > 1 && tt.every((x, k) => k === 0 || tt[k - 1] <= x), tt.join(", "));
    await js(() => [...document.querySelectorAll(".dt-section-tools button")].find((x) => x.textContent.startsWith("Sort:"))?.click());
    await menuPick("Recently removed");

    // Restore one track (not the missing one)
    const first = (await rows("rb-tracks")).find((r) => !r.when.includes("not found") && !r.title.startsWith("zz-gone"));
    await js((title) => [...document.querySelectorAll("#rb-tracks .rb-row")].find((r) => r.querySelector(".rb-title")?.textContent === title)?.querySelector(".rb-restore")?.click(), first.title);
    await until(() => [...document.querySelectorAll(".ls-toast")].some((x) => /restored/.test(x.textContent)));
    await app.sleep(1200);
    const t1 = await total();
    record("Restore", "a track comes back (toast, count − 1)", t1 === p0.total - 1 && /1 track restored/.test(await toast()), `${p0.total} → ${t1} · ${await toast()}`);
    // Restore an album
    await js(() => document.querySelector("#rb-albums .rb-restore").click());
    await until(() => [...document.querySelectorAll(".ls-toast")].some((x) => /tracks? restored/.test(x.textContent)), 8000);
    await app.sleep(1500);
    const p2 = await inv("library_removed_page", { sort: "recent" });
    record("Restore", "an album comes back whole", p2.albums.length === p0.albums.length - 1 && /tracks? restored/.test(await toast()), `${p0.albums.length} → ${p2.albums.length} albums · ${await toast()}`);
    // the missing file stays and says so
    const missing = await js(() => [...document.querySelectorAll("#rb-tracks .rb-row")].find((r) => r.querySelector(".rb-title")?.textContent.startsWith("zz-gone")) ? true : false);
    if (missing) {
      await js(() => [...document.querySelectorAll("#rb-tracks .rb-row")].find((r) => r.querySelector(".rb-title")?.textContent.startsWith("zz-gone"))?.querySelector(".rb-restore")?.click());
      await app.sleep(1500);
    }
    const g = await js(() => [...document.querySelectorAll("#rb-tracks .rb-row")].find((r) => r.querySelector(".rb-title")?.textContent.startsWith("zz-gone"))?.querySelector(".rb-when")?.textContent ?? "");
    record("Restore", "a file that is gone stays, marked File not found", missing && g === "File not found" && /not found and stays here/.test(await toast()), `${g} · ${await toast()}`);
    await shot("removed-after-restore.png");

    // ---------- entry points ----------
    await go("home");
    await js(() => window.__xcmpOpenSettings("library"));
    // Show is disabled until the count has loaded
    await until(() => [...document.querySelectorAll('[role="dialog"] button')].some((x) => x.textContent.trim() === "Show" && !x.disabled));
    await js(() => [...document.querySelectorAll('[role="dialog"] button')].find((x) => x.textContent.trim() === "Show")?.click());
    await app.sleep(1500);
    const viaSettings = await js(() => ({ dialog: !!document.querySelector('[role="dialog"]'), title: document.querySelector(".ls-page h1")?.textContent }));
    record("Entry", "Settings › Library sources › Show opens the page", !viaSettings.dialog && viaSettings.title === "Removed from library", JSON.stringify(viaSettings));
    const before = await total();
    await go("all-music");
    await until(() => !!document.querySelector('[id^="am-"][role="row"], .tm-row[role="row"]'));
    await js(() => {
      const r = document.querySelector('.tm-row[role="row"]');
      const b = r.getBoundingClientRect();
      r.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: b.left + 40, clientY: b.top + 10 }));
    });
    await menuPick("Remove from library");
    await until(() => [...document.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button')].some((x) => x.textContent.trim() === "Remove"));
    await js(() => [...document.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button')].find((x) => x.textContent.trim() === "Remove")?.click());
    const viewed = await until(() => [...document.querySelectorAll(".ls-toast button")].some((x) => x.textContent.trim() === "View"), 8000);
    await js(() => [...document.querySelectorAll(".ls-toast button")].find((x) => x.textContent.trim() === "View")?.click());
    await app.sleep(1500);
    const after = await total();
    const viaToast = await js(() => document.querySelector(".ls-page h1")?.textContent);
    record("Entry", "the removal notice's View opens the page", viewed && viaToast === "Removed from library" && after === before + 1, `${viaToast} · ${before} → ${after}`);

    // ---------- widths, theme, RTL ----------
    await size(1100);
    await js(() => window.__xcmpSetPrefs({ panelOpen: true }));
    await app.sleep(1500);
    const side = await js(() => {
      const w = document.querySelector(".workspace");
      return w.scrollWidth > w.clientWidth;
    });
    record("Narrow", "1100 + panel: no sideways scroll", !side, side);
    await shot("removed-1100-panel.png");
    await js(() => window.__xcmpSetPrefs({ panelOpen: false }));
    await size(1440);
    await js(() => window.__xcmpSetPrefs({ theme: "dark" }));
    await app.sleep(900);
    await shot("removed-dark.png");
    await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "ar" }));
    await app.sleep(1500);
    const rtl = await js(() => {
      const r = document.querySelector("#rb-tracks .rb-row");
      const c = r?.querySelector(".rb-cover")?.getBoundingClientRect();
      const w = r?.querySelector(".rb-when")?.getBoundingClientRect();
      return { dir: document.documentElement.dir, coverRight: !!c && !!w && c.left > w.left };
    });
    record("RTL", "rows mirror (cover on the right)", rtl.dir === "rtl" && rtl.coverRight, JSON.stringify(rtl));
    await shot("rtl-removed.png");
    await js(() => window.__xcmpSetPrefs({ lang: "en" }));
    await app.sleep(1200);
    const errors = await js(() => window.__xcmpErrors ?? []).catch(() => []);
    const errs = errors.length;
    if (errs) console.log(errors.join("\n"));
    record("Console", "no page errors", !errs, errs);
  }
} catch (e) {
  problems.push(`crash: ${e.stack ?? e}`);
} finally {
  if (!setup) {
    writeFileSync(resolve(out, "gate.json"), JSON.stringify({ table, problems }, null, 2));
    console.log(table.map((r) => `${r.ok ? "ok  " : "FAIL"} ${r.page} · ${r.check}${r.detail ? `  (${r.detail})` : ""}`).join("\n"));
    console.log(`\n${table.filter((r) => r.ok).length}/${table.length} ok`);
  }
  if (problems.length) console.log(problems.join("\n"));
  await app.close();
}
