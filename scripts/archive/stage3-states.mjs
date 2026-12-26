// Stage 3 state check against the real backend (debug app + running Vite dev server).
// Writes screenshots to docs/verification/stage-3/. Uses throwaway databases (XCMP_DB), never the user's.
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = resolve(root, "src-tauri/target/debug/xcmp.exe");
const out = resolve(root, "docs/verification/stage-3");
const tmp = process.argv[2]; // scratch folder for databases
mkdirSync(out, { recursive: true });
const shot = (name) => resolve(out, `${name}.png`);
const db = (name) => {
  const p = resolve(tmp, `${name}.db`);
  for (const ext of ["", "-wal", "-shm"]) rmSync(p + ext, { force: true });
  return p;
};
const step = process.argv[3] ?? "all";
const results = {};

async function run(name, env, fn) {
  if (step !== "all" && step !== name) return;
  const app = await launch({ exe, env: typeof env === "function" ? env() : env });
  try {
    await app.until("document.querySelector('.shell') !== null");
    await app.sleep(800);
    results[name] = await fn(app);
  } catch (e) {
    results[name] = { error: String(e) };
  } finally {
    app.close();
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const text = (sel) => `document.querySelector(${JSON.stringify(sel)})?.innerText ?? null`;

await run("s01", () => ({ XCMP_DB: db("s01") }), async (app) => {
  await app.until("!!document.querySelector('.ls-state')");
  await app.screenshot(shot("s01-first-run"));
  return { state: await app.evaluate(text(".ls-state")), chip: await app.evaluate(text(".tb-health")) };
});

await run("s02", () => ({ XCMP_DB: db("s02") }), async (app) => {
  await app.invoke("source_add", { path: process.env.XCMP_TESTLIB ?? "D:\\XCMP-TestLib\\Music" });
  await app.evaluate("document.querySelectorAll('.nav-item')[2]?.click()"); // All Music
  await app.until("!!document.querySelector('.ls-scan')", 20_000);
  await app.sleep(1500);
  await app.screenshot(shot("s02-first-scan"));
  const during = { chip: await app.evaluate(text(".tb-health")), strip: await app.evaluate(text(".ls-scan")), rows: await app.evaluate("document.querySelectorAll('.tm-row:not([aria-busy])').length") };
  await app.until("!document.querySelector('.ls-scan')", 180_000);
  await app.sleep(1000);
  await app.screenshot(shot("all-music-real-library"));
  return { during, after: { chip: await app.evaluate(text(".tb-health")), count: await app.evaluate(text(".tm-count")) } };
});

await run("s03", () => ({ XCMP_DB: db("s03") }), async (app) => {
  await app.invoke("source_add", { path: process.env.XCMP_EMPTYLIB });
  await app.until("!!document.querySelector('.ls-state h1')", 30_000);
  await app.until("document.querySelector('.ls-state h1')?.innerText === 'No music found'", 30_000);
  await app.screenshot(shot("s03-no-music"));
  return { state: await app.evaluate(text(".ls-state")) };
});

const setFilter = (app, v) =>
  app.evaluate(`(() => { const i = document.querySelector('.tm-filter input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);

// S-06 missing + S-07 can't play rows, on the scanned 100k library (s02 database, after the mutation run).
// Uses a copy of scanbench's database (same 100k library, after the mutation run: 50 missing files).
await run("rows", () => {
  const p = db("rows");
  copyFileSync(resolve(tmp, "bench.db"), p);
  return { XCMP_DB: p };
}, async (app) => {
  await app.evaluate("document.querySelectorAll('.nav-item')[2]?.click()");
  // debug build: the startup index rebuild (unoptimized ICU collation over 100k titles) takes a while
  await app.until("!!document.querySelector('.tm-row:not([aria-busy])')", 180_000);
  await setFilter(app, "golden line north dust static sleepers");
  await app.sleep(800);
  const missing = await app.evaluate(text(".tm-row[data-missing]"));
  await app.screenshot(shot("s06-missing-row"));
  await setFilter(app, "corrupt");
  await app.sleep(800);
  const unsupported = await app.evaluate(text(".tm-row[data-unavailable]"));
  await app.screenshot(shot("s07-cant-play-rows"));
  return { missing, unsupported, chip: await app.evaluate(text(".tb-health")) };
});

// S-08: a readable source plus one the OS refuses (Locked/ denied with icacls).
await run("s08", () => ({ XCMP_DB: db("s08") }), async (app) => {
  await app.invoke("source_add", { path: String.raw`D:\XCMP-TestLib\Music\Path Tester` });
  await app.until("document.querySelector('.tb-health')?.innerText.startsWith('Library up to date')", 60_000);
  await app.invoke("source_add", { path: String.raw`D:\XCMP-TestLib\Locked` });
  await app.until("document.querySelector('.tb-health')?.innerText.includes('issue')", 30_000);
  await app.evaluate("[...document.querySelectorAll('.xc-tab')].find(t => t.innerText.includes('Sources'))?.click()");
  await app.sleep(500);
  await app.screenshot(shot("s08-scan-issue"));
  return { chip: await app.evaluate(text(".tb-health")), sources: await app.evaluate(text(".lib-list")) };
});

// S-09: a source on a subst drive (X:), then the drive goes away and the library is rescanned.
await run("s09", () => ({ XCMP_DB: db("s09") }), async (app) => {
  await app.invoke("source_add", { path: "X:\\" });
  await app.until("document.querySelector('.tb-health')?.innerText.startsWith('Library up to date')", 60_000);
  const { execFileSync } = await import("node:child_process");
  execFileSync("subst", ["X:", "/D"]);
  await app.invoke("rescan");
  await app.until("!!document.querySelector('.ls-banner')", 30_000);
  await app.evaluate("document.querySelectorAll('.nav-item')[2]?.click()");
  await app.until("!!document.querySelector('.tm-row[data-unavailable]')", 30_000);
  await app.sleep(500);
  await app.screenshot(shot("s09-source-offline"));
  const banner = await app.evaluate(text(".ls-banner"));
  await app.evaluate("[...document.querySelectorAll('.ls-banner button')].find(b => b.innerText.startsWith('Hide'))?.click()");
  await app.sleep(800);
  return { banner, chip: await app.evaluate(text(".tb-health")), afterHide: await app.evaluate(text(".tm-count")) };
});

console.log(JSON.stringify(results, null, 2));
