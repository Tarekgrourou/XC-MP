// 1.4-F gate (CR-47, CR-48, N16, N18, docs/design/v1.4/CHANGE-REQUESTS.md), in the real app:
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] [XCMP_EXE=<xcmp.exe>] [XCMP_ONLY=results|recent|light|dark] node scripts/find-14f-gate.mjs
// The bench build by default, or a debug build with the Vite dev server (started after the last edit), passed as XCMP_EXE.
// `results` and `recent` use a small library of silent files made here; `light` and `dark` (both languages at every width)
// a copy of a real one. Two apps at a time.
import { launch } from "./webview-cdp.mjs";
import { DatabaseSync } from "node:sqlite";
import { copyFileSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const exe = resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe"));
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.4-find");
mkdirSync(out, { recursive: true });

const table = [];
const record = (bug, check, ok, detail = "") => {
  table.push({ bug, check, ok: !!ok, detail: typeof detail === "string" ? detail : (JSON.stringify(detail) ?? "") });
  if (!ok) console.log(`FAIL ${bug} · ${check}: ${table.at(-1).detail.slice(0, 700)}`);
};

// ---------- files ----------
const sync = (n) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
function id3(tags) {
  const frames = Object.entries(tags).filter(([, v]) => v).map(([id, v]) => {
    const body = Buffer.concat([Buffer.from([3]), Buffer.from(id === "USLT" ? `eng\0${v}` : v)]);
    return Buffer.concat([Buffer.from(id, "latin1"), Buffer.from([...sync(body.length), 0, 0]), body]);
  });
  const body = Buffer.concat(frames);
  return Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, ...sync(body.length)]), body]);
}
const chunk = (id, b) => {
  const h = Buffer.alloc(8);
  h.write(id, 0, "latin1");
  h.writeUInt32LE(b.length, 4);
  return Buffer.concat([h, b, Buffer.alloc(b.length % 2)]);
};
function wav(sec, tags) {
  const fmt = Buffer.alloc(16);
  [[1, 0], [1, 2], [2, 12], [16, 14]].forEach(([v, o]) => fmt.writeUInt16LE(v, o));
  fmt.writeUInt32LE(8000, 4);
  fmt.writeUInt32LE(16000, 8);
  return chunk("RIFF", Buffer.concat([Buffer.from("WAVE"), chunk("fmt ", fmt), chunk("data", Buffer.alloc(16000 * sec)), chunk("id3 ", id3(tags))]));
}
/** Silent MPEG-1 Layer III frames, 128 kbps, 44.1 kHz, mono. */
function mp3(sec, tags) {
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0xc0]);
  return Buffer.concat([id3(tags), ...Array(Math.ceil((sec * 44100) / 1152)).fill(frame)]);
}
const music = resolve(work, `music-${Date.now()}`);
function file(folder, name, data) {
  const p = resolve(music, folder, name);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
  return p;
}
const song = (album, disc, no, title, sec, more = {}) => ({ TIT2: title, TPE1: "Ann", TPE2: "Ann", TALB: album, TDRC: "2001", TCON: "Ambient", TPOS: disc && String(disc), TRCK: String(no), ...more, sec });
const put = (kind, folder, name, { sec, ...tags }) => file(folder, name, kind(sec, tags));
for (let n = 1; n <= 40; n++) put(wav, "Long Road", `${n}.wav`, song("Long Road", 0, n, n === 33 ? "Café Lantern" : `Road ${n}`, 30, { TCON: "Jazz" }));
for (let n = 1; n <= 7; n++) put(wav, `Band ${n}`, "1.wav", { ...song(`Zebra ${n}`, 0, 1, `Zebra song ${n}`, 30), TPE1: `Zebra Band ${n}`, TPE2: `Zebra Band ${n}`, TCON: "Électro" });
put(wav, "Arabic", "1.wav", { ...song("أغاني", 0, 1, "ليلة طَرب", 30), TPE1: "فنان", TPE2: "فنان", TCON: "طرب" });
put(wav, "Loose", "1.wav", { ...song("", 0, 1, "Nowhere song", 30), TCON: "" });
const FILES = 49;

async function session(tag, port, real, body) {
  const dir = resolve(work, `f-${tag}-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  if (real) copyFileSync(resolve(work, "library.db"), resolve(dir, "library.db"));
  const app = await launch({ exe, port, env: { XCMP_DB: resolve(dir, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(dir, "wv") } });
  const js = (f, ...a) => app.evaluate(`(${f})(...${JSON.stringify(a)})`);
  const a = {
    app, js, db: resolve(dir, "library.db"),
    settle: (ms = 350) => app.sleep(ms),
    prefs: async (p) => (await js((p) => void window.__xcmpSetPrefs(p), p), await app.sleep(250)),
    size: async (width, height = 900) => (await app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }), await app.sleep(350)),
    shot: (f) => app.screenshot(resolve(out, f)),
    mouse: (type, x, y, o = {}) => app.cdp("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" || type === "mouseWheel" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: type === "mouseMoved" || type === "mouseWheel" ? 0 : (o.count ?? 1), ...(type === "mouseWheel" ? { deltaX: 0, deltaY: o.dy } : {}) }),
    key: async (key, code, vk) => {
      const text = key === "Enter" ? "\r" : undefined; // a button is pressed by the character
      await app.cdp("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code, windowsVirtualKeyCode: vk, text });
      await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk });
      await app.sleep(150);
    },
    until: async (f, ms = 8000, ...args) => {
      for (const t0 = Date.now(); Date.now() - t0 < ms; await app.sleep(60)) if (await js(f, ...args)) return true;
      return false;
    },
    texts: (sel) => js((s) => [...document.querySelectorAll(s)].map((e) => e.textContent.trim()), sel),
    /** centre of the first shown element that matches, and has the text if given; scrolled into view */
    at: (sel, text) => js((s, t) => { const e = [...document.querySelectorAll(s)].find((e) => e.offsetWidth && (!t || e.textContent.includes(t))); if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel, text),
  };
  a.click = async (sel, text, count = 1) => {
    const p = await a.at(sel, text);
    if (!p) throw new Error(`nothing to click: ${sel} ${text ?? ""}`);
    await a.mouse("mouseMoved", ...p);
    for (let c = 1; c <= count; c++) (await a.mouse("mousePressed", ...p, { count: c }), await a.mouse("mouseReleased", ...p, { count: c }));
    await app.sleep(250);
  };
  a.now = () => js(() => document.querySelector(".pb-now-text > span")?.textContent ?? "");
  a.plays = (title, ms = 6000) => a.until((t) => document.querySelector(".pb-now-text > span")?.textContent === t, ms, title);
  try {
    await app.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await app.until("document.readyState === 'complete' && !!document.querySelector('.playbar')", 60_000);
    // bench builds have the hooks; on the dev server they come from the modules themselves
    if (await js(() => location.port === "1420"))
      await app.evaluate(`Promise.all(["/src/prefs/prefs.ts", "/src/shell/nav.ts"].map((m) => import(m))).then(([p, n]) => { window.__xcmpSetPrefs = p.setPrefs; window.__xcmpNavigate = n.navigate; return 1; })`);
    await app.until("typeof window.__xcmpSetPrefs === 'function' && typeof window.__xcmpNavigate === 'function'");
    await app.sleep(500); // the saved preferences load first
    await a.prefs({ theme: "light", lang: "en", dirMode: "auto", sidebarW: 256, panelW: 320, panelOpen: false, panelTab: "queue", muted: true });
    await a.size(1440);
    if (!real) {
      await app.invoke("source_add", { path: music });
      const t0 = Date.now();
      let found = [];
      while (found.length < FILES && Date.now() - t0 < 30_000) {
        await app.sleep(300);
        const v = await app.invoke("library_query", { sort: { key: "path", dir: 1 }, filter: "", hideUnavailable: false, blockStart: 0, n: 200 }).catch(() => null);
        found = v?.rows ?? [];
      }
      a.id = Object.fromEntries(found.map((r) => [r.title, r.id]));
      a.rows = found;
      if (found.length !== FILES) throw new Error(`library: ${found.length} of ${FILES} files`);
      await app.sleep(600);
    }
    await body(a);
    const errors = (await js(() => window.__xcmpErrors)).filter((e) => !/ResizeObserver loop/.test(e)); // harmless browser notice
    record("all", `${tag}: console clean`, errors.length === 0, errors.slice(0, 3).join(" || ").slice(0, 600));
  } catch (e) {
    record("all", `${tag}: ran to the end`, false, String(e?.stack ?? e).slice(0, 600));
  } finally {
    await app.close();
  }
}

const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
const DOWN = ["ArrowDown", "ArrowDown", 40], UP = ["ArrowUp", "ArrowUp", 38], ENTER = ["Enter", "Enter", 13], ESC = ["Escape", "Escape", 27], TAB = ["Tab", "Tab", 9], DEL = ["Delete", "Delete", 46];

/** Everything by keys: Ctrl K, text, arrows. */
function palette(a) {
  const { app, js } = a;
  const ctrl = async (key, code, vk) => (await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code, windowsVirtualKeyCode: vk, modifiers: 2 }), await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk }), await a.settle(250));
  const open = async () => {
    await ctrl("k", "KeyK", 75);
    if (!(await a.until(() => document.activeElement?.matches(".sp-field input")))) throw new Error("search did not open");
  };
  const type = async (text) => {
    await js(() => document.querySelector(".sp-field input").select());
    await app.cdp("Input.insertText", { text });
    await a.until((q) => document.querySelector(".sp-field input").value === q, 2000, text);
    await a.settle(400);
  };
  const look = () =>
    js(() => ({
      groups: [...document.querySelectorAll("#sp-list [role=group]")].map((g) => [g.querySelector(".t-caption").textContent, ...[...g.querySelectorAll(".sp-label")].map((e) => e.textContent)]),
      sel: document.querySelector('.sp-opt[aria-selected="true"] .sp-label')?.textContent,
      acts: [...document.querySelectorAll('.sp-opt[aria-selected="true"] .sp-acts button')].map((b) => b.textContent),
      shownActs: document.querySelectorAll(".sp-acts").length,
      value: document.querySelector(".sp-field input")?.value,
      focus: document.activeElement.matches(".sp-field input") ? "field" : document.activeElement.textContent,
    }));
  /** arrow to the row with this text (and in this group) */
  const to = async (text, group) => {
    for (let n = 0; n < 40; n++) {
      if (await js((t, g) => { const e = document.querySelector('.sp-opt[aria-selected="true"]'); return e?.querySelector(".sp-label").textContent === t && (!g || e.closest("[role=group]").querySelector(".t-caption").textContent === g); }, text, group)) return true;
      await a.key(...DOWN);
    }
    return false;
  };
  const closed = () => a.until(() => !document.querySelector(".sp"));
  return { ctrl, open, type, look, to, closed };
}
/** the preferences: from the page on the dev server, from the saved file in a build (written a moment after a change) */
const readPrefs = async (a) => {
  if (await a.js(() => location.port === "1420")) return a.js(async () => (await import("/src/prefs/prefs.ts")).getPrefs());
  await a.settle(700);
  return JSON.parse(readFileSync(a.db.replace(/\.db$/, ".prefs.json"), "utf8")).prefs;
};
const recents = async (a) => (await readPrefs(a)).recentSearches ?? [];

// ---------- results ----------
async function results(a) {
  const { app, js, id } = a;
  const p = palette(a);
  await app.invoke("playlist_create", { name: "Zébra mix", ids: [id["Road 1"]] });
  await a.settle(500);
  await p.open();
  let s = await js(() => ({ scope: document.querySelector(".sp-scope").textContent, foot: [...document.querySelectorAll(".sp-key")].map((e) => e.textContent), empty: document.querySelector(".sp-empty")?.textContent, clear: [...document.querySelectorAll(".sp-field button")].length }));
  record("CR-47", "scope line, footer, empty text", s.scope === "Searching the whole libraryTo filter only the page you are on, press Ctrl F" && same(s.foot, ["↑ ↓Move", "EnterOpen", "Ctrl EnterPlay"]) && s.empty === "Songs, artists, albums, playlists and genres" && s.clear === 0, s);
  await p.type("zebra");
  let r = await p.look();
  record("CR-47", "order, at most 5 each, View all where there is more", same(r.groups.map((g) => g[0]), ["Top result", "Songs", "Artists", "Albums", "Playlists"]) && r.groups.slice(1).every((g) => g.length <= 7) && r.groups[1].at(-1) === "View all 7 songs" && r.groups[2].at(-1) === "View all matching artists" && !r.groups[3].some((x) => x.startsWith("View")), r.groups);
  record("CR-47", "a playlist matches without accents", r.groups.find((g) => g[0] === "Playlists")?.[1] === "Zébra mix", r.groups.at(-1));
  record("CR-47", "Play and Open on the selected row only, no tab stops", same(r.acts, ["Play", "Open"]) && r.shownActs === 1 && (await js(() => [...document.querySelectorAll(".sp-acts button")].every((b) => b.tabIndex === -1))), r);
  await a.shot("search-zebra.png");
  // hover selects; a click on empty list space keeps the field
  const hov = await a.at('.sp-opt[data-kind="album"]');
  await a.mouse("mouseMoved", hov[0] - 4, hov[1]);
  await a.mouse("mouseMoved", ...hov);
  await a.settle(150);
  const h = await p.look();
  record("CR-47", "hover selects the row", h.sel?.startsWith("Zebra ") && h.shownActs === 1, h.sel);
  const first = h.sel;
  for (let n = 0; n < 8; n++) await a.key(...DOWN);
  const moved = await js(() => [...document.querySelectorAll(".sp-opt")].findIndex((e) => e.ariaSelected === "true"));
  const from = r.groups.flatMap((g) => g.slice(1)).indexOf(first, 12);
  record("CR-47", "arrows are not pulled back by a still pointer", moved === (from + 8) % r.groups.flatMap((g) => g.slice(1)).length, { first, from, moved });
  // all artists
  await p.to("View all matching artists");
  const allActs = (await p.look()).acts;
  await a.key(...ENTER);
  await a.settle(700);
  s = await js(() => ({ tab: document.querySelector('.cmdbar [aria-selected="true"]')?.textContent, f: document.querySelector(".cmdbar input")?.value }));
  record("CR-47", "View all matching artists: Browse › Artists, filtered", /^Artists/.test(s.tab) && s.f === "zebra" && !allActs.length, { s, allActs });
  await p.open();
  await p.type("zebra");
  await p.to("View all 7 songs");
  await p.ctrl("Enter", "Enter", 13);
  const still = await js(() => !!document.querySelector(".sp"));
  await a.key(...ENTER);
  await a.settle(700);
  s = await js(() => ({ tab: document.querySelector('.cmdbar [aria-selected="true"]')?.textContent, f: document.querySelector(".cmdbar input")?.value }));
  record("CR-47", "View all songs: Ctrl Enter does nothing, Enter shows them filtered", still && /^Songs/.test(s.tab) && s.f === "zebra", { still, s });

  // a song inside a long album
  await p.open();
  await p.type("cafe lan");
  await p.to("Café Lantern", "Top result");
  await a.key(...ENTER);
  await a.until(() => !!document.querySelector(".tk-row[data-focused]"), 5000);
  await a.settle(500);
  const where = () =>
    js(() => {
      const e = document.querySelector(".tk-row[data-focused]"), ws = document.querySelector(".workspace");
      const b = e?.getBoundingClientRect(), w = ws.getBoundingClientRect();
      return { title: e?.querySelector(".box-title").textContent, seen: !!b && b.top >= w.top + 60 && b.bottom <= w.bottom, grid: !!document.activeElement.closest("[role=grid]") || document.activeElement.getAttribute("role") === "grid", h1: document.querySelector(".page h1")?.textContent, top: Math.round(ws.scrollTop), sel: document.querySelectorAll('.tk-row[aria-selected="true"]').length };
    });
  let w = await where();
  record("N18", "the album opens at the song, its row focused and in view", w.title === "Café Lantern" && w.seen && w.grid && w.h1 === "Long Road" && w.top > 300 && w.sel === 1, w);
  await a.shot("song-in-album.png");
  await a.key(...DOWN);
  w = await where();
  record("N18", "the keys go on from there", w.title === "Road 34", w);
  await a.key(...UP);
  await a.key(...ENTER);
  record("N18", "Enter on the row plays it", await a.plays("Café Lantern"));
  await js(() => (document.querySelector(".workspace").scrollTop = 120));
  await a.settle(300);
  await js(() => window.__xcmpNavigate("home"));
  await a.settle(500);
  await js(() => document.querySelector('button[aria-label^="Back"]').click());
  await a.settle(900);
  // React StrictMode mounts twice in the dev server and the list then resets the scroll: the exact position is
  // checked against a production build (docs/verification/1.4-find/numbers.md); here, that the song is not asked for again
  const back = await js(() => [Math.round(document.querySelector(".workspace").scrollTop), !!document.querySelector(".tk-row[data-focused]")]);
  record("N18", "Back does not jump to the song again", back[0] <= 120 && !back[1], back);
  // the same album again, from its own page, at a row already in view
  await p.open();
  await p.type("Road 2");
  await p.to("Road 2");
  await a.key(...ENTER);
  await a.settle(900);
  w = await where();
  record("N18", "the same album from its own page, a row already in view: no scroll", w.title === "Road 2" && w.top === 0 && w.seen, w);

  // genre, accents, Arabic
  await p.open();
  await p.type("electro");
  r = await p.look();
  const g = await js(() => { const e = document.querySelector('.sp-opt[data-kind="genre"]'); return [e?.querySelector(".sp-label").textContent, e?.querySelector(".sp-sub").textContent, e?.querySelector(".sp-trail").textContent]; });
  await p.to("Électro");
  await a.key(...ENTER);
  await a.until(() => !!document.querySelector(".dh-desc"));
  const gp = await js(() => document.querySelector(".page h1").textContent);
  record("CR-47", "a genre: found without accents, opens its page", same(g, ["Électro", "7 tracks · 7 albums", "Genre"]) && gp === "Électro", { g, gp });
  await p.open();
  await p.type("electro");
  await p.ctrl("Enter", "Enter", 13);
  record("CR-47", "Ctrl Enter plays a genre", (await a.until(() => /^Zebra song/.test(document.querySelector(".pb-now-text > span")?.textContent ?? ""))));
  await p.open();
  await p.type("طرب");
  r = await p.look();
  await a.shot("search-arabic.png");
  record("CR-47", "Arabic text, with and without marks", r.groups.flat().includes("ليلة طَرب") && r.groups.flat().includes("طرب"), r.groups);
  // song without an album tag: its folder's album
  await p.type("nowhere");
  await p.to("Nowhere song");
  await a.key(...ENTER);
  await a.settle(900);
  w = await where();
  record("CR-47", "a song without an album tag: its folder's album, at the song", w.title === "Nowhere song" && w.grid, w);
  // no album at all (tags that could not be read), made in the database copy
  const db = new DatabaseSync(a.db);
  db.prepare("UPDATE tracks SET album_id = NULL WHERE id = ?").run(id["Road 7"]);
  db.close();
  await p.open();
  await p.type("Road 7");
  await p.to("Road 7");
  await a.key(...ENTER);
  await a.settle(900);
  s = await js(() => ({ tab: document.querySelector('.cmdbar [aria-selected="true"]')?.textContent, f: document.querySelector(".cmdbar input")?.value }));
  record("CR-47", "a song with no album: Songs, filtered by its title", /^Songs/.test(s.tab) && s.f === "Road 7", s);
  // the mouse: Play, Open, a click on a row
  await p.open();
  await p.type("zebra song 3");
  await a.click(".sp-acts button", "Play");
  const playedIt = await a.plays("Zebra song 3");
  await p.open();
  await p.type("zebra band 4");
  await a.click(".sp-acts button", "Open");
  await a.settle(600);
  const artist = await js(() => document.querySelector(".page h1").textContent);
  await p.open();
  await p.type("zebra 5");
  await p.to("Zebra 5", "Top result");
  await a.click('.sp-opt[aria-selected="true"] .sp-text');
  await a.settle(700);
  const al = await js(() => document.querySelector(".page h1").textContent);
  record("CR-47", "mouse: Play plays, Open opens, a click on the row opens", playedIt && artist === "Zebra Band 4" && al === "Zebra 5", { playedIt, artist, al });

  // nothing
  await p.open();
  await p.type("qqqq");
  s = await js(() => [document.querySelector(".sp-empty").textContent, document.querySelector(".sp-field button").textContent]);
  await a.shot("search-none.png");
  await a.click(".sp-empty button");
  r = await p.look();
  record("CR-47", "no results, and Clear search", s[0].includes("Nothing in the library matches “qqqq”. Check the spelling, or try one word.") && s[1] === "Clear" && r.value === "" && r.focus === "field", { s, r });
  // Tab: field, Clear, back round; Enter on Clear clears
  await p.type("zebra");
  await a.key(...TAB);
  const onClear = (await p.look()).focus;
  await a.key(...ENTER);
  r = await p.look();
  await a.key(...ESC);
  await p.closed();
  record("CR-47", "Tab reaches Clear, Enter presses it, Esc closes", onClear === "Clear" && r.value === "" && r.focus === "field", { onClear, r });
}

// ---------- recent searches ----------
async function recent(a) {
  const { app, js } = a;
  const p = palette(a);
  await p.open();
  await p.type("road");
  await a.key(...ESC);
  await p.closed();
  record("CR-48", "typing and closing saves nothing", same(await recents(a), []));
  for (let n = 1; n <= 9; n++) {
    await p.open();
    await p.type(`road ${n}`);
    if (n % 2) await a.key(...ENTER);
    else await p.ctrl("Enter", "Enter", 13);
    await p.closed();
    await a.settle(250);
  }
  const eight = ["road 9", "road 8", "road 7", "road 6", "road 5", "road 4", "road 3", "road 2"];
  record("CR-48", "nine searches, opened or played, leave the last eight", same(await recents(a), eight), await recents(a));
  await p.open();
  let r = await p.look();
  // the field opens empty: rows, heading, no result groups
  record("CR-48", "the empty field lists them, newest first", same(r.groups, [["Recent searches", ...eight]]) && r.sel === "road 9", r);
  await a.shot("search-recent.png");
  await a.key(...DOWN);
  await a.key(...DEL);
  r = await p.look();
  record("CR-48", "Delete removes the selected one, the focus stays", same(await recents(a), eight.filter((x) => x !== "road 8")) && r.sel === "road 7" && r.focus === "field", r);
  for (let n = 0; n < 5; n++) await a.key(...DOWN);
  await a.key(...DEL);
  r = await p.look();
  record("CR-48", "Delete on the last row selects the new last one", (await recents(a)).length === 6 && r.sel === (await recents(a)).at(-1), r.sel);
  await a.key(...DOWN);
  await a.key(...DOWN);
  await a.key(...ENTER);
  await a.settle(400);
  r = await p.look();
  const before = await recents(a);
  record("CR-48", "Enter fills the field and runs it, without saving", r.value === before[1] && r.groups[0][0] === "Top result" && r.focus === "field", { r, before });
  // Delete edits text while there is any
  await js(() => document.querySelector(".sp-field input").setSelectionRange(0, 0));
  await a.key(...DEL);
  const cut = (await p.look()).value;
  record("CR-48", "with text in the field Delete edits the text", cut === before[1].slice(1) && same(await recents(a), before), cut);
  // the same search again, other case and accents
  await p.type("ROAD 3");
  await a.key(...ENTER);
  await p.closed();
  await a.settle(300);
  const again = await recents(a);
  record("CR-48", "the same search again moves to the top, once", again[0] === "ROAD 3" && !again.includes("road 3") && again.length === before.length, again);
  // remove button, Clear all by keyboard
  await p.open();
  await a.click(".sp-recent button");
  const removed = await recents(a);
  r = await p.look();
  await a.key(...TAB);
  const on = (await p.look()).focus;
  const names = await js(() => [...document.querySelectorAll(".sp-recent button")].map((b) => b.ariaLabel));
  await a.key(...ENTER);
  r = await p.look();
  const empty = await js(() => document.querySelector(".sp-empty")?.textContent);
  record("CR-48", "the × removes one; Tab, Enter on Clear all clears", same(removed, again.slice(1)) && on === "Clear all" && names[0] === `Remove ${removed[0]}` && same(await recents(a), []) && r.focus === "field" && empty === "Songs, artists, albums, playlists and genres", { removed, on, names, empty });
  await a.key(...ESC);
  // kept on disk: an app restart reads them (the saved store, here read back)
  await p.open();
  await p.type("road 4");
  await a.key(...ENTER);
  await p.closed();
  await a.settle(600);
  await js(() => location.reload());
  await app.until("document.readyState === 'complete' && !!document.querySelector('.playbar')", 30_000);
  await a.settle(900);
  record("CR-48", "still there after a reload", same(await recents(a), ["road 4"]), await recents(a));
}

// ---------- looks, on a real library ----------
const looks = (theme) => async (a) => {
  const { app, js } = a;
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 60_000);
  const p = palette(a);
  for (const lang of ["en", "ar"]) {
    await a.prefs({ theme, lang, recentSearches: ["godspeed", "boards of canada", "post-rock", "أم كلثوم"] });
    for (const width of [1920, 1440, 1366, 960]) {
      await a.size(width);
      await p.open();
      for (const [state, text] of [["recent", ""], ["results", "ab"], ["genre", "rock"], ["none", "qqqqq"]]) {
        if (text) await p.type(text);
        if (state === "results") await a.until(() => [...document.querySelectorAll(".sp-art img")].every((i) => i.complete), 3000);
        const r = await js(() => {
          const sp = document.querySelector(".sp"), box = sp.getBoundingClientRect(), bad = [];
          if (box.left < 0 || box.right > innerWidth || box.bottom > innerHeight) bad.push("palette outside");
          const list = document.querySelector("#sp-list");
          if (list.scrollWidth > list.clientWidth + 1) bad.push("list wider");
          for (const e of sp.querySelectorAll("button, kbd, .sp-trail, .sp-scope > *, .sp-key")) { const b = e.getBoundingClientRect(); if (b.width && (b.left < box.left || b.right > box.right)) bad.push("out: " + e.textContent); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline") bad.push("cut: " + e.textContent); if (e.tagName === "BUTTON" && (b.width < 24 || b.height < 24)) bad.push(`small: ${e.textContent || e.ariaLabel} ${b.width}x${b.height}`); }
          return { bad: [...new Set(bad)], dir: getComputedStyle(sp).direction, rows: sp.querySelectorAll(".sp-opt").length };
        });
        record("looks", `${state} ${width} ${theme} ${lang}`, !r.bad.length && r.dir === (lang === "ar" ? "rtl" : "ltr") && (state === "none") === (r.rows === 0), r);
        if (width === 1440 || (width === 960 && lang === "en")) await a.shot(`${state}-${width}-${theme}-${lang}.png`);
      }
      await a.key(...ESC);
      await p.closed();
    }
  }
};

const only = process.env.XCMP_ONLY;
const port = Number(process.env.XCMP_PORT ?? 9960);
const want = (n) => !only || only.split(",").includes(n);
const run = async (...list) => { for (const [n, k, real, body] of list) if (want(n)) await session(n, port + k, real, body); };
await Promise.all([run(["results", 0, false, results], ["light", 20, true, looks("light")]), run(["recent", 10, false, recent], ["dark", 30, true, looks("dark")])]);
const bad = table.filter((r) => !r.ok);
if (!only) writeFileSync(resolve(out, "results.json"), JSON.stringify({ table }, null, 1) + "\n");
console.log(`${table.length - bad.length}/${table.length} passed`);
process.exit(bad.length ? 1 : 0);
