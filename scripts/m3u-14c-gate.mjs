// 1.4-C gate (M3U export / import, .lrc lyrics, Favorites with only albums or artists loved) on the release bench build:
//   XCMP_WORK=<empty scratch folder> [XCMP_EXE=<xcmp.exe>] [XCMP_OUT=<folder>] node scripts/m3u-14c-gate.mjs
// Its own small library of silent WAV files. App 1: export through the menus, import through the button, lyrics panel,
// Arabic. App 2: the same files at another path, importing the list written by App 1.
import { launch } from "./webview-cdp.mjs";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to an empty scratch folder");
const exe = process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.4-c");
mkdirSync(out, { recursive: true });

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
let port = 9380;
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


const lib = resolve(work, "one", "Music");
const db1 = resolve(work, "one", "library.db");
const lists = resolve(work, "one", "Lists");
mkdirSync(lists, { recursive: true });
const song = (folder, name, sec, title) => wav(resolve(lib, folder, `${name}.wav`), sec, { TIT2: title, TPE1: "Ann", TPE2: "Ann", TALB: folder, TDRC: "2001" });
song("Sea", "01", 2, "Sea One");
song("Sea", "02", 3, "Sea Two");
song("Sky", "01", 4, "Sky One");
song("Sky", "Café", 5, "Café");
song("Sky", "#hash", 6, "Hash");
writeFileSync(resolve(lib, "Sea", "01.lrc"), "\ufeff[ar:Ann]\n[00:00.00]First line\n[00:01.00]Second line\n");

const rows = (dbPath, sql, ...a) => {
  const db = new DatabaseSync(dbPath);
  const r = db.prepare(sql).all(...a);
  db.close();
  return r;
};
const titles = (dbPath, name) => rows(dbPath, "SELECT t.title x FROM playlist_items i JOIN playlists p ON p.id = i.playlist_id JOIN tracks t ON t.id = i.track_id WHERE p.name = ? AND p.deleted_at IS NULL ORDER BY i.pos", name).map((r) => r.x);
const scanned = (dbPath) => (rows(dbPath, "SELECT status FROM sources")[0]?.status === "ok" ? rows(dbPath, "SELECT id FROM tracks").length : 0);

/** Page helpers: click a button or menu item by its text; the text of the toast. */
const click = (js, sel, text) =>
  js((sel, text) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === text && !e.disabled && e.getAttribute("aria-disabled") !== "true");
    el?.click();
    return !!el;
  }, sel, text);
const pick = (js, path) => js((p) => void (window.__xcmpGatePick = p), path);
const sees = (js, text) => js((t) => document.body.innerText.includes(t), text);

await session("one", db1, async ({ app, js, invoke, until }) => {
  await invoke("source_add", { path: lib });
  record("setup", "5 tracks scanned", await until(() => scanned(db1) === 5, 30000), scanned(db1));
  await app.sleep(1200);
  const id = Object.fromEntries(rows(db1, "SELECT id, title FROM tracks").map((r) => [r.title, r.id]));

  // ---------- Favorites with only an album loved ----------
  const sea = rows(db1, "SELECT id FROM albums WHERE title = 'Sea'")[0].id;
  await invoke("fav_set", { kind: "album", ids: [sea], on: true });
  await js(() => window.__xcmpNavigate("favorites", { tab: "overview" }));
  record("Favorites", "only an album loved: Overview shows it", (await until(() => sees(js, "Recently loved"), 5000)) && !(await sees(js, "Nothing loved or rated yet")));
  await app.sleep(400);
  await app.screenshot(resolve(out, "favorites-album-only.png"));
  await js(() => document.getElementById("fv-tab-loved").click());
  record("Favorites", "Loved & rated: no tracks yet, not \"nothing\"", (await until(() => sees(js, "No loved or rated tracks yet"), 5000)) && !(await sees(js, "Nothing loved or rated yet")));
  await invoke("fav_set", { kind: "album", ids: [sea], on: false });
  record("Favorites", "nothing loved at all: the old message", await until(() => sees(js, "Nothing loved or rated yet"), 5000));

  // ---------- export from the page's menu ----------
  const order = ["Sky One", "Sea One", "Hash", "Café", "Sea One"];
  const pl = await invoke("playlist_create", { name: "Road: trip", ids: order.map((t) => id[t]) });
  await js((playlistId) => window.__xcmpNavigate("playlist", { playlistId }), pl);
  await until(() => sees(js, "Made by you"), 5000);
  const file = resolve(lists, "Road trip.m3u8");
  await pick(js, file);
  await js(() => document.querySelector('button[aria-label="More playlist actions"]').click());
  await app.sleep(400);
  await app.screenshot(resolve(out, "playlist-menu.png"));
  record("Export", "\"Export as M3U…\" in the playlist's menu", await click(js, '[role="menuitem"]', "Export as M3U…"));
  record("Export", "toast names the file", await until(() => sees(js, "Saved as Road trip.m3u8"), 5000));
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const paths = text.split("\r\n").filter((l) => l && !l.startsWith("#"));
  record("Export", "relative paths, in order, repeats kept", same(paths, ["../Music/Sky/01.wav", "../Music/Sea/01.wav", "../Music/Sky/#hash.wav", "../Music/Sky/Café.wav", "../Music/Sea/01.wav"]), JSON.stringify(paths));
  record("Export", "length and \"Artist - Title\"", text.startsWith("#EXTM3U\r\n#EXTINF:4,Ann - Sky One\r\n"), text.slice(0, 45).replaceAll("\r\n", " | "));

  // ---------- smart playlist ----------
  const sm = await invoke("smart_create", { name: "Smart", matchAny: false, rules: [{ field: "year", op: "is", value: 2001 }] }).catch((e) => String(e));
  const smFile = resolve(lists, "Smart.m3u8");
  if (typeof sm === "number") {
    await js((smartId) => window.__xcmpNavigate("smart", { smartId }), sm);
    await app.sleep(1000);
    await pick(js, smFile);
    await js(() => [...document.querySelectorAll('main button[aria-haspopup="menu"]')].find((b) => /more/i.test(b.getAttribute("aria-label") ?? "")).click());
    await app.sleep(400);
    await click(js, '[role="menuitem"]', "Export as M3U…");
    await until(() => sees(js, "Saved as Smart.m3u8"), 5000);
  }
  const want = typeof sm === "number" ? (await invoke("smart_track_ids", { id: sm, tzMin: 0 })).length : -1;
  const got = existsSync(smFile) ? readFileSync(smFile, "utf8").split("#EXTINF").length - 1 : 0;
  record("Export", "smart playlist: the tracks it holds now", want > 0 && got === want, `${got} of ${want} · ${sm}`);

  // ---------- import from the Playlists page ----------
  await js(() => window.__xcmpNavigate("playlists"));
  await app.sleep(700);
  await app.screenshot(resolve(out, "playlists-page.png"));
  await pick(js, file);
  record("Import", "\"Import playlist…\" on the Playlists page", await click(js, "main button", "Import playlist…"));
  record("Import", "all found: opens the new playlist, says so", (await until(() => sees(js, "Imported Road trip"), 5000)) && (await until(() => js(() => document.querySelector("main h1")?.textContent.includes("Road trip")), 5000)));
  record("Import", "same tracks, same order", same(titles(db1, "Road trip"), order), JSON.stringify(titles(db1, "Road trip")));

  // an old list in the Windows code page, with entries that are not in the library
  writeFileSync(resolve(lists, "Old.m3u"), Buffer.from("..\\Music\\Sky\\Caf\xe9.wav\r\nD:\\Gone\\x.mp3\r\nhttp://radio.example/stream\r\n..\\Music\\Sea\\02.wav\r\n", "latin1"));
  await pick(js, resolve(lists, "Old.m3u"));
  await click(js, ".pl-side-new button", "Import playlist…").then(async (ok) => ok || (await js(() => window.__xcmpNavigate("playlists")), await app.sleep(500), await click(js, "main button", "Import playlist…")));
  record("Import", "older .m3u with é: 2 of 4 found, and says so", await until(() => sees(js, "Imported Old · 2 of 4 tracks found"), 5000), JSON.stringify(titles(db1, "Old")));
  await app.screenshot(resolve(out, "import-some.png"));
  record("Import", "nothing was added to the library", scanned(db1) === 5, scanned(db1));

  writeFileSync(resolve(lists, "None.m3u8"), "D:\\Gone\\x.mp3\n");
  const before = rows(db1, "SELECT id FROM playlists").length;
  await pick(js, resolve(lists, "None.m3u8"));
  await js(() => window.__xcmpNavigate("playlists"));
  await app.sleep(500);
  await click(js, "main button", "Import playlist…");
  const mark = () => js(() => document.querySelector(".toast-host use")?.getAttribute("href") ?? "");
  record("Import", "none found: a message, no empty playlist", (await until(() => sees(js, "None of the tracks in None.m3u8 are in your library"), 5000)) && rows(db1, "SELECT id FROM playlists").length === before);

  record("Import", "a failure shows the warning mark, not a check", (await mark()).includes("warn"), await mark());

  // ---------- lyrics ----------
  const ly = await invoke("track_lyrics", { id: id["Sea One"] });
  record("Lyrics", "Song.lrc next to the file: two timed lines", ly?.synced && ly.lines.length === 2 && ly.lines[1][1] === "Second line", JSON.stringify(ly));
  record("Lyrics", "no .lrc: none", (await invoke("track_lyrics", { id: id["Sea Two"] }))?.kind === "none");

  // ---------- Arabic ----------
  await js(() => window.__xcmpSetPrefs({ lang: "ar" }));
  await app.sleep(900);
  await app.screenshot(resolve(out, "playlists-page-ar.png"));
  record("Arabic", "import button translated, page is right to left", (await sees(js, "استيراد قائمة تشغيل…")) && (await js(() => document.documentElement.dir)) === "rtl");
  await js(() => window.__xcmpSetPrefs({ lang: "en" }));
});

// the same music somewhere else; the list stays where App 1 wrote it, so none of its paths exist here
const lib2 = resolve(work, "two", "Other");
const db2 = resolve(work, "two", "library.db");
cpSync(lib, resolve(lib2, "Tunes"), { recursive: true });
const moved = resolve(work, "two", "Road trip.m3u8");
cpSync(resolve(lists, "Road trip.m3u8"), moved);
await session("moved", db2, async ({ app, invoke, until }) => {
  await invoke("source_add", { path: lib2 });
  record("setup", "5 tracks scanned at the other path", await until(() => scanned(db2) === 5, 30000), scanned(db2));
  await app.sleep(1200);
  const r = await invoke("playlist_import", { path: moved });
  record("Import", "another path: all 5 found by the end of the path", r.matched === 5 && r.total === 5, JSON.stringify(r));
  record("Import", "the right tracks (two files are named 01.wav)", same(titles(db2, "Road trip"), ["Sky One", "Sea One", "Hash", "Café", "Sea One"]), JSON.stringify(titles(db2, "Road trip")));
  const again = await invoke("playlist_import", { path: moved });
  record("Import", "imported twice: the second gets its own name", again.name === "Road trip 2", again.name);
});

writeFileSync(resolve(out, "gate.json"), JSON.stringify(table, null, 2));
for (const r of table) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.page} · ${r.check}  (${r.detail})`);
console.log(`\n${table.filter((r) => r.ok).length}/${table.length} ok`);
process.exit(table.every((r) => r.ok) ? 0 : 1);
