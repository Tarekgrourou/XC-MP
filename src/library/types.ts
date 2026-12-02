// Library view protocol. Stage 2 serves it from a Web Worker; Stage 3 moves it to Rust/SQLite
// (Rust keeps the sorted id list per view and fetches rows by id, so random index access never needs OFFSET).

export type SortKey =
  | "title" | "artist" | "album" | "year" | "duration" | "format"
  | "genre" | "bitrate" | "sampleRate" | "plays" | "added" | "lastPlayed" | "filename" | "path" | "size"
  /** artist → album → disc → track; no column shows a sort arrow */
  | "library";
export type SortDir = 1 | -1;

export interface SortSpec {
  key: SortKey;
  dir: SortDir;
}

export interface ViewQuery {
  sort: SortSpec;
  /** Raw filter text; folded (lowercase, accent-free) in the backend. */
  filter: string;
  /** S-09 "Hide unavailable": leave out tracks whose source is offline. */
  hideUnavailable?: boolean;
  /** Favorites → Tracks (5D) */
  scope?: "favorites";
}

/** One row as the UI needs it. Optional fields are absent when the library does not have them. */
export interface TrackRow {
  id: number;
  title: string;
  artist?: string;
  album?: string;
  year?: number;
  durationSec: number;
  /** Quality badge text, absent when the format is unknown (D-04). */
  format?: string;
  favorite: boolean;
  missing: boolean;
  genre?: string;
  /** kbps, absent when unknown */
  bitrate?: number;
  /** Hz, absent when unknown */
  sampleRate?: number;
  plays?: number;
  /** ms since epoch */
  addedAt?: number;
  lastPlayed?: number;
  /** bytes */
  size?: number;
  path?: string;
  /** library album id (Go to album) */
  albumId?: number;
  /** first credited artist (Go to artist) */
  artistId?: number;
  /** Known audio extension the app can't play (S-07); `format` then holds the format name from the extension. */
  unsupported?: boolean;
  /** The track's source is offline (S-09). */
  offline?: boolean;
}

export type WorkerRequest =
  | { t: "init"; seed: number; count: number }
  | { t: "query"; qid: number; query: ViewQuery; /** block start whose rows come back with the view */ blockStart: number; n: number }
  | { t: "rows"; rid: number; viewId: number; start: number; n: number }
  | { t: "ids"; rid: number; viewId: number; start: number; end: number };

export type WorkerResponse =
  | { t: "ready"; count: number; genMs: number; rankMs: number }
  | { t: "view"; qid: number; viewId: number; count: number; total: number; ms: number; sortMs: number; filterMs: number; sortCached: boolean; rowsStart: number; rows: TrackRow[] }
  | { t: "rows"; rid: number; viewId: number; start: number; rows: TrackRow[]; ms: number }
  | { t: "ids"; rid: number; ids: Int32Array };
