// ISSUES gate (rc.1 real-library fixes): release bench app on a COPY of the user's library database with the
// user's real folders (read only). Boot repair + backup, sources, queue drag, play bar widths, Home, Info, Ctrl K.
//   XCMP_REAL_COPY=<copy of library.db> node scripts/issues-gate.mjs
// The copy is made beforehand (sqlite backup of the live file, read only); the user's database is never opened.
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { resolve, dirname, basename } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const exe = process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe");
const db = process.env.XCMP_REAL_COPY;
if (!db || !existsSync(db)) throw new Error("XCMP_REAL_COPY must point at a copy of library.db");
if (/AppData[\\/]Roaming[\\/]com\.xcmp\.desktop/i.test(db)) throw new Error("refusing the real library database");
const out = resolve(root, "docs/verification/issues");
mkdirSync(out, { recursive: true });
const logFile = resolve(process.env.LOCALAPPDATA, "com.xcmp.desktop", "logs", "xcmp.log");
const log0 = existsSync(logFile) ? readFileSync(logFile, "utf8").length : 0;

const app = await launch({ exe, env: { XCMP_DB: db, WEBVIEW2_USER_DATA_FOLDER: resolve(dirname(db), "wv2") } });
const ev = (f, ...a) => app.evaluate(`(${f})(...${JSON.stringify(a)})`);
const size = (width, height) => app.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const shot = (name) => app.screenshot(resolve(out, `${name}.png`));
const r = {};
try {
  await app.until("document.querySelector('.shell') !== null", 30_000);
  await app.until("typeof window.__xcmpSetPrefs === 'function' && typeof window.__xcmpNavigate === 'function'");
  await ev(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", panelTab: "queue" }));
  await size(1440, 900);

  // boot scan of the real folders: wait for it to start (or 10 s), then until no source is scanning
  const t0 = Date.now();
  const scanning = "window.__TAURI_INTERNALS__.invoke('library_status').then(s => s.scanning || s.sources.some(x => x.status === 'scanning'))";
  r.scanSeen = await app.until(scanning, 10_000).then(() => true, () => false);
  if (r.scanSeen) r.healthChipDuringScan = await ev(() => document.querySelector(".tb-health")?.innerText?.trim());
  await app.until("window.__TAURI_INTERNALS__.invoke('library_status').then(s => !s.scanning && s.sources.every(x => x.status !== 'scanning'))", 180_000);
  r.bootScanS = Math.round((Date.now() - t0) / 100) / 10;
  const st = await app.invoke("library_status");
  r.sources = st.sources.map((s) => `${s.path} · ${s.status} · ${s.tracks} tracks`);
  r.total = st.total;
  r.healthChip = await ev(() => document.querySelector(".tb-health")?.innerText?.trim());

  // Sources: sidebar tab, then the source menu, then the Remove confirm (cancelled)
  await ev(() => document.getElementById("lib-tab-sources")?.click());
  await app.sleep(600);
  await shot("sources-sidebar");
  await ev(() => document.querySelector(".source-more")?.click());
  await app.sleep(400);
  r.sourceMenu = await ev(() => [...document.querySelectorAll("[role=menuitem]")].map((m) => m.innerText.trim()));
  await shot("sources-menu");
  await ev(() => [...document.querySelectorAll("[role=menuitem]")].find((m) => /Remove/.test(m.innerText))?.click());
  await app.sleep(600);
  r.removeConfirm = await ev(() => document.querySelector("dialog[open], [role=alertdialog], [role=dialog]")?.innerText);
  await shot("sources-remove-confirm");
  await ev(() => [...document.querySelectorAll("dialog[open] button, [role=alertdialog] button, [role=dialog] button")].find((b) => /Cancel/.test(b.innerText))?.click());
  await app.sleep(400);

  // Queue: play "A Hundred Days Off" (A9: 10 tracks, not 20), add 3 to Up next, drag the first below the third
  const hit = await app.invoke("library_search", { query: "A Hundred Days Off", perGroup: 3 });
  const album = hit.albums?.[0] ?? hit.albums?.items?.[0];
  r.album = album ? { name: album.name, count: album.count } : null;
  if (album) {
    await app.invoke("player_play_group", { kind: "album", id: album.id, name: album.name, mode: "play" });
    await app.invoke("player_set_paused", { paused: true });
    const ids = await app.invoke("group_track_ids", { kind: "album", id: album.id });
    r.albumTrackIds = ids.length;
    await app.invoke("queue_add", { ids: ids.slice(-3), next: false });
  }
  await app.sleep(1200);
  const qv = async () => {
    const q = await app.invoke("queue_view");
    return { up: q.upNext.map((t) => t.id), ctx: q.contextUpcoming.length, ctxUnique: new Set(q.contextUpcoming.map((t) => t.id)).size };
  };
  r.queueBefore = await qv();
  const rows = await ev(() => [...document.querySelectorAll(".q-list[data-drop-list=upnext] .queue-row")].map((e) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, b.height]; }));
  if (rows.length >= 3) {
    const [x, y] = rows[0];
    const [, y2, h2] = rows[2];
    const m = (type, yy, buttons = 1) => app.cdp("Input.dispatchMouseEvent", { type, x, y: yy, button: "left", buttons, clickCount: 1 });
    await m("mousePressed", y);
    for (let i = 1; i <= 8; i++) await m("mouseMoved", y + ((y2 + h2 / 4 - y) * i) / 8);
    await m("mouseReleased", y2 + h2 / 4, 0);
    await app.sleep(1000);
  }
  r.queueAfterDrag = await qv();
  r.dragOk = r.queueAfterDrag.up.length === r.queueBefore.up.length && r.queueAfterDrag.up[2] === r.queueBefore.up[0];
  await shot("queue");

  // Info tab (B8)
  await ev(() => [...document.querySelectorAll("[role=tab]")].find((b) => b.innerText.trim() === "Info")?.click());
  await app.sleep(800);
  r.info = await ev(() => [...document.querySelectorAll(".info-group .q-caption")].map((e) => e.innerText));
  await shot("info");
  await ev(() => [...document.querySelectorAll("[role=tab]")].find((b) => b.innerText.trim().startsWith("Queue"))?.click());

  // Include the minimum desktop width, where the seek group must fit its column.
  r.playbar = {};
  for (const [w, h] of [[960, 700], [1100, 700], [1440, 900], [1920, 1080]]) {
    await size(w, h);
    await app.sleep(700);
    r.playbar[w] = await ev(() => {
      const R = (q) => document.querySelector(q)?.getBoundingClientRect();
      const o = R(".pb-output"), q = R(".pb-right [aria-label=Queue]");
      const seek = R(".pb-seek"), center = R(".pb-center");
      return {
        seek: Math.round(R("[aria-label=Seek]").width),
        outputEnd: Math.round(o?.right ?? 0),
        queueStart: Math.round(q?.left ?? 0),
        overlap: !!o && !!q && o.right > q.left,
        seekOverflow: Math.round(Math.max(center.left - seek.left, seek.right - center.right, 0)),
      };
    });
    assert.equal(r.playbar[w].seekOverflow, 0, `Seek controls overflow at ${w}px`);
    await shot(`playbar-${w}`);
  }

  // Home at 1440 and 1920 (B4, B6, B7, B9)
  await size(1440, 900);
  await ev(() => window.__xcmpNavigate("home"));
  await app.sleep(1500);
  r.home = await ev(() => ({
    seeAll: [...document.querySelectorAll(".section-action")].map((b) => b.innerText),
    favButtons: [...document.querySelectorAll("#ho-fav ~ * .section-actions button, .ho-section .section-actions button")].map((b) => b.innerText),
    favCovers: document.querySelectorAll(".tl-cover").length,
    headerToFirstSection: (() => { const h = document.querySelector(".ho-page > .page-header")?.getBoundingClientRect(); const s = document.querySelector(".ho-page .ho-section")?.getBoundingClientRect(); return h && s ? Math.round(s.top - h.bottom) : null; })(),
  }));
  await shot("home-1440");
  await size(1920, 1080);
  await app.sleep(800);
  r.home1920 = await ev(() => { const p = document.querySelector(".ho-page")?.getBoundingClientRect(); const ws = document.querySelector("main")?.getBoundingClientRect(); return { page: Math.round(p?.width ?? 0), workspace: Math.round(ws?.width ?? 0) }; });
  await shot("home-1920");

  // Ctrl K with artwork (A6)
  await size(1440, 900);
  await ev(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true })));
  await app.sleep(400);
  await app.cdp("Input.insertText", { text: "Underworld" });
  await app.sleep(1200);
  r.searchArt = await ev(() => document.querySelectorAll(".sp-art img").length);
  await shot("search");
} finally {
  app.close();
  await new Promise((res) => setTimeout(res, 1500));
  const log = existsSync(logFile) ? readFileSync(logFile, "utf8").slice(log0) : "";
  r.log = log.split("\n").filter((l) => /boot repair|library backup|scan .* failed/.test(l)).map((l) => l.slice(0, 400));
  r.backups = readdirSync(dirname(db)).filter((f) => f.startsWith(`${basename(db)}.bak-`));
  writeFileSync(resolve(out, "issues.json"), JSON.stringify(r, null, 1));
  console.log(JSON.stringify(r, null, 1));
}
