// Stage 6 CSP check, release bench app, throwaway copy of the 100k DB:
//   node scripts/csp-gate.mjs
// Records every CSP violation from page load, then checks the bundled fonts, xcart:// artwork (Albums grid) and Arabic.
import { copyFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "./webview-cdp.mjs";

const root = resolve(import.meta.dirname, "..");
const exe = process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe");
const out = resolve(root, "docs/verification/stage-6");
mkdirSync(out, { recursive: true });
const gateDir = process.env.XCMP_WORK ?? String.raw`C:\Users\Tarek\AppData\Local\Temp\xcmp-gate`; // holds d5.db: a 100k library after `scanbench collections`
const dbPath = resolve(gateDir, "csp.db");
for (const ext of ["", "-wal", "-shm"]) rmSync(dbPath + ext, { force: true });
copyFileSync(resolve(gateDir, "d5.db"), dbPath);

const app = await launch({ exe, env: { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(gateDir, "wv2-csp") } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const r = {};
try {
  // catch violations from the first byte: install the listener for every new document, then reload
  await app.until("document.querySelector('.shell') !== null", 30_000); // a reload before the app has opened its page cancels that
  await app.cdp("Page.enable");
  await app.cdp("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI));`,
  });
  await app.cdp("Page.reload");
  await app.sleep(1500);
  await app.until("document.querySelector('.shell') !== null", 30_000);
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  r.cspHeader = await js(() => !!document.querySelector("meta[http-equiv='Content-Security-Policy']"));
  await js((p) => window.__xcmpSetPrefs(p), { theme: "light", lang: "en" });
  await js(() => window.__xcmpNavigate("albums"));
  await app.until("document.querySelectorAll('img[src*=xcart]').length > 4", 60_000).catch(() => {});
  await app.sleep(4000);
  r.art = await js(() => {
    const imgs = [...document.querySelectorAll("img[src*=xcart]")];
    return { imgs: imgs.length, loaded: imgs.filter((i) => i.complete && i.naturalWidth > 0).length, sample: imgs[0]?.src };
  });
  await app.screenshot(resolve(out, "csp-albums-en.png"));
  await js((p) => window.__xcmpSetPrefs(p), { lang: "ar" });
  await app.sleep(1500);
  r.arabic = await js(async () => {
    await document.fonts.ready;
    const fam = (f) => [...document.fonts].filter((x) => x.family.replace(/['"]/g, "") === f).map((x) => x.status);
    return {
      dir: document.documentElement.dir,
      latin: fam("IBM Plex Sans"),
      arabic: fam("IBM Plex Sans Arabic"),
      checkAr: document.fonts.check("16px 'IBM Plex Sans Arabic'", "ألبومات"),
      sample: document.querySelector(".sidebar, nav")?.innerText.slice(0, 40),
    };
  });
  await app.screenshot(resolve(out, "csp-albums-ar.png"));
  await js((p) => window.__xcmpSetPrefs(p), { lang: "en" });
  r.violations = await js(() => window.__csp);
} finally {
  writeFileSync(resolve(out, "csp.json"), JSON.stringify(r, null, 1));
  console.log(JSON.stringify(r, null, 1));
  app.close();
}
