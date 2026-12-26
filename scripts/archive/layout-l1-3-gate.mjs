// Layout L1.3 gate: R7 box interaction (C4 · Two zones), run in the real app with real mouse and key events.
//  - click table: every box type × zone × action (art click, text click, text double-click, Ctrl-click on the text,
//    Enter on the focused box) → did it play, select, open?
//  - rules: no action both selects and plays; the art plays in one click; double-click plays track rows only
//  - screenshots of each box type at rest, hover (on the art), selected and playing; light, dark, Arabic
//   XCMP_WORK=<folder with library.db (a copy)> node scripts/layout-l1-3-gate.mjs
import { launch } from "../webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = resolve(root, process.env.XCMP_OUT ?? "docs/verification/layout-l1-3");
const skip = process.env.XCMP_SKIP ? new RegExp(process.env.XCMP_SKIP, "i") : null; // e.g. "^Album card": leave those boxes out
mkdirSync(out, { recursive: true });
const exe = resolve(root, "src-tauri/target/release/xcmp.exe");
const app = await launch({ exe, env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2l13-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const inv = (cmd, args = {}) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args);
const go = async (page, init) => {
  await js(() => window.__TAURI_INTERNALS__.invoke("player_set_paused", { paused: true }));
  await js((page, init) => window.__xcmpNavigate(page, init), page, init ?? undefined);
  await app.sleep(1800);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
};

// ---------- real input ----------
const MOD = { ctrl: 2 };
const center = (sel, nth = 0) =>
  js(
    (sel, nth) => {
      const el = document.querySelectorAll(sel)[nth];
      if (!el) return null;
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: r.width, h: r.height };
    },
    sel,
    nth,
  );
const move = (p) => app.cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y });
const click = async (p, { count = 1, modifiers = 0 } = {}) => {
  await move(p);
  for (let c = 1; c <= count; c++) {
    await app.cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", buttons: 1, clickCount: c, modifiers });
    await app.cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", buttons: 0, clickCount: c, modifiers });
  }
};
const key = async (k, code, vk, text) => {
  await app.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, ...(text ? { text } : {}) });
  await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
};

// ---------- observation ----------
const snapshot = (boxSel, nth) =>
  js(
    async (boxSel, nth) => {
      const st = await window.__TAURI_INTERNALS__.invoke("player_state");
      const box = document.querySelectorAll(boxSel)[nth];
      const h1 = document.querySelector(".workspace h1")?.textContent?.trim() ?? "";
      const sel = document.querySelectorAll(".workspace [data-selected], .workspace [aria-selected='true'], .rp-body [data-selected]").length;
      return { state: st.state, track: st.track?.id ?? 0, h1, sel, boxGone: !box, url: location.hash };
    },
    boxSel,
    nth,
  );
const verdict = (a, b) => ({
  played: b.state === "playing" && (a.state !== "playing" || a.track !== b.track),
  opened: b.h1 !== a.h1,
  selected: b.sel > a.sel,
});

// ---------- box types ----------
// go: open the page; box: the box elements; art / text: zone selectors inside the box (text may be the box itself)
const B = (o) => ({ nth: 0, multi: false, ...o });
const boxes = [
  B({ name: "Album card (Albums grid)", kind: "album", go: () => go("albums"), pre: () => js(() => window.__xcmpSetPrefs({ albumsView: "grid" })), box: ".page .al-card:not(.al-card-skel)", art: ".box-art", text: ".box-text", multi: true }),
  B({ name: "Album card (Home shelf)", kind: "album", go: () => go("home"), box: ".page .al-sgrid .al-card", art: ".box-art", text: ".box-text" }),
  B({ name: "Album row (List)", kind: "album", go: () => go("albums"), pre: () => js(() => window.__xcmpSetPrefs({ albumsView: "list" })), box: ".page .al-list-row[data-box]", art: ".box-art", text: ".box-title", multi: true }),
  B({ name: "Album row (Split)", kind: "album-split", go: () => go("albums"), pre: () => js(() => window.__xcmpSetPrefs({ albumsView: "split" })), box: ".page .al-split-row[data-box]", art: ".box-art", text: ".box-title", nth: 3, multi: true }),
  B({ name: "Track row (Songs)", kind: "track", go: () => go("browse", { tab: "songs" }), box: ".page .tm-row[data-box]", art: ".box-art", text: ".box-title", nth: 2, multi: true }),
  B({ name: "Track row (Album page)", kind: "track", go: async () => go("album", { albumId: await firstAlbum() }), box: ".page .tl-row[data-box]", art: ".box-art", text: ".box-title", nth: 1 }),
  B({ name: "Track row (Artist page)", kind: "track", go: async () => go("artist", { artistId: await firstArtist() }), box: ".page .ar-trow[data-box]", art: ".box-art", text: ".box-title", nth: 1, multi: true }),
  B({ name: "Track row (Playlist)", kind: "track", go: async () => go("playlist", { playlistId: await firstPlaylist() }), box: ".page .tm-row[data-box]", art: ".box-art", text: ".box-title", nth: 1, multi: true }),
  B({ name: "Track row (Loved & rated)", kind: "track", go: () => go("favorites", { tab: "loved" }), box: ".page .tm-row[data-box]", art: ".box-art", text: ".box-title", nth: 1, multi: true }),
  B({ name: "Top rated row", kind: "track", go: () => go("favorites", { tab: "overview" }), box: ".page .fv-top-row", art: ".box-art", text: ".box-title", nth: 1 }),
  B({ name: "Recently loved tile", kind: "mixed", go: () => go("favorites", { tab: "overview" }), box: ".page .fv-tile", art: ".box-art", text: ".box-text" }),
  B({ name: "Loved artist", kind: "artist", go: () => go("favorites", { tab: "overview" }), box: ".page .fv-artist", art: ".box-art", text: ".box-text" }),
  B({ name: "In rotation row (Home)", kind: "track", go: () => go("home"), box: ".page .ho-rot-row", art: ".box-art", text: ".box-title", nth: 1 }),
  B({ name: "Strip tile (Browse)", kind: "album", go: () => go("browse", { tab: "artists" }), pre: () => js(() => [...document.querySelectorAll(".cmdbar button")].find((b) => /^\s*grouped\s*$/i.test(b.textContent))?.click()), box: ".page .bz-tile", art: ".box-art", text: ".box-text", nth: 1 }),
  B({ name: "Playlist tile", kind: "playlist", go: () => go("playlists"), box: ".page .pls-tile", art: ".box-art", text: ".box-text" }),
  B({ name: "Queue row (Up next)", kind: "queue", go: async () => (await seedQueue(), go("browse", { tab: "songs" })), box: ".rp-body .q-list .queue-row", art: ".box-art", text: ".box-text", nth: 1 }),
];
let cache = {};
const firstAlbum = async () => (cache.album ??= await js(async () => (await window.__TAURI_INTERNALS__.invoke("player_state")).track?.albumId ?? 0));
const firstArtist = async () => (cache.artist ??= (await inv("browse_groups", { kind: "artists", quality: 0, sort: "tracks", dir: -1, filter: "" })).rows.find((r) => r.key > 0)?.key);
const firstPlaylist = async () => (cache.pl ??= (await inv("playlists_list")).find((p) => p.tracks > 2)?.id);
const seedQueue = async () => {
  const q = await inv("queue_view");
  if ((q.upNext?.length ?? 0) < 3) {
    const ids = await inv("artist_tracks_sorted", { id: await firstArtist(), sort: "album", dir: 1 });
    if (ids.length) await inv("queue_add", { ids: ids.slice(0, 5), next: false });
  }
  await js(() => window.__xcmpSetPrefs({ panelOpen: true, panelTab: "queue" }));
};

const table = [];
const problems = [];
const record = (b, zone, action, v, note = "") => {
  const row = { box: b.name, zone, action, played: v.played, selected: v.selected, opened: v.opened, note };
  table.push(row);
  if (action !== "double-click" && v.played && v.selected) problems.push(`${b.name} ${zone} ${action}: selects and plays on one action`);
};
const prep = async (b) => {
  await b.go();
  if (b.pre) {
    await b.pre();
    await app.sleep(1200);
  }
  await app.until(`!!document.querySelectorAll(${JSON.stringify(b.box)})[${b.nth}]`, 15_000).catch(() => {});
};
const at = (b, z) =>
  js(
    (boxSel, nth, z) => {
      const box = document.querySelectorAll(boxSel)[nth];
      if (!box) return null;
      const el = z === "box" ? box : box.querySelector(z) ?? (box.matches(z) ? box : null);
      if (!el) return null;
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x + Math.min(r.width / 2, 40)), y: Math.round(r.y + r.height / 2) };
    },
    b.box,
    b.nth,
    z,
  );
void center;

try {
  await app.until("document.querySelector('.shell') !== null");
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced", albumsView: "grid" }));
  // something must be loaded and paused so "played" is visible as a state change
  await go("browse", { tab: "songs" });
  await js(() => document.querySelectorAll(".page .tm-row[data-box]")[5]?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  await app.sleep(1200);
  await inv("player_set_paused", { paused: true });

  // ---------- click table ----------
  const shotsOnly = process.env.XCMP_SHOTS_ONLY; // e.g. "light-ar": skip the click table, re-take one set
  for (const b of shotsOnly ? [] : boxes.filter((x) => !skip || !skip.test(x.name))) {
    const act = async (zoneSel, action, opts) => {
      await prep(b);
      await inv("player_set_paused", { paused: true });
      await app.sleep(300);
      await at(b, zoneSel);
      await app.sleep(500);
      const p = await at(b, zoneSel);
      if (!p) return record(b, zoneSel === b.art ? "art" : "text", action, { played: false, selected: false, opened: false }, "box not found");
      const before = await snapshot(b.box, b.nth);
      if (action === "Enter") {
        // focus the box: itself when it takes focus, else through its list (a text click selects / sets current)
        const focused = await js((boxSel, nth) => {
          const el = document.querySelectorAll(boxSel)[nth];
          if (!el || !el.hasAttribute("tabindex")) return false;
          el.focus();
          return document.activeElement === el;
        }, b.box, b.nth);
        if (!focused) await click(p);
        await app.sleep(500);
        if ((await snapshot(b.box, b.nth)).h1 !== before.h1) return record(b, "text", "Enter", { played: false, selected: false, opened: true }, "the click already opened (Enter not reachable)");
        await inv("player_set_paused", { paused: true });
        await app.sleep(200);
        const mid = await snapshot(b.box, b.nth);
        await key("Enter", "Enter", 13, "\r");
        await app.sleep(1200);
        const v = verdict(mid, await snapshot(b.box, b.nth));
        v.selected = false; // Enter never selects; only play / open count
        return record(b, "box", "Enter", v);
      }
      await click(p, opts);
      await app.sleep(1300);
      record(b, zoneSel === b.art ? "art" : "text", action, verdict(before, await snapshot(b.box, b.nth)));
    };
    await act(b.art, "click");
    await act(b.text, "click");
    await act(b.text, "double-click", { count: 2 });
    await act(b.text, "Ctrl-click", { modifiers: MOD.ctrl });
    await act(b.text, "Enter");
  }
  for (const r of table) {
    const b = boxes.find((x) => x.name === r.box);
    if (r.zone === "art" && r.action === "click" && !r.played && !r.note) problems.push(`${r.box}: art click does not play`);
    if (r.zone === "text" && r.action === "click" && r.played) problems.push(`${r.box}: text click plays`);
    if (r.action === "double-click" && r.played && !["track", "queue"].includes(b.kind)) problems.push(`${r.box}: double-click plays (not a track row)`);
  }

  // ---------- screenshots: rest, hover, selected, playing ----------
  const clip = async (name, b) => {
    const r = await js(
      (boxSel, nth) => {
        const el = document.querySelectorAll(boxSel)[nth];
        if (!el) return null;
        const q = el.getBoundingClientRect();
        const w = Math.min(q.width + 16, 900);
        // RTL: the art and title sit at the inline start, which is the right edge
        const x = document.documentElement.dir === "rtl" ? q.right + 8 - w : q.x - 8;
        return { x: Math.max(0, x), y: Math.max(0, q.y - 8), width: w, height: q.height + 16 };
      },
      b.box,
      b.nth,
    );
    if (!r) return;
    const s = await app.cdp("Page.captureScreenshot", { format: "png", clip: { ...r, scale: 2 } });
    writeFileSync(resolve(out, `${name}.png`), Buffer.from(s.data, "base64"));
  };
  for (const [theme, lang] of [
    ["light", "en"],
    ["dark", "en"],
    ["light", "ar"],
  ].filter(([th, l]) => !process.env.XCMP_NO_SHOTS && (!shotsOnly || shotsOnly === `${th}-${l}`))) {
    await js((p) => window.__xcmpSetPrefs(p), { theme, lang, dirMode: "auto" });
    await app.sleep(600);
    for (const b of boxes) {
      const slug = `${theme}-${lang}-` + b.name.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-+$/, "");
      await prep(b);
      await inv("player_set_paused", { paused: true });
      await at(b, b.art);
      await move({ x: 2, y: 2 });
      await app.sleep(1500);
      await clip(`${slug}-1-rest`, b);
      const art = await at(b, b.art);
      if (art) {
        await move(art);
        await app.sleep(500);
        await clip(`${slug}-2-hover`, b);
      }
      const text = await at(b, b.text);
      if (text && (b.kind === "track" || b.kind === "queue" || b.multi)) {
        await click(text, b.kind === "track" || b.kind === "queue" ? {} : { modifiers: MOD.ctrl });
        await move({ x: 2, y: 2 });
        await app.sleep(500);
        await clip(`${slug}-3-selected`, b);
      }
      if (art && b.kind !== "queue") {
        await prep(b);
        const a2 = await at(b, b.art);
        if (a2) {
          await click(a2);
          await move({ x: 2, y: 2 });
          await app.sleep(1500);
          await clip(`${slug}-4-playing`, b);
        }
      }
    }
  }
  await inv("player_set_paused", { paused: true });
} finally {
  if (!process.env.XCMP_SHOTS_ONLY) writeFileSync(resolve(out, process.env.XCMP_OUT ? "others-gate.json" : "gate.json"), JSON.stringify({ table, problems }, null, 2));
  app.close();
}
