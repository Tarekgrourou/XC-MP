// 1.5-L, CR-51: the app tile in Settings › About, in the real app (an empty library, nothing of the user's is opened):
//   XCMP_WORK=<empty folder> [XCMP_OUT=<folder>] [XCMP_EXE=<xcmp.exe>] [XCMP_RELEASE=1] node scripts/about-15l-gate.mjs
// Light and dark, English and Arabic, five widths, three scales; keyboard; console. About 20 s.
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to an empty folder");
const exe = resolve(process.env.XCMP_EXE ?? "src-tauri/target/release/xcmp.exe");
const out = resolve(process.env.XCMP_OUT ?? resolve(work, "out"));
const dir = resolve(work, `about-${Date.now()}`);
for (const d of [out, dir]) mkdirSync(d, { recursive: true });

const table = [];
const record = (check, ok, detail = "") => (table.push({ check, ok: !!ok, detail }), console.log(`${ok ? "ok  " : "FAIL"} ${check}${ok ? "" : " " + JSON.stringify(detail)}`));
const app = await launch({ exe, env: { XCMP_DB: resolve(dir, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(dir, "wv") } });
const js = (f, ...a) => app.evaluate(`(${f})(...${JSON.stringify(a)})`);
const size = (width, scale) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: scale, mobile: false });
const measure = () =>
  js(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect().toJSON();
    const img = document.querySelector(".set-about-tile");
    const box = document.querySelector(".set-about");
    return { tile: r(".set-about-tile"), name: r(".set-about-name"), about: r(".set-about"), src: img.currentSrc, loaded: img.complete && img.naturalWidth, alt: img.getAttribute("alt"), version: document.querySelector(".set-about-name .t-meta")?.textContent, overflow: box.scrollWidth > box.clientWidth, rtl: document.documentElement.dir === "rtl" };
  });
try {
  await app.until("!!document.querySelector('.playbar') && typeof window.__xcmpOpenSettings === 'function'");
  for (const lang of ["en", "ar"]) {
    for (const theme of ["light", "dark"]) {
      await size(1440, 1);
      await js((p) => void window.__xcmpSetPrefs(p), { lang, theme });
      await app.sleep(400);
      if (!(await js(() => !!document.querySelector(".set-about")))) await js(() => void window.__xcmpOpenSettings("about"));
      await app.until("!!document.querySelector('.set-about-name .t-meta') && document.querySelector('.set-about-tile').complete");
      for (const w of [1920, 1440, 1280, 1100, 960]) {
        await size(w, 1);
        await app.sleep(120);
        const m = await measure();
        const start = m.rtl ? Math.abs(m.tile.right - m.about.right) : Math.abs(m.tile.left - m.about.left);
        const gap = m.rtl ? m.tile.left - m.name.right : m.name.left - m.tile.right;
        const mid = Math.abs(m.tile.top + m.tile.height / 2 - (m.name.top + m.name.height / 2));
        record(`${lang} ${theme} ${w}: 64 × 64 at the start edge, name 16 px beside it, centred, nothing cut`, m.loaded && m.tile.width === 64 && m.tile.height === 64 && start < 1 && Math.abs(gap - 16) < 1 && mid < 1 && !m.overflow && m.alt === "" && m.rtl === (lang === "ar"), m);
      }
      for (const s of [1, 1.5, 2]) {
        await size(1440, s);
        await app.sleep(200);
        const m = await measure();
        record(`${lang} ${theme} ${s * 100} %: the 128 px file, enough pixels`, /light-128/.test(m.src) && m.loaded >= 64 * s, m.src);
        await app.screenshot(resolve(out, `about-${lang}-${theme}-${s * 100}.png`));
      }
    }
  }
  // the file is chosen when About opens, so it opens again at the new scale
  const press = async (key, code) => {
    for (const type of ["keyDown", "keyUp"]) await app.cdp("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code });
  };
  const reopen = async () => {
    await js(() => document.querySelector(".xc-dialog-head button")?.click());
    await app.sleep(400);
    await js(() => void window.__xcmpOpenSettings("about"));
    await app.until("!!document.querySelector('.set-about-tile')?.naturalWidth");
  };
  await size(1440, 2.5);
  await reopen();
  const big = await measure();
  record("opened at 250 %: the 256 px file", /light-256/.test(big.src) && big.loaded === 256, big.src);
  await size(1440, 1);
  await reopen();
  await press("Escape", 27);
  await app.sleep(500);
  record("Escape closes Settings", await js(() => !document.querySelector(".set-about")));
  await js(() => void window.__xcmpOpenSettings("about"));
  await app.sleep(500);
  const stops = [];
  for (let i = 0; i < 14; i++) {
    await press("Tab", 9);
    stops.push(await js(() => ({ inside: !!document.activeElement.closest("[role=dialog]"), tile: !!document.activeElement.closest(".set-about-head"), copy: !!document.activeElement.closest(".path-copy") })));
  }
  record("Tab reaches both Copy buttons and never the tile", stops.filter((s) => s.copy).length >= 2 && !stops.some((s) => s.tile), stops);
  // older than 1.5, every dialog whose last button is followed by an svg <use href>: the focus trap takes it for a stop
  if (!stops.every((s) => s.inside)) console.log("known: Tab leaves the dialog after the last button (ui/Dialog.tsx, FOCUSABLE)");
  const errors = await js(() => window.__xcmpErrors);
  record("console clean", errors.length === 0, errors);
} finally {
  app.close();
}
writeFileSync(resolve(out, "about.json"), JSON.stringify(table, null, 1));
console.log(`${table.filter((r) => r.ok).length}/${table.length}`);
process.exit(table.every((r) => r.ok) ? 0 : 1);
