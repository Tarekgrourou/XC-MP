// Stage 2 bench (bench builds only). Drives the real All Music page through the DOM and reports:
// scroll frame times, block fetch latency, jump-to-filled time, sort / filter worker time and input-to-paint.
import { library } from "../library/client";
import { navigate, type PageId } from "../shell/nav";
import { setPrefs } from "../prefs/prefs";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise<number>((r) => requestAnimationFrame(r));

function stats(xs: number[]) {
  if (!xs.length) return { n: 0 };
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const r = (v: number) => Math.round(v * 100) / 100;
  return { n: s.length, p50: r(q(0.5)), p95: r(q(0.95)), p99: r(q(0.99)), max: r(s[s.length - 1]), mean: r(s.reduce((a, b) => a + b, 0) / s.length) };
}

const $ = <T extends Element>(sel: string) => document.querySelector<T>(sel);
const unfilled = () => !!document.querySelector(".tm-row[aria-busy], .tm-skeleton");

async function until(cond: () => boolean, timeout = 10_000) {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > timeout) throw new Error("bench: timeout");
    await frame();
  }
}

/** Waits for the rows to be filled, then one more frame so the result has been painted. */
async function painted() {
  await until(() => !unfilled() && !!$(".tm-row"));
  await frame();
  return performance.now();
}

let longFrames: { duration: number; blocking: number }[] = [];

/** 1.3-Q: Albums › Split scrolls its own left list, every other page the workspace */
let scrollSel = ".workspace";
async function scrollPhase(name: string, step: (dt: number, el: HTMLElement) => boolean) {
  const el = $<HTMLElement>(scrollSel)!;
  const deltas: number[] = [];
  let maxNodes = 0;
  longFrames = [];
  let last = await frame();
  for (;;) {
    const now = await frame();
    const dt = now - last;
    last = now;
    deltas.push(dt);
    if (deltas.length % 30 === 0) maxNodes = Math.max(maxNodes, document.getElementsByTagName("*").length);
    if (!step(dt, el)) break;
  }
  const over = deltas.filter((d) => d > 16.7).length;
  return { name, frames: stats(deltas), over16_7ms: `${((over / deltas.length) * 100).toFixed(1)} %`, longAnimationFrames: longFrames.length, maxBlockingMs: Math.max(0, ...longFrames.map((f) => f.blocking)), maxDomNodes: maxNodes };
}

function steady(pxPerSec: number, seconds: number, dir: 1 | -1) {
  let t = 0;
  return (dt: number, el: HTMLElement) => {
    t += dt;
    el.scrollTop += (dir * pxPerSec * dt) / 1000;
    return t < seconds * 1000;
  };
}

function flings(count: number) {
  let v = 0;
  let done = 0;
  let dir = 1;
  return (dt: number, el: HTMLElement) => {
    if (Math.abs(v) < 50) {
      if (done++ >= count) return false;
      dir = -dir;
      v = dir * 15_000;
    }
    el.scrollTop += (v * dt) / 1000;
    v *= Math.pow(0.95, dt / 16.7);
    return true;
  };
}

function setFilter(value: string) {
  const input = $<HTMLInputElement>(".tm-filter input")!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/** `only: "scroll"` runs just the scroll phases (used for single-change checks). */
/** 1.1: "all-music" is Browse › Songs in its remembered view; songs-flat / songs-grouped pick the view. */
export async function run(opts: { only?: "scroll"; page?: "all-music" | "songs-flat" | "songs-grouped" | "albums" | "albums-list" | "albums-split" | "artists" | "playlist" | "artist" | "genre-albums" | "genre-songs" | "decade-albums" | "decade-songs"; playlistId?: number; artistId?: number; genre?: number; decade?: number; across?: number } = {}) {
  const client = library();
  const po = new PerformanceObserver((list) => {
    for (const e of list.getEntries() as (PerformanceEntry & { blockingDuration?: number })[]) {
      longFrames.push({ duration: e.duration, blocking: e.blockingDuration ?? 0 });
    }
  });
  try {
    po.observe({ type: "long-animation-frame", buffered: false });
  } catch {
    /* not supported */
  }

  const env = {
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
    viewport: `${innerWidth}×${innerHeight}`,
    devicePixelRatio: devicePixelRatio,
    density: document.documentElement.dataset.density,
    rowHeight: getComputedStyle(document.documentElement).getPropertyValue("--row-track").trim(),
  };

  const ready = await client.ready;
  // 1.1 Albums: always the Grid; `across` picks the cover size (3–7), none = fitted to the width as in 1.0
  if (opts.page === "albums") setPrefs({ albumsView: "grid", albumsAcross: opts.across ?? null, albumsTipSeen: true });
  // 1.3-Q: Albums › List (P4 table) and › Split (left list) at E14
  if (opts.page === "albums-list" || opts.page === "albums-split") setPrefs({ albumsView: opts.page === "albums-list" ? "list" : "split", albumsTipSeen: true });
  scrollSel = opts.page === "albums-split" ? ".al-split-list" : ".workspace";
  if (opts.page === "songs-flat" || opts.page === "songs-grouped") {
    const { updateBrowse } = await import("../pages/browse/browse-state");
    updateBrowse({ tab: "songs", songsGrouped: opts.page === "songs-grouped" });
    navigate("browse", { tab: "songs" });
  }
  // Stage D: time from navigation to the page's first painted rows (album extras, discography, all-tracks order)
  // Stage E: genre / decade pages, Albums (grid, fitted) or Songs (grouped)
  const groupPage = opts.page?.startsWith("genre-") || opts.page?.startsWith("decade-");
  if (groupPage) {
    const { updateBrowse } = await import("../pages/browse/browse-state");
    updateBrowse({ groupView: opts.page!.endsWith("-songs") ? "songs" : "albums", songsGrouped: true, genreAlbumsSort: { key: "artist", dir: 1 }, decadeAlbumsSort: { key: "year", dir: 1 } });
    setPrefs({ albumsAcross: null, albumsTipSeen: true });
  }
  const openT0 = performance.now();
  if (opts.page === "artist") navigate("artist", { artistId: opts.artistId });
  else if (opts.page?.startsWith("genre-")) navigate("genre", { genre: opts.genre ?? 0 });
  else if (opts.page?.startsWith("decade-")) navigate("decade", { decade: opts.decade ?? -1 });
  else if (opts.page === "albums-list" || opts.page === "albums-split") navigate("albums");
  else if (!(opts.page === "songs-flat" || opts.page === "songs-grouped" || groupPage)) navigate((opts.page ?? "all-music") as PageId, opts.playlistId ? { playlistId: opts.playlistId } : undefined);
  if (opts.page === "albums" || opts.page === "genre-albums" || opts.page === "decade-albums") {
    await until(() => document.querySelectorAll(".al-card:not(.al-card-skel)").length > 8, 20_000);
    await frame();
  } else if (opts.page === "albums-list" || opts.page === "albums-split") {
    await until(() => document.querySelectorAll(opts.page === "albums-list" ? ".al-list-row:not(.tm-skeleton)" : ".al-split-row:not(.al-split-skel)").length > 8, 20_000);
    await frame();
  } else if (opts.page === "playlist") {
    await until(() => document.querySelectorAll(".pl-page .tm-row[id^=pl-row-]").length > 8, 20_000);
    await frame();
  } else if (opts.page === "artist") {
    // header, discography covers and the all-tracks table mounted (its rows render once scrolled into view)
    await until(() => !!document.querySelector(".ar-table") && document.querySelectorAll(".ar-disc .al-card").length > 0, 20_000);
    await frame();
  } else if (opts.page === "artists") {
    await until(() => document.querySelectorAll(".ar-row:not(.ar-row-skel)").length > 8, 20_000);
    await frame();
  } else await painted();
  const openMs = +(performance.now() - openT0).toFixed(1);
  await sleep(500);

  // ---- scroll ----
  const fetchStart = client.fetchSamples.length;
  const scroll = [
    await scrollPhase("steady 1,000 px/s", steady(1000, 4, 1)),
    await scrollPhase("steady 3,000 px/s", steady(3000, 4, 1)),
    await scrollPhase("steady 8,000 px/s", steady(8000, 4, -1)),
    await scrollPhase("5 flings (15,000 px/s, decaying)", flings(5)),
  ];
  // Stage D: Sort on the detail pages (playlist / artist): each key, menu click → first rows painted in the new order
  const sorts: { key: string; clickToPaintMs: number }[] = [];
  if (opts.page === "playlist" || opts.page === "artist") {
    const ws = $<HTMLElement>(".workspace")!;
    ws.scrollTop = 0;
    if (opts.page === "artist") $<HTMLElement>(".ar-table")!.scrollIntoView({ block: "start" });
    await sleep(300);
    const rowSel = opts.page === "playlist" ? ".pl-table .tm-row[id]" : ".ar-table .tm-row[id]";
    const firstTitle = () => [...document.querySelectorAll<HTMLElement>(rowSel)].find((r) => r.id.endsWith("-row-0"))?.innerText ?? "";
    const n = opts.page === "playlist" ? 7 : 5;
    for (let k = 1; k <= n; k++) {
      const key = k % n; // ends back on the first key (Custom order / Album)
      $<HTMLElement>(opts.page === "playlist" ? ".pl-sort" : ".ar-sort")!.click();
      await until(() => document.querySelectorAll(".xc-menu [role^=menuitem]").length >= n);
      const item = document.querySelectorAll<HTMLElement>(".xc-menu [role^=menuitem]")[key];
      const label = item.innerText.trim();
      const before = firstTitle();
      const t0 = performance.now();
      item.click();
      await until(() => firstTitle() !== before && !document.querySelector(`${rowSel.split(" ")[0]} .tm-skeleton`), 10_000).catch(() => {});
      const t1 = await painted();
      sorts.push({ key: label, clickToPaintMs: +(t1 - t0).toFixed(1) });
      await sleep(200);
    }
  }
  // Stage E: decade year jump row: click each year → its first album painted at the top
  const years: { year: string; clickToPaintMs: number }[] = [];
  if (opts.page === "decade-albums") {
    const ws = $<HTMLElement>(".workspace")!;
    ws.scrollTop = 0;
    await sleep(300);
    for (const b of [...document.querySelectorAll<HTMLButtonElement>(".gp-year:not(:disabled)")].reverse()) {
      const t0 = performance.now();
      b.click();
      await until(() => b.getAttribute("aria-current") !== null, 5_000).catch(() => {});
      // the grid has no table rows: wait for its covers' cards to be filled, then one painted frame
      await until(() => !document.querySelector(".al-card-skel"), 10_000).catch(() => {});
      await frame();
      const t1 = performance.now();
      years.push({ year: b.innerText, clickToPaintMs: +(t1 - t0).toFixed(1) });
      await sleep(200);
    }
  }
  if (opts.only === "scroll") {
    po.disconnect();
    const result = { env, scroll, only: "scroll", page: opts.page ?? "all-music", openMs, sorts, years };
    (window as unknown as { __xcmpBenchResult: unknown }).__xcmpBenchResult = result;
    return result;
  }
  const el = $<HTMLElement>(".workspace")!;
  const jumpFill: number[] = [];
  longFrames = [];
  for (let i = 0; i < 50; i++) {
    el.scrollTop = Math.random() * (el.scrollHeight - el.clientHeight);
    const t0 = performance.now();
    await frame();
    jumpFill.push((await painted()) - t0);
  }
  const jumpLongFrames = longFrames.length;
  const fetches = client.fetchSamples.slice(fetchStart);
  el.scrollTop = 0;
  await sleep(300);

  // ---- sort: each column cold asc, cold desc, then cached asc ----
  const sort: Record<string, unknown>[] = [];
  for (const label of ["Title", "Artist", "Album", "Year", "Format", "Time"]) {
    for (const pass of ["asc (cold)", "desc (cold)", "asc (cached)", "desc (cached)"]) {
      const btn = [...document.querySelectorAll<HTMLButtonElement>(".tm-sort")].find((b) => b.textContent?.trim().startsWith(label));
      if (!btn) continue;
      const before = client.lastView?.viewId;
      const t0 = performance.now();
      btn.click();
      await until(() => client.lastView?.viewId !== before);
      const t1 = await painted();
      const v = client.lastView!;
      sort.push({ column: label, pass, workerSortMs: +v.sortMs.toFixed(2), cached: v.sortCached, clickToPaintMs: +(t1 - t0).toFixed(1) });
    }
  }

  // ---- filter: type "lantern we" one key at a time ----
  const filter: Record<string, unknown>[] = [];
  const text = "lantern we";
  for (let k = 1; k <= text.length; k++) {
    const before = client.lastView?.viewId;
    const t0 = performance.now();
    setFilter(text.slice(0, k));
    await until(() => client.lastView?.viewId !== before);
    const v = client.lastView!;
    const t1 = v.count ? await painted() : (await frame(), performance.now());
    filter.push({ chars: k, query: text.slice(0, k), matches: v.count, workerFilterMs: +v.filterMs.toFixed(2), keyToPaintMs: +(t1 - t0).toFixed(1) });
  }
  setFilter("");
  await sleep(300);

  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  const result = {
    env,
    generation: { rows: ready.count, generateMs: ready.genMs ?? null, indexMs: ready.rankMs ?? null },
    scroll,
    jumps: { count: jumpFill.length, jumpToFilledMs: stats(jumpFill), longAnimationFrames: jumpLongFrames },
    fetch: { blocks: fetches.length, roundTripMs: stats(fetches.map((f) => f.roundTrip)), workerMs: stats(fetches.map((f) => f.worker)) },
    sort,
    filter,
    mainHeapMB: mem ? +(mem.usedJSHeapSize / 1048576).toFixed(1) : null,
  };
  po.disconnect();
  (window as unknown as { __xcmpBenchResult: unknown }).__xcmpBenchResult = result;
  return result;
}
