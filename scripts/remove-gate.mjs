// Stage R, Part 1: Remove from library in the real app, on a COPY of a library (its music files are only read).
//   XCMP_WORK=<folder with library.db (a copy) and library.prefs.json> node scripts/remove-gate.mjs
import { launch } from "./webview-cdp.mjs";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const dbPath = resolve(work, "library.db");
const out = resolve(root, "docs/verification/remove");
mkdirSync(out, { recursive: true });

const results = [];
const check = (name, ok, info = "") => (results.push({ name, ok: !!ok, info: String(info) }), console.log(ok ? "PASS" : "FAIL", name, info));
const sql = (q, ...a) => {
  const d = new DatabaseSync(dbPath, { readOnly: true });
  const r = d.prepare(q).all(...a);
  d.close();
  return r;
};
const one = (q, ...a) => Object.values(sql(q, ...a)[0])[0];

// ---- test data in the copy: an album of 3+ tracks with a favorite, ratings, plays and playlist slots ----
const w = new DatabaseSync(dbPath);
w.exec("DELETE FROM session WHERE key IN ('queue', 'position_ms')");
const before = { v: w.prepare("PRAGMA user_version").get().user_version, tracks: w.prepare("SELECT COUNT(*) n FROM tracks").get().n, plays: w.prepare("SELECT COUNT(*) n FROM play_events").get().n };
const album = w.prepare(`SELECT al.id, al.title, al.gkey, COUNT(*) n FROM albums al JOIN tracks t ON t.album_id = al.id JOIN sources s ON s.id = t.source_id
  WHERE al.title IS NOT NULL AND t.missing = 0 AND t.unsupported = 0 GROUP BY al.id HAVING n BETWEEN 5 AND 9 ORDER BY al.id LIMIT 1`).get();
const tracks = w.prepare("SELECT id, title, path FROM tracks WHERE album_id = ? ORDER BY disc, track_no, id").all(album.id);
const other = w.prepare("SELECT id, title, path FROM tracks WHERE album_id <> ? AND missing = 0 ORDER BY id DESC LIMIT 2").all(album.id);
const now = Date.now();
w.prepare("INSERT OR REPLACE INTO favorites(track_id, added_at) VALUES (?, ?)").run(tracks[0].id, now - 5000);
w.prepare("UPDATE tracks SET rating = 4, rated_at = ? WHERE id = ?").run(now - 4000, tracks[0].id);
for (let i = 0; i < 3; i++) w.prepare("INSERT INTO play_events(track_id, played_at) VALUES (?, ?)").run(tracks[0].id, now - 60_000 * (i + 1));
w.prepare("INSERT INTO playlists(name, created_at, updated_at) VALUES ('Remove gate', ?, ?)").run(now, now);
const pl = w.prepare("SELECT MAX(id) id FROM playlists").get().id;
[tracks[0], other[0], tracks[1], tracks[0], other[1], tracks[2]].forEach((t, i) => w.prepare("INSERT INTO playlist_items(playlist_id, pos, track_id, added_at) VALUES (?, ?, ?, ?)").run(pl, i, t.id, now));
w.close();
before.plays += 3;
const plRows = () => sql("SELECT pos, track_id FROM playlist_items WHERE playlist_id = ? ORDER BY pos", pl).map((r) => `${r.pos}:${r.track_id}`).join();
const plBefore = plRows();

const app = await launch({ exe: resolve(root, "src-tauri/target/release/xcmp.exe"), env: { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2rm-${Date.now()}`) } });
const { evaluate, invoke, until, sleep } = app;
try {
  await until(`!!window.__xcmpSetPrefs && !!window.__TAURI_INTERNALS__`);
  await invoke("player_set_volume", { volume: 0, muted: true });
  await evaluate(`window.__xcmpSetPrefs({ lang: "en", dirMode: "auto", panelOpen: true, panelTab: "queue", albumsView: "grid" })`);
  const idle = () => until(`window.__TAURI_INTERNALS__.invoke("library_status").then((s) => !s.scanning)`, 240_000);
  const t0 = Date.now();
  await idle();
  console.log("boot scan settled after", Date.now() - t0, "ms");
  check("migration v8 to v9 keeps tracks and plays", before.v === 8 && one("PRAGMA user_version") === 9 && one("SELECT COUNT(*) FROM tracks") === before.tracks && one("SELECT COUNT(*) FROM play_events") === before.plays, `${before.v} → ${one("PRAGMA user_version")}, ${before.tracks} tracks, ${before.plays} plays`);

  // an earlier run ends in Arabic; the stored prefs load late
  for (let i = 0; i < 10 && (await evaluate(`document.documentElement.lang`)) !== "en"; i++) {
    await evaluate(`window.__xcmpSetPrefs({ lang: "en" })`);
    await sleep(500);
  }
  const nav = (p, init) => evaluate(`window.__xcmpNavigate(${JSON.stringify(p)}, ${JSON.stringify(init ?? null)} ?? undefined)`);
  /** right-click an element found by an expression */
  const ctx = (expr) => evaluate(`(() => { const el = ${expr}; if (!el) return false; const b = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: b.x + Math.min(200, b.width / 2), clientY: b.y + Math.min(20, b.height / 2), button: 2 })); return true; })()`);
  const menu = () => evaluate(`[...(document.querySelector(".xc-menu")?.children ?? [])].map((e) => e.getAttribute("role") === "separator" ? "—" : (e.querySelector(".xc-menu-label")?.textContent ?? e.textContent) + (e.getAttribute("aria-disabled") === "true" || e.disabled ? " (off)" : ""))`);
  const pick = async (label) => {
    await evaluate(`[...document.querySelectorAll(".xc-menu [role=menuitem]")].find((e) => e.textContent.includes(${JSON.stringify(label)})).click()`);
    await sleep(700);
  };
  const dialog = () => evaluate(`[...document.querySelectorAll(".xc-dialog")].at(-1)?.innerText ?? ""`);
  const press = (label) => evaluate(`[...[...document.querySelectorAll(".xc-dialog")].at(-1).querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)}).click()`);
  const key = async (k, code = k, vk = 0) => {
    await app.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk });
    await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
    await sleep(300);
  };
  const last = (m) => m.slice(-3).join(" | ");
  const toast = () => evaluate(`document.querySelector(".ls-toast")?.innerText ?? ""`);

  // ---- every menu has the entry, last, after Properties ----
  const seen = {};
  const look = async (name, page, init, expr, wait) => {
    await nav(page, init);
    await until(`!!(${expr})`, 20_000).catch(() => {});
    await sleep(wait ?? 600);
    if (!(await ctx(expr))) return check(`menu: ${name}`, false, "row not found");
    await sleep(500);
    seen[name] = await menu();
    const end = name.startsWith("album:") ? "Remove album from library…" : "Remove from library…";
    check(`menu: ${name}`, seen[name].at(-2) === end && seen[name].at(-3) === "—" && seen[name].at(-1).startsWith("Delete "), last(seen[name]));
    await key("Escape", "Escape", 27);
  };
  await look("Songs", "all-music", null, `document.querySelector(".tm-row:not(.tm-skeleton)[data-box=track]")`);
  await look("album tracklist", "album", { albumId: album.id }, `document.querySelector("[data-tl-row]")`);
  await look("playlist", "playlist", { playlistId: pl }, `document.querySelector("#pl-row-0")`);
  const artistId = one("SELECT artist_id FROM track_artists WHERE track_id = ? AND pos = 0", tracks[0].id);
  await look("artist tracks", "artist", { artistId }, `document.querySelector(".ar-trow")`);
  await look("album: grid right-click", "albums", null, `document.querySelector(".al-card")`);
  await evaluate(`window.__xcmpSetPrefs({ albumsView: "list" })`);
  await look("album: list right-click", "albums", null, `document.querySelector(".al-list-row[role=row]")`);
  await evaluate(`window.__xcmpSetPrefs({ albumsView: "grid" })`);
  await nav("album", { albumId: album.id });
  await sleep(1200);
  await until(`document.querySelectorAll(".page [data-tl-row]").length > 0`);
  await evaluate(`[...document.querySelectorAll(".page button[aria-haspopup=menu]")].at(0).click()`);
  await until(`!!document.querySelector(".xc-menu")`, 5000);
  await sleep(400);
  const more = await menu();
  check("menu: album page More", more.at(-2) === "Remove album from library…" && more.at(-1) === "Delete album files…", last(more));
  await key("Escape", "Escape", 27);

  // ---- one track, with favorite and playlist lines; Cancel changes nothing ----
  const row = (i) => `document.querySelector('[data-tl-row="${i}"]')`;
  await ctx(row(0));
  await sleep(400);
  await app.screenshot(join(out, "menu.png"));
  await pick("Remove from library");
  const d1 = await dialog();
  check("confirm: one track", d1.includes(`Remove “${tracks[0].title}” from the library?`) && d1.includes("1 favorite goes with it.") && d1.includes("2 playlist entries are removed.") && d1.includes("Files on disk are not touched."), d1.replace(/\s+/g, " "));
  await app.screenshot(join(out, "confirm.png"));
  await press("Cancel");
  await sleep(400);
  check("Cancel changes nothing", one("SELECT COUNT(*) FROM tracks") === before.tracks);

  // ---- remove the playing track ----
  await invoke("player_play_group", { kind: "album", id: album.id, name: album.title, mode: "play", quality: 0 });
  await until(`window.__TAURI_INTERNALS__.invoke("player_state").then((s) => s.state === "playing" && s.track?.id === ${tracks[0].id})`, 20_000);
  const habits0 = await invoke("habits", { period: "days7", tzMin: 0, topN: 5, forgottenN: 5 }).catch((e) => String(e));
  await ctx(row(0));
  await sleep(400);
  await pick("Remove from library");
  await press("Remove");
  await until(`document.querySelector(".ls-toast")?.innerText.includes("Removed")`, 10_000);
  check("toast", (await toast()).includes("Removed 1 track from the library") && !(await toast()).includes("Undo"), (await toast()).replace(/\s+/g, " "));
  await sleep(1000);
  let st = await invoke("player_state");
  let qv = await invoke("queue_view", { limit: 20 }).catch((e) => ({ err: String(e) }));
  check("the playing track plays on after its removal", st.state === "playing" && st.track?.id === tracks[0].id, `${st.track?.title} (${st.state}); queue shows ${qv.now?.title ?? JSON.stringify(qv).slice(0, 80)}`);
  await app.screenshot(join(out, "playing-removed.png"));
  check("gone from the library, plays kept", one("SELECT COUNT(*) FROM tracks") === before.tracks - 1 && one("SELECT COUNT(*) FROM favorites WHERE track_id = ?", tracks[0].id) === 0 && one("SELECT COUNT(*) FROM play_events") === before.plays);
  check("playlist positions stay 0..n", plRows() === [other[0], tracks[1], other[1], tracks[2]].map((t, i) => `${i}:${t.id}`).join(), plRows());
  const habits1 = await invoke("habits", { period: "days7", tzMin: 0, topN: 5, forgottenN: 5 }).catch((e) => String(e));
  check("Habits totals do not change", habits0.now && habits0.now.plays === habits1.now.plays && habits0.now.listenMs === habits1.now.listenMs && habits1.topArtists.length === habits0.topArtists.length, typeof habits0 === "string" ? habits0 : JSON.stringify([habits0.now, habits1.now]));
  await invoke("player_seek", { ms: Math.max(0, (st.durationMs ?? st.track.durationSec * 1000) - 3000) }).catch((e) => console.log(String(e)));
  await until(`window.__TAURI_INTERNALS__.invoke("player_state").then((s) => s.track?.id === ${tracks[1].id})`, 15_000).catch(() => {});
  st = await invoke("player_state");
  check("then the next track plays", st.track?.id === tracks[1].id && st.state === "playing", st.track?.title);
  await invoke("player_set_paused", { paused: true });

  // ---- several rows in Songs ----
  await nav("all-music");
  await sleep(1500);
  const multi = await evaluate(`(() => { const r = [...document.querySelectorAll(".tm-row[data-box=track]")].slice(2, 5);
    r.forEach((el, i) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: i > 0 }))); return r.map((el) => el.querySelector(".tm-text").textContent); })()`);
  await sleep(300);
  await ctx(`[...document.querySelectorAll('.tm-row[aria-selected="true"]')][1]`);
  await sleep(400);
  const mm = await menu();
  await pick("Remove from library");
  const d2 = await dialog();
  check("confirm: 3 tracks, no extra lines", mm[0].includes("3") && d2.includes("Remove 3 tracks from the library?") && !d2.includes("favorite") && !d2.includes("playlist"), d2.replace(/\s+/g, " "));
  await press("Remove");
  await until(`document.querySelector(".ls-toast")?.innerText.includes("3 tracks")`, 10_000);
  await sleep(800);
  check("3 tracks left, selection cleared", one("SELECT COUNT(*) FROM tracks") === before.tracks - 4 && (await evaluate(`document.querySelectorAll('.tm-row[aria-selected="true"]').length`)) === 0, multi.join(", "));

  // ---- the rest of the album, from its page ----
  await nav("albums");
  await sleep(800);
  await nav("album", { albumId: album.id });
  await sleep(1200);
  await until(`document.querySelectorAll(".page [data-tl-row]").length > 0`);
  await evaluate(`[...document.querySelectorAll(".page button[aria-haspopup=menu]")].at(0).click()`);
  await until(`!!document.querySelector(".xc-menu")`, 5000);
  await sleep(400);
  await pick("Remove album from library");
  const d3 = await dialog();
  check("confirm: album", d3.includes(`Remove “${album.title}” (${tracks.length - 1} tracks) from the library?`), d3.replace(/\s+/g, " "));
  await press("Remove");
  await until(`document.querySelector(".ls-toast")?.innerText.includes("${tracks.length - 1} tracks")`, 10_000);
  await sleep(800);
  check("album gone, page goes back to Albums", one("SELECT COUNT(*) FROM albums WHERE gkey = ?", album.gkey) === 0 && (await evaluate(`!!document.querySelector(".al-card")`)));
  check("files are still on disk", tracks.every((t) => existsSync(t.path)));

  // ---- a full rescan does not bring them back ----
  await invoke("rescan");
  await sleep(1000);
  await idle();
  check("rescan keeps them out", one("SELECT COUNT(*) FROM tracks") === before.tracks - tracks.length - 3 && one("SELECT COUNT(*) FROM excluded") === tracks.length + 3, one("SELECT COUNT(*) FROM tracks"));

  // ---- Settings › Library ----
  const ghost = new DatabaseSync(dbPath); // a removed file that is not on the disk any more
  const src = one("SELECT source_id FROM excluded LIMIT 1");
  ghost.prepare("INSERT INTO excluded(path, source_id, title, artist_text, excluded_at, track_id, added_at) VALUES (?, ?, 'Gone song', 'Nobody', ?, 999999, 0)").run(join(work, "gone.flac"), src, Date.now() + 1000);
  ghost.close();
  const settings = async () => {
    await evaluate(`(document.querySelector('button[aria-label="Settings"]') ?? document.querySelector('button[aria-label="الإعدادات"]')).click()`);
    await sleep(500);
    await evaluate(`document.querySelectorAll(".set-cat")[5].click()`);
    await sleep(700);
  };
  await settings();
  await evaluate(`document.querySelectorAll(".set-row button")[0].scrollIntoView({ block: "center" })`);
  const label = await evaluate(`[...document.querySelectorAll(".set-row-label")].map((e) => e.textContent).find((x) => x.startsWith("Excluded"))`);
  check("Settings row", label === `Excluded files (${tracks.length + 4})`, label);
  await app.screenshot(join(out, "settings-row.png"));
  await evaluate(`[...document.querySelectorAll(".set-row button")].find((b) => b.textContent.trim() === "Show…").click()`);
  await sleep(700);
  const n0 = await evaluate(`document.querySelectorAll(".ex-row").length`);
  await evaluate(`document.querySelector(".ex-row button").click()`);
  await until(`!!document.querySelector(".ex-gone")`, 10_000).catch(() => {});
  const gone = await evaluate(`document.querySelector(".ex-row").innerText.replace(/\\s+/g, " ") + " / " + document.querySelector(".ex-note").innerText`);
  check("a missing file stays, File not found", gone.includes("Gone song") && gone.includes("File not found") && one("SELECT COUNT(*) FROM excluded WHERE title = 'Gone song'") === 1, gone);
  await app.screenshot(join(out, "excluded.png"));
  await evaluate(`document.querySelectorAll(".ex-row button")[1].click()`);
  await until(`document.querySelector(".ex-note").innerText.includes("1 track restored")`, 10_000);
  check("Restore one", one("SELECT COUNT(*) FROM excluded") === tracks.length + 3, `${n0} rows shown at first`);
  await press("Restore all");
  await sleep(500);
  const d4 = await dialog();
  await app.screenshot(join(out, "restore-all.png"));
  await press("Restore");
  await until(`document.querySelector(".ex-note").innerText.includes("restored")&& !document.querySelector(".ex-list").getAttribute("aria-busy")`, 20_000);
  await sleep(1000);
  const note = await evaluate(`document.querySelector(".ex-note").innerText`);
  check("Restore all", one("SELECT COUNT(*) FROM excluded") === 1 && one("SELECT COUNT(*) FROM tracks") === before.tracks, `${d4.replace(/\s+/g, " ")} → ${note}`);
  st = await invoke("player_state");
  check("the playing track has its album again", st.track?.albumId === one("SELECT id FROM albums WHERE gkey = ?", album.gkey), st.track?.title);
  const back = sql("SELECT t.rating, t.rated_at, t.path, f.added_at FROM tracks t LEFT JOIN favorites f ON f.track_id = t.id WHERE t.id = ?", tracks[0].id)[0];
  check("old id, rating, favorite and date", back?.path === tracks[0].path && back.rating === 4 && back.rated_at === now - 4000 && back.added_at === now - 5000, JSON.stringify(back));
  check("playlist slots exactly as before", plRows() === plBefore, plRows());
  check("every track kept its id", tracks.every((t) => one("SELECT COUNT(*) FROM tracks WHERE id = ? AND path = ?", t.id, t.path) === 1));
  await key("Escape", "Escape", 27);
  check("Esc closes only the list", (await evaluate(`document.querySelectorAll(".xc-dialog").length`)) === 1);
  await key("Escape", "Escape", 27);

  // ---- Arabic ----
  await evaluate(`window.__xcmpSetPrefs({ lang: "ar" })`);
  await sleep(1200);
  await nav("album", { albumId: one("SELECT id FROM albums WHERE gkey = ?", album.gkey) });
  await sleep(1500);
  await ctx(row(0));
  await sleep(500);
  await app.screenshot(join(out, "rtl-menu.png"));
  await evaluate(`[...document.querySelectorAll(".xc-menu [role=menuitem]")].at(-2).click()`);
  await sleep(700);
  check("Arabic dialog, right to left", (await evaluate(`getComputedStyle(document.querySelector(".xc-dialog")).direction`)) === "rtl" && (await dialog()).includes("إزالة"));
  await app.screenshot(join(out, "rtl-confirm.png"));
  await key("Escape", "Escape", 27);
  await settings();
  await evaluate(`[...document.querySelectorAll(".set-row button")].find((b) => b.textContent.trim() === "عرض…").click()`);
  await sleep(700);
  await app.screenshot(join(out, "rtl-excluded.png"));
} catch (e) {
  check("script ran to the end", false, e.stack);
  await app.screenshot(join(out, "error.png")).catch(() => {});
}
app.close();
writeFileSync(join(out, "results.json"), JSON.stringify(results, null, 2));
const bad = results.filter((r) => !r.ok).length;
console.log(`${results.length - bad} of ${results.length} passed`);
process.exit(bad ? 1 : 0);
