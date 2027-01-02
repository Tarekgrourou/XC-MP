// Stage 6 gate (release bench app, throwaway DB copy): About shows version and folders, logs are written,
// a panic reaches the log and the app keeps running, frontend errors reach the log.
//   node scripts/stage6-gate.mjs
// The panic check needs a debug build (XCMP_EXE): a release build ignores XCMP_TEST_PANIC since cleanup phase 4.
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "./webview-cdp.mjs";

const root = resolve(import.meta.dirname, "..");
const exe = process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe");
const out = resolve(root, "docs/verification/stage-6");
mkdirSync(out, { recursive: true });
const gateDir = process.env.XCMP_WORK ?? String.raw`C:\Users\Tarek\AppData\Local\Temp\xcmp-gate`; // holds d5.db: a 100k library after `scanbench collections`
const dbPath = resolve(gateDir, "stage6.db");
for (const ext of ["", "-wal", "-shm"]) rmSync(dbPath + ext, { force: true });
copyFileSync(resolve(gateDir, "d5.db"), dbPath);
const logDir = resolve(process.env.LOCALAPPDATA, "com.xcmp.desktop", "logs");
const logFile = resolve(logDir, "xcmp.log");
const logSize0 = existsSync(logFile) ? readFileSync(logFile, "utf8").length : 0;
const newLog = () => (existsSync(logFile) ? readFileSync(logFile, "utf8").slice(logSize0) : "");

const realPrefs = resolve(process.env.APPDATA, "com.xcmp.desktop", "prefs.json");
const prefsStamp = () => (existsSync(realPrefs) ? statSync(realPrefs).mtimeMs : 0);
const prefsBefore = prefsStamp();
rmSync(dbPath.replace(/\.db$/, ".prefs.json"), { force: true });
const t0 = Date.now();
const app = await launch({ exe, env: { XCMP_DB: dbPath, XCMP_TEST_PANIC: "1", WEBVIEW2_USER_DATA_FOLDER: resolve(gateDir, "wv2-s6") } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const r = {};
try {
  await app.until("document.querySelector('.shell') !== null", 30_000);
  r.shellMs = Date.now() - t0;
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await js((p) => window.__xcmpSetPrefs(p), { theme: "light", lang: "en" });
  await app.sleep(1500);
  // frontend error → log
  await js(() => setTimeout(() => { throw new Error("stage6-ui-test"); }, 0));
  await app.sleep(1500);
  r.alive = await js(() => !!document.querySelector(".shell"));
  const openAbout = async () => {
    await js(() => [...document.querySelectorAll("button[aria-label]")].find((b) => /settings|الإعدادات/i.test(b.getAttribute("aria-label")))?.click());
    await app.sleep(800);
    await js(() => [...document.querySelectorAll(".set-cat")].at(-1)?.click()); // About is the last category
    await app.sleep(800);
  };
  await openAbout();
  r.about = await js(() => document.querySelector(".set-about")?.innerText);
  await app.screenshot(resolve(out, "about-light-en.png"));
  await js(() => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await js(() => document.querySelector("dialog[open]")?.close());
  await js((p) => window.__xcmpSetPrefs(p), { theme: "dark", lang: "ar" });
  await app.sleep(1500);
  await openAbout();
  r.aboutAr = await js(() => document.querySelector(".set-about")?.innerText);
  await app.screenshot(resolve(out, "about-dark-ar.png"));
  await js(() => document.querySelector("dialog[open]")?.close());
  await js((p) => window.__xcmpSetPrefs(p), { theme: "light", lang: "en" });
} finally {
  app.close();
  await new Promise((r) => setTimeout(r, 1500));
  const log = newLog();
  r.logFiles = existsSync(logDir) ? readdirSync(logDir) : [];
  r.log = {
    starting: /XC-MP \S+ starting/.test(log),
    panic: /PANIC in thread panic-test: [^\n]*\n?[^\n]*XCMP_TEST_PANIC/.test(log),
    backtrace: /PANIC in thread panic-test[\s\S]{0,200}\n\s*\d+:/.test(log),
    uiError: /\[ui\].*stage6-ui-test/.test(log),
    lines: log.split("\n").filter((l) => /^\[/.test(l)).slice(0, 12),
  };
  r.prefsIsolated = { realPrefsUnchanged: prefsStamp() === prefsBefore, gatePrefsFile: existsSync(dbPath.replace(/\.db$/, ".prefs.json")) };
  writeFileSync(resolve(out, "stage6.json"), JSON.stringify(r, null, 1));
  console.log(JSON.stringify(r, null, 1));
}
