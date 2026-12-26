// Layout L1.3 fix 2 gate: album cards toggle the inline preview (R7 exception 3), real mouse and key events.
// Per album-card context: art click and text click toggle the preview (no play, no navigation); the ▶ circle plays and
// does not toggle; double-click opens the album page (and is the preview painted in between? measured at 0 and 120 ms
// between the presses); Enter toggles; Esc closes; the preview's ✕ closes.
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] [XCMP_ONLY=<regex>] node scripts/layout-l1-3-fix2-gate.mjs
import { launch } from "../webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/layout-l1-3-fix2");
// XCMP_ONLY: regex of context names to run (e.g. "Artist|More by")
const only = process.env.XCMP_ONLY ? new RegExp(process.env.XCMP_ONLY) : null;
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(root, "src-tauri/target/release/xcmp.exe"), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2f2-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const inv = (cmd, args = {}) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args);

const press = (p, c, modifiers = 0) => app.cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", buttons: 1, clickCount: c, modifiers });
const release = (p, c, modifiers = 0) => app.cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", buttons: 0, clickCount: c, modifiers });
const move = (p) => app.cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y });
const key = async (k, code, vk, text) => {
  await app.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, ...(text ? { text } : {}) });
  await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
};

let ids = {};
const contexts = [
  { name: "Albums grid", go: () => nav("albums", undefined, { albumsView: "grid" }), scope: ".page" },
  { name: "Home shelf", go: () => nav("home"), scope: ".page .al-sgrid" },
  { name: "Artist discography", go: () => nav("artist", { artistId: ids.artist }), scope: ".page .al-sgrid" },
  { name: "Album More by", go: () => nav("album", { albumId: ids.album }), scope: ".page .al-sgrid" },
  { name: "Genre Albums", go: () => nav("genre", { genre: ids.genre }), scope: ".page" },
  { name: "Decade Albums", go: () => nav("decade", { decade: ids.decade }), scope: ".page" },
];
async function nav(page, init, prefs) {
  await inv("player_set_paused", { paused: true });
  if (prefs) await js((p) => window.__xcmpSetPrefs(p), prefs);
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1800);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
}
const state = (scope) =>
  js(async (scope) => {
    const st = await window.__TAURI_INTERNALS__.invoke("player_state");
    return {
      playing: st.state === "playing",
      track: st.track?.id ?? 0,
      preview: !!document.querySelector(`${scope} .al-preview`) || !!document.querySelector(".page .al-preview"),
      h1: document.querySelector(".workspace h1")?.textContent?.trim() ?? "",
      page: document.querySelector(".page")?.className ?? "",
    };
  }, scope);
/** points on the first card of the context: art corner (off the circle), the ▶ circle, the text */
const points = (scope) =>
  js((scope) => {
    const card = document.querySelector(`${scope} .al-card:not(.al-card-skel)`);
    if (!card) return null;
    card.scrollIntoView({ block: "center" });
    const art = card.querySelector(".box-art").getBoundingClientRect();
    const text = card.querySelector(".box-text").getBoundingClientRect();
    return {
      art: { x: Math.round(art.x + art.width * 0.2), y: Math.round(art.y + art.height * 0.25) },
      circle: { x: Math.round(art.x + art.width / 2), y: Math.round(art.y + art.height / 2) },
      text: { x: Math.round(text.x + Math.min(text.width / 2, 40)), y: Math.round(text.y + text.height / 2) },
      title: card.querySelector(".box-title")?.textContent?.trim(),
    };
  }, scope);

const table = [];
const problems = [];
const row = (ctx, action, r, note = "") => {
  table.push({ context: ctx.name, action, ...r, note });
};

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, albumsView: "grid" }));
  // ids for the detail pages: an artist with several albums, an album whose artist has more, a genre, a decade
  const arts = (await inv("browse_groups", { kind: "artists", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
  ids.artist = arts[0].key;
  const gen = (await inv("browse_groups", { kind: "genres", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
  ids.genre = gen[0].key;
  const dec = (await inv("browse_groups", { kind: "decades", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.filter((r) => r.key > 0);
  ids.decade = dec[0].key;
  // an album page with a More by row: the first album of an artist with two or more
  for (const ar of arts.slice(0, 20)) {
    const al = await inv("artist_albums", { id: ar.key });
    if (al.length >= 2) {
      ids.album = al[0].id;
      break;
    }
  }
  // something loaded and paused, so a play is a state change
  await nav("browse", { tab: "songs" });
  await js(() => document.querySelectorAll(".page .tm-row[data-box]")[5]?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  await app.sleep(1200);
  await inv("player_set_paused", { paused: true });

  for (const ctx of contexts.filter((c) => !only || only.test(c.name))) {
    const fresh = async () => {
      await ctx.go();
      await app.until(`!!document.querySelector(${JSON.stringify(ctx.scope + " .al-card:not(.al-card-skel)")})`, 15_000).catch(() => {});
      await app.sleep(300);
      return points(ctx.scope);
    };
    let p = await fresh();
    if (!p) {
      row(ctx, "all", {}, "no album card on this page");
      problems.push(`${ctx.name}: no album card found`);
      continue;
    }
    // art click (off the circle) → toggles, no play, no navigation; second art click closes
    for (const [action, at] of [
      ["art click", "art"],
      ["text click", "text"],
    ]) {
      p = await fresh();
      const a = await state(ctx.scope);
      await app.sleep(600); // Home fills its sections late: measure again once the layout has settled
      p = await points(ctx.scope);
      await move(p[at]);
      await app.sleep(200);
      await press(p[at], 1);
      await release(p[at], 1);
      await app.sleep(700);
      const b = await state(ctx.scope);
      await press(p[at], 1);
      await release(p[at], 1);
      await app.sleep(700);
      const c = await state(ctx.scope);
      const r = { opened: b.preview && !a.preview, closedAgain: !c.preview, played: b.playing && !a.playing, navigated: b.h1 !== a.h1 };
      row(ctx, action, r);
      if (!r.opened || !r.closedAgain || r.played || r.navigated) problems.push(`${ctx.name} ${action}: ${JSON.stringify(r)}`);
    }
    // ▶ circle → plays, no preview
    {
      p = await fresh();
      await app.sleep(600);
      p = await points(ctx.scope);
      // pages that keep laying out (Album page tracklist) can move the card: press only once the ▶ is under the pointer
      let at = p.circle;
      for (let k = 0; k < 4; k++) {
        await move({ x: 2, y: 2 });
        await app.sleep(150);
        p = await points(ctx.scope);
        await move(p.art);
        await app.sleep(250);
        at = await js((scope) => {
          const play = document.querySelector(`${scope} .al-card:not(.al-card-skel) .box-play`);
          if (!play) return null;
          const r = play.getBoundingClientRect();
          const pt = { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
          return document.elementFromPoint(pt.x, pt.y)?.closest(".box-play") ? pt : null;
        }, ctx.scope);
        if (at) break;
      }
      if (!at) at = p.circle;
      await move(at);
      await app.sleep(300);
      const a = await state(ctx.scope);
      await press(at, 1);
      await release(at, 1);
      await app.sleep(1300);
      const b = await state(ctx.scope);
      const r = { played: b.playing && (!a.playing || a.track !== b.track), preview: b.preview, navigated: b.h1 !== a.h1 };
      row(ctx, "▶ click", r);
      if (!r.played || r.preview || r.navigated) problems.push(`${ctx.name} ▶: ${JSON.stringify(r)}`);
      await inv("player_set_paused", { paused: true });
    }
    // double-click → album page; was a preview frame painted in between? (gap between the presses: 0 and 120 ms)
    for (const gap of [0, 120]) {
      p = await fresh();
      await js(() => {
        window.__pv = { frames: 0, seen: false };
        const tick = () => {
          if (document.querySelector(".al-preview")) window.__pv.frames++;
          window.__pv.raf = requestAnimationFrame(tick);
        };
        window.__pv.raf = requestAnimationFrame(tick);
      });
      const a = await state(ctx.scope);
      await move(p.text);
      await press(p.text, 1);
      await release(p.text, 1);
      if (gap) await app.sleep(gap);
      await press(p.text, 2);
      await release(p.text, 2);
      await app.sleep(1500);
      const b = await state(ctx.scope);
      const frames = await js(() => (cancelAnimationFrame(window.__pv.raf), window.__pv.frames));
      const r = { navigated: b.h1 !== a.h1 && /album/.test(b.page + b.h1) ? true : b.h1 !== a.h1, previewFrames: frames, previewAfter: b.preview };
      row(ctx, `double-click (${gap} ms)`, r, frames ? `preview painted ${frames} frame(s) before the page changed` : "");
      if (!r.navigated) problems.push(`${ctx.name} double-click ${gap} ms: did not open the album page`);
      if (gap === 0 && frames) problems.push(`${ctx.name} double-click 0 ms: preview flashed`);
    }
    // Enter toggles, Esc closes; ✕ closes
    {
      p = await fresh();
      await js((scope) => document.querySelector(`${scope} .al-card:not(.al-card-skel)`)?.focus(), ctx.scope);
      await app.sleep(200);
      await key("Enter", "Enter", 13, "\r");
      await app.sleep(700);
      const b = await state(ctx.scope);
      await key("Escape", "Escape", 27);
      await app.sleep(500);
      const c = await state(ctx.scope);
      await js((scope) => document.querySelector(`${scope} .al-card:not(.al-card-skel)`)?.focus(), ctx.scope);
      await key("Enter", "Enter", 13, "\r");
      await app.sleep(700);
      const x = await js(() => {
        // the preview's ✕ (icon "close", label "Collapse")
        const btn = document.querySelector(".page .al-preview button:has(use[href$='i-close'])") ?? [...document.querySelectorAll(".page .al-preview button")].find((el) => /collapse|close/i.test(el.getAttribute("aria-label") ?? ""));
        if (!btn) return null;
        const r = btn.getBoundingClientRect();
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
      });
      let closedByX = false;
      if (x) {
        await move(x);
        await press(x, 1);
        await release(x, 1);
        await app.sleep(500);
        closedByX = !(await state(ctx.scope)).preview;
      }
      const r = { enterOpens: b.preview, escCloses: b.preview && !c.preview, xCloses: closedByX };
      row(ctx, "Enter / Esc / ✕", r);
      if (!r.enterOpens || !r.escCloses || !r.xCloses) problems.push(`${ctx.name} keys: ${JSON.stringify(r)}`);
    }
    // a screenshot of the open preview (light)
    p = await fresh();
    await move(p.text);
    await press(p.text, 1);
    await release(p.text, 1);
    await move({ x: 2, y: 2 });
    await app.sleep(900);
    const shot = await app.cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(resolve(out, `preview-${ctx.name.toLowerCase().replace(/[^a-z]+/g, "-")}.png`), Buffer.from(shot.data, "base64"));
  }
  await inv("player_set_paused", { paused: true });
} finally {
  writeFileSync(resolve(out, "gate.json"), JSON.stringify({ table, problems }, null, 2));
  app.close();
}
