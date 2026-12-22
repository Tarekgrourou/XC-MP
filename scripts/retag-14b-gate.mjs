// 1.4-B gate (R-02b) on the release bench build, on its own small library of silent WAV files:
//   XCMP_WORK=<empty scratch folder> [XCMP_EXE=<xcmp.exe>] [XCMP_OUT=<folder>] node scripts/retag-14b-gate.mjs
// App 1: four albums; hearts and pins set through the app. The files are then retagged on disk while it runs (title,
// Picard id, artist name; one folder moved) and the folder watcher picks it up: Favorites and the sidebar must show
// the same hearts and pins under the new names, without a restart. Export. App 2: a new library with the same files
// at another path: Restore brings every heart and pin back, the album without an album artist included.
import { launch } from "./webview-cdp.mjs";
import { cpSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to an empty scratch folder");
const exe = process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.4-b");
mkdirSync(out, { recursive: true });
const exportPath = resolve(work, "export.json");

const table = [];
const record = (page, check, ok, detail = "") => table.push({ page, check, ok: !!ok, detail: String(detail) });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** A silent 8 kHz WAV with an ID3v2.4 chunk. Only empty strings are left out. */
function wav(path, seconds, tags) {
  const frames = Object.entries(tags)
    .filter(([, v]) => v)
    .map(([id, v]) => {
      const body = id === "MBRG" ? Buffer.from(`\x03MusicBrainz Release Group Id\0${v}`) : Buffer.concat([Buffer.from([3]), Buffer.from(v)]);
      const h = Buffer.alloc(10);
      h.write(id === "MBRG" ? "TXXX" : id, 0, "latin1");
      h.writeUInt32BE(body.length, 4); // under 128 bytes: the same as a syncsafe number
      if (body.length > 127) throw new Error("tag too long");
      return Buffer.concat([h, body]);
    });
  const body = Buffer.concat(frames);
  const id3 = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, body.length >> 7, body.length & 127]), body]);
  const chunk = (id, b) => {
    const h = Buffer.alloc(8);
    h.write(id, 0, "latin1");
    h.writeUInt32LE(b.length, 4);
    return Buffer.concat([h, b, Buffer.alloc(b.length % 2)]);
  };
  const fmt = Buffer.alloc(16);
  fmt.writeUInt16LE(1, 0);
  fmt.writeUInt16LE(1, 2);
  fmt.writeUInt32LE(8000, 4);
  fmt.writeUInt32LE(16000, 8);
  fmt.writeUInt16LE(2, 12);
  fmt.writeUInt16LE(16, 14);
  const wave = Buffer.concat([Buffer.from("WAVE"), chunk("fmt ", fmt), chunk("data", Buffer.alloc(16000 * seconds)), chunk("id3 ", id3)]);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, chunk("RIFF", wave));
}
const album = (lib, folder, n, artist, albumArtist, title, year, mb = "") => {
  for (let i = 1; i <= n; i++) wav(resolve(lib, folder, `${i}.wav`), i + folder.length, { TIT2: `${folder} ${i}`, TPE1: artist, TPE2: albumArtist, TALB: title, TDRC: year, TRCK: String(i), MBRG: mb });
};

let port = 9360;
async function session(tag, dbPath, body) {
  const app = await launch({ exe, port: port++, env: { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2-${tag}`) } });
  const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
  const invoke = (cmd, args) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args ?? {});
  const until = async (f, ms = 20000) => {
    for (const t0 = Date.now(); Date.now() - t0 < ms; ) {
      if (await f()) return true;
      await app.sleep(150);
    }
    return false;
  };
  try {
    await app.until("typeof window.__xcmpSetPrefs === 'function' && typeof window.__xcmpNavigate === 'function'");
    await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto" }));
    await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await body({ app, js, invoke, until });
    const errors = await js(() => window.__xcmpErrors);
    record(tag, "no page errors (exceptions, console.error)", !errors.length, errors.slice(0, 3).join(" || ").slice(0, 1500));
  } finally {
    await app.close();
    await new Promise((r) => setTimeout(r, 1500));
  }
}

const pinNames = async (invoke) => (await invoke("pins_list")).map((p) => `${p.kind}:${p.name}`);
const sidebar = (js) => js(() => [...document.querySelectorAll(".pin-grid [data-pin]")].map((e) => e.getAttribute("aria-label") ?? e.textContent ?? ""));
/** Loved albums and artists that are in the library, oldest heart first, with their dates. */
function hearts(dbPath) {
  const db = new DatabaseSync(dbPath);
  const r = db
    .prepare("SELECT al.title n, f.added_at a FROM fav_albums f JOIN albums al ON al.gkey = f.gkey UNION ALL SELECT ar.name, f.added_at FROM fav_artists f JOIN artists ar ON ar.fold = f.fold ORDER BY 2, 1")
    .all()
    .map((x) => [x.n, Number(x.a)]);
  db.close();
  return r;
}

const lib = resolve(work, "one", "Music");
const db1 = resolve(work, "one", "library.db");
album(lib, "Sea", 3, "Ann", "Ann", "Sea", "1999");
album(lib, "Help", 4, "Beatles", "Beatles", "Hlep", "1965");
album(lib, "Mix", 3, "Cat", "", "Mixtape", ""); // no album artist: its key holds the folder
album(lib, "Dub", 2, "Dan", "Dan", "Dub", "2001"); // never retagged

const NAMES = ["Sea", "Hlep", "Mixtape", "Dub", "Beatles"];
const AFTER = ["The Sea", "Help!", "Mixtape", "Dub", "The Beatles"];
const kinds = (n) => n.map((x, i) => `${i === 4 ? "artist" : "album"}:${x}`);

await session("retag", db1, async ({ app, js, invoke, until }) => {
  await invoke("source_add", { path: lib });
  const ids = () => {
    const db = new DatabaseSync(db1);
    const r = NAMES.map((n, i) => db.prepare(i === 4 ? "SELECT id FROM artists WHERE name = ?" : "SELECT id FROM albums WHERE title = ?").get(n)?.id ?? null);
    const ok = db.prepare("SELECT status FROM sources").get()?.status === "ok";
    db.close();
    return ok ? r : [null];
  };
  const ready = await until(() => ids().every((x) => x != null), 30000);
  record("setup", "4 albums scanned", ready, ids());
  await app.sleep(1500);
  const id = ids();
  for (let i = 0; i < id.length; i++) {
    const kind = i === 4 ? "artist" : "album";
    await invoke("fav_set", { kind, ids: [id[i]], on: true });
    await invoke("pin_set", { kind, id: id[i], on: true });
    await app.sleep(5); // each heart its own date
  }
  {
    const db = new DatabaseSync(db1);
    const track = db.prepare("SELECT id FROM tracks WHERE title = 'Dub 1'").get().id;
    db.close();
    await invoke("fav_set", { kind: "track", ids: [track], on: true }); // the page is empty without a loved track
  }
  record("setup", "4 albums and 1 artist loved and pinned", same(await pinNames(invoke), kinds(NAMES)), await pinNames(invoke));
  const dates = hearts(db1).map((h) => h[1]);
  await js(() => window.__xcmpNavigate("favorites", { tab: "overview" }));
  await app.sleep(800);

  // retag on disk while the app runs
  album(lib, "Sea", 3, "Ann", "Ann", "The Sea", "2001");
  album(lib, "Help", 4, "The Beatles", "The Beatles", "Help!", "1965", "11111111-2222-3333-4444-555555555555");
  mkdirSync(resolve(lib, "Moved"), { recursive: true });
  renameSync(resolve(lib, "Mix"), resolve(lib, "Moved", "Mix"));
  const t0 = Date.now();
  const followed = await until(async () => same(await pinNames(invoke), kinds(AFTER)), 30000);
  record("Retag", "the watcher rescans; pins follow in the same order", followed, `${await pinNames(invoke)} · ${Date.now() - t0} ms`);
  await app.sleep(1500);
  const h = hearts(db1);
  record("Retag", "hearts follow and keep their dates", same(h, AFTER.map((n, i) => [n, dates[i]])), JSON.stringify(h.map((x) => x[0])));
  const side = await sidebar(js);
  record("Retag", "sidebar shows all 5 under the new names, no restart", side.length === 5 && AFTER.every((n, i) => side[i]?.includes(n)), JSON.stringify(side));
  const shown = await js(() => ({ root: document.getElementById("root")?.childElementCount ?? 0 }));
  record("Retag", "the window still renders", shown.root > 0, shown.root);
  const text = await js(() => document.querySelector("main")?.innerText ?? document.body.innerText);
  record("Retag", "open Favorites page shows the new names, none of the old", ["The Sea", "Help!", "Mixtape", "Dub", "The Beatles"].every((n) => text.includes(n)) && !text.includes("Hlep"), text.slice(0, 160).replaceAll("\n", " | "));
  const ov = await invoke("favorites_overview");
  record("Retag", "counts: 4 albums, 1 artist", ov.albums === 4 && ov.artists === 1, `${ov.albums} · ${ov.artists}`);
  await app.screenshot(resolve(out, "favorites-after-retag.png"));
  await invoke("userdata_export", { path: exportPath });
});

const ex = JSON.parse(readFileSync(exportPath, "utf8"));
record("Export", "the 4 loved albums list their 12 tracks", ex.albums.length === 4 && ex.albums.reduce((n, a) => n + a.tracks.length, 0) === 12, ex.albums.map((a) => a.tracks.length));

// the same files somewhere else, a new library, without the album "Dub"
const lib2 = resolve(work, "two", "Other", "Files");
const db2 = resolve(work, "two", "library.db");
for (const f of ["Sea", "Help", "Moved"]) cpSync(resolve(lib, f), resolve(lib2, f), { recursive: true });
await session("restore", db2, async ({ app, js, invoke, until }) => {
  await invoke("source_add", { path: lib2 });
  const tracks = () => {
    const db = new DatabaseSync(db2);
    const n = db.prepare("SELECT COUNT(*) n FROM tracks").get().n;
    const s = db.prepare("SELECT status FROM sources").get()?.status;
    db.close();
    return s === "ok" ? Number(n) : 0;
  };
  record("setup", "10 tracks scanned at the other path", await until(() => tracks() === 10, 30000), tracks());
  await app.sleep(1500);
  const want = AFTER.filter((n) => n !== "Dub");
  const pre = await invoke("userdata_preview", { path: exportPath });
  record("Restore", "preview counts what is here: 4 favorites, 4 pins, 10 of 12 tracks", pre.favorites === 4 && pre.pins === 4 && pre.matched === 10 && pre.tracks === 12, JSON.stringify(pre));
  await invoke("userdata_restore", { path: exportPath });
  record("Restore", "hearts back, the album without an album artist included", same(hearts(db2).map((x) => x[0]), want), JSON.stringify(hearts(db2).map((x) => x[0])));
  const ok = await until(async () => (await sidebar(js)).length === 4, 8000);
  record("Restore", "pins back in the sidebar", ok, JSON.stringify(await sidebar(js)));
  const again = await invoke("userdata_preview", { path: exportPath });
  record("Restore", "a second restore would add nothing", again.favorites === 0 && again.pins === 0, JSON.stringify(again));
});

writeFileSync(resolve(out, "gate.json"), JSON.stringify(table, null, 2));
for (const r of table) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.page} · ${r.check}  (${r.detail})`);
console.log(`\n${table.filter((r) => r.ok).length}/${table.length} ok`);
process.exit(table.every((r) => r.ok) ? 0 : 1);
