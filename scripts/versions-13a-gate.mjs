// 1.3-A gate (CR-24 N2 Other versions, N3 Files) on the release bench build: section order, version cards (cover,
// label, meta, badge, click opens the version), Files table (header, one row per track, density row height,
// virtualised, problems match the backend, note row with Show in Explorer, no Fix tags), W1 narrow columns,
// dark and Arabic screenshots, console clean.
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] node scripts/versions-13a-gate.mjs
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.3-a");
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe")), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2a13-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const inv = (cmd, args = {}) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args);
const mouse = (type, p) => app.cdp("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
const click = async (p) => {
  await mouse("mouseMoved", p);
  await app.sleep(60);
  await mouse("mousePressed", p);
  await mouse("mouseReleased", p);
};
async function nav(page, init) {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1800);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
}
const table = [];
const problems = [];
const record = (page, check, ok, detail = "") => {
  table.push({ page, check, ok, detail: String(detail) });
  if (!ok) problems.push(`${page} · ${check}: ${detail}`);
};
const shot = async (file) => app.screenshot(resolve(out, file));
const toSection = async (id) => {
  await js((id) => {
    const s = document.querySelector(`section[aria-labelledby="${id}"]`);
    if (!s) return;
    const ws = document.querySelector(".workspace");
    ws.scrollTop += s.getBoundingClientRect().top - ws.getBoundingClientRect().top - 72; // under the compact bar
  }, id);
  await app.sleep(500);
};
const sections = () => js(() => [...document.querySelectorAll(".dh-page > section.dt-section")].map((s) => ({ id: s.getAttribute("aria-labelledby"), title: s.querySelector("h2").textContent, type: `${getComputedStyle(s.querySelector("h2")).fontSize}/${getComputedStyle(s.querySelector("h2")).fontWeight}`, meta: s.querySelector(".dt-section-note")?.textContent ?? "" })));
const files = () =>
  js(() => {
    const t = document.querySelector(".af");
    if (!t) return null;
    const head = [...t.querySelectorAll(".af-head [role=columnheader]")].map((h) => h.textContent);
    const rows = [...t.querySelectorAll(".af-body > .af-row")];
    const rowH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--row-track"));
    return {
      head,
      rowcount: Number(t.getAttribute("aria-rowcount")) - 1,
      rendered: rows.length,
      heights: [...new Set(rows.map((r) => Math.round(r.getBoundingClientRect().height)))],
      rowH,
      bodyH: Math.round(t.querySelector(".af-body").getBoundingClientRect().height),
      bad: rows.filter((r) => r.hasAttribute("data-bad")).length,
      warnBadges: t.querySelectorAll(".af-body .tm-badge-warn").length,
      ok: t.querySelectorAll(".af-body .af-ok").length,
      paths: rows.slice(0, 3).map((r) => r.querySelector(".af-path")?.getAttribute("title") ?? ""),
      pathDir: rows[0]?.querySelector(".af-path")?.getAttribute("dir") ?? "",
      note: document.querySelector(".af-note")?.textContent ?? null,
      reveal: [...document.querySelectorAll(".af-note button")].map((b) => ({ text: b.textContent.trim(), disabled: b.disabled })),
      fixTags: [...document.querySelectorAll("button")].some((b) => /fix tags/i.test(b.textContent)),
    };
  });

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  for (let k = 0; k < 10; k++) {
    await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced", albumHide: [] }));
    await app.sleep(500);
    if (await js(() => document.documentElement.dir !== "rtl" && document.documentElement.lang.startsWith("en"))) break;
  }
  // find an album with versions, one with file problems and one with neither, from the artists with the most tracks
  let arts = [];
  for (let k = 0; k < 60 && !arts.length; k++) {
    arts = (await inv("browse_groups", { kind: "artists", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
    if (!arts.length) await app.sleep(1000);
  }
  let withV = null, withP = null, plain = null, scanned = 0;
  for (const ar of arts.slice(0, 400)) {
    if (withV && withP && plain) break;
    for (const al of await inv("artist_albums", { id: ar.key })) {
      const ex = await inv("album_extra", { id: al.id }).catch(() => null);
      scanned++;
      if (!ex) continue;
      if (!withV && ex.versions.length) withV = { id: al.id, title: al.title, ex };
      if (!withP && ex.problemsCount > 0) withP = { id: al.id, title: al.title, ex };
      if (!plain && !ex.versions.length && !ex.problemsCount && al.tracks > 5) plain = { id: al.id, title: al.title, ex };
    }
  }
  record("setup", "albums found", !!(withV && withP && plain), `scanned ${scanned}; versions: ${withV?.id} "${withV?.title}" (${withV?.ex.versions.length}); problems: ${withP?.id} (${withP?.ex.problemsCount}); plain: ${plain?.id}`);

  // ---------- Other versions ----------
  if (withV) {
    await nav("album", { albumId: withV.id });
    const ss = await sections();
    const ids = ss.map((s) => s.id);
    const order = ["al-tracks-h", "al-versions", "al-about", "al-more", "al-files"].filter((x) => ids.includes(x));
    record("Versions", "order Tracks → Other versions → About → More by → Files", JSON.stringify(ids) === JSON.stringify(order) && ids[1] === "al-versions" && ids.at(-1) === "al-files", ids.join(" → "));
    record("Versions", "headings 15/600", ss.every((s) => s.type === "15px/600"), ss.map((s) => s.type).join(" "));
    const vs = ss.find((s) => s.id === "al-versions");
    record("Versions", "heading meta = count", vs?.meta === String(withV.ex.versions.length), vs?.meta);
    await toSection("al-versions");
    const cards = await js(() =>
      [...document.querySelectorAll(".al-version")].map((c) => {
        const art = c.querySelector(".al-version-art").getBoundingClientRect();
        return { art: `${Math.round(art.width)}x${Math.round(art.height)}`, label: c.querySelector(".al-version-label").textContent, meta: c.querySelector(".al-version-meta").textContent, badge: c.querySelector(".tm-badge")?.textContent ?? null };
      }),
    );
    record("Versions", "one card per version", cards.length === withV.ex.versions.length, cards.length);
    record("Versions", "cover --art-sm (52)", cards.every((c) => c.art === "52x52"), cards.map((c) => c.art).join(" "));
    record("Versions", "label + year · tracks · length", cards.every((c) => c.label && /track/.test(c.meta)), JSON.stringify(cards));
    await shot("versions-1440.png");
    const target = withV.ex.versions[0];
    const p = await js(() => { const r = document.querySelector(".al-version").getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; });
    await click(p);
    await app.sleep(1800);
    const title = await js(() => document.querySelector("header.dh .dh-title")?.textContent);
    record("Versions", "card opens that album", title === target.title, `${title} (want ${target.title})`);
    const back = await inv("album_extra", { id: target.id });
    record("Versions", "the version lists the first album back", back.versions.some((v) => v.id === withV.id), back.versions.map((v) => v.id).join(","));
  }

  // ---------- Files ----------
  if (plain) {
    await nav("album", { albumId: plain.id });
    record("Files", "no Other versions section when none", !(await sections()).some((s) => s.id === "al-versions"));
    await toSection("al-files");
    const f = await files();
    const tracks = (await inv("album_files", { id: plain.id })).length;
    record("Files", "header # · Title · Format · Bitrate · Size · File · Tags", f?.head.join("|") === "#|Title|Format|Bitrate|Size|File|Tags", f?.head.join("|"));
    record("Files", "one row per track (aria-rowcount)", f?.rowcount === tracks, `${f?.rowcount} / ${tracks}`);
    record("Files", "rows at --row-track, body = n × row", f?.heights.length === 1 && f.heights[0] === f.rowH && f.bodyH === f.rowH * tracks, JSON.stringify({ h: f?.heights, rowH: f?.rowH, body: f?.bodyH }));
    record("Files", "all OK, no note row", f?.bad === 0 && f.ok === f.rendered && f.note === null, JSON.stringify({ bad: f?.bad, ok: f?.ok, note: f?.note }));
    record("Files", "path ltr, whole path in title", f?.pathDir === "ltr" && f.paths.every((x) => /[\\/]/.test(x)), f?.paths[0]);
    const meta = (await sections()).find((s) => s.id === "al-files")?.meta ?? "";
    record("Files", "meta: N · size", new RegExp(`^${tracks} · [\\d.]+ (MB|GB|KB)$`).test(meta), meta);
    await shot("files-ok-1440.png");
  }
  if (withP) {
    await nav("album", { albumId: withP.id });
    await toSection("al-files");
    const f = await files();
    const rows = await inv("album_files", { id: withP.id });
    const bad = rows.filter((r) => r.problems.length).length;
    const meta = (await sections()).find((s) => s.id === "al-files")?.meta ?? "";
    record("Files", "meta: N · size · k need attention", meta.endsWith(`${bad} need attention`) && bad === withP.ex.problemsCount, meta);
    record("Files", "warning badge on each problem row (rendered)", f?.warnBadges === f?.bad && f.bad > 0, JSON.stringify({ bad: f?.bad, badges: f?.warnBadges, rendered: f?.rendered }));
    record("Files", "note row: count + Show in Explorer", !!f?.note && f.note.includes(`${bad} file`) && f.reveal.length === 1 && f.reveal[0].text === "Show in Explorer" && !f.reveal[0].disabled, JSON.stringify({ note: f?.note, reveal: f?.reveal }));
    record("Files", "no Fix tags anywhere", f?.fixTags === false);
    const kinds = [...new Set(rows.flatMap((r) => r.problems))];
    record("Files", "problem kinds seen", kinds.length > 0, kinds.join(", "));
    await shot("files-problems-1440.png");
    record("Files", "no sideways page scroll at 1440", await js(() => { const w = document.querySelector(".workspace"); return w.scrollWidth <= w.clientWidth; }));
    // W1: a narrow table drops Bitrate and Size
    await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
    // the smallest window with the panel open: the table is narrower than the full columns need (about 816)
    await js(() => window.__xcmpSetPrefs({ panelOpen: true }));
    await app.sleep(800);
    await app.sleep(800);
    const n = await files();
    record("Files", "W1 narrow: Bitrate and Size step out", n?.head.join("|") === "#|Title|Format|File|Tags", n?.head.join("|"));
    record("Files", "no sideways page scroll", await js(() => { const w = document.querySelector(".workspace"); return w.scrollWidth <= w.clientWidth; }));
    const tw = await js(() => Math.round(document.querySelector(".af").getBoundingClientRect().width));
    record("Files", "table width with the panel open", tw > 0, tw);
    await shot("files-narrow-panel-1100.png");
    await js(() => window.__xcmpSetPrefs({ panelOpen: false }));
    await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    // density: height only
    for (const d of ["compact", "comfortable"]) {
      await js((d) => window.__xcmpSetPrefs({ density: d }), d);
      await app.sleep(700);
      const g = await files();
      record("Files", `density ${d}: rows follow --row-track`, g?.heights.length === 1 && g.heights[0] === g.rowH, JSON.stringify({ h: g?.heights, rowH: g?.rowH }));
    }
    await js(() => window.__xcmpSetPrefs({ density: "balanced" }));
    await app.sleep(500);
  }

  // ---------- dark, Arabic ----------
  const showcase = withV ?? withP ?? plain;
  await js(() => window.__xcmpSetPrefs({ theme: "dark" }));
  await nav("album", { albumId: (withP ?? showcase).id });
  await toSection("al-files");
  await shot("files-dark.png");
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "ar" }));
  await app.sleep(600);
  if (withV) {
    await nav("album", { albumId: withV.id });
    await toSection("al-versions");
    const rtl = await js(() => { const c = document.querySelector(".al-version"); return { dir: document.documentElement.dir, artRight: c.querySelector(".al-version-art").getBoundingClientRect().right > c.querySelector(".al-version-text").getBoundingClientRect().right }; });
    record("RTL", "version card mirrors (cover on the right)", rtl.dir === "rtl" && rtl.artRight, JSON.stringify(rtl));
    await shot("rtl-versions.png");
  }
  await nav("album", { albumId: (withP ?? showcase).id });
  await toSection("al-files");
  const rf = await js(() => { const r = document.querySelector(".af-body > .af-row"); const num = r.querySelector(".af-num").getBoundingClientRect(); const title = r.querySelector(".af-title").getBoundingClientRect(); return { numRight: num.left > title.left, pathDir: r.querySelector(".af-path").getAttribute("dir") }; });
  record("RTL", "Files table mirrors, paths stay ltr", rf.numRight && rf.pathDir === "ltr", JSON.stringify(rf));
  await shot("rtl-files.png");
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
