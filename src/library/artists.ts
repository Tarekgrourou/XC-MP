// Artists (Stage 5C): album-artist directory views, rows and artist detail. The Rust side does the work.
import { usingRealLibrary } from "./client";
import type { AlbumRow, RailEntry } from "./albums";
import type { TrackRow } from "./types";

const invoke = <T>(cmd: string, args?: Record<string, unknown>) =>
  import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));

export type ArtistSortKey = "name" | "plays" | "recent" | "added";

export interface ArtistRow {
  id: number;
  name: string;
  albums: number;
  tracks: number;
  plays: number;
  /** in Favorites (5D) */
  favorite: boolean;
}

export interface ArtistView {
  viewId: number;
  count: number;
  total: number;
  ms: number;
  rail: RailEntry[];
  rowsStart: number;
  rows: ArtistRow[];
}

export interface ArtistDetail {
  id: number;
  name: string;
  /** own albums (album artist), oldest first; may be empty for featured-only artists */
  albums: AlbumRow[];
  tracks: number;
  /** "top": by plays · "tracks": no play history yet, first 10 in album order */
  listKind: "top" | "tracks";
  list: TrackRow[];
  favorite: boolean;
}

export const artists = {
  available: usingRealLibrary,
  query: (sort: ArtistSortKey, dir: 1 | -1, filter: string, blockStart: number, n: number) =>
    invoke<ArtistView>("artists_query", { sort, dir, filter, blockStart, n }),
  rows: (viewId: number, start: number, n: number) => invoke<(ArtistRow | null)[]>("artists_rows", { viewId, start, n }).then((rows) => rows.map((r) => r ?? undefined)),
  detail: (id: number) => invoke<ArtistDetail | null>("artist_detail", { id }),
  albums: (id: number) => invoke<AlbumRow[]>("artist_albums", { id }),
};
