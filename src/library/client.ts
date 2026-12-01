// Main-thread side of the library: one view at a time, rows cached in 200-row blocks,
// one block prefetched ahead in the scroll direction. Records fetch timings for the bench.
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
}

export interface FetchSample {
  /** request → rows applied on the main thread */
  roundTrip: number;
  /** time spent building the rows inside the worker */
  worker: number;
}

class LibraryClient {
  private worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  readonly ready: Promise<{ count: number; genMs: number; rankMs: number }>;
  private qid = 0;
  private rid = 0;
  private queries = new Map<number, (v: ViewInfo | null) => void>();
  private idWaits = new Map<number, (ids: Int32Array) => void>();
  private sent = new Map<number, number>(); // rid → send time
  private viewId = 0;
  private blocks = new Map<number, TrackRow[]>();
  private inflight = new Set<number>();
  private listeners = new Set<() => void>();
  readonly fetchSamples: FetchSample[] = [];
  private version = 0;
  /** Last applied view (bench reads worker sort / filter timings from it). */
  lastView: ViewInfo | null = null;
  /** Changes whenever rows arrive; for useSyncExternalStore. */
  readonly getVersion = () => this.version;

  constructor() {
    this.ready = new Promise((resolve) => {
      this.worker.addEventListener("message", (e: MessageEvent<WorkerResponse>) => {
        const m = e.data;
        if (m.t === "ready") resolve(m);
        else if (m.t === "view") this.onView(m);
        else if (m.t === "rows") this.onRows(m);
        else if (m.t === "ids") {
          this.idWaits.get(m.rid)?.(m.ids);
          this.idWaits.delete(m.rid);
        }
      });
    });
    this.send({ t: "init", seed: 20261201, count: 100_000 });
  }

  private send(m: WorkerRequest) {
    this.worker.postMessage(m);
  }

  /** Resolves with the new view, or null if a newer query superseded it (stale results are dropped). */
  /** `nearIndex`: the row the user is looking at; its block comes back with the view. */
  query(q: ViewQuery, nearIndex = 0): Promise<ViewInfo | null> {
    const qid = ++this.qid;
    return new Promise((resolve) => {
      this.queries.set(qid, resolve);
      this.send({ t: "query", qid, query: q, blockStart: Math.floor(Math.max(0, nearIndex) / BLOCK) * BLOCK, n: BLOCK });
    });
  }

  private onView(m: Extract<WorkerResponse, { t: "view" }>) {
    const resolve = this.queries.get(m.qid);
    this.queries.delete(m.qid);
    if (!resolve) return;
    if (m.qid !== this.qid) return resolve(null);
    this.viewId = m.viewId;
    this.lastView = { viewId: m.viewId, count: m.count, total: m.total, ms: m.ms, sortMs: m.sortMs, filterMs: m.filterMs, sortCached: m.sortCached };
    this.blocks.clear();
    this.inflight.clear();
    if (m.rows.length) this.blocks.set(m.rowsStart / BLOCK, m.rows);
    this.version++;
    resolve({ viewId: m.viewId, count: m.count, total: m.total, ms: m.ms, sortMs: m.sortMs, filterMs: m.filterMs, sortCached: m.sortCached });
  }

  private onRows(m: Extract<WorkerResponse, { t: "rows" }>) {
    const sentAt = this.sent.get(m.rid);
    this.sent.delete(m.rid);
    if (m.viewId !== this.viewId) return;
    const b = m.start / BLOCK;
    this.inflight.delete(b);
    this.blocks.set(b, m.rows);
    if (this.blocks.size > MAX_BLOCKS) this.blocks.delete(this.blocks.keys().next().value!);
    this.version++;
    if (sentAt !== undefined) this.fetchSamples.push({ roundTrip: performance.now() - sentAt, worker: m.ms });
    this.listeners.forEach((l) => l());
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
        // refresh recency
        const rows = this.blocks.get(b)!;
        this.blocks.delete(b);
        this.blocks.set(b, rows);
        continue;
      }
      if (this.inflight.has(b)) continue;
      this.inflight.add(b);
      const rid = ++this.rid;
      this.sent.set(rid, performance.now());
      this.send({ t: "rows", rid, viewId: this.viewId, start: b * BLOCK, n: BLOCK });
    }
  }

  /** Track ids for a view range (selection ranges over rows that may not be loaded). */
  ids(start: number, end: number): Promise<Int32Array> {
    const rid = ++this.rid;
    return new Promise((resolve) => {
      this.idWaits.set(rid, resolve);
      this.send({ t: "ids", rid, viewId: this.viewId, start, end });
    });
  }

  readonly subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
}

// One client (and one worker) per page, even if a module is loaded twice (HMR, dynamic import).
const g = globalThis as unknown as { __xcmpLibrary?: LibraryClient };
export const library = () => (g.__xcmpLibrary ??= new LibraryClient());
export type { LibraryClient };
