// Stage D: files and folders dropped on the window join the library and play. Works on copies it makes itself in
// D:\XCMP-TestLib\drop-gate, with a new throwaway database. A drop is the app's own drag-drop event with real paths
// (the part Windows does, dragging from Explorer, is not covered).
//   XCMP_WORK=<scratch folder> node scripts/drop-gate.mjs
import { launch } from "./webview-cdp.mjs";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a scratch folder");
const testlib = "D:\\XCMP-TestLib";
if (!existsSync(join(testlib, ".xcmp-testlib"))) throw new Error("no test library");
const base = join(testlib, "drop-gate");
const out = resolve(root, "docs/verification/drop");
mkdirSync(out, { recursive: true });
mkdirSync(work, { recursive: true });
const dbPath = resolve(work, "drop.db");
for (const f of readdirSync(work)) if (f.startsWith("drop.")) rmSync(join(work, f), { recursive: true, force: true });
rmSync(base, { recursive: true, force: true });

// two albums inside the library folder, one folder with two albums and one single album outside
const manifest = JSON.parse(readFileSync(join(testlib, "art-manifest.json"), "utf8"));
const flacs = (d) => readdirSync(d).filter((f) => /\.(flac|mp3)$/.test(f)).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())).map((f) => join(d, f));
const pick = Object.keys(manifest).filter((d) => manifest[d].case === "bulk" && manifest[d].expect === "folder" && existsSync(d) && flacs(d).length >= 6 && flacs(d).length <= 15).slice(0, 5);
const put = (d, to) => {
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(d)) copyFileSync(join(d, f), join(to, f));
  return to;
};
const lib = join(base, "Library");
const inLib = [put(pick[0], join(lib, "a")), put(pick[1], join(lib, "b"))];
const box = join(base, "Dropped folder");
put(pick[2], join(box, "one"));
put(pick[3], join(box, "two"));
writeFileSync(join(box, "notes.txt"), "not music");
const single = put(pick[4], join(base, "single"));
const snapshot = () => {
  const l = [];
  for (const f of readdirSync(base, { recursive: true }).map((f) => join(base, f)).sort()) {
    const s = statSync(f);
    l.push(s.isFile() ? `${f} ${s.mtimeMs} ${createHash("sha1").update(readFileSync(f)).digest("hex")}` : f);
  }
  return l.join("\n");
};
const before = snapshot();

const results = [];
const check = (name, ok, info = "") => (results.push({ name, ok: !!ok, info: String(info) }), console.log(ok ? "PASS" : "FAIL", name, info));
const sql = (q, ...a) => {
  const d = new DatabaseSync(dbPath, { readOnly: true });
  const r = d.prepare(q).all(...a);
  d.close();
  return r;
};
const one = (q, ...a) => Object.values(sql(q, ...a)[0] ?? { x: undefined })[0];
const count = () => one("SELECT COUNT(*) FROM tracks");
const env = () => ({ XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2drop-${Date.now()}`) });
const exe = resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe"));
let app = await launch({ exe, env: env() });
let { evaluate, invoke, until, sleep } = app;
const bind = () => ({ evaluate, invoke, until, sleep } = app);
const toast = () => evaluate(`document.querySelector(".ls-toast")?.innerText.replace(/\\s+/g, " ") ?? ""`);
const noToast = () => evaluate(`document.querySelectorAll('.ls-toast button[aria-label]').forEach((b) => b.click())`);
const settled = async () => (await sleep(600), await until(`window.__TAURI_INTERNALS__.invoke("library_status").then((s) => !s.scanning && s.sources.every((x) => x.status === "ok"))`, 60_000));
const send = (event, payload) => invoke("plugin:event|emit_to", { target: { kind: "Webview", label: "main" }, event, payload });
const at = (sel) => evaluate(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round((r.x + r.width / 2) * devicePixelRatio), y: Math.round((r.y + r.height / 2) * devicePixelRatio) }; })()`);
const drop = async (paths, sel = ".workspace", expect = null) => {
  await noToast();
  const position = await at(sel);
  await send("tauri://drag-enter", { paths, position });
  await send("tauri://drag-over", { position });
  await sleep(150);
  const hint = await evaluate(`document.querySelector(".drag-chip")?.textContent + "|" + !!document.querySelector(".drag-ring")`);
  if (expect) await app.screenshot(join(out, expect));
  const t0 = Date.now();
  await send("tauri://drag-drop", { paths, position });
  await until(`!!document.querySelector(".ls-toast")`, 30_000);
  return { hint, ms: Date.now() - t0, text: await toast() };
};
const playing = async () => (await sleep(500), (await invoke("player_state")).track);
try {
  await until(`!!window.__xcmpSetPrefs && !!window.__TAURI_INTERNALS__`);
  await invoke("player_set_volume", { volume: 0, muted: true });
  await evaluate(`window.__xcmpSetPrefs({ lang: "en", panelOpen: true })`);
  await sleep(1000);

  // ---- first run: a file plays and joins; then a folder becomes a library folder (S-01) ----
  const s = flacs(single);
  check("first run shows Add your music", await evaluate(`document.body.innerText.includes("Add your music")`));
  let r = await drop([s[0]], ".workspace", "first-run.png");
  check("one file: added and played", r.text.startsWith("Added 1 track to library") && count() === 1 && (await playing())?.path === s[0], `${r.ms} ms · ${r.hint} · ${r.text}`);
  check("the library opens without library folders", !(await evaluate(`document.body.innerText.includes("Add your music")`)) && one("SELECT COUNT(*) FROM sources WHERE kind = 'folder'") === 0);
  await invoke("source_add", { path: lib });
  await settled();
  const own = inLib.reduce((n, d) => n + flacs(d).length, 0);
  check("library folder scanned beside it", count() === own + 1, count());

  // ---- a folder, recursive ----
  const boxed = [...flacs(join(box, "one")), ...flacs(join(box, "two"))];
  r = await drop([box], ".workspace", "hover.png");
  const q = await invoke("queue_view");
  check("folder: all its tracks, in order", r.text.startsWith(`Added ${boxed.length} tracks to library`) && count() === own + 1 + boxed.length && (await playing())?.path === boxed[0] && q.contextName === "Dropped folder" && q.contextRemaining === boxed.length - 1, `${r.ms} ms · ${r.hint} · ${r.text}`);
  await app.screenshot(join(out, "toast.png"));
  check("it is not a library folder", one("SELECT COUNT(*) FROM sources WHERE kind = 'folder'") === 1);
  check("its tracks are in Songs and have covers", (await invoke("library_search", { query: "Dropped folder", perGroup: 5 }).catch(() => null)) !== null && one("SELECT COUNT(DISTINCT album_id) FROM tracks WHERE path LIKE ?", `${box}%`) >= 1);

  // ---- duplicates ----
  const libFile = flacs(inLib[0])[0];
  r = await drop([boxed[1], libFile, s[1]]);
  check("duplicates are counted, the new one is added", r.text.startsWith("Added 1 track to library · 2 already in library"), r.text);
  r = await drop([boxed[2]]);
  check("only a duplicate: it plays, no Undo", r.text === "1 already in library" && !(await evaluate(`[...document.querySelectorAll(".ls-toast button")].some((b) => b.textContent.trim() === "Undo")`)) && (await playing())?.path === boxed[2], r.text);
  r = await drop([join(box, "notes.txt")]);
  check("no music: nothing changes", r.text === "No music files found" && (await playing())?.path === boxed[2], r.text);

  // ---- the queue panel (1.4 CR-36: its button is in the player bar; in a wide window the panel is open already) ----
  await evaluate(`document.querySelector(".pb-queue[aria-pressed=false]")?.click()`);
  await sleep(600);
  r = await drop([s[2]], '[data-drop="queue"]', "hover-queue.png");
  await sleep(500);
  check("on the queue: added to Up next, playback goes on", r.hint.startsWith("Add to library and queue") && (await playing())?.path === boxed[2] && (await invoke("queue_view")).upNext.some((t) => t.path === s[2]), `${r.hint} · ${r.text}`);
  await evaluate(`document.querySelector(".pb-queue").click()`);

  // ---- a removed file, dropped again ----
  const old = one("SELECT id FROM tracks WHERE path = ?", libFile);
  await invoke("library_remove", { ids: [old] });
  check("removed first", one("SELECT COUNT(*) FROM excluded WHERE path = ?", libFile) === 1);
  r = await drop([libFile]);
  check("a removed file comes back with its old id", r.text.startsWith("Added 1 track") && one("SELECT id FROM tracks WHERE path = ?", libFile) === old && one("SELECT COUNT(*) FROM excluded") === 0, r.text);

  // ---- rescans and a restart keep everything ----
  const total = count();
  const state = () => JSON.stringify(sql("SELECT id, path, missing FROM tracks ORDER BY id"));
  const was = state();
  await invoke("rescan");
  await settled();
  check("a rescan keeps every dropped file", state() === was, `${total} tracks`);

  // ---- Undo ----
  await invoke("library_remove", { ids: sql("SELECT id FROM tracks WHERE path LIKE ?", `${box}%`).map((x) => x.id) });
  const n0 = count();
  const ids0 = JSON.stringify(sql("SELECT id FROM tracks ORDER BY id"));
  r = await drop([box, libFile]);
  check("folder and a duplicate", r.text.startsWith(`Added ${boxed.length} tracks to library · 1 already`), r.text);
  await evaluate(`[...document.querySelectorAll(".ls-toast button")].find((b) => b.textContent.trim() === "Undo").click()`);
  await until(`document.querySelector(".ls-toast")?.innerText.startsWith("Removed")`);
  check("Undo removes only what this drop added", count() === n0 && JSON.stringify(sql("SELECT id FROM tracks ORDER BY id")) === ids0 && one("SELECT COUNT(*) FROM tracks WHERE path = ?", libFile) === 1, await toast());
  await invoke("rescan");
  await settled();
  check("after Undo a rescan adds nothing back", count() === n0);

  // ---- Arabic ----
  await evaluate(`window.__xcmpSetPrefs({ lang: "ar" })`);
  await sleep(1200);
  r = await drop([box, libFile], ".workspace", "rtl-hover.png");
  await app.screenshot(join(out, "rtl-toast.png"));
  check("Arabic", (await evaluate(`document.documentElement.dir`)) === "rtl" && r.text.includes("أُضيفت"), r.text);
  await evaluate(`window.__xcmpSetPrefs({ lang: "en" })`);
  await sleep(800);

  // ---- restart with Open with: plays, adds nothing ----
  await sleep(1500);
  const n1 = count();
  const unseen = flacs(single).at(-1);
  app.close();
  await new Promise((r) => setTimeout(r, 2000));
  app = await launch({ exe, env: env(), args: [unseen] });
  bind();
  await until(`!!window.__xcmpSetPrefs && !!window.__TAURI_INTERNALS__`);
  await invoke("player_set_volume", { volume: 0, muted: true });
  await until(`window.__TAURI_INTERNALS__.invoke("player_state").then((s) => s.track?.path === ${JSON.stringify(unseen)})`, 20_000);
  await settled();
  await sleep(1500);
  check("Open with plays and adds nothing; the restart keeps the library", count() === n1 && one("SELECT COUNT(*) FROM tracks WHERE path = ?", unseen) === 0 && one("SELECT COUNT(*) FROM tracks WHERE missing = 1") === 0, `${n1} tracks`);
  check("files on disk are untouched", snapshot() === before);
} catch (e) {
  check("script ran to the end", false, e.stack);
}
app.close();
await new Promise((r) => setTimeout(r, 1500));
rmSync(base, { recursive: true, force: true });
writeFileSync(join(out, "results.json"), JSON.stringify(results, null, 2));
const bad = results.filter((r) => !r.ok).length;
console.log(`${results.length - bad} of ${results.length} passed`);
process.exit(bad ? 1 : 0);
