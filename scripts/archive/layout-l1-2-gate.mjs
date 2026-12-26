// Layout L1.2 gate: PanelTabs (R6, P2) in the sidebar and the right panel.
//  - both strips at the narrowest, default and widest panel widths, light / dark / Arabic: screenshots (clips)
//  - fit rule: strip >= 300 px every label shows, < 300 only the active one; nothing overflows its tab, no ellipsis
//  - Queue's count shows in every state (active and inactive, narrow and wide)
//  - tooltip (title) and aria-label carry the full name
//  - keyboard: arrows move focus (mirrored in RTL), Home / End, Enter or Space selects
//   XCMP_WORK=<folder with library.db (a copy)> node scripts/layout-l1-2-gate.mjs
import { launch } from "../webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = resolve(root, "docs/verification/layout-l1-2");
mkdirSync(out, { recursive: true });
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const app = await launch({ exe, env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2l12-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const W = { min: { sidebarW: 200, panelW: 280 }, def: { sidebarW: 248, panelW: 320 }, max: { sidebarW: 360, panelW: 440 } };

/** every strip: width, and per tab its name, state, label shown, overflow, count, title, aria-label */
const measure = () =>
  js(() =>
    [...document.querySelectorAll(".pt-strip")].map((s) => {
      const r = s.getBoundingClientRect();
      return {
        where: s.closest(".rp-head") ? "panel" : "sidebar",
        width: Math.round(r.width),
        rect: { x: r.x, y: r.y, w: r.width, h: r.height },
        stripOverflow: s.scrollWidth > s.clientWidth + 1,
        tabs: [...s.querySelectorAll(".pt-tab")].map((t) => {
          const l = t.querySelector(".pt-label");
          const cs = getComputedStyle(l);
          return {
            title: t.title,
            aria: t.getAttribute("aria-label"),
            selected: t.getAttribute("aria-selected") === "true",
            label: cs.display !== "none",
            labelText: l.textContent,
            ellipsis: cs.textOverflow === "ellipsis" || l.scrollWidth > l.clientWidth + 1,
            overflow: t.scrollWidth > t.clientWidth + 1,
            count: t.querySelector(".pt-count")?.textContent ?? null,
          };
        }),
      };
    }),
  );
const clip = async (name, rect) => {
  const pad = 12;
  const r = await app.cdp("Page.captureScreenshot", {
    format: "png",
    clip: { x: Math.max(0, rect.x - pad), y: Math.max(0, rect.y - pad), width: rect.w + pad * 2 + 32, height: rect.h + pad * 2, scale: 2 },
  });
  writeFileSync(resolve(out, `${name}.png`), Buffer.from(r.data, "base64"));
};

const results = { cases: {}, keyboard: {}, problems: [] };
const check = (key, strips) => {
  for (const s of strips) {
    const wide = s.width >= 300;
    if (s.stripOverflow) results.problems.push(`${key} ${s.where}: strip overflows`);
    for (const t of s.tabs) {
      const want = wide || t.selected;
      if (t.label !== want) results.problems.push(`${key} ${s.where} ${t.title}: label ${t.label ? "shown" : "hidden"} at ${s.width}`);
      if (t.ellipsis || t.overflow) results.problems.push(`${key} ${s.where} ${t.title}: truncated`);
      if (!t.title || t.title !== t.labelText) results.problems.push(`${key} ${s.where} ${t.title}: tooltip is not the full name`);
      if (!t.aria?.startsWith(t.labelText)) results.problems.push(`${key} ${s.where} ${t.title}: aria-label`);
    }
    if (s.where === "panel" && s.tabs[0].count === null) results.problems.push(`${key}: Queue count missing`);
  }
};

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await js(() => window.__TAURI_INTERNALS__.invoke("player_set_paused", { paused: true }));
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1000, deviceScaleFactor: 1, mobile: false });

  for (const theme of process.env.ONLY_KB ? [] : ["light", "dark"]) {
    for (const lang of ["en", "ar"]) {
      if (theme === "dark" && lang === "ar") continue;
      for (const [wk, w] of Object.entries(W)) {
        for (const panelTab of ["queue", "info"]) {
          if (panelTab === "info" && theme === "dark") continue;
          await js((p) => window.__xcmpSetPrefs(p), { theme, lang, dirMode: "auto", panelOpen: true, panelTab, ...w });
          await app.sleep(700);
          const key = `${theme}-${lang}-${wk}-${panelTab}`;
          const strips = await measure();
          results.cases[key] = strips.map((s) => ({ where: s.where, width: s.width, tabs: s.tabs.map((t) => `${t.title}${t.selected ? "*" : ""}${t.label ? "" : " (icon)"}${t.count ? " " + t.count : ""}`).join(" · ") }));
          check(key, strips);
          for (const s of strips) await clip(`${key}-${s.where}`, s.rect);
        }
      }
    }
  }

  // keyboard, en and ar: focus Queue, ArrowRight / ArrowLeft / End / Home move focus only; Enter and Space select
  for (const lang of ["en", "ar"]) {
    await js((p) => window.__xcmpSetPrefs(p), { theme: "light", lang, dirMode: "auto", panelOpen: true, panelTab: "queue", ...W.def });
    await app.sleep(600);
    const state = () =>
      js(() => ({
        focus: document.activeElement?.title ?? null,
        selected: document.querySelector(".rp-head .pt-tab[aria-selected=true]")?.title,
      }));
    const key = async (k, code, vk) => {
      await app.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, ...(k === " " ? { text: " " } : k === "Enter" ? { text: "\r" } : {}) });
      await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
      await app.sleep(250);
      return state();
    };
    await js(() => document.querySelector(".rp-head .pt-tab[aria-selected=true]").focus());
    const steps = {};
    steps.start = await state();
    steps.right = await key("ArrowRight", "ArrowRight", 39);
    steps.right2 = await key("ArrowRight", "ArrowRight", 39);
    steps.left = await key("ArrowLeft", "ArrowLeft", 37);
    steps.end = await key("End", "End", 35);
    steps.home = await key("Home", "Home", 36);
    steps.right3 = await key("ArrowRight", "ArrowRight", 39);
    steps.enter = await key("Enter", "Enter", 13);
    steps.right4 = await key("ArrowRight", "ArrowRight", 39);
    steps.space = await key(" ", "Space", 32);
    results.keyboard[lang] = steps;
  }
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify(results, null, 2));
  app.close();
}
