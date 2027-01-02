// 1.4-L gate (CR-41 to CR-46, N17, docs/design/v1.4/CHANGE-REQUESTS.md), in the real app:
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] [XCMP_EXE=<xcmp.exe>] [XCMP_ONLY=album|lists|light|dark] node scripts/lists-14l-gate.mjs
// The bench build by default, or a debug build with the Vite dev server (started after the last edit), passed as XCMP_EXE.
// `album` and `lists` use a small library of silent files made here; `light` and `dark` (both languages at every width)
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
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.4-lists");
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
for (const [d, n] of [[1, 1], [1, 2], [1, 3], [2, 1], [2, 2]]) put(wav, "Two Discs", `${d}-0${n}.wav`, song("Two Discs", d, n, `Two ${d}.${n}`, 40));
for (let n = 1; n <= 4; n++) put(wav, "Half", `0${n}.wav`, song("Half", 0, n, n === 3 ? "A song title long enough to be cut in a button" : `Half ${n}`, 30));
for (let n = 1; n <= 3; n++) put(wav, "Never", `0${n}.wav`, song("Never", 1, n, `Never ${n}`, 30));
for (let n = 1; n <= 3; n++) put(wav, "No Numbers", `0${n}.wav`, { ...song("No Numbers", 0, n, `Plain ${n}`, 30), TRCK: "", TCON: "", TDRC: "" });
for (let n = 1; n <= 3; n++) put(wav, "Mixed", `0${n}.wav`, song("Mixed", 0, n, `Mixed ${n}`, 30));
put(mp3, "Mixed", "04.mp3", song("Mixed", 0, 4, "Mixed 4", 30));
const FILES = 19;

async function session(tag, port, real, body) {
  const dir = resolve(work, `l-${tag}-${Date.now()}`);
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

const RULES = [{ field: "year", op: "is", value: 2001 }];
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
const go = async (a, page, entry = {}, sel = ".page") => {
  await a.js((p, e) => void window.__xcmpNavigate(p, e), page, entry);
  await a.until((s) => !!document.querySelector(s), 8000, sel);
  await a.settle(450);
};
/** the album page's buttons, and whether they stand on one line */
const head = (a) =>
  a.js(() => {
    const row = document.querySelector(".dh-actions");
    const kids = [...row.children].filter((e) => e.offsetWidth);
    const mid = kids.map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); });
    const main = row.querySelector(".xc-btn");
    return {
      b: [...row.querySelectorAll(".xc-btn")].map((e) => e.textContent), tip: main.title, name: main.ariaLabel,
      line: Math.max(...mid) - Math.min(...mid) <= 2, fits: row.scrollWidth <= row.clientWidth + 1, fold: Number(row.dataset.fold),
      bar: document.querySelector(".dh-bar .xc-btn").textContent, on: document.activeElement.textContent.slice(0, 40),
    };
  });

/** the preferences: from the page on the dev server, from the saved file in a build (written a moment after a change) */
const readPrefs = async (a) => {
  if (await a.js(() => location.port === "1420")) return a.js(async () => (await import("/src/prefs/prefs.ts")).getPrefs());
  await a.settle(700);
  return JSON.parse(readFileSync(a.db.replace(/\.db$/, ".prefs.json"), "utf8")).prefs;
};

// ---------- album page ----------
async function album(a) {
  const { app, js, id } = a;
  const albumOf = Object.fromEntries(a.rows.map((r) => [r.album, r.albumId]));
  const open = (name) => go(a, "album", { albumId: albumOf[name] }, ".dh-actions");
  const idsOf = (name) => a.rows.filter((r) => r.album === name).map((r) => r.id);

  await open("Never");
  let h = await head(a);
  record("CR-43", "never played: Play only", same(h.b, ["Play", "Shuffle", "Play next", "Add to queue"]) && h.bar === "Play" && h.fold === 0, h);
  record("CR-43", "tooltips of Play next and Add to queue", same(await js(() => [...document.querySelectorAll(".dh-actions .xc-btn")].slice(2).map((e) => e.title)), ["Plays right after the current track", "Goes after everything you already added"]));

  // half played: two counted plays, written as the player would
  const db = new DatabaseSync(a.db);
  for (const [t, ago] of [["Half 1", 2], ["Half 2", 1]]) db.prepare("INSERT INTO play_events(track_id, played_at) VALUES (?, ?)").run(id[t], Date.now() - ago * 86_400_000);
  db.close();
  const home = await app.invoke("home_data", { tzMin: 0 });
  const page = await app.invoke("album_resume", { id: albumOf.Half });
  record("N17", "the album page and Home say the same", home.resume.title === "Half" && same([home.resume.at, home.resume.trackId, home.resume.nextTitle], [page.at, page.trackId, page.nextTitle]) && page.at === 3 && (await app.invoke("album_resume", { id: albumOf.Never })) === null, { page, home: home.resume });
  await open("Half");
  h = await head(a);
  record("CR-43", "half played: Resume at track 3, its title in the tooltip", h.b[0] === "Resume at track 3" && h.b[1] === "Play from beginning" && h.tip === "A song title long enough to be cut in a button" && h.bar === "Resume at track 3" && h.line && h.fits, h);
  await a.shot("album-resume-at.png");
  await app.invoke("player_set_shuffle", { on: true });
  await js(() => document.querySelector(".dh-actions .xc-btn").focus());
  await a.key("Enter", "Enter", 13);
  const started = await a.plays("A song title long enough to be cut in a button");
  await a.settle(500);
  h = await head(a);
  const st = await app.invoke("player_state");
  record("CR-43", "it plays from there, leaves shuffle on, and the button becomes Pause", started && st.shuffle && h.b[0] === "Pause" && h.b[1] === "Play from beginning" && h.bar === "Pause" && h.on === "Pause", { h, shuffle: st.shuffle });
  await app.invoke("player_set_shuffle", { on: false });
  await a.key("Enter", "Enter", 13);
  await a.settle(500);
  h = await head(a);
  record("CR-43", "paused: Resume and the title cut, full title and time in the tooltip", h.b[0] === "Resume A song title long enough…" && h.name === "Resume A song title long enough to be cut in a button" && /^A song title long enough to be cut in a button · From 0:0\d$/.test(h.tip) && (await app.invoke("player_state")).state === "paused" && h.on.startsWith("Resume"), h);
  await a.shot("album-paused.png");
  await a.key("Enter", "Enter", 13);
  await a.settle(400);
  record("CR-43", "Resume goes on", (await app.invoke("player_state")).state === "playing");
  await a.click(".dh-actions .xc-btn", "Play from beginning");
  record("CR-43", "Play from beginning starts at track 1", await a.plays("Half 1"));

  // the same album's song inside a playlist is not "this album"
  await app.invoke("player_play_ids", { ids: [id["Never 2"], id["Half 1"]], index: 0, name: "My mix" });
  await a.plays("Never 2");
  await open("Never");
  h = await head(a);
  record("CR-43", "its song playing inside a playlist: still Play", h.b[0] === "Play" && h.b.length === 4, h);
  // Play, paused, in the compact bar
  await open("Two Discs");
  await a.click(".dh-actions .xc-btn", "Play");
  await a.plays("Two 1.1");
  await app.invoke("player_set_paused", { paused: true });
  await a.size(1440, 420);
  await js(() => (document.querySelector(".workspace").scrollTop = 400));
  await a.settle(700);
  const bar = await js(() => ({ shown: !!document.querySelector(".dh-bar[data-shown]"), text: document.querySelector(".dh-bar .xc-btn").textContent }));
  await a.shot("album-bar.png");
  await a.click(".dh-bar .xc-btn");
  await a.settle(400);
  record("CR-43", "the compact bar follows the same rule", bar.shown && bar.text === "Resume Two 1.1" && (await app.invoke("player_state")).state === "playing" && (await js(() => document.querySelector(".dh-bar .xc-btn").textContent)) === "Pause", bar);

  // folding, in both languages
  await open("Half");
  await app.invoke("player_play_ids", { ids: idsOf("Half"), index: 2, name: "Half" });
  await app.invoke("player_set_paused", { paused: true });
  const seen = new Set();
  for (const lang of ["en", "ar"]) {
    await a.prefs({ lang, panelOpen: true });
    for (const width of [1920, 1440, 1366, 1280, 1200, 1100, 960]) {
      await a.size(width);
      await a.settle(200);
      const r = await head(a);
      await js(() => [...document.querySelectorAll(".dh-actions .xc-icon-btn")].at(-1).click());
      await a.settle(150);
      const menu = await js(() => [...document.querySelectorAll(".xc-menu [role^=menuitem]")].map((e) => e.textContent));
      await a.key("Escape", "Escape", 27);
      const names = lang === "en" ? ["Shuffle", "Play next", "Add to queue"] : await js(() => []);
      const moved = names.filter((n) => menu.includes(n));
      const right = lang === "ar" || (same(moved, names.slice(3 - r.fold)) && same(r.b.slice(2), names.slice(0, 3 - r.fold)));
      seen.add(r.fold);
      record("CR-43", `${width} ${lang}: one line, ${r.fold} in ⋯`, r.line && r.fits && r.b.length === 5 - r.fold && right, { r, menu });
      if (width === 1280) await a.shot(`album-fold-${lang}.png`);
    }
  }
  record("CR-43", "the row folds and unfolds", seen.size > 1 && seen.has(0), [...seen]);
  await a.prefs({ lang: "en", panelOpen: false });
  await a.size(1440);
}

// ---------- grouped songs, Favorites, playlists ----------
async function lists(a) {
  const { app, js, id } = a;
  const grid = () =>
    js(() => ({
      cols: [...document.querySelectorAll(".tm-head [data-head]")].map((e) => e.dataset.head),
      rows: Object.fromEntries([...document.querySelectorAll(".tm-row")].filter((r) => r.querySelector(".box-title")).map((r) => [r.querySelector(".box-title").textContent, { n: r.querySelector(".tm-index")?.textContent ?? "bars", f: r.querySelector('[data-col="format"]')?.textContent ?? null, at: r.getAttribute("aria-rowindex") }])),
      wide: [...document.querySelectorAll(".tm-index")].filter((e) => e.scrollWidth > e.parentElement.clientWidth).length,
    }));
  await a.size(1440, 1600);
  await go(a, "browse", { tab: "songs" }, ".tm-head");
  await a.until(() => document.querySelectorAll(".tm-index").length > 15);
  await a.settle(600);
  const n = (g, t) => g.rows[t]?.n;
  const savedCols = async () => JSON.stringify((await readPrefs(a)).allMusic ?? null);
  const before = await savedCols();
  let g = await grid();
  record("CR-41", "numbers from the tags, disc.track with two discs, none without a number", n(g, "Two 1.3") === "1.3" && n(g, "Two 2.1") === "2.1" && n(g, "Half 2") === "2" && n(g, "Never 1") === "1" && n(g, "Plain 1") === "" && !g.wide, g.rows);
  record("CR-41", "the screen reader keeps the place in the list", new Set(Object.values(g.rows).map((r) => r.at)).size === Object.keys(g.rows).length, Object.values(g.rows).map((r) => r.at));
  record("CR-42", "no Album column; a format only where it differs", !g.cols.includes("album") && g.cols.includes("artist") && g.rows["Mixed 1"].f === "" && /MP3/.test(g.rows["Mixed 4"].f) && g.rows["Half 1"].f === "", { cols: g.cols, rows: g.rows });
  await a.shot("songs-grouped.png");
  await a.click('.tm-row .box-title', "Two 2.1", 2);
  const played = await a.plays("Two 2.1");
  await a.settle(400);
  const bars = await js(() => { const r = [...document.querySelectorAll(".tm-row")].find((r) => r.querySelector(".box-title")?.textContent === "Two 2.1"); return { n: !r.querySelector(".tm-index") , all: r.querySelectorAll(".eq, [class*=eq-]").length, title: r.querySelector(".tm-title")?.querySelectorAll("[class*=eq]").length ?? 0 }; });
  record("CR-41", "the playing row shows its bars in #", played && bars.n && !bars.title, bars);
  // Columns menu
  await a.click(".tm-cols");
  const menu = await js(() => { const e = [...document.querySelectorAll(".xc-menu [role=menuitemcheckbox]")].find((e) => e.textContent.startsWith("Album")); return [e.textContent, e.ariaChecked, e.ariaDisabled]; });
  await a.shot("columns-menu.png");
  await a.key("Escape", "Escape", 27);
  record("CR-42", "Columns: Album is off and unavailable, and says why", same(menu, ["AlbumIn the album heading", "false", "true"]), menu);
  // move a column past the hidden Album, then look at Flat
  await js(() => document.querySelector('.tm-head [data-head="artist"]').focus());
  await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39, modifiers: 10 });
  await a.settle(300);
  const moved = (await grid()).cols;
  await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37, modifiers: 10 });
  await a.settle(300);
  const back = (await grid()).cols;
  record("CR-42", "a column moves past the hidden Album in one step", moved.indexOf("artist") === 1 && same(back, g.cols), { from: g.cols, moved, back });
  await a.click(".cmdbar button", "Flat");
  await a.settle(700);
  const flat = await grid();
  const after = await savedCols();
  record("CR-42", "Flat: Album is back, the saved columns as they were", flat.cols.includes("album") && new Set(JSON.parse(after)?.current?.cols ?? flat.cols).has("album"), { flat: flat.cols, before, after });
  record("CR-41", "Flat: the running count, every format", same(Object.values(flat.rows).map((r) => r.n).filter((x) => x !== "bars").slice(0, 3), ["1", "2", "3"]) && Object.values(flat.rows).every((r) => r.f), Object.values(flat.rows).slice(0, 4));
  await a.click(".cmdbar button", "Grouped");
  await a.size(1440);

  // ---------- rule lines ----------
  await go(a, "decade", { decade: 2000 }, ".dh-desc");
  const d = await a.texts(".dh-desc");
  const genre = (await app.invoke("track_genres", { trackId: id["Half 1"] }))[0];
  await go(a, "genre", { genre: genre.id, narrowName: genre.name }, ".dh-desc");
  const ge = await a.texts(".dh-desc");
  record("CR-44", "genre and decade pages say their rule", d[0].startsWith("Albums released 2000 to 2009, by the year in their tags.") && ge[0].startsWith("From the genre tag in each file."), { d, ge });

  const lines = [];
  for (const [kind, page] of [["genres", "genre"], ["decades", "decade"]]) {
    const g = (await app.invoke("browse_groups", { kind, quality: 0, sort: "name", dir: 1, filter: "" }).catch((e) => ({ rows: [], e: `${kind} ${e}` })));
    const none = g.rows.find((r) => (page === "genre" ? r.key === 0 : r.key < 0));
    if (!none) { lines.push(g); continue; }
    await go(a, page, { [page]: none.key }, ".dh-desc");
    lines.push((await a.texts(".dh-desc"))[0]);
  }
  record("CR-44", "No genre tag and Unknown year say so", same(lines, ["These tracks have no genre in their tags.", "These albums have no release year in their tags."]), lines);

  // ---------- Favorites with nothing loved ----------
  const db = new DatabaseSync(a.db);
  for (let i = 0; i < 5; i++) db.prepare("INSERT INTO play_events(track_id, played_at) VALUES (?, ?)").run(id[i < 3 ? "Half 1" : "Never 2"], Date.now() - i * 60_000);
  db.close();
  await go(a, "favorites", {}, "#fv-tab-most");
  const tabs = await a.texts("[id^=fv-tab-]");
  const ctrl = async (k) => {
    await js(() => document.querySelector("#fv-tab-overview, [id^=fv-tab-]").focus());
    await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code: `Digit${k}`, windowsVirtualKeyCode: 48 + Number(k), modifiers: 2 });
    await a.settle(600);
    return js(() => document.querySelector('[id^=fv-tab-][aria-selected="true"]').id);
  };
  const four = await ctrl("4");
  const three = await ctrl("3");
  const most = () => js(() => ({ note: document.querySelector(".fv-most-note")?.textContent, heads: [...document.querySelectorAll(".dt-section-head h2")].map((e) => e.textContent), first: document.querySelector("#mp-tracks .box-title, .dt-section .box-title")?.textContent, actions: document.querySelectorAll(".page-actions button").length, controls: document.querySelectorAll(".cmdbar button:not([role=tab])").length, period: document.querySelector(".dt-section-tools")?.textContent }));
  let m = await most();
  record("CR-45", "tabs in order, Ctrl 3 and Ctrl 4", tabs.length === 4 && /^Most played/.test(tabs[2]) && /^Habits/.test(tabs[3]) && three === "fv-tab-most" && four === "fv-tab-habits", { tabs, three, four });
  record("CR-45", "nothing loved yet: Most played shows its lists", m.note === "Counted from plays, whether or not you loved or rated the track." && same(m.heads, ["Tracks", "Albums", "Artists"]) && m.first === "Half 1" && !m.controls, m);
  await app.invoke("fav_set", { kind: "track", ids: [id["Half 1"]], on: true });
  await a.settle(700);
  m = await most();
  await ctrl("1");
  const overview = await js(() => document.querySelectorAll(".page-actions button").length);
  await ctrl("3");
  record("CR-45", "From, Shuffle and Play favorites are hidden on this tab only", m.actions === 0 && overview === 3, { most: m.actions, overview });
  // period, then away and Back
  await a.click(".dt-section-tools button");
  await a.click(".xc-menu [role^=menuitem]", "30 days");
  await a.settle(500);
  await a.shot("favorites-most.png");
  await go(a, "home");
  await js(() => document.querySelector('button[aria-label^="Back"]').click());
  await a.settle(900);
  m = await most();
  record("CR-45", "Back: the same tab and period", !!m.note && /30 days/.test(m.period), m);
  await go(a, "most-played", { period: "days30" }, ".ls-page");
  await a.settle(500);
  m = await most();
  record("CR-45", "its own page as before, without the note", !m.note && /30 days/.test(m.period) && (await js(() => document.querySelector(".ls-page h1").textContent)) === "Most played" && same(m.heads, ["Tracks", "Albums", "Artists"]), m);

  // ---------- playlists ----------
  const pls = () => js(() => ({ tabs: [...document.querySelectorAll("[id^=pls-tab-]")].map((e) => e.textContent), on: document.querySelector('[id^=pls-tab-][aria-selected="true"]')?.id, rows: [...document.querySelectorAll(".pls-row")].map((r) => r.querySelector(".pls-name-text").textContent + (r.querySelector(".pls-smart") ? `|${r.querySelector(".pls-smart").textContent}` : "")), empty: document.querySelector(".al-empty")?.textContent }));
  await app.invoke("playlist_create", { name: "By hand A", ids: [id["Half 1"]] });
  await app.invoke("playlist_create", { name: "By hand B", ids: [id["Half 2"]] });
  await go(a, "playlists", {}, "#pls-tab-smart");
  await a.click("#pls-tab-smart");
  let p = await pls();
  record("CR-46", "no smart playlist: the tab stays and offers one", p.tabs.at(-1) === "Smart0" && p.empty === "No smart playlists yetNew smart playlist", p);
  await a.shot("playlists-none-smart.png");
  await a.click(".al-empty button");
  const editor = await a.until(() => !!document.querySelector(".xc-dialog"), 3000);
  await a.key("Escape", "Escape", 27);
  await app.invoke("smart_create", { name: "Auto A", matchAny: false, rules: RULES });
  await a.settle(900);
  p = await pls();
  record("CR-46", "New smart playlist opens the editor; the new one shows, labelled", editor && same(p.rows, ["Auto A|Smart"]) && same(p.tabs, ["All3", "Made by hand2", "Smart1"]), { editor, p });
  await a.click("#pls-tab-all");
  const all = (await pls()).rows;
  await a.shot("playlists.png");
  await js(() => document.querySelector("#pls-tab-all").focus());
  await a.key("ArrowRight", "ArrowRight", 39);
  p = await pls();
  await a.click(".cmdbar input");
  await app.cdp("Input.insertText", { text: "hand b" });
  await a.settle(300);
  const filtered = (await pls()).rows;
  record("CR-46", "All, then Made by hand by arrow key, the filter inside it", all.length === 3 && p.on === "pls-tab-plain" && p.rows.length === 2 && same(filtered, ["By hand B"]), { all, p, filtered });
  await js(() => document.querySelector(".pls-row .pls-name-text").click());
  await a.until(() => !document.querySelector(".pls-page"));
  await js(() => document.querySelector('button[aria-label^="Back"]').click());
  await a.settle(700);
  const kept = (await pls()).on;
  await go(a, "home");
  await go(a, "playlists", {}, "#pls-tab-all");
  record("CR-46", "the tab is kept for Back, not for a new visit", kept === "pls-tab-plain" && (await pls()).on === "pls-tab-all", { kept, fresh: (await pls()).on });
  await go(a, "smart", { smartId: (await app.invoke("smart_list", { tzMin: 0 }))[0].id }, ".dh-desc");
  record("CR-46", "a smart playlist's page says what it is", (await a.texts(".dh-desc"))[0] === "Fills itself from the rules below. You can't add or reorder tracks by hand.");
  await a.shot("smart.png");
}

// ---------- looks, on a real library ----------
const looks = (theme) => async (a) => {
  const { app, js } = a;
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 60_000);
  const rows = (await app.invoke("library_query", { sort: { key: "library", dir: 1 }, filter: "", hideUnavailable: false, blockStart: 0, n: 5000 })).rows;
  const two = rows.find((r) => r.disc === 2 && r.albumId);
  const mine = rows.filter((r) => r.albumId === two.albumId);
  await app.invoke("player_play_ids", { ids: mine.map((r) => r.id), index: 1, name: two.album });
  await app.invoke("player_set_paused", { paused: true });
  const genre = (await app.invoke("track_genres", { trackId: rows.find((r) => r.genre).id }))[0];
  const smart = (await app.invoke("smart_list", { tzMin: 0 }))[0] ?? { id: await app.invoke("smart_create", { name: "Auto", matchAny: false, rules: RULES }) };
  const pages = [["album", { albumId: two.albumId }, ".dh-actions"], ["browse", { tab: "songs" }, ".tm-head"], ["decade", { decade: 1970 }, ".dh-desc"], ["genre", { genre: genre.id, narrowName: genre.name }, ".dh-desc"], ["favorites", { tab: "most" }, ".fv-most-note"], ["playlists", {}, "#pls-tab-all"], ["smart", { smartId: smart.id }, ".dh-desc"]];
  for (const lang of ["en", "ar"]) {
    await a.prefs({ theme, lang, panelOpen: true });
    for (const [page, entry, sel] of pages) {
      await a.size(1440);
      await go(a, page, entry, sel);
      for (const width of [1920, 1440, 1366, 960]) {
        await a.size(width);
        if (width === 960) await js(() => document.querySelector(".rpanel[data-open] .rp-close, .rpanel[data-open] [aria-label^=Close]")?.click());
        const r = await js(() => {
          const ws = document.querySelector(".workspace"), box = ws.getBoundingClientRect(), pg = document.querySelector(".page"), bad = [];
          if (ws.scrollWidth > ws.clientWidth + 1) bad.push(`page wider: ${ws.scrollWidth} > ${ws.clientWidth}`);
          for (const e of pg.querySelectorAll(".cmdbar, .cmdbar > *, .dh-actions > *, .dh-desc, .fv-most-note, .pls-smart, .tm-hcell")) { const b = e.getBoundingClientRect(); if (b.width && (b.left < box.left - 1 || b.right > box.right + 1)) bad.push("out: " + e.className); }
          for (const e of pg.querySelectorAll(".dh-actions .xc-btn-label, .cmdbar .xc-tab, .pls-smart, .tm-index, .dh-desc")) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline") bad.push("cut: " + e.textContent.slice(0, 30));
          const bar = document.querySelector(".cmdbar");
          const tabs = bar ? [...bar.querySelectorAll(".xc-tab")].map((e) => e.getBoundingClientRect().width) : [];
          const acts = [...document.querySelectorAll(".dh-actions > *")].filter((e) => e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; });
          return { bad: [...new Set(bad)].slice(0, 6), lines: acts.length ? Math.round(Math.max(...acts) - Math.min(...acts)) : 0, tabs: tabs.length ? Math.min(...tabs) : 99, dir: getComputedStyle(pg).direction };
        });
        record("looks", `${page} ${width} ${theme} ${lang}`, !r.bad.length && r.tabs >= 24 && (page !== "album" || r.lines <= 2) && r.dir === (lang === "ar" ? "rtl" : "ltr"), r);
        if (width === 1440 || (width === 960 && lang === "en")) await a.shot(`${page}-${width}-${theme}-${lang}.png`);
      }
    }
  }
};

const only = process.env.XCMP_ONLY;
const port = Number(process.env.XCMP_PORT ?? 9860);
const want = (n) => !only || only.split(",").includes(n);
const run = async (...list) => { for (const [n, k, real, body] of list) if (want(n)) await session(n, port + k, real, body); };
await Promise.all([run(["album", 0, false, album], ["light", 20, true, looks("light")]), run(["lists", 10, false, lists], ["dark", 30, true, looks("dark")])]);
const bad = table.filter((r) => !r.ok);
if (!only) writeFileSync(resolve(out, "results.json"), JSON.stringify({ table }, null, 1) + "\n");
console.log(`${table.length - bad.length}/${table.length} passed`);
process.exit(bad.length ? 1 : 0);
