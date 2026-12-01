// Library commands added in Stage 5A (properties, reveal, missing files, relink, search, group playback).
// The frontend only sends commands; the Rust side does the work (CLAUDE.md).
import { usingRealLibrary } from "./client";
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
  rank: number;
}

export type TopHit = { kind: "artist" | "album"; item: NamedHit } | { kind: "track"; item: TrackRow };

export interface SearchResult {
  query: string;
  ms: number;
  top: TopHit | null;
  artists: NamedHit[];
  albums: NamedHit[];
  tracks: TrackRow[];
  trackRanks: number[];
  trackTotal: number;
}

export type GroupMode = "play" | "next" | "queue";

export const actions = {
  available: usingRealLibrary,
  properties: (id: number) => invoke<Properties | null>("library_properties", { id }),
  reveal: (id: number) => invoke<void>("library_reveal", { id }),
  missing: (limit: number) => invoke<MissingTrack[]>("library_missing", { limit }),
  relink: (id: number, path: string) => invoke<void>("library_relink", { id, path }),
  search: (query: string, perGroup: number) => invoke<SearchResult>("library_search", { query, perGroup }),
  shuffleView: (viewId: number, name: string) => invoke<void>("player_shuffle_view", { viewId, name }),
  playGroup: (kind: "album" | "artist", id: number, name: string, mode: GroupMode) =>
    invoke<void>("player_play_group", { kind, id, name, mode }),
};
