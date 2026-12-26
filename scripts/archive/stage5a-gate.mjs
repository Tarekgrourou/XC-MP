// Stage 5A gate: All Music (02), global search (13), missing file (16) against the real backend
// (release app + a populated throwaway database). Writes screenshots and checks to docs/verification/stage-5a/.
//   node scripts/stage5a-gate.mjs <db>
// The database must hold the 100k test library; a few of its files may be moved away beforehand to show S-06.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const out = resolve(root, "docs/verification/stage-5a");
mkdirSync(out, { recursive: true });
const dbPath = process.argv[2];
const results = {};

const app = await launch({ exe, env: { XCMP_DB: dbPath } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const size = (width, height) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const shot = async (name) => {
  await app.sleep(400);
  await app.screenshot(resolve(out, `${name}.png`));
};
const prefs = (patch) =>
  js((p) => {
    const cur = JSON.parse(localStorage.getItem("xcmp.prefs") || "{}");
    localStorage.setItem("xcmp.prefs", JSON.stringify({ ...cur, ...p }));
  }, patch);

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await size(1440, 900);

  // ---------- 02 All Music ----------
  const toAll = () =>
    js(() => {
      const el = [...document.querySelectorAll(".sb-nav *")].find((e) => e.children.length === 0 && e.textContent.trim() === "All Music");
      el?.closest("button, a, [role]")?.click();
    });
  await toAll();
  await app.until("document.querySelectorAll('.tm-row[aria-selected]').length > 10", 60_000);
  await shot("02-all-music-1440-light");
  await size(1100, 700);
  await shot("02-all-music-1100-light");
  await size(1440, 900);

  // columns: add Genre, Bitrate, Sample rate, Plays, Date added, Size via the view store (same path as the menu)
  results.columns = await js(async () => {
    const t0 = performance.now();
    document.querySelector(".tm-tbtn:last-of-type")?.click();
    await new Promise((r) => setTimeout(r, 300));
    const items = [...document.querySelectorAll(".xc-menu [role=menuitemcheckbox]")].map((b) => b.textContent.trim());
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    document.querySelector(".xc-menu")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return { menu: items, ms: performance.now() - t0 };
  });

  // context menu on row 3
  await js(() => {
    const r = document.querySelector("#tm-row-2");
    const b = r.getBoundingClientRect();
    r.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: b.left + 220, clientY: b.top + b.height / 2 }));
  });
  await app.sleep(300);
  results.contextMenu = await js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem]")].map((b) => `${b.textContent.trim()}${b.getAttribute("aria-disabled") ? " (disabled)" : ""}`));
  await shot("02-context-menu");

  // Properties
  await js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem]")].find((b) => b.textContent.trim() === "Properties")?.click());
  await app.until("!!document.querySelector('.xc-props')", 10_000);
  await shot("02-properties");
  results.properties = await js(() => [...document.querySelectorAll(".xc-props dt")].map((d) => d.textContent));
  await js(() => document.querySelector(".xc-dialog")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await app.sleep(300);

  // selection bar: click row 1, shift-click row 6
  await js(() => {
    document.querySelector("#tm-row-0").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    document.querySelector("#tm-row-5").dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
  });
  await app.until("!!document.querySelector('.tm-selbar')", 5000);
  results.selectionBar = await js(() => document.querySelector(".tm-selbar").innerText.replace(/\n/g, " · "));
  await shot("02-selection-bar");
  await js(() => document.querySelector(".tm-grid").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));

  // ---------- 13 Global search ----------
  const search = async (q) => {
    await js(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true })));
    await app.until("!!document.querySelector('.sp input')", 5000);
    await js((q) => {
      const i = document.querySelector(".sp input");
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      set.call(i, q);
      i.dispatchEvent(new Event("input", { bubbles: true }));
    }, q);
    await app.until("document.querySelectorAll('.sp [role=option]').length > 0 || !!document.querySelector('.sp-empty')", 5000);
  };
  await search("harbour");
  await js(() => document.querySelector(".sp input").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
  await shot("13-search-1440-light");
  results.search = await js(() => ({
    groups: [...document.querySelectorAll(".sp-group")].map((g) => g.textContent),
    options: document.querySelectorAll(".sp [role=option]").length,
    active: document.querySelector(".sp input").getAttribute("aria-activedescendant"),
  }));
  // timing through the real IPC path
  results.searchIpc = await js(async () => {
    const qs = ["lantern", "harbour", "salt road", "the", "sea", "ليل", "a", "gh", "ac/dc", "zzzz"];
    const ms = [];
    for (let r = 0; r < 5; r++)
      for (const q of qs) {
        const t0 = performance.now();
        await window.__TAURI_INTERNALS__.invoke("library_search", { query: q, perGroup: 5 });
        ms.push(performance.now() - t0);
      }
    ms.sort((a, b) => a - b);
    return { n: ms.length, p50: ms[Math.floor(ms.length / 2)], p95: ms[Math.floor(ms.length * 0.95)], max: ms[ms.length - 1] };
  });
  // Enter opens All Music filtered to the result
  await js(() => document.querySelector(".sp input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  await app.sleep(800);
  results.enterOpens = await js(() => ({ page: document.querySelector("h1")?.textContent, filter: document.querySelector(".tm-filter input")?.value, count: document.querySelector(".tm-count")?.innerText }));
  await search("zzzzq");
  await shot("13-search-no-results");
  await js(() => document.querySelector(".sp input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));

  // ---------- 16 Missing file ----------
  results.missing = await js(async () => {
    const list = await window.__TAURI_INTERNALS__.invoke("library_missing", { limit: 8 });
    return list.length;
  });
  if (results.missing > 0) {
    await js(() => {
      const i = document.querySelector(".tm-filter input");
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      set.call(i, "");
      i.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const firstMissing = await js(async () => (await window.__TAURI_INTERNALS__.invoke("library_missing", { limit: 1 }))[0].title);
    await js((q) => {
      const i = document.querySelector(".tm-filter input");
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      set.call(i, q);
      i.dispatchEvent(new Event("input", { bubbles: true }));
    }, firstMissing);
    await app.until("!!document.querySelector('.tm-row[data-missing]')", 10_000);
    await js(() => document.querySelector(".tm-row[data-missing]").dispatchEvent(new PointerEvent("pointerenter")));
    await shot("16-missing-row");
    await js(() => document.querySelector(".tb-health").click());
    await app.until("!!document.querySelector('.tb-missing-row')", 5000);
    await shot("16-missing-list");
    await js(() => document.querySelector(".tb-missing").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  }

  // ---------- dark + RTL ----------
  await prefs({ theme: "dark" });
  await app.evaluate("location.reload()");
  await app.until("document.querySelector('.shell') !== null");
  await toAll();
  await app.until("document.querySelectorAll('.tm-row[aria-selected]').length > 10", 60_000);
  await shot("02-all-music-1440-dark");
  await search("harbour");
  await shot("13-search-1440-dark");
  await js(() => document.querySelector(".sp input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));

  await prefs({ theme: "light", lang: "ar" });
  await app.evaluate("location.reload()");
  await app.until("document.querySelector('.shell') !== null");
  await toAll();
  await app.until("document.querySelectorAll('.tm-row[aria-selected]').length > 10", 60_000);
  await js(() => {
    const r = document.querySelector("#tm-row-2");
    const b = r.getBoundingClientRect();
    r.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: b.right - 220, clientY: b.top + b.height / 2 }));
  });
  await shot("02-all-music-1440-rtl");
  await js(() => document.querySelector(".xc-menu")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await search("harbour");
  await shot("13-search-1440-rtl");
  await prefs({ lang: "en" });
} catch (e) {
  results.error = String(e);
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  app.close();
}
