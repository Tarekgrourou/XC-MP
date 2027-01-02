// 1.4-A gate (data safety) on the release bench build, on a copy of a real library:
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] node scripts/data-14a-gate.mjs
// Launch 1 (daily backup on): the backup is written; Settings › Library › Your data has Export… and Restore…; Export
// (the save dialog answered by the gate) writes a file whose counts match the database. Then the copy's user data is
// wiped (favorites, ratings, playlists, smart playlists, pins, plays). Launch 2: a file that is not an export is
// refused; Restore… shows the counted confirm; Restore brings everything back (compared with the first launch); a
// second Restore says nothing new. Screenshots: the group light / dark / Arabic / 1100 and the confirm. Console clean.
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.4-a");
mkdirSync(out, { recursive: true });
const dbPath = resolve(work, "library.db");
const exportPath = resolve(work, "XC-MP data gate.json");
const junkPath = resolve(work, "not-an-export.json");
writeFileSync(junkPath, JSON.stringify({ hello: "world" }));

const table = [];
const problems = [];
const record = (page, check, ok, detail = "") => {
  table.push({ page, check, ok: !!ok, detail: String(detail) });
  if (!ok) problems.push(`${page} · ${check}: ${detail}`);
};

/** What a restore must bring back: counted straight from the database. */
function counts() {
  // read-write open (a scratch copy): a read-only open of a WAL database can fail while the app releases its files
  const db = new DatabaseSync(dbPath);
  const n = (sql) => Number(db.prepare(sql).get().n);
  const r = {
    favorites: n("SELECT COUNT(*) n FROM favorites"),
    favAlbums: n("SELECT COUNT(*) n FROM fav_albums"),
    favArtists: n("SELECT COUNT(*) n FROM fav_artists"),
    ratings: n("SELECT COUNT(*) n FROM tracks WHERE rating > 0"),
    playlists: n("SELECT COUNT(*) n FROM playlists WHERE deleted_at IS NULL"),
    items: n("SELECT COUNT(*) n FROM playlist_items i JOIN playlists p ON p.id = i.playlist_id WHERE p.deleted_at IS NULL"),
    smart: n("SELECT COUNT(*) n FROM smart_playlists WHERE deleted_at IS NULL"),
    // 1.4-B: a pin of an album that is not in the library is neither shown nor restored
    pins: n("SELECT COUNT(*) n FROM pins WHERE kind <> 'album' OR ref IN (SELECT gkey FROM albums)"),
    plays: n("SELECT COUNT(*) n FROM play_events WHERE track_id IN (SELECT id FROM tracks)"),
  };
  db.close();
  return r;
}

let port = Number(process.env.XCMP_PORT ?? 9340); // this one and the next
async function session(tag, backup, body) {
  const env = { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2d-${tag}-${Date.now()}`) };
  if (backup) env.XCMP_BACKUP = "1";
  // a port per launch: the previous app can still be closing on the last one (its dying page would answer)
  const app = await launch({ exe: resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe")), env, port: port++ });
  const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
  const until = async (f, ms = 8000, ...args) => {
    for (let k = 0; k < ms / 100; k++) {
      if (await js(f, ...args)) return true;
      await app.sleep(100);
    }
    return false;
  };
  try {
    await app.until("typeof window.__xcmpSetPrefs === 'function'");
    await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120000);
    await app.sleep(500); // the saved preferences (Arabic in this copy) load first
    await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto" }));
    await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    // the file dialogs are native: the bench build takes the gate's answer instead (DataRows gatePick)
    await js((p) => (window.__xcmpGatePick = p), exportPath);
    await body({ app, js, until });
    const errors = await js(() => window.__xcmpErrors);
    record(tag, "console: no page errors", errors.length === 0, errors.slice(0, 3).join(" || ").slice(0, 900));
  } finally {
    await app.close();
    await new Promise((r) => setTimeout(r, 1500));
  }
}

const group = (js) =>
  js(() => {
    const g = [...document.querySelectorAll(".set-group")].find((s) => s.querySelector(".set-group-title")?.textContent === "Your data" || s.querySelector(".set-group-title")?.textContent === "بياناتك");
    if (!g) return null;
    g.scrollIntoView({ block: "center" });
    return [...g.querySelectorAll(".set-row")].map((r) => ({ label: r.querySelector(".set-row-label")?.textContent ?? "", help: r.querySelector(".set-row-help")?.textContent ?? "", button: r.querySelector("button")?.textContent ?? "", disabled: !!r.querySelector("button")?.disabled }));
  });
const click = (js, label) =>
  js((label) => {
    const b = [...document.querySelectorAll(".set-group button")].find((x) => x.textContent === label);
    b?.click();
    return !!b;
  }, label);
const help = (js, i) => js((i) => [...[...document.querySelectorAll(".set-group")].find((s) => s.querySelector(".set-group-title")?.textContent === "Your data")?.querySelectorAll(".set-row-help") ?? []][i]?.textContent ?? "", i);

// counted after the first launch: a copy of an older library is migrated by it (smart playlists came with v11)
let before = null;

// ---------------------------------------------------------------- launch 1: backup, export, screenshots
await session("export", true, async ({ app, js, until }) => {
  const bdir = resolve(work, "backups");
  let backups = [];
  for (let k = 0; k < 100 && !backups.length; k++) {
    backups = existsSync(bdir) ? readdirSync(bdir).filter((n) => n.endsWith(".db")) : [];
    if (!backups.length) await app.sleep(200);
  }
  record("Backup", "daily backup written at launch (backups/library-<stamp>.db)", backups.length === 1, backups.join(", "));
  if (backups.length) {
    const b = new DatabaseSync(resolve(bdir, backups[0]), { readOnly: true });
    const n = Number(b.prepare("SELECT COUNT(*) n FROM tracks").get().n);
    const live = new DatabaseSync(dbPath);
    const m = Number(live.prepare("SELECT COUNT(*) n FROM tracks").get().n);
    b.close();
    live.close();
    record("Backup", "the backup opens and has the library's tracks", n === m && n > 0, `${n} / ${m}`);
  }

  await js(() => window.__xcmpOpenSettings("library"));
  await app.sleep(800);
  const g = await group(js);
  record("Settings", "Library › Your data: Export… and Restore… rows", g?.length === 2 && g[0].button === "Export…" && g[1].button === "Restore…" && !g[0].disabled && !g[1].disabled, JSON.stringify(g));
  await app.sleep(300);
  await app.screenshot(resolve(out, "data-light.png"));
  await js(() => window.__xcmpSetPrefs({ theme: "dark" }));
  await app.sleep(600);
  await group(js);
  await app.screenshot(resolve(out, "data-dark.png"));
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "ar" }));
  await app.sleep(900);
  const ar = await group(js);
  record("Settings", "Arabic: the group and its rows are translated, right to left", ar?.length === 2 && (await js(() => document.documentElement.dir)) === "rtl" && ar[0].button === "تصدير…", JSON.stringify(ar?.map((r) => r.button)));
  await app.screenshot(resolve(out, "data-rtl.png"));
  await js(() => window.__xcmpSetPrefs({ lang: "en" }));
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
  await app.sleep(900);
  await group(js);
  const sideways = await js(() => [...document.querySelectorAll(".xc-dialog, .xc-dialog-body")].some((d) => d.scrollWidth > d.clientWidth + 1));
  record("Settings", "1100: no sideways scroll in Settings", !sideways, sideways);
  await app.screenshot(resolve(out, "data-1100.png"));
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await app.sleep(500);

  const t0 = Date.now();
  await click(js, "Export…");
  const saved = await until(() => /Saved to/.test([...document.querySelectorAll(".set-row-help")].map((x) => x.textContent).join(" ")), 20000);
  record("Export", "Export… writes the file and says where", saved && existsSync(exportPath), `${await help(js, 0)} · ${Date.now() - t0} ms`);
});

before = counts();
record("setup", "the library copy has user data to export", before.favorites + before.ratings + before.playlists + before.plays > 0, JSON.stringify(before));

let ex = null;
try {
  ex = JSON.parse(readFileSync(exportPath, "utf8"));
} catch (e) {
  record("Export", "the file is JSON", false, e.message);
}
if (ex) {
  const want = before;
  const got = { favorites: ex.favorites.length, favAlbums: ex.favAlbums.length, favArtists: ex.favArtists.length, ratings: ex.ratings.length, playlists: ex.playlists.length, items: ex.playlists.reduce((a, p) => a + p.items.length, 0), smart: ex.smartPlaylists.length, pins: ex.pins.filter((p) => p.kind !== "album" || ex.albums.some((a) => a.key === p.ref)).length, plays: ex.plays.length };
  record("Export", "format xcmp-userdata v1; counts match the database", ex.format === "xcmp-userdata" && ex.version === 1 && JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));
  record("Export", "every track carries its path and tags", ex.tracks.every((t) => t.path) && ex.tracks.filter((t) => t.title).length / Math.max(1, ex.tracks.length) > 0.9, `${ex.tracks.length} tracks`);
}

// ---------------------------------------------------------------- wipe the copy's user data
{
  const db = new DatabaseSync(dbPath);
  db.exec("DELETE FROM favorites; DELETE FROM fav_albums; DELETE FROM fav_artists; DELETE FROM playlist_items; DELETE FROM playlists; DELETE FROM smart_playlists; DELETE FROM pins; DELETE FROM play_events; UPDATE tracks SET rating = 0, rated_at = NULL;");
  db.close();
  const w = counts();
  record("setup", "user data wiped in the copy", Object.values(w).every((v) => v === 0), JSON.stringify(w));
}

// ---------------------------------------------------------------- launch 2: restore
await session("restore", false, async ({ app, js, until }) => {
  await js(() => window.__xcmpOpenSettings("library"));
  await app.sleep(800);
  await group(js);
  // a file that is not an export
  await js((p) => (window.__xcmpGatePick = p), junkPath);
  await click(js, "Restore…");
  const refused = await until(() => /not an XC-MP export/.test([...document.querySelectorAll(".set-row-help")].map((x) => x.textContent).join(" ")), 8000);
  record("Restore", "a JSON file that is not an export is refused, nothing asked", refused && !(await js(() => document.querySelectorAll('[role="dialog"]').length > 1)), await help(js, 1));

  await js((p) => (window.__xcmpGatePick = p), exportPath);
  await click(js, "Restore…");
  const asked = await until(() => [...document.querySelectorAll('[role="dialog"]')].some((d) => /^Restore from /.test(d.getAttribute("aria-label") ?? "")), 15000);
  const dlg = await js(() => {
    const d = [...document.querySelectorAll('[role="dialog"]')].find((x) => /^Restore from /.test(x.getAttribute("aria-label") ?? ""));
    return d ? { title: d.getAttribute("aria-label"), text: d.querySelector(".xc-dialog-body")?.innerText ?? "", buttons: [...d.querySelectorAll(".xc-dialog-actions button")].map((b) => b.textContent) } : null;
  });
  record("Restore", "confirm: title, tracks found, what it adds, nothing removed; Cancel and Restore", asked && /tracks in the file are in this library/.test(dlg?.text ?? "") && /Adds .*favorites/.test(dlg?.text ?? "") && /Nothing is removed or replaced/.test(dlg?.text ?? "") && JSON.stringify(dlg?.buttons) === JSON.stringify(["Cancel", "Restore"]), JSON.stringify(dlg));
  await app.screenshot(resolve(out, "restore-confirm.png"));
  const t0 = Date.now();
  await js(() => [...document.querySelectorAll(".xc-dialog-actions button")].find((b) => b.textContent === "Restore")?.click());
  const done = await until(() => /Restored from/.test([...document.querySelectorAll(".set-row-help")].map((x) => x.textContent).join(" ")), 30000);
  record("Restore", "Restore adds it back and says what it added", done, `${await help(js, 1)} · ${Date.now() - t0} ms`);
  await app.screenshot(resolve(out, "restore-done.png"));
  // the app shows it without a restart: the sidebar pins and the Favorites count
  const pinsShown = await js(() => document.querySelectorAll(".sb-pins .nav-item, [data-pin]").length);
  record("Restore", "pins are back in the sidebar without a restart", before.pins === 0 || pinsShown > 0, pinsShown);

  await click(js, "Restore…");
  const again = await until(() => /Nothing new to add/.test([...document.querySelectorAll(".set-row-help")].map((x) => x.textContent).join(" ")), 15000);
  record("Restore", "a second restore adds nothing and asks nothing", again, await help(js, 1));
});

const after = counts();
const same = JSON.stringify(after) === JSON.stringify(before);
record("Restore", "everything is back: same counts as before the wipe", same, `before ${JSON.stringify(before)} · after ${JSON.stringify(after)}`);

writeFileSync(resolve(out, "gate.json"), JSON.stringify({ table, problems }, null, 2));
for (const r of table) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.page} · ${r.check}  (${r.detail})`);
console.log(`\n${table.filter((r) => r.ok).length}/${table.length} ok`);
process.exit(problems.length ? 1 : 0);
