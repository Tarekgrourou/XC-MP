// 1.4-Q gate (CR-37 to CR-40, CR-49, docs/design/v1.4/CHANGE-REQUESTS.md), in the real app:
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] [XCMP_EXE=<xcmp.exe>] [XCMP_ONLY=queue|lyrics|looks] node scripts/queue-14q-gate.mjs
// The bench build by default, or a debug build with the Vite dev server (started after the last edit), passed as XCMP_EXE.
// `queue` (queue, full screen, info) and `lyrics` (every state) use a small library of silent files made here; `looks`
// (both themes and languages at every width) a copy of a real one. At most two apps at a time.
import { launch } from "./webview-cdp.mjs";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const exe = resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe"));
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.4-queue");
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
for (let n = 1; n <= 4; n++) put(wav, "One Disc", `0${n}.wav`, song("One Disc", 0, n, `One ${n}`, 30));
put(wav, "Words", "01.wav", song("Words", 0, 1, "Timed", 90));
const stamp = (i) => `[00:${String(i).padStart(2, "0")}.00]`;
file("Words", "01.lrc", Array.from({ length: 58 }, (_, i) => stamp(i) + (i === 20 ? "" : `Line ${i}`)).join("\n"));
put(mp3, "Words", "02.mp3", song("Words", 0, 2, "Plain MP3", 30, { USLT: Array.from({ length: 60 }, (_, i) => `Plain ${i}`).join("\n") }));
put(wav, "Words", "03.wav", song("Words", 0, 3, "No words", 30, { USLT: "[Instrumental]" }));
put(wav, "Words", "04.wav", song("Words", 0, 4, "Nothing", 30));
const locked = (put(wav, "Words", "05.wav", song("Words", 0, 5, "Locked", 90)), file("Words", "05.lrc", "[00:00.00]Now it can be read\n[00:02.00]Second\n"));

async function session(tag, port, real, body) {
  const dir = resolve(work, `q-${tag}-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  if (real) copyFileSync(resolve(work, "library.db"), resolve(dir, "library.db"));
  const app = await launch({ exe, port, env: { XCMP_DB: resolve(dir, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(dir, "wv") } });
  const js = (f, ...a) => app.evaluate(`(${f})(...${JSON.stringify(a)})`);
  const a = {
    app, js,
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
    await a.prefs({ theme: "light", lang: "en", dirMode: "auto", sidebarW: 256, panelW: 320, panelOpen: true, panelTab: "queue", muted: true });
    await a.size(1440);
    if (!real) {
      await app.invoke("source_add", { path: music });
      const t0 = Date.now();
      let found = [];
      while (found.length < 14 && Date.now() - t0 < 30_000) {
        await app.sleep(300);
        const v = await app.invoke("library_query", { sort: { key: "path", dir: 1 }, filter: "", hideUnavailable: false, blockStart: 0, n: 200 }).catch(() => null);
        found = v?.rows ?? [];
      }
      a.id = Object.fromEntries(found.map((r) => [r.title, r.id]));
      a.rows = found;
      if (found.length !== 14) throw new Error(`library: ${found.length} of 14 files`);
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

// ---------- queue, full screen, info ----------
async function queue(a) {
  const { app, js, id } = a;
  const two = ["Two 1.1", "Two 1.2", "Two 1.3", "Two 2.1", "Two 2.2"];
  const play = async (titles, at, name) => { await app.invoke("player_play_ids", { ids: titles.map((t) => id[t] ?? t), index: at, name }); await a.settle(500); };
  const parts = () => js(() => ({
    heads: [...document.querySelectorAll(".rp-scroll .q-head")].map((h) => [...h.children].filter((c) => !c.matches("svg, button")).map((c) => c.textContent).join("|")),
    notes: [...document.querySelectorAll(".rp-scroll .q-note")].map((e) => e.textContent),
    // disc headings and rows in the order they stand
    rest: [...document.querySelectorAll('[aria-labelledby="q-from"] li')].map((e) => (e.matches(".q-disc") ? "#" + e.textContent : e.querySelector(".box-title").textContent)),
    added: [...document.querySelectorAll('[aria-labelledby="q-next"] li .box-title')].map((e) => e.textContent),
    footer: document.querySelector(".rp-footer").textContent,
  }));
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

  record("N14", "rows over the real bridge have disc and track number", same(a.rows.filter((r) => r.album === "Two Discs").map((r) => [r.disc, r.trackNo]), [[1, 1], [1, 2], [1, 3], [2, 1], [2, 2]]) && a.rows.filter((r) => r.album === "One Disc").every((r) => r.disc === undefined && r.trackNo > 0), a.rows.map((r) => [r.title, r.disc, r.trackNo]));

  const empty = await parts();
  record("CR-37", "empty queue: as built", !empty.heads.includes("Up next") && empty.added.length === 0 && /^0 tracks/.test(empty.footer) && (await js(() => document.querySelector(".np-artist").textContent)) === "Nothing playing", empty);

  await play(two, 0, "Two Discs");
  let p = await parts();
  record("CR-37", "two-disc album: count, length, source line, disc headings", p.heads[0] === "Up next|4 · 3 min" && p.notes[0] === "Rest of the album: Two Discs" && same(p.rest, ["#Disc 1", "Two 1.2", "Two 1.3", "#Disc 2", "Two 2.1", "Two 2.2"]) && p.footer === "4 tracks · 3 min", p);
  await app.invoke("queue_add", { ids: [id["One 1"], id["One 2"], id["One 3"]], next: false });
  await a.settle(500);
  p = await parts();
  record("CR-37", "3 added tracks: their own part, first", p.heads[0] === "Added by you|3 · 2 min" && p.heads[1] === "Up next|4 · 3 min" && p.notes[0] === "Plays first, in this order" && same(p.added, ["One 1", "One 2", "One 3"]) && p.footer === "7 tracks · 4 min", p);
  await a.shot("queue-two-discs-added.png");

  // added tracks: reorder, remove, clear as before; no such tools in Up next
  await js(() => document.querySelector('[aria-labelledby="q-next"] [data-q="0"]').focus());
  await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40, modifiers: 1 });
  await a.settle(500);
  const moved = (await parts()).added;
  await a.key("Delete", "Delete", 46);
  await a.settle(400);
  const removed = (await parts()).added;
  record("CR-37", "Added by you: Alt ↓ moves, Delete removes", same(moved, ["One 2", "One 1", "One 3"]) && same(removed, ["One 2", "One 3"]), { moved, removed });
  record("CR-37", "Up next has no remove or drag", await js(() => !document.querySelector('[aria-labelledby="q-from"] .queue-tools') && !!document.querySelector('[aria-labelledby="q-next"] .queue-tools')));

  await app.invoke("player_set_shuffle", { on: true });
  await a.settle(500);
  p = await parts();
  record("CR-37", "shuffle: said in the source line, no disc headings", p.notes[1] === "Rest of the album: Two Discs · shuffled" && p.rest.length === 4 && !p.rest.some((x) => x[0] === "#"), p);
  await app.invoke("player_set_shuffle", { on: false });
  await a.settle(500);

  // keyboard: one tab stop per list, arrows, Enter plays and the focus stays in the list
  const stops = await js(() => document.querySelectorAll('[aria-labelledby="q-from"] li[tabindex="0"]').length);
  await js(() => document.querySelector('[aria-labelledby="q-from"] li[tabindex="0"]').focus());
  await a.key("ArrowDown", "ArrowDown", 40);
  const title = await js(() => document.activeElement.querySelector(".box-title")?.textContent);
  await a.key("Enter", "Enter", 13);
  const jumped = await a.plays(title);
  await a.settle(500);
  record("CR-37", "Up next by keyboard: one tab stop, ↓, Enter plays, focus stays", stops === 1 && jumped && (await js(() => document.activeElement.dataset.q)) === "0", { stops, title, now: await a.now() });
  await a.click('[aria-labelledby="q-next"] .q-action');
  await a.settle(300);
  record("CR-37", "Clear empties Added by you", !(await parts()).heads.some((h) => h.startsWith("Added")));

  // a playlist of more than 100
  const long = Array.from({ length: 151 }, (_, i) => Object.values(id)[i % 14]);
  await play(long, 0, "Long mix");
  p = await parts();
  record("CR-37", "150 left of a playlist: real count, no length, “and 50 more”", p.heads[0] === "Up next|150" && p.notes[0] === "From: Long mix" && p.rest.length === 100 && p.notes.at(-1) === "and 50 more", { heads: p.heads, notes: p.notes, rows: p.rest.length });
  await a.click('[aria-labelledby="q-from"] .box-title', undefined, 2);
  await a.settle(500);
  record("CR-37", "a double-click plays the row", (await parts()).heads[0] === "Up next|149", (await parts()).heads);
  await play(["One 1", "Two 1.2", "Two 2.1"], 0, "Mix");
  record("CR-37", "a playlist that ends in one album stays “From”", (await parts()).notes[0] === "From: Mix", (await parts()).notes);

  // ---------- CR-38 ----------
  await play(two, 0, "Two Discs");
  await app.invoke("player_set_repeat", { repeat: "one" });
  await a.settle(500);
  const one = await js(() => ({ text: document.querySelector(".q-one")?.textContent, role: !!document.querySelector(".q-one")?.closest('[role="status"]'), icon: document.querySelector(".q-one use")?.getAttribute("href"), footer: document.querySelector(".rp-footer").textContent, after: document.querySelector(".np-card").nextElementSibling.contains(document.querySelector(".q-one")), rows: document.querySelectorAll('[aria-labelledby="q-from"] li.queue-row').length, moves: getComputedStyle(document.querySelector(".q-one")).animationName }));
  record("CR-38", "the notice under the card; the tracks stay; the footer waits", one.text === "Repeat oneTwo 1.1 will play again.Turn off" && one.role && /repeat-one$/.test(one.icon) && one.after && one.rows === 4 && one.footer === "Waiting until Repeat one is off" && one.moves === "none", one);
  await a.shot("repeat-one.png");
  await a.click('[aria-labelledby="q-from"] .box-title', "Two 1.3", 2);
  const played = await a.plays("Two 1.3");
  record("CR-38", "the tracks below still play, and the notice follows", played && /^Repeat oneTwo 1.3/.test(await js(() => document.querySelector(".q-one").textContent)));
  await js(() => document.querySelector(".q-one button").focus());
  await a.key("Enter", "Enter", 13);
  await a.settle(500);
  record("CR-38", "Turn off: repeat off, focus on the card", await js(() => !document.querySelector(".q-one") && document.activeElement.matches(".np-card") && document.querySelectorAll(".pb-mode")[1].getAttribute("aria-label") === "Repeat off"), await js(() => document.activeElement.className));

  // ---------- CR-49 ----------
  await play(two, 0, "Two Discs");
  await app.invoke("queue_add", { ids: [id["One 1"], id["One 2"]], next: false });
  await app.invoke("player_set_repeat", { repeat: "one" });
  await a.settle(400);
  await a.key("F11", "F11", 122);
  await a.until(() => !!document.querySelector("dialog.fs[open]"));
  await a.key("q", "KeyQ", 81);
  await a.settle(600);
  const fs = () => js(() => ({ one: document.querySelector(".fs-queue .q-one")?.textContent, heads: [...document.querySelectorAll(".fs-queue h2")].map((e) => e.textContent), rows: [...document.querySelectorAll(".fs-queue-row .t-heading")].map((e) => e.textContent), buttons: [...document.querySelectorAll(".fs-queue-row")].every((e) => e.tagName === "BUTTON"), stops: document.querySelectorAll('.fs-queue-row[tabindex="0"]').length, note: [...document.querySelectorAll(".fs-queue-note")].map((e) => e.textContent).join() }));
  let f = await fs();
  record("CR-49", "notice, Added by you, Up next, all buttons, one tab stop", /^Repeat oneTwo 1.1/.test(f.one) && same(f.heads, ["Added by you", "Up next"]) && same(f.rows, ["One 1", "One 2", "Two 1.2", "Two 1.3", "Two 2.1", "Two 2.2"]) && f.buttons && f.stops === 1, f);
  await a.shot("fs-queue.png");
  await a.click(".fs-queue .q-one button");
  record("CR-49", "Turn off here too; focus stays in the player", await a.until(() => !document.querySelector(".fs-queue .q-one") && document.activeElement.matches(".fs-play"), 3000));
  await a.click(".fs-queue-row", "One 2");
  const added = await a.plays("One 2");
  await a.settle(600);
  f = await fs();
  record("CR-49", "a row in Added by you plays now", added && same(f.rows, ["One 1", "Two 1.2", "Two 1.3", "Two 2.1", "Two 2.2"]), { now: await a.now(), rows: f.rows });
  await js(() => document.querySelector('.fs-queue-row[tabindex="0"]').focus());
  for (let i = 0; i < 2; i++) await a.key("ArrowDown", "ArrowDown", 40);
  const over = await js(() => document.activeElement.querySelector(".t-heading")?.textContent);
  await a.key("Enter", "Enter", 13);
  const jumpedFs = await a.plays("Two 1.3");
  await a.settle(600);
  record("CR-49", "↓ goes from one part to the next, Enter jumps, focus stays in the list", over === "Two 1.3" && jumpedFs && (await js(() => document.activeElement.matches(".fs-queue-row"))), { over, now: await a.now(), focus: await js(() => document.activeElement.className) });
  await a.key("q", "KeyQ", 81);
  const shut = await js(() => !document.querySelector(".fs-queue"));
  await a.key("q", "KeyQ", 81);
  await a.key("Escape", "Escape", 27);
  const esc = await js(() => !document.querySelector(".fs-queue") && !!document.querySelector("dialog.fs[open]") && document.activeElement.matches(".fs-play"));
  record("CR-49", "Q and Esc as before", shut && esc, { shut, esc });
  // a long Added by you: only the rows in view are drawn, and the keys reach the end
  await app.invoke("queue_add", { ids: long.concat(long), next: false });
  await a.key("q", "KeyQ", 81);
  await a.settle(800);
  const drawn = await js(() => document.querySelectorAll('[aria-labelledby="fsq-added"] li').length);
  await js(() => document.querySelector('.fs-queue-row[tabindex="0"]').focus());
  await a.key("End", "End", 35);
  const last = await js(() => document.activeElement.querySelector(".t-heading")?.textContent);
  await a.key("Home", "Home", 36);
  await a.settle(400);
  record("CR-49", "300 added tracks: only rows in view drawn, Home and End work", drawn > 5 && drawn < 80 && last === "Two 2.2" && (await js(() => document.activeElement.dataset.q)) === "0", { drawn, last, at: await js(() => document.activeElement.dataset.q) });
  await app.invoke("queue_clear");
  await play(["One 4"], 0, "One Disc");
  f = await fs();
  record("CR-49", "nothing follows: said so", f.note === "Nothing after this track." && !f.rows.length, f);
  await a.key("Escape", "Escape", 27);
  await a.key("Escape", "Escape", 27);
  await a.settle(500);

  // ---------- CR-39 ----------
  await a.prefs({ panelTab: "info" });
  const info = async (title, album) => {
    await play([title], 0, album);
    await app.invoke("player_set_paused", { paused: true });
    await a.settle(700);
    return js(() => Object.fromEntries([...document.querySelectorAll(".info-group")].map((g) => [g.querySelector(".q-caption").textContent, Object.fromEntries([...g.querySelectorAll(".kv-row")].map((r) => [r.querySelector("dt").textContent, r.querySelector("dd").textContent]))])));
  };
  const i2 = await info("Two 2.1", "Two Discs");
  record("CR-39", "five groups in order", same(Object.keys(i2), ["Track", "Album", "Audio", "File", "Listening stats"]), Object.keys(i2));
  record("CR-39", "two discs: position and contents", i2.Track.Position === "Disc 2, track 1" && i2.Album.Contents === "5 tracks · 2 discs · 3 min" && i2.Album["Album artist"] === "Ann" && i2.Album.Year === "2001", i2);
  record("CR-39", "audio and file", i2.Audio["Sample rate"] === "8 kHz" && i2.Audio["Bit depth"] === "16-bit" && !!i2.Audio["Plays through"] && i2.File.Name === "2-01.wav" && i2.File.Folder === resolve(music, "Two Discs") && !!i2.File.Size, { a: i2.Audio, f: i2.File });
  record("CR-39", "stats: Loved, not Favorite; a track never played has no Last played", i2["Listening stats"].Loved === "No" && i2["Listening stats"].Plays === "0" && !("Last played" in i2["Listening stats"]) && !!i2["Listening stats"].Added, i2["Listening stats"]);
  await a.shot("info.png");
  const copies = await js(() => [...document.querySelectorAll(".info-group .kv-row .xc-icon-btn")].map((b) => b.getAttribute("aria-label")));
  await js(() => { window.__copied = []; navigator.clipboard.writeText = (t) => (window.__copied.push(t), Promise.resolve()); });
  await a.click('.info-group [aria-label="Copy name"]');
  const said = await js(() => !!document.querySelector('.info-group [aria-label="Copied"]'));
  await a.click('.info-group [aria-label="Copy folder"]');
  const got = await js(() => window.__copied);
  await js(() => { navigator.clipboard.writeText = () => Promise.reject(new Error("blocked")); });
  await a.settle(2200);
  await a.click('.info-group [aria-label="Copy name"]');
  const blocked = await js(() => document.querySelector(".toast-host")?.textContent ?? "");
  record("CR-39", "Copy on Name and Folder; a blocked copy says so", same(copies, ["Copy name", "Copy folder"]) && said && same(got, ["2-01.wav", resolve(music, "Two Discs")]) && blocked.includes("Copy was blocked"), { copies, got, said, blocked });
  record("CR-39", "Show in folder is under File", await js(() => { const b = document.querySelector(".info-reveal"); return b.textContent === "Show in folder" && !b.disabled && b.closest(".info-group").querySelector(".q-caption").textContent === "File"; }));
  await a.click(".info-group .q-toggle", "Audio");
  record("CR-39", "a group folds", await js(() => { const g = [...document.querySelectorAll(".info-group")].find((g) => g.textContent.startsWith("Audio")); return !g.querySelector("dl") && g.querySelector("button").getAttribute("aria-expanded") === "false"; }));
  const i1 = await info("One 2", "One Disc");
  record("CR-39", "one disc: “Track 2”, no discs in Contents", i1.Track.Position === "Track 2" && i1.Album.Contents === "4 tracks · 2 min", i1);
}

// ---------- lyrics ----------
async function lyrics(a) {
  const { app, js, id } = a;
  const play = (t) => app.invoke("player_play_ids", { ids: [id[t]], index: 0, name: "Words" });
  const text = () => js(() => document.querySelector(".lyr-root").textContent);
  const is = (t, ms) => a.until((t) => document.querySelector(".lyr-root")?.textContent.includes(t), ms, t);
  await a.prefs({ panelTab: "lyrics" });
  record("CR-40", "nothing playing: as built", (await text()) === "Nothing playing", await text());

  for (const [title, kind, want, shot] of [["Plain MP3", "lyrics", "Plain text, not syncedPlain 0", "plain"], ["No words", "instrumental", "InstrumentalThe file is tagged as having no words.", "instrumental"], ["Nothing", "none", "No lyrics for this trackAdd lyrics", "none"]]) {
    await play(title);
    const ok = (await a.plays(title)) && (await is(want));
    const r = await app.invoke("track_lyrics", { id: id[title] });
    record("CR-40", `${title}: its own screen`, ok && r.kind === kind, { text: (await text()).slice(0, 90), kind: r.kind });
    await a.shot(`lyrics-${shot}.png`);
  }

  // error: another program holds the .lrc
  const lock = spawn("powershell", ["-NoProfile", "-Command", `$f = [IO.File]::Open('${locked}', 'Open', 'ReadWrite', 'None'); Write-Output held; [Console]::In.ReadLine(); $f.Close()`], { stdio: ["pipe", "pipe", "ignore"] });
  await new Promise((r, no) => (lock.stdout.once("data", r), lock.once("error", no)));
  await play("Locked");
  await a.plays("Locked");
  await a.settle(300); // the engine still gives the last track's position for a moment
  const failed = await is("The lyrics could not be readThe file may be open in another program. Playback is not affected.Try again");
  const posOf = () => app.invoke("player_state").then((s) => [s.state, s.positionMs]);
  const before = await posOf();
  await a.settle(600);
  const after = await posOf();
  record("CR-40", "a locked .lrc: the error, and playback goes on", failed && after[0] === "playing" && after[1] > before[1], { text: await text(), before, after });
  await a.shot("lyrics-error.png");
  // Try again: Loading, then the same error with the focus back on the button
  await js(() => { window.__seen = new Set(); window.__watch = new MutationObserver(() => window.__seen.add(document.querySelector(".lyr-root").textContent)); window.__watch.observe(document.querySelector(".lyr-root"), { childList: true, subtree: true }); document.querySelector(".lyr-retry").focus(); });
  await a.key("Enter", "Enter", 13);
  await a.settle(700);
  const again = await js(() => ({ seen: [...window.__seen], focus: document.activeElement.className }));
  record("CR-40", "Try again shows Loading, and the focus is kept", again.seen.includes("Reading lyrics from the file") && /lyr-retry/.test(again.focus), again);
  lock.stdin.end("\n");
  await new Promise((r) => lock.once("exit", r));
  await a.click(".lyr-retry");
  record("CR-40", "after the file is free, Try again shows the lyrics", await is("Now it can be read"), await text());

  // loading: a slow read shows it after 200 ms, a fast one never
  await js(() => { window.__seen = new Set(); window.__watch.disconnect(); window.__watch.observe(document.querySelector(".lyr-root"), { childList: true, subtree: true }); });
  await play("Timed");
  await is("Line 5");
  record("CR-40", "a fast read never shows Loading", !(await js(() => [...window.__seen])).some((t) => t.includes("Reading")), await js(() => [...window.__seen].map((t) => t.slice(0, 60))));
  await js(() => window.__watch.disconnect());

  // ---------- synced ----------
  const look = () => js(() => { const b = document.querySelector(".lyr"), on = b.querySelector('[data-state="on"]'); return { line: on?.textContent, n: Number(on?.dataset.lyr), top: on ? Math.round(on.getBoundingClientRect().top - b.getBoundingClientRect().top) : null, h: b.clientHeight, scroll: Math.round(b.scrollTop), back: !!document.querySelector(".lyr-back"), stops: b.querySelectorAll('[tabindex="0"]').length, focus: document.activeElement.textContent.slice(0, 20) }; });
  const near = (l) => l.top !== null && l.top > 0 && l.top < l.h * 0.5;
  await app.invoke("player_seek", { ms: 30_000 });
  await a.settle(1000);
  let l = await look();
  record("CR-40", "synced: the note, one tab stop, the current line in view", (await text()).startsWith("Synced with the song. Select a line to go there.") && l.stops === 1 && l.n >= 30 && near(l) && !l.back, l);
  await a.settle(2500);
  l = await look();
  record("CR-40", "its own scrolling does not stop following", !l.back && near(l) && l.scroll > 0, l);
  await a.shot("lyrics-synced.png");
  const box = await a.at(".lyr");
  await a.mouse("mouseWheel", ...box, { dy: -500 });
  await a.settle(500);
  const off = await look();
  await a.settle(2200);
  const still = await look();
  record("CR-40", "the wheel stops following and brings Back to current line", off.back && still.back && still.scroll === off.scroll && still.n > off.n, { off, still });
  await a.shot("lyrics-back.png");
  await a.click(".lyr-back");
  await a.settle(900);
  l = await look();
  record("CR-40", "Back to current line follows again; focus on the line", !l.back && near(l) && /^Line/.test(l.focus), l);
  await a.click(".lyr-line", `Line ${l.n + 4}`);
  await a.settle(500);
  const went = await look();
  record("CR-40", "pressing a line goes there and follows", went.n >= l.n + 4 && went.n <= l.n + 5 && !went.back, { from: l.n, went });
  // keys
  await app.invoke("player_set_paused", { paused: true });
  await app.invoke("player_seek", { ms: 18_500 });
  await a.settle(900);
  await js(() => document.querySelector('.lyr [tabindex="0"]').focus());
  const start = await js(() => document.activeElement.textContent);
  await a.key("ArrowDown", "ArrowDown", 40);
  await a.key("ArrowDown", "ArrowDown", 40);
  const skip = await js(() => ({ at: document.activeElement.textContent, back: !!document.querySelector(".lyr-back"), stops: document.querySelectorAll('.lyr [tabindex="0"]').length }));
  await a.key("Enter", "Enter", 13);
  await a.settle(700);
  const pos = (await app.invoke("player_state")).positionMs;
  record("CR-40", "keys: Tab lands on the current line, ↓ skips the pause, Enter goes there", start === "Line 18" && skip.at === "Line 21" && skip.back && skip.stops === 1 && Math.abs(pos - 21_000) < 60 && !(await look()).back && (await look()).line === "Line 21", { start, skip, pos, now: await look() });
  await a.mouse("mouseWheel", ...box, { dy: 400 });
  await a.settle(400);
  const away = (await look()).back;
  await play("Plain MP3");
  await is("Plain 0");
  await play("Timed");
  await is("Line 5");
  await a.settle(500);
  await js(() => document.querySelector('.lyr [tabindex="0"]').focus());
  await play("Nothing");
  await is("No lyrics for this track");
  await a.settle(200);
  record("CR-40", "a track change with the focus on a line keeps it in the panel", await js(() => !!document.activeElement.closest(".lyr-root")), await js(() => document.activeElement.className));
  await play("Timed");
  await is("Line 5");
  await a.settle(500);
  record("CR-40", "a new track follows again", away && !(await look()).back);

  // full screen has the same
  await app.invoke("player_seek", { ms: 30_000 });
  await a.key("F11", "F11", 122);
  await a.until(() => !!document.querySelector("dialog.fs[open]"));
  await a.key("l", "KeyL", 76);
  await a.until(() => !!document.querySelector(".fs .lyr-line"));
  await a.settle(900);
  const fs = await js(() => { const b = document.querySelector(".fs .lyr"), on = b.querySelector('[data-state="on"]'); return { top: on.getBoundingClientRect().top - b.getBoundingClientRect().top, h: b.clientHeight, note: b.querySelector(".lyr-note").textContent }; });
  await a.shot("fs-lyrics.png");
  await js(() => document.querySelector('.fs .lyr [tabindex="0"]').focus());
  await a.key("ArrowDown", "ArrowDown", 40);
  const fsBack = await js(() => !!document.querySelector(".fs .lyr-back"));
  await a.key("Enter", "Enter", 13);
  await a.settle(300);
  record("CR-40", "full screen: same states, lines and keys", fs.top > 0 && fs.top < fs.h * 0.5 && /^Synced/.test(fs.note) && fsBack && (await js(() => !document.querySelector(".fs .lyr-back"))), fs);
}

// ---------- looks, on a real library ----------
async function looks(a) {
  const { app, js } = a;
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 60_000);
  await app.invoke("player_set_shuffle", { on: false });
  const rows = (await app.invoke("library_query", { sort: { key: "library", dir: 1 }, filter: "", hideUnavailable: false, blockStart: 0, n: 5000 })).rows;
  const by = Map.groupBy(rows.filter((r) => r.albumId && !r.missing), (r) => r.albumId);
  const two = [...by.values()].find((g) => g.some((r) => r.disc === 2) && g.filter((r) => (r.disc ?? 1) === 1).length > 2 && g.length < 30) ?? [...by.values()].find((g) => g.length > 5);
  const sorted = two.toSorted((x, y) => (x.disc ?? 1) - (y.disc ?? 1) || (x.trackNo ?? 0) - (y.trackNo ?? 0));
  const firstTwo = sorted.filter((r) => (r.disc ?? 1) === 1).length - 3;
  await app.invoke("player_play_ids", { ids: sorted.map((r) => r.id), index: Math.max(0, firstTwo), name: sorted[0].album });
  await app.invoke("player_set_paused", { paused: true });
  await app.invoke("queue_add", { ids: rows.filter((r) => r.albumId !== sorted[0].albumId).slice(40, 43).map((r) => r.id), next: false });
  await app.invoke("player_set_repeat", { repeat: "one" });
  // the MP3s of a real library: lyrics in their own tags are found (1.4 N15)
  const mp3s = rows.filter((r) => /\.mp3$/i.test(r.path) && !r.missing).slice(0, 250).map((r) => r.id);
  const kinds = {};
  for (const id of mp3s) { const k = (await app.invoke("track_lyrics", { id })).kind; kinds[k] = (kinds[k] ?? 0) + 1; }
  console.log("MP3 lyrics in the real library:", JSON.stringify(kinds));
  record("N15", "real MP3s: every one answers, none is an error", !kinds.error && mp3s.length > 0, kinds);
  for (const [theme, lang] of [["light", "en"], ["dark", "en"], ["light", "ar"], ["dark", "ar"]]) {
    await a.prefs({ theme, lang });
    for (const width of [1920, 1440, 1366, 960]) {
      await a.size(width);
      await a.prefs({ panelOpen: true });
      if (!(await js(() => document.querySelector(".rpanel").getBoundingClientRect().width > 0 && !!document.querySelector(".rp-body")?.offsetWidth && document.querySelector(".rpanel").hasAttribute("data-open")))) await a.click(".pb-queue");
      for (const tab of ["queue", "info", "lyrics"]) {
        await a.prefs({ panelTab: tab });
        await a.settle(250);
        const r = await js(() => {
          const p = document.querySelector(".rp-body"), box = p.getBoundingClientRect(), bad = [];
          // nothing sticks out of the panel, no value is cut, every button is 24 px or more
          for (const e of p.querySelectorAll("*")) { const b = e.getBoundingClientRect(); if (b.width && (b.left < box.left - 1 || b.right > box.right + 1)) bad.push("out: " + (e.className.baseVal ?? e.className)); }
          for (const e of p.querySelectorAll(".kv-val, .q-one-text *, .lyr-note")) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline") bad.push("cut: " + e.textContent.slice(0, 30));
          for (const e of p.querySelectorAll("button")) { const b = e.getBoundingClientRect(); if (b.width && (b.height < 24 || b.width < 24) && !e.closest(".info-rating-val, .queue-tools, .box-art")) bad.push(`small: ${e.textContent || e.ariaLabel} ${b.width}×${b.height}`); }
          return { bad: [...new Set(bad)].slice(0, 6), dir: getComputedStyle(p).direction, w: box.width };
        });
        record(tab === "queue" ? "CR-37/38" : tab === "info" ? "CR-39" : "CR-40", `${width} ${theme} ${lang}, ${tab}: nothing cut, sticking out or too small`, !r.bad.length && r.w > 250 && r.dir === (lang === "ar" ? "rtl" : "ltr"), r);
        if (width === 1920 || width === 960) await a.shot(`${tab}-${width}-${theme}-${lang}.png`);
      }
    }
    await a.size(1440);
    await a.key("F11", "F11", 122);
    await a.until(() => !!document.querySelector("dialog.fs[open]"));
    if (!(await js(() => !!document.querySelector(".fs-queue")))) await a.key("q", "KeyQ", 81);
    await a.settle(700);
    for (const width of [1440, 960]) {
      await a.size(width);
      const over = await js(() => { const s = document.querySelector(".fs-queue-scroll"), d = document.querySelector("dialog.fs").getBoundingClientRect(), b = s.getBoundingClientRect(); return { x: s.scrollWidth - s.clientWidth, in: b.left >= d.left && b.right <= d.right + 1 && b.bottom <= d.bottom, rows: document.querySelectorAll(".fs-queue-row").length }; });
      record("CR-49", `${width} ${theme} ${lang}: the queue fits beside the player`, over.x <= 0 && over.in && over.rows > 3, over);
      if (width === 1440) await a.shot(`fs-1440-${theme}-${lang}.png`);
    }
    await a.key("Escape", "Escape", 27);
    await a.key("Escape", "Escape", 27);
    await a.settle(400);
  }
}

const only = process.env.XCMP_ONLY;
const port = Number(process.env.XCMP_PORT ?? 9760);
const want = (n) => !only || only.split(",").includes(n);
await Promise.all([want("queue") && session("queue", port, false, queue), (async () => { if (want("lyrics")) await session("lyrics", port + 10, false, lyrics); if (want("looks")) await session("looks", port + 20, true, looks); })()]);
const bad = table.filter((r) => !r.ok);
if (!only) writeFileSync(resolve(out, "results.json"), JSON.stringify({ table }, null, 1) + "\n");
console.log(`${table.length - bad.length}/${table.length} passed`);
process.exit(bad.length ? 1 : 0);
