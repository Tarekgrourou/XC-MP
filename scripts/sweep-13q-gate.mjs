// 1.3-Q gate (Sweep: E14 Queue, peek, Albums List / Split, All playlists, Search) on the release bench build, on a
// copy of a real library:
//   XCMP_WORK=<folder with library.db (a copy)> [XCMP_OUT=<folder>] node scripts/sweep-13q-gate.mjs
// Checks each screen against its E14 board's structure, then screenshots it light at 1440, dark, Arabic (RTL) and
// at 1100 for the side-by-side board comparison (docs/design/v1.3/ref/E14-*.png).
import { launch } from "./webview-cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env.XCMP_WORK;
if (!work) throw new Error("set XCMP_WORK to a folder holding a copy of library.db");
const out = process.env.XCMP_OUT ? resolve(process.env.XCMP_OUT) : resolve(root, "docs/verification/1.3-q");
mkdirSync(out, { recursive: true });
const app = await launch({ exe: resolve(process.env.XCMP_EXE ?? resolve(root, "src-tauri/target/release/xcmp.exe")), env: { XCMP_DB: resolve(work, "library.db"), WEBVIEW2_USER_DATA_FOLDER: resolve(work, `wv2q-${Date.now()}`) } });
const js = (f, ...args) => app.evaluate(`(${f})(...${JSON.stringify(args)})`);
const inv = (cmd, args = {}) => js((cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), cmd, args);
const table = [];
const problems = [];
const record = (page, check, ok, detail = "") => {
  table.push({ page, check, ok: !!ok, detail: String(detail) });
  if (!ok) problems.push(`${page} · ${check}: ${detail}`);
};
const shot = async (file) => app.screenshot(resolve(out, file));
const size = (w) => app.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
const tz = new Date().getTimezoneOffset();
const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
const go = async (page, init) => {
  await js((page, init) => window.__xcmpNavigate(page, init), page, init);
  await app.sleep(1500);
  await js(() => (document.querySelector(".workspace").scrollTop = 0));
  await app.sleep(300);
};
const until = async (f, ms = 5000, ...args) => {
  for (let k = 0; k < ms / 100; k++) {
    if (await js(f, ...args)) return true;
    await app.sleep(100);
  }
  return false;
};
const hover = async (sel, i = 0) => {
  const r = await js((sel, i) => {
    const b = document.querySelectorAll(sel)[i]?.getBoundingClientRect();
    return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null;
  }, sel, i);
  if (r) await app.cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y });
  await app.sleep(250);
  return !!r;
};
const heads = (sel) => js((sel) => [...document.querySelectorAll(`${sel} .tm-head .tm-hcell`)].map((h) => h.textContent.trim()).filter(Boolean), sel);
/** four looks per screen: light 1440, dark, Arabic, 1100 */
const looks = async (name, setup) => {
  await setup();
  await shot(`${name}-light.png`);
  await prefs({ theme: "dark" });
  await app.sleep(600);
  await shot(`${name}-dark.png`);
  await prefs({ theme: "light", lang: "ar" });
  await app.sleep(1200);
  await setup();
  await shot(`${name}-rtl.png`);
  await prefs({ lang: "en" });
  await app.sleep(1200);
  await size(1100);
  await setup();
  await shot(`${name}-1100.png`);
  const sideways = await js(() => document.querySelector(".workspace").scrollWidth > document.querySelector(".workspace").clientWidth + 1);
  record(name, "1100: no sideways scroll", !sideways, sideways);
  await size(1440);
  await app.sleep(500);
};

try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 180_000);
  await size(1440);
  for (let k = 0; k < 10; k++) {
    await prefs({ theme: "light", lang: "en", dirMode: "auto", panelOpen: false, density: "balanced", albumsView: "grid" });
    await app.sleep(500);
    if (await js(() => document.documentElement.dir !== "rtl" && document.documentElement.lang.startsWith("en"))) break;
  }
  const albumsReply = await inv("albums_query", { sort: "artist", dir: 1, format: "all", source: null, blockStart: 0, n: 200 }).catch(() => null);
  const big = albumsReply?.rows?.find((a) => a.tracks > 12 && !a.offline) ?? albumsReply?.rows?.[0];

  // ---------- Queue ----------
  if (big) await inv("player_play_group", { kind: "album", id: big.id, name: big.title, mode: "play" });
  await app.sleep(1500);
  await inv("player_toggle").catch(() => {});
  const firstOther = albumsReply?.rows?.find((a) => a.id !== big?.id);
  if (firstOther) await inv("player_play_group", { kind: "album", id: firstOther.id, name: firstOther.title, mode: "queue" });
  const queueSetup = async () => {
    await go("home");
    await prefs({ panelOpen: true, panelTab: "queue" });
    await app.sleep(1200);
  };
  await queueSetup();
  const q = await js(() => {
    const card = document.querySelector(".np-card[data-live]");
    const cs = card && getComputedStyle(card);
    const title = card?.querySelector(".np-title");
    const root = getComputedStyle(document.documentElement);
    const probe = document.createElement("span");
    probe.style.background = "var(--surface-selected-playing)";
    probe.style.color = "var(--state-playing)";
    document.body.append(probe);
    const want = getComputedStyle(probe);
    const res = {
      card: !!card,
      fill: cs?.backgroundColor === want.backgroundColor,
      accent: !!title && getComputedStyle(title).color === want.color,
      bars: !!card?.querySelector(".eq-bars"),
      from: document.querySelector(".q-source")?.textContent ?? "",
      oldLine: !!document.querySelector(".q-context"),
      upNext: document.querySelectorAll('[aria-labelledby="q-next"] .queue-row').length,
    };
    probe.remove();
    void root;
    return res;
  });
  record("Queue", "Now playing: its own card, accent fill and title, live bars", q.card && q.fill && q.accent && q.bars, JSON.stringify(q));
  record("Queue", "Up next names the album it is from (1.4 CR-37)", q.from === `Rest of the album: ${big?.title}` && !q.oldLine, q.from);
  const idle = await js(() => {
    const r = document.querySelector('[aria-labelledby="q-next"] .queue-row');
    return { time: r && getComputedStyle(r.querySelector(".queue-time")).display !== "none", tools: r && getComputedStyle(r.querySelector(".queue-tools")).display === "none" };
  });
  await hover('[aria-labelledby="q-next"] .queue-row');
  await app.sleep(400);
  const hot = await js(() => {
    const r = document.querySelector('[aria-labelledby="q-next"] .queue-row');
    return { time: r && getComputedStyle(r.querySelector(".queue-time")).display === "none", tools: r && getComputedStyle(r.querySelector(".queue-tools")).display !== "none", grip: !!r?.querySelector(".queue-tools .queue-grip") };
  });
  record("Queue", "Up next: hover swaps the time for × and the grip", q.upNext > 0 && idle.time && idle.tools && hot.time && hot.tools && hot.grip, JSON.stringify({ n: q.upNext, idle, hot }));
  await app.cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
  const want = await inv("play_history");
  await js(() => [...document.querySelectorAll(".q-toggle")].find((b) => b.textContent.includes("History"))?.click());
  await until((n) => document.querySelectorAll(".q-toggle ~ .q-list .queue-row").length === n || (n === 0 && !!document.querySelector(".q-toggle ~ .q-note")), 5000, Math.min(50, want.length));
  const hist = await js(() => ({ n: document.querySelectorAll(".q-toggle ~ .q-list .queue-row").length, count: document.querySelector(".q-toggle .q-count")?.textContent ?? "" }));
  const backToBack = want.some((r, i) => i > 0 && want[i - 1].id === r.id);
  record("Queue", "History: the last plays (≤ 50), no track twice in a row", hist.n === want.length && want.length <= 50 && !backToBack, `${hist.n} rows · ${hist.count} · backend ${want.length}`);
  await shot("queue-history.png");
  await js(() => [...document.querySelectorAll(".q-toggle")].find((b) => b.textContent.includes("History"))?.click());
  await looks("queue", queueSetup);
  await prefs({ panelOpen: false });

  // ---------- Album peek ----------
  const peekClear = [];
  const peekSetup = async () => {
    await prefs({ albumsView: "grid" });
    await go("albums");
    await until(() => document.querySelectorAll(".al-card").length > 4, 8000);
    const i = await js((t) => [...document.querySelectorAll(".al-card")].findIndex((c) => (c.getAttribute("aria-label") ?? "").startsWith(t)), big?.title ?? "\u0000");
    // a second click on the same card closes the peek: click only when none is open
    await js((i) => !!(document.querySelector(".al-preview") || document.querySelectorAll(".al-card .box-art")[Math.max(0, i)]?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }))), i);
    await until(() => !!document.querySelector(".al-preview .tl-row"), 5000);
    await app.sleep(500);
    await js(() => {
      const p = document.querySelector(".al-preview");
      const ws = document.querySelector(".workspace");
      if (p && ws) ws.scrollTop += p.getBoundingClientRect().top - ws.getBoundingClientRect().top - 260;
    });
    await app.sleep(800);
    // the row under the peek starts below it (a virtual grid that missed the peek's new height draws over it)
    peekClear.push(await js(() => {
      const row = document.querySelector(".al-vrow-preview");
      const next = [...document.querySelectorAll(".al-vrow:not(.al-vrow-preview)")].map((r) => r.getBoundingClientRect().top).filter((t) => t > row.getBoundingClientRect().top).sort((a, b) => a - b)[0];
      const peek = document.querySelector(".al-preview").getBoundingClientRect();
      return { cols: document.querySelector(".al-preview .tl")?.dataset.cols ?? "1", gap: next === undefined ? null : Math.round(next - peek.bottom) };
    }));
  };
  await peekSetup();
  const peek = await js(() => ({
    head: !!document.querySelector(".al-peek-head"),
    title: document.querySelector(".al-peek-title")?.textContent ?? "",
    actions: [...document.querySelectorAll(".al-peek-actions button")].map((b) => b.textContent.trim() || b.getAttribute("aria-label")),
    cols: document.querySelector(".al-preview .tl")?.dataset.cols,
    plays: document.querySelectorAll(".al-preview .tl-plays").length,
    rows: document.querySelectorAll(".al-preview .tl-row").length,
    foot: !!document.querySelector(".al-preview .tl-foot"),
    art: Math.round(document.querySelector(".al-peek-art")?.getBoundingClientRect().width ?? 0),
    titleRole: document.querySelector(".al-peek-title")?.classList.contains("t-title-2"),
  }));
  record("Peek", "E14 cover 64 and a title-2 title", peek.art === 64 && peek.titleRole, `${peek.art} · ${peek.titleRole}`);
  record("Peek", "one header line: title, facts, Play · Open album › · ×", peek.head && peek.actions.length === 3 && peek.actions[0] === "Play" && peek.actions[1].startsWith("Open album"), JSON.stringify(peek.actions));
  record("Peek", "P2 rows with plays; 3 columns at full width (> 12 tracks)", peek.plays === peek.rows && peek.rows > 0 && (peek.rows <= 12 || peek.cols === "3") && !peek.foot, JSON.stringify(peek));
  await looks("peek", peekSetup);
  record("Peek", "rows below sit under the peek at every size; 2 columns at 1100", peekClear.every((c) => c.gap === null || c.gap >= 0) && peekClear.at(-1)?.cols === "2", JSON.stringify(peekClear));

  // ---------- Albums List ----------
  const listSetup = async () => {
    await prefs({ albumsView: "list" });
    await go("albums");
    await until(() => document.querySelectorAll(".al-list-row:not(.tm-skeleton)").length > 4, 8000);
  };
  await listSetup();
  const lh = await heads(".al-list");
  record("Albums List", "columns: Album · Artist · Year · Tracks · Length · Format · Plays", JSON.stringify(lh) === JSON.stringify(["Album", "Artist", "Year", "Tracks", "Length", "Format", "Plays"]), JSON.stringify(lh));
  const badges = await js(() => {
    const rows = [...document.querySelectorAll(".al-list-row:not(.tm-skeleton)")];
    const fmt = rows.map((r) => r.children[5]);
    return { rows: rows.length, badges: fmt.filter((c) => c?.querySelector(".tm-badge")).length, text: fmt.filter((c) => c && !c.querySelector(".tm-badge") && c.textContent.trim()).length };
  });
  const hires = await js(() => [...document.querySelectorAll(".al-list-row .tm-badge")].map((b) => [b.textContent, !!b.dataset.hires, getComputedStyle(b).backgroundColor]));
  const ink = await js(() => { const p = document.createElement("span"); p.style.color = "var(--text-primary)"; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; });
  record("Albums List", "hi-res badges filled in ink, the rest outlined", hires.some((h) => h[1]) && hires.every(([f, on, bg]) => (on ? bg === ink : bg !== ink) && (!on || /\/(88|96|176|192)|^(FLAC|ALAC|WAV|AIFF) 24\//.test(f))), JSON.stringify(hires.filter((h) => h[1]).slice(0, 3)));
  record("Albums List", "format is a badge (none when unknown)", badges.badges > 0 && badges.text === 0, JSON.stringify(badges));
  await looks("alist", listSetup);

  // ---------- Albums Split ----------
  const splitSetup = async () => {
    await prefs({ albumsView: "split" });
    await go("albums");
    await until(() => !!document.querySelector(".al-sp-head") && !!document.querySelector(".al-split-detail [data-tl-row], .al-split-detail [role='row']"), 8000);
    await app.sleep(500);
  };
  await splitSetup();
  const sp = await js(() => ({
    counts: document.querySelectorAll(".al-split-count").length,
    rows: document.querySelectorAll(".al-split-row:not(.al-split-skel)").length,
    head: !!document.querySelector(".al-sp-head"),
    buttons: [...document.querySelectorAll(".al-sp-actions button")].map((b) => b.textContent.trim()),
    section: document.querySelector(".al-split-detail section h2")?.textContent ?? "",
    tools: [...document.querySelectorAll(".al-split-detail section .dt-section-tools button")].map((b) => b.textContent.trim() || b.getAttribute("aria-label")),
    oldFoot: !!document.querySelector(".al-split-detail .tl-foot"),
  }));
  record("Albums Split", "left rows carry the track count", sp.counts === sp.rows && sp.rows > 0, `${sp.counts}/${sp.rows}`);
  record("Albums Split", "compact header with Play · Open album", sp.head && JSON.stringify(sp.buttons) === JSON.stringify(["Play", "Open album"]), JSON.stringify(sp.buttons));
  record("Albums Split", "Tracks section with Track order sort and Columns, no footer line", sp.section === "Tracks" && sp.tools.some((x) => x.includes("Track order")) && sp.tools.length === 2 && !sp.oldFoot, JSON.stringify(sp.tools));
  await looks("split", splitSetup);
  await prefs({ albumsView: "grid" });

  // ---------- All playlists ----------
  const made = [];
  for (const [name, any, rules] of [
    ["Gate · lossless", false, [{ field: "format", op: "lossless" }]],
    ["Gate · never played", false, [{ field: "plays", op: "never" }]],
    ["Gate · loved or 4★", true, [{ field: "loved", op: "yes" }, { field: "rating", op: "atLeast", value: 4 }]],
  ]) made.push(await inv("smart_create", { name, matchAny: any, rules }));
  const plain = await inv("playlists_list").catch(() => []);
  const smarts = await inv("smart_list", { tzMin: tz });
  await go("home");
  await app.sleep(800);
  const t0 = Date.now();
  await js(() => window.__xcmpNavigate("playlists"));
  await until(() => document.querySelectorAll(".pls-row").length > 0, 5000);
  const firstRows = Date.now() - t0;
  await app.sleep(1500);
  const pls = await js(() => {
    const rows = [...document.querySelectorAll(".pls-row")];
    const art = document.querySelector(".pls-row .pls-art")?.getBoundingClientRect();
    return {
      rows: rows.length,
      busy: document.querySelectorAll(".pls-row [aria-busy]").length,
      smart: rows.filter((r) => r.querySelector(".pls-mark")).length,
      art: art ? [Math.round(art.width), Math.round(art.height)] : null,
      grid: !!document.querySelector(".pls-grid, .pls-tile"),
      sort: document.querySelector(".tm-tbtn-val")?.textContent ?? "",
    };
  });
  const ph = await heads(".pls-table");
  record("All playlists", "P4 table: Playlist · Tracks · Length · Updated, no grid", JSON.stringify(ph) === JSON.stringify(["Playlist", "Tracks", "Length", "Updated"]) && !pls.grid, JSON.stringify(ph));
  record("All playlists", "a row per playlist and smart playlist; mosaic 32", pls.rows === plain.length + smarts.length && pls.art?.[0] === 32 && pls.art?.[1] === 32, JSON.stringify(pls));
  record("All playlists", "rows drew without waiting for smart counts; counts filled after", firstRows < 1500 && pls.busy === 0, `${firstRows} ms to first rows · ${pls.busy} still counting`);
  const counts = await js(() => [...document.querySelectorAll(".pls-row")].map((r) => [r.querySelector(".pls-name-text")?.textContent, r.children[1]?.textContent]));
  const okCounts = smarts.every((s) => counts.some(([n, c]) => n === s.name && c === s.tracks.toLocaleString("en")));
  record("All playlists", "smart rows show the backend counts", okCounts, JSON.stringify(counts.slice(0, 6)));
  await shot("pls-mosaic-zoom.png");
  await looks("pls", async () => {
    await go("playlists");
    await until(() => document.querySelectorAll(".pls-row").length > 0, 5000);
    await app.sleep(800);
  });
  for (const id of made) await inv("smart_delete", { id, deleted: true });

  // ---------- Search ----------
  const q1 = (big?.artist ?? "the").split(/\s+/)[0].slice(0, 5);
  const searchSetup = async () => {
    await go("home");
    await js(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true })));
    await until(() => !!document.querySelector(".sp-field input"), 3000);
    await js((v) => {
      const el = document.querySelector(".sp-field input");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, q1);
    await until(() => document.querySelectorAll(".sp-opt").length > 2, 4000);
    await app.sleep(600);
  };
  await searchSetup();
  const sr = await js(() => ({
    groups: [...document.querySelectorAll(".sp-group")].map((g) => g.textContent.trim()).filter(Boolean),
    trackSub: [...document.querySelectorAll('.sp-opt[data-kind="track"] .sp-sub')].map((s) => s.textContent),
    trackTrail: [...document.querySelectorAll('.sp-opt[data-kind="track"]:not([aria-selected="true"]) .sp-trail')].map((s) => s.textContent),
    albumTrail: [...document.querySelectorAll('.sp-opt[data-kind="album"]:not([aria-selected="true"]) .sp-trail')].map((s) => s.textContent),
    initials: document.querySelectorAll(".sp-initials").length,
    artists: document.querySelectorAll('.sp-opt[data-kind="artist"]').length,
    scope: !!document.querySelector(".sp-scope"),
    artistSub: document.querySelector('.sp-opt[data-kind="artist"] .sp-sub')?.textContent ?? "",
    selActs: [...document.querySelectorAll('.sp-opt[aria-selected="true"] .sp-acts button')].map((b) => b.textContent).join(),
    foot: [...document.querySelectorAll(".sp-key")].map((e) => e.textContent).join(),
  }));
  record("Search", "artist: albums and tracks; selected row: Play and Open (1.4 CR-47); footer keys", /^Artist · \d+ albums? · \d+ tracks?$/.test(sr.artistSub) && sr.selActs === "Play,Open" && sr.foot === "↑ ↓Move,EnterOpen,Ctrl EnterPlay", JSON.stringify({ a: sr.artistSub, s: sr.selActs, f: sr.foot }));
  record("Search", "Songs group; song rows: artist · album, time at the end", sr.groups.some((g) => /^Songs/.test(g)) && sr.trackSub.every((s) => !s.startsWith("Track")) && sr.trackTrail.every((x) => /^\d+:\d\d$/.test(x)), JSON.stringify({ g: sr.groups, s: sr.trackSub.slice(0, 2), t: sr.trackTrail.slice(0, 2) }));
  record("Search", "album rows end with Album; artists show initials; scope line kept", sr.albumTrail.every((x) => x === "Album") && sr.initials === sr.artists && sr.scope, JSON.stringify(sr.albumTrail) + ` · ${sr.initials}/${sr.artists}`);
  await looks("search", searchSetup);
  await js(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));

  const errs = await js(() => window.__xcmpErrors);
  record("Console", "no page errors", !errs.length, errs.map((e) => e.slice(0, 700)).join(" || "));
} catch (e) {
  problems.push(`crash: ${e.stack ?? e}`);
} finally {
  await inv("player_toggle").catch(() => {});
  writeFileSync(resolve(out, "gate.json"), JSON.stringify({ table, problems }, null, 2));
  console.log(table.map((r) => `${r.ok ? "ok  " : "FAIL"} ${r.page} · ${r.check}${r.detail ? `  (${r.detail})` : ""}`).join("\n"));
  console.log(`\n${table.filter((r) => r.ok).length}/${table.length} ok`);
  if (problems.length) console.log(problems.join("\n"));
  await app.close();
}
