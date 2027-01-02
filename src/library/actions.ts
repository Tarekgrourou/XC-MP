// Library commands added in Stage 5A (properties, reveal, missing files, relink, search, group playback).
// The frontend only sends commands; the Rust side does the work (CLAUDE.md).
import { usingRealLibrary } from "./client";
import { act } from "./player";
import type { TrackRow } from "./types";

const invoke = <T>(cmd: string, args?: Record<string, unknown>) =>
  import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));

export interface Properties {
  id: number;
  path: string;
  size: number;
  modified: number;
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  albumArtist?: string | null;
  year?: number | null;
  genre?: string | null;
  disc?: number | null;
  trackNo?: number | null;
  durationMs?: number | null;
  codec?: string | null;
  sampleRate?: number | null;
  bitDepth?: number | null;
  bitrate?: number | null;
  addedAt: number;
  plays: number;
  lastPlayed?: number | null;
  missing: boolean;
  unsupported: boolean;
}

export interface MissingTrack {
  id: number;
  title: string;
  artist?: string | null;
  path: string;
}

export interface NamedHit {
  id: number;
  name: string;
  sub?: string;
  year?: number;
  count: number;
  /** artists: track count (1.3-Q) */
  tracks?: number;
  rank: number;
}

/** 1.4 N16 */
export interface GenreHit {
  id: number;
  name: string;
  tracks: number;
  albums: number;
}

type TopHit = { kind: "artist" | "album"; item: NamedHit } | { kind: "track"; item: TrackRow } | { kind: "genre"; item: GenreHit };

export interface SearchResult {
  query: string;
  ms: number;
  top: TopHit | null;
  artists: NamedHit[];
  albums: NamedHit[];
  tracks: TrackRow[];
  trackRanks: number[];
  trackTotal: number;
  /** how many artists match */
  artistTotal: number;
  genres: GenreHit[];
}

export type GroupMode = "play" | "shuffle" | "next" | "queue";
export type GroupKind = "album" | "artist" | "playlist" | "smart" | "favorites" | "albumArtist" | "genre" | "decade";

export const actions = {
  available: usingRealLibrary,
  properties: (id: number) => invoke<Properties | null>("library_properties", { id }),
  reveal: (id: number) => act(invoke<void>("library_reveal", { id })),
  missing: (limit: number) => invoke<MissingTrack[]>("library_missing", { limit }),
  relink: (id: number, path: string) => invoke<void>("library_relink", { id, path }),
  search: (query: string, perGroup: number) => invoke<SearchResult>("library_search", { query, perGroup }),
  shuffleView: (viewId: number, name: string) => act(invoke<void>("player_shuffle_view", { viewId, name })),
  /** Track ids of an album / artist / playlist / the favorites, in play order. Browse groups (1.1): "albumArtist"
      (CR-04 artist key), "genre", "decade", narrowed by the quality chip. */
  groupIds: (kind: GroupKind, id: number, quality = 0) => invoke<number[]>("group_track_ids", { kind, id, quality }),
  playGroup: (kind: GroupKind, id: number, name: string, mode: GroupMode, quality = 0) =>
    act(invoke<void>("player_play_group", { kind, id, name, mode, quality })),
};

/** Extensions offered by Locate… (formats the scanner reads). */
const AUDIO_EXTENSIONS = ["flac", "mp3", "m4a", "mp4", "aac", "wav", "aif", "aiff", "ogg", "oga"];

/** S-06 Locate…: pick the file's new location and relink it. "outside": the file is not under a library folder. */
export async function locateTrack(id: number, dialogTitle: string, filterName: string, oldPath?: string): Promise<"ok" | "cancel" | "outside" | "error"> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({
    title: dialogTitle,
    defaultPath: oldPath ? oldPath.replace(/[\\/][^\\/]*$/, "") : undefined,
    filters: [{ name: filterName, extensions: AUDIO_EXTENSIONS }],
  });
  if (typeof picked !== "string") return "cancel";
  try {
    await actions.relink(id, picked);
    return "ok";
  } catch (e) {
    return String(e).includes("outside-sources") ? "outside" : "error";
  }
}
