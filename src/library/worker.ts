/// <reference lib="webworker" />
// Library worker (Stage 2 mock backend). Owns the 100k-row library; the UI only asks for counts and row windows.
import { fold, generateLibrary, type Library } from "./generate";
import type { SortKey, SortSpec, TrackRow, ViewQuery, WorkerRequest, WorkerResponse } from "./types";

declare const self: DedicatedWorkerGlobalScope;

let lib: Library;
let titleFold: string[];
let artistFold: string[];
let albumFold: string[];
const rank: Partial<Record<"title" | "artist" | "album", Int32Array>> = {};
const sortCache = new Map<string, Int32Array>();
const views = new Map<number, Int32Array>();
let nextView = 1;

const post = (m: WorkerResponse, transfer: Transferable[] = []) => self.postMessage(m, transfer);
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Rank of each string in collation order; equal strings share a rank. Sorting only distinct strings keeps this cheap. */
function ranks(strings: string[]): Int32Array {
  const distinct = [...new Set(strings)].sort(collator.compare);
  const r = new Map<string, number>();
  let k = 0;
  for (let i = 0; i < distinct.length; i++) {
    if (i > 0 && collator.compare(distinct[i - 1], distinct[i]) !== 0) k++;
    r.set(distinct[i], k);
  }
  const out = new Int32Array(strings.length);
  for (let i = 0; i < strings.length; i++) out[i] = r.get(strings[i])!;
  return out;
}

function init(count: number, seed: number) {
  const t0 = performance.now();
  lib = generateLibrary(count, seed);
  const t1 = performance.now();
  titleFold = lib.titles.map(fold);
  artistFold = lib.artists.map(fold);
  albumFold = lib.albums.map(fold);
  rank.title = ranks(lib.titles);
  rank.artist = ranks(lib.artists);
  rank.album = ranks(lib.albums);
  const t2 = performance.now();
  post({ t: "ready", count: lib.n, genMs: t1 - t0, rankMs: t2 - t1 });
}

const MISSING = 0x7fffffff;

/** Primary key per track for a sort column; MISSING sorts last in both directions. */
function primary(key: SortKey): Int32Array {
  const n = lib.n;
  const p = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const al = lib.trackAlbum[i];
    switch (key) {
      case "title": p[i] = rank.title![i]; break;
      case "artist": p[i] = rank.artist![lib.trackArtist[i]]; break;
      case "album": p[i] = al < 0 ? MISSING : rank.album![al]; break;
      case "year": p[i] = lib.year[i] || MISSING; break;
      case "duration": p[i] = lib.duration[i]; break;
      case "format": p[i] = lib.format[i] || MISSING; break;
    }
  }
  return p;
}

function sorted(spec: SortSpec): { perm: Int32Array; cached: boolean } {
  const cacheKey = `${spec.key}:${spec.dir}`;
  const hit = sortCache.get(cacheKey);
  if (hit) return { perm: hit, cached: true };
  const P = primary(spec.key);
  const AR = rank.artist!;
  const ALR = rank.album!;
  const { trackArtist: TA, trackAlbum: TL, disc: D, trackNo: T } = lib;
  const albumRank = (i: number) => (TL[i] < 0 ? MISSING : ALR[TL[i]]);
  const dir = spec.dir;
  const perm = new Int32Array(lib.n);
  for (let i = 0; i < perm.length; i++) perm[i] = i;
  // Stable tie-breaks (always ascending): artist → album → disc → track → id.
  perm.sort((a, b) => {
    const pa = P[a];
    const pb = P[b];
    if (pa !== pb) {
      if (pa === MISSING) return 1;
      if (pb === MISSING) return -1;
      return (pa - pb) * dir;
    }
    return (
      AR[TA[a]] - AR[TA[b]] || albumRank(a) - albumRank(b) || D[a] - D[b] || T[a] - T[b] || a - b
    );
  });
  sortCache.set(cacheKey, perm);
  return { perm, cached: false };
}

function filtered(perm: Int32Array, text: string): Int32Array {
  const tokens = fold(text).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return perm;
  // Per token: which artists / albums match (few thousand checks), then one pass over the rows.
  const artistHit = tokens.map((t) => Uint8Array.from(artistFold, (s) => (s.includes(t) ? 1 : 0)));
  const albumHit = tokens.map((t) => Uint8Array.from(albumFold, (s) => (s.includes(t) ? 1 : 0)));
  const out = new Int32Array(perm.length);
  let k = 0;
  const { trackArtist: TA, trackAlbum: TL } = lib;
  outer: for (let j = 0; j < perm.length; j++) {
    const i = perm[j];
    for (let x = 0; x < tokens.length; x++) {
      if (artistHit[x][TA[i]] || (TL[i] >= 0 && albumHit[x][TL[i]]) || titleFold[i].includes(tokens[x])) continue;
      continue outer;
    }
    out[k++] = i;
  }
  return out.slice(0, k);
}

function query(qid: number, q: ViewQuery, blockStart: number, n: number) {
  const t0 = performance.now();
  const { perm, cached } = sorted(q.sort);
  const t1 = performance.now();
  const view = filtered(perm, q.filter);
  const t2 = performance.now();
  const viewId = nextView++;
  views.set(viewId, view);
  if (views.size > 4) views.delete(views.keys().next().value!);
  // The first rows ride along with the view, so a new sort / filter paints after one round trip.
  const rowsStart = blockStart < view.length ? blockStart : Math.max(0, Math.floor((view.length - 1) / n) * n);
  const first = buildRows(view, rowsStart, n);
  post({ t: "view", qid, viewId, count: view.length, total: lib.n, ms: t2 - t0, sortMs: t1 - t0, filterMs: t2 - t1, sortCached: cached, rowsStart, rows: first });
}

function buildRows(view: Int32Array | undefined, start: number, n: number): TrackRow[] {
  const out: TrackRow[] = [];
  if (view) {
    const end = Math.min(view.length, start + n);
    for (let j = start; j < end; j++) {
      const i = view[j];
      const al = lib.trackAlbum[i];
      const row: TrackRow = {
        id: i,
        title: lib.titles[i],
        artist: lib.artists[lib.trackArtist[i]],
        durationSec: lib.duration[i],
        favorite: lib.favorite[i] === 1,
        missing: lib.missing[i] === 1,
      };
      if (al >= 0) row.album = lib.albums[al];
      if (lib.year[i]) row.year = lib.year[i];
      if (lib.format[i]) row.format = lib.formats[lib.format[i]];
      out.push(row);
    }
  }
  return out;
}

function rows(rid: number, viewId: number, start: number, n: number) {
  const t0 = performance.now();
  const out = buildRows(views.get(viewId), start, n);
  post({ t: "rows", rid, viewId, start, rows: out, ms: performance.now() - t0 });
}

function ids(rid: number, viewId: number, start: number, end: number) {
  const view = views.get(viewId);
  const slice = view ? view.slice(Math.max(0, start), Math.min(view.length, end)) : new Int32Array(0);
  post({ t: "ids", rid, ids: slice }, [slice.buffer]);
}

/** Library::follow: where rows of one view are in another, -1 = not in it. */
function follow(rid: number, from: number, to: number, at: number[]) {
  const a = views.get(from);
  const b = views.get(to);
  const out = Int32Array.from(at, (i) => (a && b && i >= 0 && i < a.length ? b.indexOf(a[i]) : -1));
  post({ t: "ids", rid, ids: out }, [out.buffer]);
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const m = e.data;
  if (m.t === "init") init(m.count, m.seed);
  else if (m.t === "query") query(m.qid, m.query, m.blockStart, m.n);
  else if (m.t === "rows") rows(m.rid, m.viewId, m.start, m.n);
  else if (m.t === "follow") follow(m.rid, m.from, m.to, m.at);
  else if (m.t === "ids") ids(m.rid, m.viewId, m.start, m.end);
};
