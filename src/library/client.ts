// Main-thread side of the library: one view at a time, rows cached in 200-row blocks,
// one block prefetched ahead in the scroll direction. Records fetch timings for the bench.
//
// Two backends behind one interface:
//   TauriBackend  real library (Rust: SQLite + scanner), used inside the app
//   WorkerBackend 100k generated rows in a Web Worker (browser preview, or VITE_MOCK=1)
import type { TrackRow, ViewQuery, WorkerRequest, WorkerResponse } from "./types";

export const BLOCK = 200;
const MAX_BLOCKS = 60; // ~12k rows kept; older blocks are dropped

export interface ViewInfo {
  viewId: number;
  count: number;
  total: number;
  ms: number;
  sortMs: number;
  filterMs: number;
  sortCached: boolean;
  /** grouped views: index where each album group starts, and its album id (0 = no album) */
  groups?: number[];
  groupAlbums?: number[];
  /** the rows asked for with `marks`, where they are in this view (-1 = gone) */
  marks?: number[];
}

interface ViewReply extends ViewInfo {
  rowsStart: number;
  rows: TrackRow[];
}

export interface FetchSample {
  /** request → rows applied on the main thread */
  roundTrip: number;
  /** time spent building the rows in the backend */
  worker: number;
}

interface Backend {
  readonly ready: Promise<{ count: number; genMs?: number; rankMs?: number }>;
  query(q: ViewQuery, blockStart: number, n: number): Promise<ViewReply>;
  rows(viewId: number, start: number, n: number): Promise<{ rows: (TrackRow | undefined)[]; ms: number }>;
  ids(viewId: number, start: number, end: number): Promise<ArrayLike<number>>;
  /** Where rows `at` of one view are in another (-1 = not in it). */
  follow(from: number, to: number, at: number[]): Promise<ArrayLike<number>>;
  /** Library content changed (scan progress, rescan). */
  onChanged(fn: () => void): void;
}

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
export const usingRealLibrary = isTauri && !import.meta.env.VITE_MOCK;

const utf8 = new TextDecoder();

/** Decodes Library::rows_bin (src-tauri/src/library.rs): u32 count, then per row u32 id · u32 duration_ms ·
    u16 year · u8 flags · u16-length UTF-8 strings (title, then artist / album / format when flagged). */
export function decodeRows(buf: ArrayBuffer): TrackRow[] {
  const v = new DataView(buf);
  const bytes = new Uint8Array(buf);
  let o = 0;
  const str = () => {
    const len = v.getUint16(o, true);
    const s = utf8.decode(bytes.subarray(o + 2, o + 2 + len));
    o += 2 + len;
    return s;
  };
  const n = v.getUint32(o, true);
  o += 4;
  const rows: TrackRow[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const id = v.getUint32(o, true);
    const durationMs = v.getUint32(o + 4, true);
    const year = v.getUint16(o + 8, true);
    const f = v.getUint8(o + 10);
    o += 11;
    const row: TrackRow = { id, title: str(), durationSec: durationMs / 1000, favorite: !!(f & 1), missing: !!(f & 2), unsupported: !!(f & 4), offline: !!(f & 8) };
    if (f & 16) row.artist = str();
    if (f & 32) row.album = str();
    if (f & 64) row.format = str();
    if (year) row.year = year;
    // optional columns (see rows_bin): u32 bitrate · u32 sample rate · u32 plays · f64 added · f64 last played · f64 size · genre? · path · u32 album · u32 artist · u8 rating
    const bitrate = v.getUint32(o, true);
    const sampleRate = v.getUint32(o + 4, true);
    row.plays = v.getUint32(o + 8, true);
    row.addedAt = v.getFloat64(o + 12, true);
    const last = v.getFloat64(o + 20, true);
    row.size = v.getFloat64(o + 28, true);
    const hasGenre = v.getUint8(o + 36);
    o += 37;
    if (bitrate) row.bitrate = bitrate;
    if (sampleRate) row.sampleRate = sampleRate;
    if (last) row.lastPlayed = last;
    if (hasGenre) row.genre = str();
    row.path = str();
    const albumId = v.getUint32(o, true);
    const artistId = v.getUint32(o + 4, true);
    const rating = v.getUint8(o + 8);
    o += 9;
    if (albumId) row.albumId = albumId;
    if (artistId) row.artistId = artistId;
    if (rating) row.rating = rating;
    rows[i] = row;
  }
  return rows;
}

/** A window of an open view: a track that is gone since the view was made comes as id 0 and stays a gap in its place. */
export const decodeWindow = (buf: ArrayBuffer): (TrackRow | undefined)[] => decodeRows(buf).map((r) => (r.id ? r : undefined));

class TauriBackend implements Backend {
  private invoke = import("@tauri-apps/api/core").then((m) => m.invoke);
  /** Resolves once the backend has built its first in-memory index, so a page opened at start-up
      (Home is the start page) never queries an empty library and then misses the change event. */
  readonly ready = (async () => {
    const invoke = await this.invoke;
    for (;;) {
      const n = await invoke<number | null>("library_ready");
      if (n !== null) return { count: n };
      await new Promise((r) => setTimeout(r, 50));
    }
  })();

  async query(q: ViewQuery, blockStart: number, n: number) {
    if (q.scope === "favorites") return (await this.invoke)<ViewReply>("favorites_query", { sort: q.sort, filter: q.filter, blockStart, n });
    if (q.grouped || q.narrow)
      return (await this.invoke)<ViewReply>("browse_query", { sort: q.sort, grouped: !!q.grouped, narrow: q.narrow ?? { quality: 0 }, filter: q.filter, hideUnavailable: !!q.hideUnavailable, blockStart, n });
    return (await this.invoke)<ViewReply>("library_query", { sort: q.sort, filter: q.filter, hideUnavailable: !!q.hideUnavailable, blockStart, n });
  }
  async rows(viewId: number, start: number, n: number) {
    const t = performance.now();
    const buf = await (await this.invoke)<ArrayBuffer>("library_rows_bin", { viewId, start, n });
    return { rows: decodeWindow(buf), ms: performance.now() - t };
  }
  async ids(viewId: number, start: number, end: number) {
    return (await this.invoke)<number[]>("library_ids", { viewId, start, end });
  }
  async follow(fromView: number, toView: number, at: number[]) {
    return (await this.invoke)<number[]>("library_follow", { fromView, toView, at });
  }
  onChanged(fn: () => void) {
    void import("@tauri-apps/api/event").then(({ listen }) => listen("library-changed", () => fn()));
  }
}

class WorkerBackend implements Backend {
  private worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  readonly ready: Promise<{ count: number; genMs: number; rankMs: number }>;
  private id = 0;
  private waits = new Map<number, (m: WorkerResponse) => void>();

  constructor() {
    this.ready = new Promise((resolve) => {
      this.worker.addEventListener("message", (e: MessageEvent<WorkerResponse>) => {
        const m = e.data;
        if (m.t === "ready") return resolve(m);
        const key = m.t === "view" ? m.qid : m.rid;
        this.waits.get(key)?.(m);
        this.waits.delete(key);
      });
    });
    this.post({ t: "init", seed: 20261201, count: 100_000 });
  }
  private post(m: WorkerRequest) {
    this.worker.postMessage(m);
  }
  private wait<T extends WorkerResponse>(id: number) {
    return new Promise<T>((r) => this.waits.set(id, r as (m: WorkerResponse) => void));
  }
  async query(q: ViewQuery, blockStart: number, n: number) {
    const qid = ++this.id;
    const p = this.wait<Extract<WorkerResponse, { t: "view" }>>(qid);
    this.post({ t: "query", qid, query: q, blockStart, n });
    return p;
  }
  async rows(viewId: number, start: number, n: number) {
    const rid = ++this.id;
    const p = this.wait<Extract<WorkerResponse, { t: "rows" }>>(rid);
    this.post({ t: "rows", rid, viewId, start, n });
    return p;
  }
  async ids(viewId: number, start: number, end: number) {
    const rid = ++this.id;
    const p = this.wait<Extract<WorkerResponse, { t: "ids" }>>(rid);
    this.post({ t: "ids", rid, viewId, start, end });
    return (await p).ids;
  }
  async follow(from: number, to: number, at: number[]) {
    const rid = ++this.id;
    const p = this.wait<Extract<WorkerResponse, { t: "ids" }>>(rid);
    this.post({ t: "follow", rid, from, to, at });
    return (await p).ids;
  }
  onChanged() {}
}

class LibraryClient {
  private backend: Backend = usingRealLibrary ? new TauriBackend() : new WorkerBackend();
  readonly ready = this.backend.ready;
  private qid = 0;
  private viewId = 0;
  private blocks = new Map<number, (TrackRow | undefined)[]>();
  private inflight = new Set<number>();
  private listeners = new Set<() => void>();
  private changeListeners = new Set<() => void>();
  readonly fetchSamples: FetchSample[] = [];
  private version = 0;
  /** Last applied view (bench reads sort / filter timings from it). */
  lastView: ViewInfo | null = null;
  /** Changes whenever rows arrive; for useSyncExternalStore. */
  readonly getVersion = () => this.version;
  private changed = 0;
  /** Changes whenever the library content changes (scan); views re-query on it. */
  readonly getChanged = () => this.changed;

  constructor() {
    this.backend.onChanged(() => {
      this.changed++;
      this.changeListeners.forEach((l) => l());
    });
  }

  /** Resolves with the new view, or null if a newer query superseded it (stale results are dropped).
      `nearIndex`: the row the user is looking at; its block comes back with the view.
      `marks`: rows of the view shown now (focus, Shift anchor) to find again in the new one. */
  async query(q: ViewQuery, nearIndex = 0, marks?: () => number[]): Promise<ViewInfo | null> {
    const qid = ++this.qid;
    const m = await this.backend.query(q, Math.floor(Math.max(0, nearIndex) / BLOCK) * BLOCK, BLOCK);
    if (qid !== this.qid) return null;
    const at = marks?.() ?? [];
    const found = at.some((i) => i >= 0) ? Array.from(await this.backend.follow(this.viewId, m.viewId, at)) : undefined;
    if (qid !== this.qid) return null;
    const info: ViewInfo = { viewId: m.viewId, count: m.count, total: m.total, ms: m.ms, sortMs: m.sortMs, filterMs: m.filterMs, sortCached: m.sortCached, groups: m.groups, groupAlbums: m.groupAlbums, marks: found };
    this.viewId = m.viewId;
    this.lastView = info;
    this.blocks.clear();
    this.inflight.clear();
    if (m.rows.length) this.blocks.set(m.rowsStart / BLOCK, m.rows);
    this.version++;
    return info;
  }

  getRow(index: number): TrackRow | undefined {
    const b = this.blocks.get(Math.floor(index / BLOCK));
    return b?.[index % BLOCK];
  }

  /** Make sure rows [start, end] are loaded, plus one block ahead in the scroll direction. */
  ensure(start: number, end: number, count: number, direction: "forward" | "backward" | null) {
    if (!this.viewId || count === 0) return;
    const first = Math.floor(Math.max(0, start) / BLOCK);
    const last = Math.floor(Math.min(count - 1, end) / BLOCK);
    const want: number[] = [];
    for (let b = first; b <= last; b++) want.push(b);
    if (direction === "forward" && (last + 1) * BLOCK < count) want.push(last + 1);
    if (direction === "backward" && first > 0) want.push(first - 1);
    for (const b of want) {
      if (this.blocks.has(b)) {
        const rows = this.blocks.get(b)!; // refresh recency
        this.blocks.delete(b);
        this.blocks.set(b, rows);
        continue;
      }
      if (this.inflight.has(b)) continue;
      this.inflight.add(b);
      const viewId = this.viewId;
      const sentAt = performance.now();
      void this.backend.rows(viewId, b * BLOCK, BLOCK).then((r) => {
        if (viewId !== this.viewId) return;
        this.inflight.delete(b);
        this.blocks.set(b, r.rows);
        if (this.blocks.size > MAX_BLOCKS) this.blocks.delete(this.blocks.keys().next().value!);
        this.version++;
        this.fetchSamples.push({ roundTrip: performance.now() - sentAt, worker: r.ms });
        this.listeners.forEach((l) => l());
      });
    }
  }

  /** A loaded row by track id (favorite toggles decide from the rows they can see). */
  peek(id: number): TrackRow | undefined {
    for (const b of this.blocks.values()) {
      const r = b.find((x) => x?.id === id);
      if (r) return r;
    }
    return undefined;
  }

  /** Track ids for a view range (selection ranges over rows that may not be loaded). */
  ids(start: number, end: number): Promise<number[]> {
    return this.backend.ids(this.viewId, start, end).then((a) => Array.from(a));
  }

  readonly subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  readonly subscribeChanged = (fn: () => void) => {
    this.changeListeners.add(fn);
    return () => {
      this.changeListeners.delete(fn);
    };
  };
}

// One client per page, even if a module is loaded twice (HMR, dynamic import).
const g = globalThis as unknown as { __xcmpLibrary?: LibraryClient };
export const library = () => (g.__xcmpLibrary ??= new LibraryClient());
export type { LibraryClient };
