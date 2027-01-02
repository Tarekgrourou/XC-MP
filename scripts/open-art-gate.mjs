// Cover art for files outside the library (Open with): three files, one with an embedded cover, one with a folder.jpg,
// one with no art, opened as a playlist. Play bar, queue and Now Playing show the cover for the first two and the
// missing cover (B) for the third; full screen shows the title letter. Library thumbnails are compared byte for byte
// with ones made by an earlier build (XCMP_ART_REF, optional).
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_ART_REF=<library.art of an earlier build>] node scripts/open-art-gate.mjs
import { launch } from "./webview-cdp.mjs";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = resolve(root, "docs/verification/open-art");
mkdirSync(out, { recursive: true });

// copies of test-library files, outside every scanned folder
const manifest = JSON.parse(readFileSync("D:/XCMP-TestLib/art-manifest.json", "utf8"));
const pick = (expect, ok) => Object.keys(manifest).find((d) => manifest[d].expect === expect && manifest[d].case === "bulk" && existsSync(d) && ok(readdirSync(d)));
const flacs = (l) => l.filter((f) => f.toLowerCase().endsWith(".flac")).sort();
const outside = join(work, "outside");
rmSync(outside, { recursive: true, force: true });
const cases = ["embedded", "folder", "none"].map((expect) => {
  const src = pick(expect, (l) => flacs(l).length > 0 && (expect !== "folder" || l.includes("folder.jpg")));
  const dir = join(outside, expect);
  mkdirSync(dir, { recursive: true });
  // the fixture puts the embedded cover in the folder's first FLAC
  const f = flacs(readdirSync(src))[0];
  copyFileSync(join(src, f), join(dir, f));
  if (expect === "folder") copyFileSync(join(src, "folder.jpg"), join(dir, "folder.jpg"));
  return { expect, dir, file: join(dir, f) };
});
const list = join(outside, "gate.m3u8");
writeFileSync(list, cases.map((c) => c.file).join("\n"));
const before = cases.map((c) => readdirSync(c.dir).join());

// the copy starts with an empty queue (no restored Up next, shuffle or repeat)
const clean = new DatabaseSync(resolve(work, "library.db"));
clean.exec("DELETE FROM session WHERE key IN ('queue', 'position_ms')");
clean.close();

const start = (args) =>
  launch({ exe: resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe")), args, env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2art-${Date.now()}`) } });
const results = [];
const check = (name, ok, info = "") => (results.push({ name, ok: !!ok, info }), console.log(ok ? "PASS" : "FAIL", name, info));
/** what an art slot shows: "cover <w>x<h> <src>", "letter X", "note", or "loading" */
const shown = `(el) => {
  const img = el?.querySelector("img");
  if (img) return img.complete && img.naturalWidth ? "cover " + img.naturalWidth + "x" + img.naturalHeight : "loading";
  const vis = (s) => { const n = el?.querySelector(s); return n && getComputedStyle(n).display !== "none" ? n : null; };
  const l = vis(".xc-art-letter");
  return l ? "letter " + l.textContent : el?.querySelector("svg") ? "note" : "nothing";
}`;

let app = await start([list]);
await app.until(`window.__TAURI_INTERNALS__?.invoke("player_state").then((s) => (s.track?.id ?? 0) < 0)`);
await app.invoke("player_set_volume", { volume: 0, muted: true });
await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); // in a narrow window the queue is a closed drawer
await app.until(`!!window.__xcmpSetPrefs`);
await app.evaluate(`window.__xcmpSetPrefs({ panelOpen: true, panelTab: "queue" })`);
await app.sleep(3000);

// Up next holds the other two while the first plays
// covers are made once, on the first look: with an empty cache they wait for the ones Home asked for before
const queueArt = () => app.evaluate(`[...document.querySelectorAll(".queue-row")].slice(0, 2).map((r) => (${shown})(r.querySelector(".queue-art")))`);
const t0 = Date.now();
let queue = await queueArt();
for (; queue.includes("loading") && Date.now() - t0 < 20_000; queue = await queueArt()) await app.sleep(100);
console.log(`queue covers after ${Date.now() - t0 + 3000} ms`, JSON.stringify(await app.invoke("art_stats")));
check("queue: folder.jpg file shows its cover", queue[0]?.startsWith("cover"), queue[0]);
check("queue: file without art shows missing cover B (note below 96 px)", queue[1] === "note", queue[1]);
for (const [i, c] of cases.entries()) {
  if (i) {
    await app.invoke("player_next");
    await app.sleep(3500); // covers the one retry (1.5 s)
  }
  const st = await app.invoke("player_state");
  check(`${c.expect}: the temporary entry plays`, st.track?.id < 0 && st.track.path.toLowerCase() === c.file.toLowerCase(), `${st.track?.title} (${st.state})`);
  const s = await app.evaluate(`({ bar: (${shown})(document.querySelector(".pb-art")), np: (${shown})(document.querySelector(".np-card")) })`);
  for (const [k, v] of Object.entries({ "play bar": s.bar, "Now Playing": s.np })) check(`${c.expect}: ${k}`, c.expect === "none" ? v === "note" : v.startsWith("cover"), v);
  await app.screenshot(join(out, `${c.expect}.png`));
  await app.evaluate(`document.querySelector(".pb-art").click()`);
  await app.sleep(2500);
  const fs = await app.evaluate(`(${shown})(document.querySelector(".fs-art"))`);
  check(`${c.expect}: full screen`, c.expect === "none" ? fs.startsWith("letter") : fs.startsWith("cover"), fs);
  await app.screenshot(join(out, `${c.expect}-full-screen.png`));
  await app.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await app.sleep(1200);
}
check("the opened folders are untouched", cases.every((c, i) => readdirSync(c.dir).join() === before[i]));

// library covers
await app.invoke("player_set_paused", { paused: true });
await app.evaluate(`window.__xcmpSetPrefs({ albumsView: "grid" }), window.__xcmpNavigate("albums")`);
await app.until(`window.__TAURI_INTERNALS__.invoke("library_status").then((s) => !s.scanning)`, 180_000);
await app.sleep(4000);
const grid = await app.evaluate(`[...document.querySelectorAll(".al-card .xc-art")].filter((e) => e.getBoundingClientRect().top < innerHeight - 120).map(${shown})`);
check("library: album grid shows covers", grid.filter((g) => g.startsWith("cover")).length > 0 && !grid.includes("loading"), `${grid.filter((g) => g.startsWith("cover")).length} of ${grid.length}`);
await app.screenshot(join(out, "library-grid.png"));
const ref = process.env.XCMP_ART_REF;
if (ref) {
  const art = resolve(work, "library.art");
  const both = readdirSync(art).filter((f) => f.endsWith(".jpg") && existsSync(join(ref, f)));
  const same = both.filter((f) => readFileSync(join(art, f)).equals(readFileSync(join(ref, f))));
  check("library: thumbnails identical to the earlier build", both.length > 0 && same.length === both.length, `${same.length} of ${both.length}`);
}
app.close();
await app.sleep(1500);

// one file opened on its own (not a playlist), next run: the queue row of the embedded file too
app = await start([cases[1].file, cases[0].file]);
await app.until(`window.__TAURI_INTERNALS__?.invoke("player_state").then((s) => (s.track?.id ?? 0) < 0)`);
await app.invoke("player_set_volume", { volume: 0, muted: true });
await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); // in a narrow window the queue is a closed drawer
await app.until(`!!window.__xcmpSetPrefs`);
await app.evaluate(`window.__xcmpSetPrefs({ panelOpen: true, panelTab: "queue" })`);
await app.sleep(3000);
const second = await app.evaluate(`({ bar: (${shown})(document.querySelector(".pb-art")), q: (${shown})(document.querySelector(".queue-row .queue-art")) })`);
check("next run: play bar cover", second.bar.startsWith("cover"), second.bar);
check("next run: queue row of the embedded file", second.q.startsWith("cover"), second.q);
await app.screenshot(join(out, "next-run.png"));
app.close();
writeFileSync(join(out, "results.json"), JSON.stringify(results, null, 2));
const bad = results.filter((r) => !r.ok).length;
console.log(`${results.length - bad} of ${results.length} passed`);
process.exit(bad ? 1 : 0);
