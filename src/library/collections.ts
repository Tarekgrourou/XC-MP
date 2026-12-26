// Stage 5D: favorites (tracks, albums, artists), playlists and pins. App database only, never file tags.
// The backend owns the data; this module sends commands, shows the toast with Undo, and keeps a small override
// map so every cached row (table blocks, tracklists, shelves, the play bar) shows a change at once.
import { useSyncExternalStore } from "react";
import { decodeRows, decodeWindow, usingRealLibrary } from "./client";
import { act, pushInfoToast } from "./player";
import { t } from "../i18n";
import type { TrackRow } from "./types";
import type { AlbumRow } from "./albums";
import type { ArtistRow } from "./artists";

const invoke = <T,>(cmd: string, args?: Record<string, unknown>) => import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));

export type FavKind = "track" | "album" | "artist";

// ---------- change feed ----------
const over: Record<FavKind, Map<number, boolean>> = { track: new Map(), album: new Map(), artist: new Map() };
let favVersion = 0;
let playlistsVersion = 0;
let pinsVersion = 0;
/** 1.3 CR-27: any smart playlist created, edited, sorted or deleted */
let smartVersion = 0;
/** Playlist ids whose items changed (the open playlist page re-fetches its rows). */
let itemsChanged: { id: number; n: number } = { id: 0, n: 0 };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function applyFav(kind: FavKind, ids: number[], on: boolean[]) {
  ids.forEach((id, i) => over[kind].set(id, on[i]));
  favVersion++;
  emit();
}

let started = false;
function start() {
  if (started || !usingRealLibrary) return;
  started = true;
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen<{ what: string; detail: { kind?: FavKind; ids?: number[]; on?: boolean[]; id?: number; items?: boolean } | null }>("collections-changed", (e) => {
      const { what, detail } = e.payload;
      if (what === "favorites" && detail?.kind && detail.ids && detail.on) applyFav(detail.kind, detail.ids, detail.on);
      // 1.4-A restore: everything may have changed, no list of ids. What was set by hand this session no longer
      // overrides the rows: an item un-hearted earlier can be loved again now.
      else if (what === "all") {
        Object.values(over).forEach((m) => m.clear());
        favVersion++;
        playlistsVersion++;
        pinsVersion++;
        smartVersion++;
        emit();
      }
      else if (what === "playlists") {
        playlistsVersion++;
        if (detail?.items && detail.id) itemsChanged = { id: detail.id, n: itemsChanged.n + 1 };
        emit();
      } else if (what === "pins") {
        pinsVersion++;
        emit();
      } else if (what === "smart") {
        smartVersion++;
        emit();
      }
    }),
  );
}

const subscribe = (l: () => void) => {
  start();
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

// ---------- favorites ----------

/** Current state of a favorite: the latest change this session, else what the row says. */
export function isFav(kind: FavKind, id: number, base: boolean): boolean {
  return over[kind].get(id) ?? base;
}

/** Re-renders when any favorite changes; returns the current state of one item. */
export function useFav(kind: FavKind, id: number, base: boolean): boolean {
  useSyncExternalStore(subscribe, () => favVersion);
  return isFav(kind, id, base);
}

/** Any favorite change, outside React (the taskbar's ♥ button). */
export const subscribeFavorites = (l: () => void) => subscribe(l);

/** Re-renders on any favorite change (lists that read `isFav` per row). */
export const useFavVersion = () => useSyncExternalStore(subscribe, () => favVersion);

const TOAST: Record<FavKind, { on: Parameters<typeof t>[0]; off: Parameters<typeof t>[0] }> = {
  track: { on: "fav.added.tracks", off: "fav.removed.tracks" },
  album: { on: "fav.added.albums", off: "fav.removed.albums" },
  artist: { on: "fav.added.artists", off: "fav.removed.artists" },
};

/** Adds or removes favorites, then a toast with Undo (INTERACTION-PATTERNS: Favorite actions). */
export async function setFavorites(kind: FavKind, ids: number[], on: boolean) {
  if (!ids.length) return;
  const before = ids.map((id) => over[kind].get(id));
  applyFav(kind, ids, ids.map(() => on)); // at once; the backend event confirms
  if (!usingRealLibrary) return;
  let prev: (number | null)[];
  try {
    prev = await act(invoke<(number | null)[]>("fav_set", { kind, ids, on }));
  } catch {
    ids.forEach((id, i) => (before[i] === undefined ? over[kind].delete(id) : over[kind].set(id, before[i]!)));
    favVersion++;
    emit();
    return;
  }
  pushInfoToast({
    text: t(on ? TOAST[kind].on : TOAST[kind].off, { n: ids.length }),
    action: { label: t("toast.undo"), run: () => void act(invoke("fav_restore", { kind, ids, prev })) },
  });
}

/** F / the selection bar: if any item is off, all go on; else all go off. */
export function toggleFavorites(kind: FavKind, items: { id: number; favorite: boolean }[]) {
  const anyOff = items.some((r) => !isFav(kind, r.id, r.favorite));
  return setFavorites(kind, items.map((r) => r.id), anyOff);
}

export type RecentFav = ({ kind: "track" } & TrackRow) | ({ kind: "album" } & AlbumRow) | ({ kind: "artist" } & ArtistRow);

export interface FavOverview {
  tracks: number;
  albums: number;
  artists: number;
  durationSec: number;
  /** "Recently favorited": tracks, albums and artists together, newest first */
  recent: RecentFav[];
  /** "Most played favorites" */
  mostPlayed: TrackRow[];
  recentAlbums: AlbumRow[];
  recentArtists: ArtistRow[];
  mosaic: number[];
}

// ---------- Favorites 1.1 (CR-17, G6) ----------
export type LovedChip = "all" | "loved" | "five" | "fourUp" | "rated" | "notRated";
export type PlayFrom = "loved" | "lovedFourUp" | "five";
export interface ChipCounts {
  all: number;
  loved: number;
  five: number;
  fourUp: number;
  rated: number;
  notRated: number;
}
export interface FromTotals {
  tracks: number;
  durationSec: number;
}
export type LovedItem = ({ kind: "track"; at: number } & TrackRow) | ({ kind: "album"; at: number } & AlbumRow);
export interface FavSummary {
  loved: number;
  rated: number;
  /** loved ∪ rated tracks (the Loved & rated tab count) */
  all: number;
  /** All loved · Loved + 4★ and up · 5★ only */
  from: [FromTotals, FromTotals, FromTotals];
  /** artists of the loved tracks */
  lovedArtistsTotal: number;
  lastLovedAt?: number;
  /** tracks and albums loved in the last 7 days (CR-28 "N this week") */
  lovedWeek: number;
  mosaic: number[];
  topRated: TrackRow[];
  recentlyLoved: LovedItem[];
  lovedArtists: (ArtistRow & { loved: number })[];
}
export interface LovedView {
  viewId: number;
  count: number;
  total: number;
  rowsStart: number;
  rows: TrackRow[];
  counts: ChipCounts;
  /** [track id, loved-or-rated date] for every loved or rated track (any chip); undated tracks are absent.
   *  The flag is true when the date is the loved one, false for the rated one. Only when asked for (`withDates`). */
  dates?: [number, number, boolean][];
}

export type HabitsPeriod = "days7" | "days30" | "months12" | "year" | "all";
export interface HabitsTotals {
  listenMs: number;
  plays: number;
  tracks: number;
}
export interface Habits {
  ms: number;
  from?: number;
  to: number;
  days: number;
  now: HabitsTotals;
  prev?: HabitsTotals;
  newTracks: number;
  lovedPlays: number;
  /** [Mon = 0 … Sun][hour] */
  grid: number[][];
  topArtists: (ArtistRow & { playsIn: number })[];
  topAlbums: (AlbumRow & { playsIn: number })[];
  /** albums: albums in the library with a track of the genre (1.3 N12) */
  topGenres: { id: number; name: string; playsIn: number; albums: number }[];
  forgotten: (TrackRow & { last?: number })[];
  forgottenTotal: number;
}

export const favorites = {
  habits: (period: HabitsPeriod) => invoke<Habits>("habits", { period, tzMin: new Date().getTimezoneOffset() }),
  forgottenIds: () => invoke<number[]>("habits_forgotten_ids"),
  overview: () => invoke<FavOverview>("favorites_overview"),
  artists: () => invoke<ArtistRow[]>("favorite_artists"),
  summary: () => invoke<FavSummary>("favorites_summary"),
  /** `sort` null = loved or rated, newest first */
  loved: (chip: LovedChip, sort: { key: string; dir: 1 | -1 } | null, filter: string, blockStart: number, n: number, withDates: boolean) =>
    invoke<LovedView>("favorites_loved", { chip, sort, filter, blockStart, n, withDates }),
  rows: (viewId: number, start: number, n: number) => invoke<ArrayBuffer>("library_rows_bin", { viewId, start, n }).then(decodeWindow),
  ids: (viewId: number, start: number, end: number) => invoke<number[]>("library_ids", { viewId, start, end }),
  playIds: (from: PlayFrom) => invoke<number[]>("favorites_play_ids", { from }),
};

// ---------- playlists ----------

export interface PlaylistInfo {
  id: number;
  name: string;
  description?: string;
  tracks: number;
  durationSec: number;
  missing: number;
  createdAt: number;
  updatedAt: number;
  /** playback last started from this playlist (CR-06); absent = never */
  playedAt?: number;
  /** the first 4 different albums in playlist order (CR-06) */
  mosaic?: number[];
}

export type PlaylistRow = TrackRow & { pos: number };

export interface RemovedItem {
  pos: number;
  trackId: number;
  addedAt: number;
}

export const playlists = {
  list: () => invoke<PlaylistInfo[]>("playlists_list"),
  detail: (id: number) => invoke<PlaylistInfo | null>("playlist_detail", { id }),
  /** a row was played from the playlist's page: its "Last played" (Play / Shuffle are marked in Rust) */
  played: (id: number) => invoke<void>("playlist_played", { id }),
  /** compact binary rows (the scroll path, like All Music); positions are start + k */
  rows: (id: number, start: number, n: number) =>
    invoke<ArrayBuffer>("playlist_rows_bin", { id, start, n }).then((buf) => decodeRows(buf).map((r, k): PlaylistRow => ({ ...r, pos: start + k }))),
  create: (name: string, ids: number[]) => act(invoke<number>("playlist_create", { name, ids })),
  rename: (id: number, name: string, description?: string) => act(invoke<void>("playlist_rename", { id, name, description: description ?? null })),
  setDeleted: (id: number, deleted: boolean) => act(invoke<void>("playlist_delete", { id, deleted })),
  add: (id: number, ids: number[], at?: number) => act(invoke<number>("playlist_add", { id, ids, at: at ?? null })),
  remove: (id: number, positions: number[]) => act(invoke<RemovedItem[]>("playlist_remove", { id, positions })),
  restore: (id: number, items: RemovedItem[]) => act(invoke<void>("playlist_restore", { id, items })),
  move: (id: number, from: number[], to: number) => act(invoke<number>("playlist_move", { id, from, to })),
};

/** Re-renders when any playlist (or its items) changes. */
export const usePlaylistsVersion = () => useSyncExternalStore(subscribe, () => playlistsVersion);
export const usePlaylistItemsChanged = () => useSyncExternalStore(subscribe, () => itemsChanged);

// ---------- pins ----------

export interface PinInfo {
  /** genre: 0 = No genre tag · decade: first year, -1 = Unknown year (their names are the UI's: `name` is empty) */
  kind: "album" | "artist" | "playlist" | "smart" | "genre" | "decade";
  id: number;
  name: string;
  sub?: string;
}

export const pins = {
  list: () => invoke<PinInfo[]>("pins_list"),
  set: (kind: PinInfo["kind"], id: number, on: boolean) => act(invoke<void>("pin_set", { kind, id, on })),
  reorder: (order: [PinInfo["kind"], number][]) => act(invoke<void>("pins_reorder", { order })),
};

export const usePinsVersion = () => useSyncExternalStore(subscribe, () => pinsVersion);
export const useSmartVersion = () => useSyncExternalStore(subscribe, () => smartVersion);
