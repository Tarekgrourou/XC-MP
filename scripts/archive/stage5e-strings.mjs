// Stage 5E string audit: runs the release bench app with the pseudo-locale (every catalogue string wrapped in ⟦ ⟧)
// and reports visible text and labels that are not wrapped, i.e. hard-coded English. Metadata (dir="auto") is skipped.
//   node scripts/stage5e-strings.mjs <scratch dir with d5.db and bench.db> [--only shell|states]
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const out = resolve(root, "docs/verification/stage-5e");
mkdirSync(out, { recursive: true });
const tmp = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : String.raw`C:\Users\Tarek\AppData\Local\Temp\xcmp-gate`;
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : "";
const results = {};
const freshDb = (name, from) => {
  const p = resolve(tmp, `${name}.db`);
  for (const ext of ["", "-wal", "-shm"]) rmSync(p + ext, { force: true });
  if (from) copyFileSync(resolve(tmp, from), p);
  return p;
};

// In-page audit: unwrapped Latin words in visible text nodes and in label attributes.
const AUDIT = () => {
  const unwrapped = (s) => !!s && /[A-Za-z]{2,}/.test(s.replace(/⟦[^⟧]*⟧/g, "").replace(/^[^⟦]*⟧/, "").replace(/⟦[^⟧]*$/, ""));
  const where = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement)
      parts.unshift(e.tagName.toLowerCase() + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/)[0] : ""));
    return parts.join(" > ");
  };
  const found = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const el = n.parentElement;
    if (!el || el.closest("script,style,svg,[dir=auto]") || !el.checkVisibility()) continue;
    const s = n.textContent.trim();
    if (unwrapped(s)) found.add(`text  ${where(el)}: ${s.slice(0, 80)}`);
  }
  for (const el of document.body.querySelectorAll("[aria-label],[title],[placeholder],[alt],[aria-description],[aria-valuetext]")) {
    if (!el.checkVisibility() && !el.closest("[role=dialog],[role=alertdialog]")) continue;
    for (const a of ["aria-label", "title", "placeholder", "alt", "aria-description", "aria-valuetext"]) {
      const v = el.getAttribute(a);
      if (unwrapped(v)) found.add(`${a}  ${where(el)}: ${v.slice(0, 80)}`);
    }
  }
  return [...found];
};

async function session(name, db, fn) {
  if (only && only !== name) return;
  const app = await launch({ exe, env: { XCMP_DB: db } });
  const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
  const findings = {};
  const audit = async (label, shot) => {
    await app.sleep(500);
    findings[label] = await js(AUDIT);
    const chip = await js(() => {
      const b = document.querySelector(".tb-health"), d = document.querySelector(".tb-health-dot");
      return b ? { shown: !b.hidden && b.checkVisibility(), text: b.innerText, tone: d?.dataset.tone, dot: d ? getComputedStyle(d).backgroundColor : null } : null;
    });
    (findings.chips ??= {})[label] = chip;
    if (shot) await app.screenshot(resolve(out, `${shot}.png`));
  };
  try {
    await app.until("document.querySelector('.shell') !== null");
    await js(() => localStorage.setItem("xcmp.pseudo", "1"));
    await js(() => location.reload());
    await app.sleep(1500);
    await app.until("document.querySelector('.shell') !== null && typeof window.__xcmpSetPrefs === 'function'", 30_000);
    await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await fn({ app, js, audit });
  } catch (e) {
    findings.error = String(e);
  } finally {
    await js(() => localStorage.removeItem("xcmp.pseudo")).catch(() => {});
    app.close();
    await new Promise((r) => setTimeout(r, 1200));
  }
  results[name] = findings;
}

const emit = (event, payload) => `window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: ${JSON.stringify(event)}, payload: ${JSON.stringify(payload)} })`;

// ---------- shell on the 5D collections library ----------
await session("shell", freshDb("audit-shell", "d5.db"), async ({ app, js, audit }) => {
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.until("!/Scanning/.test(document.querySelector('.tb-health')?.innerText ?? '')", 120_000).catch(() => {});
  const go = (p, init) => js((p, init) => window.__xcmpNavigate(p, init), p, init ?? undefined);
  const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
  await prefs({ panelOpen: true, panelTab: "queue" });
  // play the first track so the play bar, Now playing and Info are filled
  await go("all-music");
  await app.until("document.querySelectorAll('.tm-row[id^=tm-row-]').length > 8", 30_000);
  await js(() => document.querySelector(".tm-row[id^=tm-row-]").dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  await app.sleep(1500);
  await js(() => document.querySelector(".pb-play, [data-action=play-pause]")?.click());
  await audit("all-music + play bar + queue", "audit-shell-queue");
  await prefs({ panelTab: "info" });
  await audit("right panel info");
  await prefs({ panelTab: "lyrics" });
  await audit("right panel lyrics");
  for (const p of ["home", "favorites", "albums", "artists"]) {
    await go(p);
    await app.sleep(800);
    await audit(`page ${p}`);
  }
  // sidebar library tabs
  for (const tab of ["playlists", "sources", "artists"]) {
    await js((tab) => document.querySelector(`#lib-tab-${tab}, [id$='-${tab}'][role=tab]`)?.click(), tab);
    await audit(`sidebar ${tab}`, tab === "sources" ? "audit-sidebar-sources" : undefined);
  }
  // toasts: favorite (F), S-07 can't play, S-10 lost then restored
  await go("all-music");
  await app.sleep(600);
  await js(() => document.querySelectorAll(".tm-row[id^=tm-row-]")[2]?.click());
  await js(() => document.querySelector(".tm-grid")?.focus());
  await js(() => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "f", bubbles: true })));
  await audit("toast favorite");
  await app.evaluate(emit("track-unplayable", { title: "Sample", format: "OPUS" }));
  await app.evaluate(emit("output-lost", "Speakers"));
  await audit("toasts S-07 + S-10 lost", "audit-toasts");
  await app.evaluate(emit("output-restored", "Speakers"));
  await audit("toast S-10 restored");
  // title-bar menus and popovers that open from buttons
  await js(() => document.querySelector(".tb-health")?.click());
  await audit("health chip popover");
  await js(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  // remove-source confirm (in-app dialog)
  await js(() => document.querySelector("#lib-tab-sources, [id$='-sources'][role=tab]")?.click());
  await app.sleep(300);
  const opened = await js(() => {
    const row = document.querySelector(".lib-list .source-row, .lib-list > *");
    row?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 120, clientY: 300 }));
    return !!row;
  });
  await app.sleep(300);
  await js(() => [...document.querySelectorAll("[role=menuitem], .lib-list button")].find((b) => /Remove/.test(b.textContent))?.click());
  await audit(`remove source confirm (row found: ${opened})`, "audit-remove-source");
});

// ---------- library states ----------
await session("states", freshDb("audit-s01"), async ({ app, audit }) => {
  await app.until("!!document.querySelector('.ls-state')", 30_000);
  await audit("S-01 first run", "audit-s01");
});
await session("states-rows", freshDb("audit-rows", "bench.db"), async ({ app, js, audit }) => {
  await js(() => window.__xcmpNavigate("all-music"));
  await app.until("!!document.querySelector('.tm-row:not([aria-busy])')", 180_000);
  const filter = (v) => js((v) => {
    const i = document.querySelector(".tm-filter input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, v);
    i.dispatchEvent(new Event("input", { bubbles: true }));
  }, v);
  await audit("all music 100k");
  await filter("corrupt");
  await audit("S-07 can't play rows", "audit-s07");
  await filter("zzzz no such track qqqq");
  await audit("S-05 no results", "audit-s05");
});

// S-02 first scan (100k library, audited while the scan runs), S-03 nothing playable
await session("s02", freshDb("audit-s02"), async ({ app, audit }) => {
  await app.invoke("source_add", { path: String.raw`D:\XCMP-TestLib\Music` });
  await app.evaluate("window.__xcmpNavigate('all-music')");
  await app.until("!!document.querySelector('.ls-scan') && document.querySelector('.tb-health-dot')?.dataset.tone === 'busy'", 60_000);
  await audit("S-02 first scan", "audit-s02");
});
await session("s03", freshDb("audit-s03"), async ({ app, audit }) => {
  mkdirSync(resolve(tmp, "empty-lib"), { recursive: true });
  await app.invoke("source_add", { path: resolve(tmp, "empty-lib") });
  await app.until("!!document.querySelector('.ls-state h1') && !document.querySelector('.ls-scan')", 30_000);
  await audit("S-03 no music found", "audit-s03");
});
// S-06: a temp copy of a small folder, scanned, then one file deleted from the copy and rescanned
await session("s06", freshDb("audit-s06"), async ({ app, js, audit }) => {
  const { cpSync, readdirSync } = await import("node:fs");
  const dir = resolve(tmp, "s06-lib");
  rmSync(dir, { recursive: true, force: true });
  cpSync(String.raw`D:\XCMP-TestLib\Music\Path Tester`, dir, { recursive: true });
  await app.invoke("source_add", { path: dir });
  await app.until("!document.querySelector('.ls-scan') && !!document.querySelector('.tb-health-dot[data-tone=ok]')", 60_000);
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(d, e.name)) : [resolve(d, e.name)]));
  rmSync(walk(dir).find((f) => /\.flac$/i.test(f)));
  await app.invoke("rescan");
  await app.until("document.querySelector('.tb-health-dot')?.dataset.tone === 'warn'", 30_000);
  await js(() => window.__xcmpNavigate("all-music"));
  await app.until("!!document.querySelector('.tm-row[data-missing]')", 20_000);
  await audit("S-06 missing row", "audit-s06");
  await js(() => document.querySelector(".tb-health").click());
  await audit("S-06 missing popover", "audit-s06-popover");
});
// S-08 a source the OS refuses (deny ACL on the Locked fixture for this run) + the in-app remove confirm
if (!only || only === "s08") {
  const { execFileSync } = await import("node:child_process");
  const locked = String.raw`D:\XCMP-TestLib\Locked`;
  execFileSync("icacls", [locked, "/deny", `${process.env.USERNAME}:(OI)(CI)(RX)`]);
  try {
    await session("s08", freshDb("audit-s08"), async ({ app, js, audit }) => {
      await app.invoke("source_add", { path: String.raw`D:\XCMP-TestLib\Music\Path Tester` });
      await app.until("!document.querySelector('.ls-scan') && !!document.querySelector('.tb-health-dot[data-tone=ok]')", 60_000);
      await app.invoke("source_add", { path: locked });
      await app.until("document.querySelector('.tb-health-dot')?.dataset.tone === 'warn'", 30_000);
      await js(() => document.querySelector("#lib-tab-sources")?.click());
      await audit("S-08 scan issue", "audit-s08");
      await js(() => [...document.querySelectorAll(".source-actions button")].at(-1)?.click());
      await app.until("!!document.querySelector('.xc-dialog')", 5_000);
      await audit("S-08 remove confirm", "audit-remove-confirm");
      await js(() => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
      await app.sleep(300);
      const afterEsc = await js(() => ({ dialog: !!document.querySelector(".xc-dialog"), sources: document.querySelectorAll(".source-row").length }));
      await js(() => [...document.querySelectorAll(".source-actions button")].at(-1)?.click());
      await app.until("!!document.querySelector('.xc-dialog')", 5_000);
      await js(() => document.querySelector(".xc-dialog-actions [data-variant=primary]").click());
      await app.sleep(1200);
      const afterConfirm = await js(() => ({ dialog: !!document.querySelector(".xc-dialog"), sources: document.querySelectorAll(".source-row").length }));
      await audit("after remove");
      results.removeFlow = { afterEsc, afterConfirm };
    });
  } finally {
    execFileSync("icacls", [locked, "/remove:d", process.env.USERNAME]);
  }
}
// S-09 a source on a subst drive that goes away
if (!only || only === "s09") {
  const { execFileSync } = await import("node:child_process");
  execFileSync("subst", ["X:", String.raw`D:\XCMP-TestLib\Music\Path Tester`]);
  try {
    await session("s09", freshDb("audit-s09"), async ({ app, js, audit }) => {
      await app.invoke("source_add", { path: "X:\\" });
      await app.until("!document.querySelector('.ls-scan') && !!document.querySelector('.tb-health-dot[data-tone=ok]')", 60_000);
      execFileSync("subst", ["X:", "/D"]);
      await app.invoke("rescan");
      await app.until("!!document.querySelector('.ls-banner')", 30_000);
      await js(() => window.__xcmpNavigate("all-music"));
      await audit("S-09 source offline", "audit-s09");
    });
  } finally {
    try { execFileSync("subst", ["X:", "/D"]); } catch { /* already gone */ }
  }
}

writeFileSync(resolve(out, "strings-audit.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
