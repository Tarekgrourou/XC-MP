// Stage R, Part 2: Delete file (Recycle Bin) in the real app. Works ONLY on copies it makes itself in
// D:\XCMP-TestLib\delete-gate, with a new throwaway database; its own files are taken out of the Recycle Bin again.
//   XCMP_WORK=<scratch folder> node scripts/delete-gate.mjs
import { launch } from "./webview-cdp.mjs";
import { spawn } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a scratch folder");
const testlib = "D:\\XCMP-TestLib";
if (!existsSync(join(testlib, ".xcmp-testlib"))) throw new Error("no test library");
const lib = join(testlib, "delete-gate");
const out = resolve(root, "docs/verification/delete");
mkdirSync(out, { recursive: true });
mkdirSync(work, { recursive: true });
const dbPath = resolve(work, "delete.db");
for (const f of readdirSync(work)) if (f.startsWith("delete.")) rmSync(join(work, f), { recursive: true, force: true });
rmSync(lib, { recursive: true, force: true });

// copies: whole album folders of the test library, until there are at least 80 files
const manifest = JSON.parse(readFileSync(join(testlib, "art-manifest.json"), "utf8"));
let files = 0;
for (const d of Object.keys(manifest).filter((d) => manifest[d].case === "bulk" && manifest[d].expect === "folder" && existsSync(d))) {
  if (files >= 80) break;
  const to = join(lib, basename(dirname(d)), basename(d));
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(d)) copyFileSync(join(d, f), join(to, f));
  files += readdirSync(to).filter((f) => f.endsWith(".flac")).length;
}

const results = [];
const check = (name, ok, info = "") => (results.push({ name, ok: !!ok, info: String(info) }), console.log(ok ? "PASS" : "FAIL", name, info));
const sql = (q, ...a) => {
  const d = new DatabaseSync(dbPath, { readOnly: true });
  const r = d.prepare(q).all(...a);
  d.close();
  return r;
};
const one = (q, ...a) => Object.values(sql(q, ...a)[0])[0];
/** this gate's files in the Recycle Bin of D: */
const bin = () => {
  const m = new Map();
  for (const user of readdirSync("D:\\$Recycle.Bin")) {
    let l = [];
    try {
      l = readdirSync(join("D:\\$Recycle.Bin", user));
    } catch {
      continue;
    }
    for (const f of l.filter((f) => f.startsWith("$I"))) {
      const p = join("D:\\$Recycle.Bin", user, f);
      const b = readFileSync(p);
      const path = b.subarray(28).toString("utf16le").replace(/\0.*$/s, "");
      if (path.startsWith(lib + "\\")) m.set(path, { info: p, file: join(dirname(p), f.replace("$I", "$R")) });
    }
  }
  return m;
};
const takeOut = (e) => (rmSync(e.file, { force: true }), rmSync(e.info, { force: true }));
for (const e of bin().values()) takeOut(e); // an earlier run

const app = await launch({ exe: resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe")), env: { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2del-${Date.now()}`) } });
const { evaluate, invoke, until, sleep } = app;
let holder;
try {
  await until(`!!window.__xcmpSetPrefs && !!window.__TAURI_INTERNALS__`);
  await invoke("player_set_volume", { volume: 0, muted: true });
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); // the saved window can be narrow
  await evaluate(`window.__xcmpSetPrefs({ lang: "en", panelOpen: false })`);
  await invoke("source_add", { path: lib });
  const idle = async () => (await sleep(800), until(`window.__TAURI_INTERNALS__.invoke("library_status").then((s) => !s.scanning)`, 60_000));
  await until(`window.__TAURI_INTERNALS__.invoke("library_status").then((s) => !s.scanning && s.sources.length && s.sources[0].status === "ok" && s.sources[0].tracks > 0)`, 60_000);
  await sleep(1000);
  const total = one("SELECT COUNT(*) FROM tracks");
  const albums = sql("SELECT al.id, al.title, COUNT(*) n FROM albums al JOIN tracks t ON t.album_id = al.id WHERE t.unsupported = 0 AND t.missing = 0 AND al.title IS NOT NULL GROUP BY al.id HAVING n >= 6 ORDER BY al.id");
  const album = albums[0];
  const of = (id) => sql("SELECT id, title, path FROM tracks WHERE album_id = ? ORDER BY disc, track_no, id", id);
  const tracks = of(album.id);
  console.log(`${total} tracks, ${albums.length} albums`);
  const others = (d) => readdirSync(d).filter((f) => !f.endsWith(".flac")).sort().join();
  const dir = dirname(tracks[0].path);
  const extras = others(dir);

  const nav = (p, init) => evaluate(`window.__xcmpNavigate(${JSON.stringify(p)}, ${JSON.stringify(init ?? null)} ?? undefined)`);
  const ctx = (expr) => evaluate(`(() => { const el = ${expr}; const b = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: b.x + 200, clientY: b.y + 10, button: 2 })); })()`);
  const item = (label) => `[...document.querySelectorAll(".xc-menu [role=menuitem]")].find((e) => e.textContent.trim() === ${JSON.stringify(label)})`;
  const pick = async (label) => (await evaluate(`${item(label)}.click()`), await sleep(800));
  const dialog = () => evaluate(`[...document.querySelectorAll(".xc-dialog")].at(-1)?.innerText.replace(/\\s+/g, " ") ?? ""`);
  const press = (label) => evaluate(`[...[...document.querySelectorAll(".xc-dialog")].at(-1).querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)}).click()`);
  const key = async (k, vk) => {
    await app.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k, windowsVirtualKeyCode: vk, ...(k === "Enter" ? { text: "\r" } : {}) });
    await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k, windowsVirtualKeyCode: vk });
    await sleep(400);
  };
  const toast = () => evaluate(`document.querySelector(".ls-toast")?.innerText.replace(/\\s+/g, " ") ?? ""`);
  const toastWith = (s, ms = 60_000) => until(`document.querySelector(".ls-toast")?.innerText.includes(${JSON.stringify(s)})`, ms);
  const row = (i) => `document.querySelector('.page .tk-row[id$="-row-${i}"]')`;

  // ---- one file; Enter on the open dialog cancels ----
  await nav("album", { albumId: album.id });
  await sleep(1500);
  await ctx(row(0));
  await sleep(500);
  await app.screenshot(join(out, "menu.png"));
  await pick("Delete file…");
  const d1 = await dialog();
  check("confirm: one file", d1.includes("Move 1 file (") && d1.includes("to the Recycle Bin? It also leaves the library."), d1);
  check("Cancel has the focus", (await evaluate(`document.activeElement.textContent.trim()`)) === "Cancel");
  await key("Enter", 13);
  check("Enter deletes nothing", existsSync(tracks[0].path) && !(await dialog()) && bin().size === 0);
  await ctx(row(0));
  await sleep(400);
  await pick("Delete file…");
  await press("Move to Recycle Bin");
  await toastWith("Moved 1 file");
  check("one file is in the Recycle Bin and out of the library", !existsSync(tracks[0].path) && existsSync(bin().get(tracks[0].path)?.file ?? "") && one("SELECT COUNT(*) FROM tracks") === total - 1, await toast());
  check("not excluded", one("SELECT COUNT(*) FROM excluded") === 0);

  // ---- the whole album while it plays: playing + in use + read-only stay ----
  await invoke("player_play_group", { kind: "album", id: album.id, name: album.title, mode: "play", quality: 0 });
  await until(`window.__TAURI_INTERNALS__.invoke("player_state").then((s) => !!s.track)`);
  await invoke("player_set_paused", { paused: true });
  await sleep(800);
  const playing = (await invoke("player_state")).track.id;
  const rest = of(album.id);
  const held = rest.at(-1);
  const ro = rest.at(-2);
  chmodSync(ro.path, 0o444);
  holder = spawn("powershell", ["-NoProfile", "-Command", `$f = [IO.File]::Open($env:HOLD, 'Open', 'Read', 'Read'); Write-Output ready; [Console]::ReadLine() | Out-Null; $f.Close()`], { env: { ...process.env, HOLD: held.path } });
  await new Promise((r) => holder.stdout.once("data", r));
  await evaluate(`[...document.querySelectorAll(".page button[aria-haspopup=menu]")].at(0).click()`);
  await sleep(400);
  await pick("Delete album files…");
  const d2 = await dialog();
  check("confirm: album, names listed", d2.includes(`Move the ${rest.length} files of “${album.title}” (`) && d2.includes(basename(rest[0].path)) && (rest.length <= 5 || d2.includes(`and ${rest.length - 5} more`)), d2);
  await app.screenshot(join(out, "confirm-album.png"));
  await press("Move to Recycle Bin");
  await toastWith("skipped");
  const left = sql("SELECT id, path, missing FROM tracks WHERE album_id = ?", album.id);
  const ids = left.map((l) => l.id);
  check("playing, in-use and read-only files stay", [playing, held.id, ro.id].every((i) => ids.includes(i)) && left.every((l) => existsSync(l.path) && !l.missing) && left.length < rest.length, `${left.length} of ${rest.length} stay · ${await toast()}`);
  check("the others are in the bin", rest.filter((r) => !ids.includes(r.id)).every((r) => !existsSync(r.path) && bin().has(r.path)));
  check("covers and other files are untouched", others(dir) === extras, extras);
  await app.screenshot(join(out, "toast.png"));
  await evaluate(`[...document.querySelectorAll(".ls-toast button")].find((b) => b.textContent.trim() === "Details").click()`);
  await sleep(500);
  const d3 = await dialog();
  check("Details: a reason per file", d3.includes("Playing, or loaded to play next") && d3.includes("In use by another app") && d3.includes("Access denied or read-only"), d3);
  await app.screenshot(join(out, "details.png"));
  await press("Close");
  holder.stdin.write("\n");
  chmodSync(ro.path, 0o666);
  const st = await invoke("player_state");
  check("the playing track stays loaded", st.track?.id === playing && st.state === "paused");

  // ---- the folder watcher finds nothing to do ----
  await sleep(4000);
  await idle();
  check("watcher marks nothing missing, adds nothing", one("SELECT COUNT(*) FROM tracks WHERE missing = 1") === 0 && one("SELECT COUNT(*) FROM tracks") === total - 1 - (rest.length - left.length));

  // ---- restored from the bin: a new track ----
  const back = bin().get(tracks[0].path);
  copyFileSync(back.file, tracks[0].path);
  takeOut(back);
  await until(`window.__TAURI_INTERNALS__.invoke("library_search", { query: ${JSON.stringify(tracks[0].title)}, perGroup: 20 }).then((r) => r.tracks.some((t) => t.path === ${JSON.stringify(tracks[0].path)}))`, 20_000);
  check("restored from the bin: back as a new track", one("SELECT id FROM tracks WHERE path = ?", tracks[0].path) > Math.max(...tracks.map((t) => t.id)));

  // ---- a missing file: Delete is off, Remove is on ----
  const gone = of(albums[1].id)[0];
  rmSync(gone.path);
  for (let i = 0; i < 40 && one("SELECT missing FROM tracks WHERE id = ?", gone.id) === 0; i++) await sleep(500);
  await sleep(1500);
  await nav("album", { albumId: albums[1].id });
  await sleep(1500);
  const at = await evaluate(`[...document.querySelectorAll(".page .tk-row")].findIndex((r) => r.hasAttribute("data-missing"))`);
  await ctx(row(at));
  await sleep(400);
  check("missing track: Delete off with a hint, Remove on", await evaluate(`${item("Delete file…")}.getAttribute("aria-disabled") === "true" && ${item("Delete file…")}.title === "File not found. Use Remove from library" && !${item("Remove from library…")}.getAttribute("aria-disabled")`));
  await key("Escape", 27);

  // ---- everything else at once: more than 50 files, with progress ----
  await nav("all-music");
  await sleep(1200);
  await evaluate(`document.querySelector(".tm-grid").focus()`);
  await app.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 2 });
  await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 2 });
  await sleep(300);
  const before = one("SELECT COUNT(*) FROM tracks");
  await ctx(`document.querySelector(".tm-row[data-box=track]")`);
  await sleep(400);
  await pick("Delete files…");
  const d4 = await dialog();
  check("confirm: selection says what is left out", d4.includes(`Move ${before - 1} files (`) && d4.includes("1 missing or offline track is left out."), d4);
  await evaluate(`window.__seen = []; new MutationObserver(() => { const x = document.querySelector(".ls-toast")?.innerText; if (x && window.__seen.at(-1) !== x) window.__seen.push(x); }).observe(document.body, { childList: true, subtree: true, characterData: true })`);
  const t0 = Date.now();
  await press("Move to Recycle Bin");
  await toastWith("Moved ", 120_000);
  const ms = Date.now() - t0;
  const seen = await evaluate(`window.__seen`);
  check("progress is shown, then the result", seen.filter((x) => x.startsWith("Moving to the Recycle Bin")).length >= 2, `${before - 1} files in ${ms} ms · ${seen.map((x) => x.split("\n")[0]).join(" → ")}`);
  const now = sql("SELECT id, path, missing FROM tracks");
  check("only the skipped and the missing track are left", now.length <= 3 && now.some((r) => r.id === gone.id) && now.filter((r) => !r.missing).every((r) => existsSync(r.path)), JSON.stringify(now.map((r) => basename(r.path))));

  // ---- Arabic ----
  await evaluate(`window.__xcmpSetPrefs({ lang: "ar" })`);
  await sleep(1200);
  const l = now.find((r) => !r.missing);
  await nav("album", { albumId: one("SELECT album_id FROM tracks WHERE id = ?", l.id) });
  await sleep(1500);
  await ctx(row(0));
  await sleep(500);
  await app.screenshot(join(out, "rtl-menu.png"));
  await pick("حذف الملف…");
  check("Arabic dialog, right to left", (await evaluate(`getComputedStyle(document.querySelector(".xc-dialog")).direction`)) === "rtl", await dialog());
  await app.screenshot(join(out, "rtl-confirm.png"));
  await key("Escape", 27);
} catch (e) {
  check("script ran to the end", false, e.stack);
}
app.close();
holder?.kill();
for (const e of bin().values()) takeOut(e);
await new Promise((r) => setTimeout(r, 1500));
rmSync(lib, { recursive: true, force: true });
writeFileSync(join(out, "results.json"), JSON.stringify(results, null, 2));
const bad = results.filter((r) => !r.ok).length;
console.log(`${results.length - bad} of ${results.length} passed`);
process.exit(bad ? 1 : 0);
