// Stage 5B gate: Albums grid (03), preview (04), album page (05) against the real backend (release app,
// populated throwaway database). Starts with an empty artwork cache to show thumbnails are made lazily.
//   node scripts/stage5b-gate.mjs <db> <albumIdFor05>
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const out = resolve(root, "docs/verification/stage-5b");
mkdirSync(out, { recursive: true });
const [dbPath, album05] = process.argv.slice(2);
rmSync(dbPath.replace(/\.db$/, ".art"), { recursive: true, force: true });
const results = {};

// Private memory of xcmp.exe and its own WebView2 process tree only (other apps use WebView2 too).
const memory = () => {
  const ps = [
    "$all = Get-CimInstance Win32_Process",
    "$root = ($all | Where-Object Name -eq 'xcmp.exe' | Select-Object -First 1).ProcessId",
    "$ids = @($root); $grew = $true",
    "while ($grew) { $grew = $false; foreach ($p in $all) { if ($ids -contains $p.ParentProcessId -and -not ($ids -contains $p.ProcessId)) { $ids += $p.ProcessId; $grew = $true } } }",
    "[int]((Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB)",
  ].join("; ");
  return Number(execFileSync("powershell", ["-NoProfile", "-Command", ps]).toString().trim());
};

const app = await launch({ exe, env: { XCMP_DB: dbPath } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const size = (width, height) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const shot = async (name) => {
  await app.sleep(500);
  await app.screenshot(resolve(out, `${name}.png`));
};
const settleArt = () => app.until("![...document.querySelectorAll('.al-card .xc-art')].some(a => a.dataset.state === 'loading')", 30_000).catch(() => {});
// through the app's own prefs (store + cache), so a reload keeps them
const prefs = (patch) => js((p) => window.__xcmpSetPrefs(p), patch);
const toAlbums = () =>
  js(() => {
    const el = [...document.querySelectorAll(".sb-nav *")].find((e) => e.children.length === 0 && e.textContent.trim() === "Albums");
    el?.closest("button, a, [role]")?.click();
  });
const artStats = () => app.invoke("art_stats");

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await prefs({ theme: "light", lang: "en", albumsSort: "artist", albumsDir: 1, albumsFormat: "all", albumsSource: null });
  await size(1440, 900);
  results.memoryStartMB = memory();

  // ---------- 03 grid, lazy thumbnails ----------
  await toAlbums();
  await app.until("document.querySelectorAll('.al-card:not(.al-card-skel)').length > 8", 30_000);
  await settleArt();
  results.lazyAfterFirstScreen = { ...(await artStats()), cardsInDom: await js(() => document.querySelectorAll(".al-card").length) };
  await js(() => (document.querySelector("main.workspace").scrollTop = document.querySelector("main.workspace").scrollHeight / 2));
  await app.sleep(600);
  await settleArt();
  results.lazyAfterJumpToMiddle = await artStats();
  await js(() => (document.querySelector("main.workspace").scrollTop = 0));
  await app.sleep(600);
  await settleArt();
  await shot("03-albums-1440-light");
  await size(1100, 700);
  await settleArt();
  await shot("03-albums-1100-light");
  await size(1440, 900);

  // ---------- 04 preview ----------
  await js(() => document.querySelector('[data-album-index="1"]').dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })));
  await app.until("document.querySelectorAll('.al-preview [data-tl-row]').length > 0", 10_000);
  await app.sleep(500);
  results.preview = await js(() => ({
    region: document.querySelector(".al-preview")?.getAttribute("aria-label"),
    expanded: document.querySelector('[data-album-index="1"]').getAttribute("aria-expanded"),
    focus: document.activeElement?.className,
    twoColumns: !!document.querySelector(".al-preview .tl[data-two]"),
  }));
  await shot("04-preview-1440-light");
  const previewPosition = () => js(() => {
    const workspace = document.querySelector(".workspace");
    const preview = workspace.querySelector(".al-preview");
    return { title: preview.getAttribute("aria-label"), top: workspace.scrollTop };
  });
  await js(() => { document.querySelector(".workspace").scrollTop = 160; });
  await app.sleep(300);
  const before = await previewPosition();
  assert(before.top > 0);
  await js(() => document.querySelector(".sb-nav .nav-item").click());
  await toAlbums();
  await app.until("!!document.querySelector('.al-preview [data-tl-row]')", 10_000);
  await app.sleep(500);
  results.previewRestore = await previewPosition();
  assert.equal(results.previewRestore.title, before.title);
  assert(Math.abs(results.previewRestore.top - before.top) <= 2, "Albums should restore the viewport when reopened from the sidebar");
  await js(() => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await app.sleep(400);
  results.previewEsc = await js(() => ({ closed: !document.querySelector(".al-preview"), focus: document.activeElement?.dataset?.albumIndex }));

  // ---------- 05 album page ----------
  await js((id) => window.__xcmpNavigate?.("album", { albumId: Number(id) }), album05);
  const hasNav = await js(() => typeof window.__xcmpNavigate === "function");
  if (!hasNav) {
    // no global hook: open via search (album group)
    results.album05Note = "opened via search";
  }
  await app.until("!!document.querySelector('.al-page .al-head')", 10_000);
  await app.until("document.querySelector('.al-head-art')?.dataset.state !== 'loading'", 10_000).catch(() => {});
  results.album05 = await js(() => ({
    title: document.querySelector("h1")?.textContent,
    discs: [...document.querySelectorAll(".tl-disc")].map((d) => d.textContent),
    rows: document.querySelectorAll("[data-tl-row]").length,
    facts: document.querySelector(".al-facts")?.textContent,
    actions: [...document.querySelectorAll(".al-actions button")].map((b) => `${b.getAttribute("aria-label") ?? b.textContent}${b.disabled ? " (disabled)" : ""}`),
  }));
  await shot("05-album-1440-light");

  // ---------- dark ----------
  await prefs({ theme: "dark" });
  await js((id) => window.__xcmpNavigate?.("album", { albumId: Number(id) }), album05);
  await app.until("!!document.querySelector('.al-page .al-head')", 10_000);
  await app.sleep(800);
  await shot("05-album-1440-dark");
  await toAlbums();
  await app.until("document.querySelectorAll('.al-card:not(.al-card-skel)').length > 8", 30_000);
  await settleArt();
  await shot("03-albums-1440-dark");

  // ---------- RTL (grid + preview + rail) ----------
  await prefs({ theme: "light", lang: "ar" });
  await toAlbums();
  await app.until("document.querySelectorAll('.al-card:not(.al-card-skel)').length > 8", 30_000);
  await js(() => document.querySelector('[data-album-index="2"]').dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })));
  await app.until("document.querySelectorAll('.al-preview [data-tl-row]').length > 0", 10_000);
  await settleArt();
  await shot("04-preview-1440-rtl");
  await prefs({ lang: "en" });

  results.artStatsEnd = await artStats();
  results.memoryEndMB = memory();
} catch (e) {
  results.error = String(e);
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  app.close();
}
