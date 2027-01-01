// Library view protocol. Stage 2 serves it from a Web Worker; Stage 3 moves it to Rust/SQLite
// (Rust keeps the sorted id list per view and fetches rows by id, so random index access never needs OFFSET).

export type SortKey =
  | "title" | "artist" | "album" | "year" | "duration" | "format"
  | "genre" | "bitrate" | "sampleRate" | "plays" | "added" | "lastPlayed" | "filename" | "path" | "size"
  /** 1.1 (CR-08): stars; unrated last in both directions */
  | "rating"
  /** artist → album → disc → track; no column shows a sort arrow */
  | "library"
  /** Browse › Songs grouped (CR-03): album artist → album → disc → track */
  | "albumArtist";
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
  /** Browse › Songs (CR-03): album groups; sort key albumArtist, album or year */
  grouped?: boolean;
  narrow?: Narrow;
}

/** Browse narrowing (CR-03). quality: 0 all · 1 lossless · 2 hi-res · 3 lossy. genre 0 = no genre tag; decade -1 = unknown year. */
export interface Narrow {
  quality: 0 | 1 | 2 | 3;
  genre?: number;
  decade?: number;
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
  /** disc and track number from the tags, absent when the file has none (1.4 N14) */
  disc?: number;
  trackNo?: number;
  /** 1.1 (CR-08): 1–5 stars, absent when unrated */
  rating?: number;
}

export type WorkerRequest =
  | { t: "init"; seed: number; count: number }
  | { t: "query"; qid: number; query: ViewQuery; /** block start whose rows come back with the view */ blockStart: number; n: number }
  | { t: "rows"; rid: number; viewId: number; start: number; n: number }
  | { t: "ids"; rid: number; viewId: number; start: number; end: number }
  | { t: "follow"; rid: number; from: number; to: number; at: number[] };

export type WorkerResponse =
  | { t: "ready"; count: number; genMs: number; rankMs: number }
  | { t: "view"; qid: number; viewId: number; count: number; total: number; ms: number; sortMs: number; filterMs: number; sortCached: boolean; rowsStart: number; rows: TrackRow[] }
  | { t: "rows"; rid: number; viewId: number; start: number; rows: TrackRow[]; ms: number }
  | { t: "ids"; rid: number; ids: Int32Array };
