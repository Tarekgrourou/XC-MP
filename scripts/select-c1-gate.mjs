// Cleanup phase 1 gate (H1–H3: selections in long lists) on the release bench build:
//   XCMP_WORK=<empty scratch folder> [XCMP_EXE=<xcmp.exe>] node scripts/select-c1-gate.mjs
// Its own library of 1,100 silent WAV files. Real mouse and key input; results are read from the database.
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to an empty scratch folder");
const exe = process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe");
const lib = resolve(work, "Music");
const dbPath = resolve(work, "library.db");
const N = 1100;
const PL = 1000;

const chunk = (id, b) => {
  const h = Buffer.alloc(8);
  h.write(id, 0, "latin1");
  h.writeUInt32LE(b.length, 4);
  return Buffer.concat([h, b, Buffer.alloc(b.length % 2)]);
};
function wav(path, title) {
  const body = Buffer.concat([Buffer.from([3]), Buffer.from(title)]);
  const fh = Buffer.alloc(10);
  fh.write("TIT2", 0, "latin1");
  fh.writeUInt32BE(body.length, 4);
  const size = body.length + 10;
  const id3 = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, size >> 7, size & 127]), fh, body]);
  const fmt = Buffer.alloc(16);
  [[1, 0], [1, 2], [2, 12], [16, 14]].forEach(([v, at]) => fmt.writeUInt16LE(v, at));
  fmt.writeUInt32LE(8000, 4);
  fmt.writeUInt32LE(16000, 8);
  writeFileSync(path, chunk("RIFF", Buffer.concat([Buffer.from("WAVE"), chunk("fmt ", fmt), chunk("data", Buffer.alloc(8000)), chunk("id3 ", id3)])));
}
mkdirSync(lib, { recursive: true });
const name = (i) => `Track ${String(i).padStart(4, "0")}`;
for (let i = 1; i <= N; i++) wav(resolve(lib, `${i}.wav`), name(i));

const rows = (sql, ...a) => {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const r = db.prepare(sql).all(...a);
  db.close();
  return r;
};
const one = (sql, ...a) => Object.values(rows(sql, ...a)[0])[0];
const table = [];
const record = (item, check, ok, detail = "") => table.push({ item, check, ok: !!ok, detail: String(detail) });

const app = await launch({ exe, port: 9395, env: { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(work, "wv2") } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const invoke = (cmd, args) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args ?? {});
const until = async (f, ms = 8000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await app.sleep(100)) if (await f()) return true;
  return false;
};
const VK = { ArrowDown: 40, ArrowUp: 38, Escape: 27 };
const key = async (k, mod = 0) => {
  const e = { key: k, code: VK[k] ? k : /\d/.test(k) ? `Digit${k}` : `Key${k.toUpperCase()}`, windowsVirtualKeyCode: VK[k] ?? k.toUpperCase().charCodeAt(0), modifiers: mod };
  await app.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", ...e });
  if (!mod && !VK[k]) await app.cdp("Input.dispatchKeyEvent", { type: "char", text: k, ...e });
  await app.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...e });
  await app.sleep(120);
};
const CTRL = 2;
const ALT = 1;
const mouse = (type, p, more = {}) => app.cdp("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "left", clickCount: 1, ...more });
const click = async (p, more) => {
  await mouse("mouseMoved", p, { button: "none" });
  await mouse("mousePressed", p, more);
  await mouse("mouseReleased", p, more);
  await app.sleep(150);
};
const at = (sel, dx = 0.35) => js((sel, dx) => {
  const r = document.querySelector(sel)?.getBoundingClientRect();
  return r ? { x: r.left + r.width * dx, y: r.top + r.height / 2 } : null;
}, sel, dx);
/** the row (of list `id`) that shows this title */
const rowOf = (id, title) => js((id, title) => [...document.querySelectorAll(`[id^="${id}-row-"]`)].find((e) => e.innerText.includes(title))?.id ?? null, id, title);
const selected = (id) => js((id) => [...document.querySelectorAll(`[id^="${id}-row-"][aria-selected="true"]`)].map((e) => e.innerText.match(/Track \d{4}/)[0]).sort(), id);
const heading = () => js(() => document.querySelector('.xc-menu')?.innerText.split("\n")[0] ?? "");
const item = async (text) => {
  const p = await js((text) => {
    const e = [...document.querySelectorAll('.xc-menu [role^="menuitem"]')].find((e) => e.innerText.trim().startsWith(text));
    const r = e?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  }, text);
  if (p) await click(p);
  return !!p;
};
const menuOn = async (rowId) => {
  await until(() => js(() => !document.querySelector(".xc-menu")));
  await click(await at(`#${rowId}`), { button: "right" });
  return until(() => js(() => !!document.querySelector(".xc-menu")));
};
const queued = async () => {
  const q = await invoke("queue_view");
  return JSON.stringify(q.upNext ?? q).match(/"id":\d+/g)?.length ?? 0;
};

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function' && typeof window.__xcmpNavigate === 'function'");
  await js(() => window.__xcmpSetPrefs({ theme: "light", lang: "en", dirMode: "auto" }));
  await app.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await invoke("source_add", { path: lib });
  if (!(await until(() => one("SELECT COUNT(*) FROM tracks") === N && one("SELECT status FROM sources") === "ok", 60000))) throw new Error("scan");
  await app.sleep(1500);
  const id = Object.fromEntries(rows("SELECT id, title FROM tracks").map((r) => [r.title, r.id]));
  const big = await invoke("playlist_create", { name: "Big", ids: Array.from({ length: PL }, (_, i) => id[name(i + 1)]) });
  const target = await invoke("playlist_create", { name: "Target", ids: [] });
  const dragTo = await invoke("playlist_create", { name: "Dragged", ids: [] });
  const count = (p) => one("SELECT COUNT(*) FROM playlist_items WHERE playlist_id = ?", p);
  const order = (n) => rows("SELECT t.title x FROM playlist_items i JOIN tracks t ON t.id = i.track_id WHERE i.playlist_id = ? ORDER BY i.pos LIMIT ?", big, n).map((r) => r.x);

  // ---------- 1,000-track playlist: Ctrl A, then each action ----------
  await js((playlistId) => window.__xcmpNavigate("playlist", { playlistId }), big);
  await until(async () => (await rowOf("pl", name(3))) !== null);
  await click(await at("#pl-row-1"));
  record("H1", "a click selects the row", (await selected("pl")).join() === name(2));
  await key("ArrowDown", ALT);
  await until(() => order(3)[2] === name(2));
  await app.sleep(500);
  record("H1", "Alt ↓: moved, and still selected", order(3).join() === [name(1), name(3), name(2)].join() && (await selected("pl")).join() === name(2), `${order(3)} · ${await selected("pl")}`);
  await key("ArrowUp", ALT);
  await until(() => order(2)[1] === name(2));
  await app.sleep(500);
  record("H1", "Alt ↑: back, and still selected", order(2)[1] === name(2) && (await selected("pl")).join() === name(2));

  await key("a", CTRL);
  await menuOn("pl-row-2");
  record("H2", "menu heading", /^1,?000 tracks/i.test(await heading()), await heading());
  await item("Add to queue");
  record("H2", "Add to queue: 1,000", await until(async () => (await queued()) === PL), await queued());
  await menuOn("pl-row-2");
  await item("Add to playlist");
  await app.sleep(300);
  await item("Target");
  record("H2", "Add to playlist: 1,000", await until(() => count(target) === PL), count(target));
  await key("Escape"); // the menu stays open after a choice in its submenu
  await until(() => js(() => !document.querySelector(".xc-menu")));
  await app.sleep(300);
  const where = await js(() => `${document.activeElement?.getAttribute("role") ?? document.activeElement?.tagName}, ${document.querySelectorAll('[id^="pl-row-"][aria-selected="true"]').length} selected on screen`);
  await key("4");
  record("H2", "rating by key: 1,000", await until(() => one("SELECT COUNT(*) FROM tracks WHERE rating = 4") === PL), `${one("SELECT COUNT(*) FROM tracks WHERE rating = 4")} · focus: ${where}`);
  await app.sleep(500);
  await menuOn("pl-row-2");
  await app.screenshot(resolve(work, "menu.png"));
  const star = await js(() => {
    const r = document.querySelectorAll(".xc-menu .rt button, .xc-menu .rt > *")[1]?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  });
  if (star) await click(star);
  record("H2", "rating in the menu: 1,000", await until(() => one("SELECT COUNT(*) FROM tracks WHERE rating = 2") === PL), one("SELECT COUNT(*) FROM tracks WHERE rating = 2"));
  await key("Escape");
  await app.sleep(400);
  await js(() => document.querySelector("#pl-row-2").closest("[role=grid]").focus());
  await key("a", CTRL);
  const tab = await js(() => {
    const r = [...document.querySelectorAll('[role="tab"], button')].find((b) => b.getAttribute("aria-label") === "Playlists" || b.title === "Playlists")?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  });
  if (tab) await click(tab);
  await app.sleep(500);
  const from = await at("#pl-row-2");
  const to = await at(`[data-drop="playlist:${dragTo}"]`);
  if (to) {
    await mouse("mouseMoved", from, { button: "none" });
    await mouse("mousePressed", from, { buttons: 1 });
    await mouse("mouseMoved", { x: from.x - 40, y: from.y }, { buttons: 1 });
    await mouse("mouseMoved", to, { buttons: 1 });
    await app.sleep(150);
    await mouse("mouseReleased", to);
  }
  record("H2", "drag to a playlist: 1,000", !!to && (await until(() => count(dragTo) === PL)), to ? count(dragTo) : "no target in the sidebar");

  // ---------- Loved & rated: 3 rows, another sort, Remove from library ----------
  await js(() => window.__xcmpNavigate("favorites", { tab: "loved" }));
  await until(() => js(() => document.querySelectorAll('[id^="fv-row-"]').length > 5));
  await app.sleep(800);
  await click(await at("#fv-row-1"));
  await click(await at("#fv-row-2"), { modifiers: CTRL });
  await click(await at("#fv-row-3"), { modifiers: CTRL });
  const picked = await selected("fv");
  await invoke("rating_set", { ids: [id[name(500)]], rating: 5 }); // the list is made again under the selection
  await app.sleep(1200);
  record("H1", "Loved & rated: another track rated, same 3 selected", picked.length === 3 && (await selected("fv")).join() === picked.join(), await selected("fv"));
  const sortBy = async (label) => {
    const p = await js(() => {
      const b = [...document.querySelectorAll("button")].find((b) => /^Sort\b/.test(b.innerText.trim()));
      const r = b?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    });
    await click(p);
    await app.sleep(200);
    const ok = await item(label);
    await app.sleep(900);
    return ok;
  };
  const shown = () => js(() => [...document.querySelectorAll('[id^="fv-row-"]')].slice(0, 4).map((e) => e.innerText.match(/Track \d{4}/)[0]).join());
  const was = await shown();
  await sortBy("Title");
  if ((await shown()) === was) await sortBy("Title");
  record("H1", "the sort changed the order", (await shown()) !== was, `${was} → ${await shown()}`);
  // the three may be far down now: scroll them into view
  const visible = await selected("fv");
  if (!visible.length) {
    await js((n) => {
      const g = document.querySelector('[id^="fv-row-"]').closest(".workspace, main, [class*=scroll]");
      let el = document.querySelector('[id^="fv-row-"]');
      while (el && !(el.scrollHeight > el.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
      (el ?? g).scrollTop = (el ?? g).scrollHeight * n;
    }, (Number(picked[0].slice(6)) - 8) / PL);
    await app.sleep(1000);
  }
  record("H1", "after the sort the same 3 are selected", (await selected("fv")).join() === picked.join(), `${picked} · ${await selected("fv")}`);
  const row = await rowOf("fv", picked[1]);
  if (row) {
    await menuOn(row);
    record("H1", "menu heading: 3", /^3 tracks/i.test(await heading()), await heading());
    await item("Remove from library");
    await until(() => js(() => document.body.innerText.includes("from the library?")));
    record("H1", "dialog: 3 tracks", await js(() => document.body.innerText.includes("Remove 3 tracks from the library?")));
    const p = await js(() => {
      const r = [...document.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button')].find((b) => b.innerText.trim() === "Remove")?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    });
    await click(p);
    await until(() => one("SELECT COUNT(*) FROM tracks") === N - 3);
    const left = new Set(rows("SELECT title FROM tracks").map((r) => r.title));
    record("H1", "exactly those 3 left the library", left.size === N - 3 && picked.every((x) => !left.has(x)), `${left.size} left`);
  } else record("H1", "Remove from library", false, "row not on screen");

  // ---------- Songs: focus, Shift anchor, favorites of rows that are not loaded ----------
  await js(() => window.__xcmpNavigate("browse", { tab: "songs" }));
  await until(() => js(() => document.querySelectorAll('[id^="tm-row-"]').length > 5));
  await app.sleep(800);
  const top = await js(() => document.querySelector('[id^="tm-row-"]').id);
  await click(await at(`#${top}`, 0.15));
  const focused = () => js(() => document.getElementById(document.querySelector('[role="grid"][aria-activedescendant]')?.getAttribute("aria-activedescendant") ?? "")?.innerText.match(/Track \d{4}/)?.[0] ?? "off screen");
  const f0 = await focused();
  const i0 = await js(() => document.querySelector('[role="grid"]').getAttribute("aria-activedescendant"));
  await js(() => [...document.querySelectorAll('[role="columnheader"] button, [data-head]')].find((b) => /Title/.test(b.innerText))?.click());
  await app.sleep(700);
  if ((await js(() => document.querySelector('[role="grid"]').getAttribute("aria-activedescendant"))) === i0) {
    await js(() => [...document.querySelectorAll('[role="columnheader"] button, [data-head]')].find((b) => /Title/.test(b.innerText))?.click());
    await app.sleep(700);
  }
  const i1 = await js(() => document.querySelector('[role="grid"]').getAttribute("aria-activedescendant"));
  const all = rows("SELECT title FROM tracks ORDER BY title DESC").map((r) => r.title);
  const n1 = Number(i1?.split("-").pop());
  record("H1", "Songs: the focused row follows its track to the other end", i1 !== i0 && (all[n1] === f0 || all[all.length - 1 - n1] === f0), `${f0}: ${i0} → ${i1}`);

  // love what is on screen, then select everything: the rest is not loved, so the button must say Add
  const onScreen = await js(() => [...document.querySelectorAll('[id^="tm-row-"]')].map((e) => e.innerText.match(/Track \d{4}/)[0]));
  await js(() => (document.querySelector('[role="grid"]').focus(), 0));
  const firstBlocks = all.filter((x) => onScreen.includes(x) || all.indexOf(x) < 420 || all.indexOf(x) >= all.length - 420);
  await invoke("fav_set", { kind: "track", ids: firstBlocks.map((x) => id[x]), on: true });
  await app.sleep(500);
  await key("a", CTRL);
  await app.sleep(700);
  const label = await js(() => [...document.querySelectorAll("button")].map((b) => b.innerText.trim()).find((x) => /Favorites$/.test(x) && /\d/.test(x)) ?? "");
  const total = all.length;
  record("H3", "selection bar says Add when tracks below are not loved", /^Add /.test(label), label);
  await key("f");
  record("H3", "F loves all", await until(() => one("SELECT COUNT(*) FROM favorites") === total), `${one("SELECT COUNT(*) FROM favorites")} of ${total}`);
  await app.sleep(800);
  const label2 = await js(() => [...document.querySelectorAll("button")].map((b) => b.innerText.trim()).find((x) => /Favorites$/.test(x) && /\d/.test(x)) ?? "");
  record("H3", "then it says Remove, and F takes all off", /^Remove /.test(label2), label2);
  await key("f");
  record("H3", "F un-loves all", await until(() => one("SELECT COUNT(*) FROM favorites") === 0), one("SELECT COUNT(*) FROM favorites"));

  const errors = await js(() => window.__xcmpErrors);
  record("app", "no page errors", !errors.length, errors.slice(0, 3).join(" || ").slice(0, 1500));
} catch (e) {
  record("gate", "ran to the end", false, e.stack);
  await app.screenshot(resolve(work, "failed.png"));
} finally {
  await app.close();
}
for (const r of table) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.item}  ${r.check}${r.detail ? `  [${r.detail}]` : ""}`);
process.exit(table.every((r) => r.ok) ? 0 : 1);
