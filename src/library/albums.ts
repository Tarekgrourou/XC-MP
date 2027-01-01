// Albums (Stage 5B): album views, rows, detail and artwork URLs. The Rust side does the work.
import { useSyncExternalStore } from "react";
import { library, usingRealLibrary } from "./client";
import type { TrackRow } from "./types";

const invoke = <T>(cmd: string, args?: Record<string, unknown>) =>
  import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));

export type AlbumSortKey = "artist" | "title" | "year" | "added" | "lastPlayed" | "plays";
export type FormatFilter = "all" | "lossless" | "hiRes" | "lossy";
/** Genre (0 = No genre tag) or decade (-1 = Unknown year) page (CR-10). */
export type AlbumScope = { kind: "genre"; key: number } | { kind: "decade"; key: number };

export interface AlbumRow {
  id: number;
  /** 1.3-Q: the shared format is hi-res (List fills the badge) */
  hiRes?: boolean;
  title: string;
  artist?: string;
  artistId?: number;
  year?: number;
  tracks: number;
  durationSec: number;
  compilation: boolean;
  offline: boolean;
  /** in Favorites (5D) */
  favorite: boolean;
  /** List view (CR-05): format as plain text when every track shares it, the shared genre, source, first added (ms), plays */
  format?: string;
  genre?: string;
  sourceId: number;
  added: number;
  plays: number;
  /** 1.1 (CR-08): average of rated tracks, one decimal (display only); absent when none is rated */
  ratingAvg?: number;
  rated: number;
}

export interface RailEntry {
  label: string;
  index: number;
}

export interface AlbumView {
  viewId: number;
  count: number;
  total: number;
  /** Quality dropdown: albums of this scope and source per class (all, lossless, hi-res, lossy), whatever the active one */
  qualityCounts: [number, number, number, number];
  ms: number;
  railKind: "letters" | "decades" | "years" | "none";
  rail: RailEntry[];
  rowsStart: number;
  rows: AlbumRow[];
  /** where the albums asked for in `locate` are in this view, in that order */
  positions: (number | null)[];
}

/** TrackRow has the disc and track number. */
export type AlbumTrack = TrackRow;

export interface AlbumDetail extends AlbumRow {
  genre?: string;
  /** that genre's id: links to its page (CR-10) */
  genreId?: number;
  format?: string;
  mixedFormats: boolean;
  discs: number;
  missing: number;
  folder: string;
  tracksList: AlbumTrack[];
}

export const albums = {
  available: usingRealLibrary,
  query: (sort: AlbumSortKey, dir: 1 | -1, format: FormatFilter, source: number | null, blockStart: number, n: number, locate?: (number | null)[], scope?: AlbumScope) =>
    invoke<AlbumView>("albums_query", { sort, dir, format, source, blockStart, n, locate, scope }),
  rows: (viewId: number, start: number, n: number) => invoke<(AlbumRow | null)[]>("albums_rows", { viewId, start, n }).then((rows) => rows.map((r) => r ?? undefined)),
  /** a selection in a view (positions), or every album when positions is null: album ids and their tracks */
  selection: (viewId: number, positions: number[] | null) => invoke<{ albums: number[]; tracks: number[] }>("albums_selection", { viewId, positions }),
  /** where the album goes on, by the same rule as Home (1.4 N17); null: nothing to resume */
  resume: (id: number) => invoke<{ at: number; trackId: number; nextTitle: string } | null>("album_resume", { id }),
  detail: (id: number) => invoke<AlbumDetail | null>("album_detail", { id }),
};

// ---------- artwork ----------
// WebView2 serves custom schemes as http://<scheme>.localhost/.
const ART_BASE = navigator.userAgent.includes("Windows") ? "http://xcart.localhost/album/" : "xcart://localhost/album/";

/** Bumps when the library changes (a scan finished): images that were "not now" are asked for again. */
export function useArtVersion() {
  const client = library();
  return useSyncExternalStore(client.subscribeChanged, client.getChanged);
}

/** The id to ask artwork for: the track's album, or the track itself when it is a file outside the library (Open
 *  with: negative id). undefined: the track has no album. */
export const artIdOf = (t?: { id: number; albumId?: number } | null) => t?.albumId ?? (t && t.id < 0 ? t.id : undefined);

export const artUrl = (id: number, px: 256 | 512 | 600, version: number) => `${ART_BASE}${id}?s=${px}&v=${version}`;

// ---------- Home (1.1 CR-07) ----------
export interface Unfinished extends AlbumRow {
  /** 1-based position of the next track */
  at: number;
  /** the track itself: a missing file moves the places, not this */
  trackId: number;
  nextTitle: string;
  lastPlayed: number;
  /** distinct tracks played in the last 30 days (approx.) */
  heard: number;
  /** length of the tracks not played in the last 30 days */
  leftSec: number;
}
export type HomeRotation = TrackRow & { plays30: number };
export interface HomeData {
  ms: number;
  now: number;
  tracks: number;
  albums: number;
  artists: number;
  playsTotal: number;
  plays30: number;
  resume?: Unfinished;
  unfinished: Unfinished[];
  added: (AlbumRow & { when?: number })[];
  addedTotal: number;
  addedNewest: boolean;
  addedFileDate: boolean;
  scannedAt?: number;
  rediscover: (AlbumRow & { when?: number })[];
  rediscoverNever: boolean;
  rotation: HomeRotation[];
  /** 1.3 N8 Recently played: the last 8 different tracks, newest first (`at`: the latest play) */
  recent: (TrackRow & { at: number })[];
  newestAlbum?: number;
}
/** `tzMin`: Date.getTimezoneOffset(), for the local day of Rediscover's daily order. */
export const homeData = (tzMin: number) => invoke<HomeData>("home_data", { tzMin });
export const homeRediscoverRefresh = (tzMin: number) => invoke<void>("home_rediscover_refresh", { tzMin });
