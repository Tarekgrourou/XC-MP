// Browse hub (1.1 Stage B, CR-03): summary and chip counts, Artists / Genres / Decades groups, album heads for
// Songs › Grouped, and a track's genres (Go to genre, CR-12). The Rust side (browse.rs) does the work.
import { usingRealLibrary } from "./client";

const invoke = <T>(cmd: string, args?: Record<string, unknown>) =>
  import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));

export type Quality = 0 | 1 | 2 | 3;
export type GroupKind = "artists" | "genres" | "decades";
export type GroupSort = "name" | "tracks" | "albums" | "artists" | "length" | "plays" | "lastPlayed";

export interface BrowseSummary {
  /** tracks per chip: all, lossless, hi-res, lossy */
  chips: [number, number, number, number];
  tracks: number;
  durationMs: number;
  artists: number;
  genres: number;
  decades: number;
  totalPlays: number;
}

export interface GroupRow {
  /** artist id (0 = Unknown artist), genre id (0 = No genre tag) or decade (-1 = unknown year) */
  key: number;
  name?: string;
  tracks: number;
  durationMs: number;
  albums: number;
  artists: number;
  plays: number;
  lastPlayed?: number;
  /** first album ids of the strip, in strip order */
  strip: number[];
}

/** Genre or decade page header (CR-10): the group's row over all qualities, the library's track count, album years. */
export interface GroupPage extends GroupRow {
  libraryTracks: number;
  /** Quality dropdown on Songs: the group's tracks per class (all, lossless, hi-res, lossy) */
  qualityCounts: [number, number, number, number];
  yearFrom?: number;
  yearTo?: number;
}

export interface GroupsView {
  rows: GroupRow[];
  tracks: number;
  ms: number;
}

interface AlbumHead {
  id: number;
  title?: string;
  artist?: string;
  artistId?: number;
  year?: number;
  tracks: number;
  /** highest disc number, at least 1 (as AlbumDetail) */
  discs: number;
  durationMs: number;
  format?: string;
}

export interface GenreRef {
  id: number;
  name: string;
}

const EMPTY_SUMMARY: BrowseSummary = { chips: [0, 0, 0, 0], tracks: 0, durationMs: 0, artists: 0, genres: 0, decades: 0, totalPlays: 0 };

export const browse = {
  summary: (quality: Quality) => (usingRealLibrary ? invoke<BrowseSummary>("browse_summary", { quality }) : Promise.resolve(EMPTY_SUMMARY)),
  groups: (kind: GroupKind, quality: Quality, sort: GroupSort, dir: 1 | -1, filter: string) =>
    usingRealLibrary ? invoke<GroupsView>("browse_groups", { kind, quality, sort, dir, filter }) : Promise.resolve<GroupsView>({ rows: [], tracks: 0, ms: 0 }),
  group: (kind: GroupKind, key: number) => (usingRealLibrary ? invoke<GroupPage | null>("browse_group", { kind, key }) : Promise.resolve(null)),
  trackGenres: (trackId: number) => (usingRealLibrary ? invoke<GenreRef[]>("track_genres", { trackId }) : Promise.resolve<GenreRef[]>([])),
};

// ---------- album heads: fetched in batches for the groups on screen, cached until the library changes ----------

const heads = new Map<number, AlbumHead>();
const pending = new Set<number>();
let queued: number[] = [];
let headVersion = 0;
/** grows when the library changed */
let era = 0;
const headListeners = new Set<() => void>();

export const albumHeads = {
  get: (id: number) => heads.get(id),
  /** Ask for heads of these albums (no-op for ones cached or on their way). */
  want(ids: number[]) {
    if (!usingRealLibrary) return;
    for (const id of ids) if (id > 0 && !heads.has(id) && !pending.has(id)) (pending.add(id), queued.push(id));
    if (!queued.length) return;
    const batch = queued;
    queued = [];
    const asked = era;
    void invoke<AlbumHead[]>("album_heads", { ids: batch }).then((list) => {
      if (asked !== era) return; // from before the library changed: asked again since
      for (const h of list) heads.set(h.id, h);
      for (const id of batch) pending.delete(id);
      headVersion++;
      headListeners.forEach((l) => l());
    });
  },
  clear() {
    era++;
    heads.clear();
    pending.clear();
    headVersion++;
    headListeners.forEach((l) => l());
  },
  subscribe: (l: () => void) => (headListeners.add(l), () => void headListeners.delete(l)),
  getVersion: () => headVersion,
};
