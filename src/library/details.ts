// CR-09 detail pages (Stage D): the facts beside the Album, Artist and Playlist lists, the artist's split
// discography and all-tracks order, and playlist sorts other than Custom order. Rust owns the data.
import { decodeRows } from "./client";
import type { TrackRow } from "./types";
import type { AlbumRow } from "./albums";
import type { PlaylistRow } from "./collections";

const invoke = <T,>(cmd: string, args?: Record<string, unknown>) => import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));

export interface PlaylistRef {
  id: number;
  name: string;
}

export interface AlbumExtra {
  label?: string;
  comment?: string;
  releaseType?: string;
  /** shared by every track, else absent */
  bitDepth?: number;
  sampleRate?: number;
  size: number;
  added: number;
  plays: number;
  /** 1-based place among albums by plays (only when played) */
  rank?: number;
  lastPlayed?: number;
  playedTracks: number;
  rated: number;
  ratingAvg?: number;
  playlists: PlaylistRef[];
  /** other albums by the album artist, then albums the artist appears on */
  more: AlbumRow[];
  /** 1.3 (N2): other versions of this release, oldest first */
  versions: AlbumVersion[];
  /** 1.3 (N3): files with at least one problem */
  problemsCount: number;
}

/** 1.3 (N2): an album row plus its edition label ("Deluxe Edition"); no label → format · year in the UI. */
export interface AlbumVersion extends AlbumRow {
  label?: string;
  /** the album's folder names a vinyl rip */
  vinyl: boolean;
}

export type FileProblem = "noGenre" | "noTrackNo" | "noYear" | "noAlbumArtist" | "missingArtwork" | "unsupported" | "missing";

/** 1.3 (N3): one Album › Files row (read-only). */
export interface AlbumFile {
  trackId: number;
  path: string;
  codec?: string;
  sampleRate?: number;
  bitDepth?: number;
  /** kbps */
  bitrate?: number;
  size: number;
  problems: FileProblem[];
}

export interface FormatCount {
  format: string;
  albums: number;
}

export interface ArtistExtra {
  /** newest first */
  albums: AlbumRow[];
  eps: AlbumRow[];
  appears: AlbumRow[];
  tracks: number;
  durationSec: number;
  yearFrom?: number;
  yearTo?: number;
  genres: string[];
  plays: number;
  rank?: number;
  lastPlayed?: number;
  mostPlayed?: AlbumRow;
  favorites: number;
  formats: FormatCount[];
  firstAdded?: number;
  folder?: string;
  /** top 10 tracks by plays (empty with no play history) */
  top: TrackRow[];
}

export interface ArtistCount {
  id?: number;
  name: string;
  tracks: number;
}

export interface PlaylistExtra {
  topArtists: ArtistCount[];
  hires: number;
  lossless: number;
  lossy: number;
  other: number;
  /** 1.3 N9: the most played track in the playlist (absent before its first play) */
  mostPlayed?: TrackRow & { plays: number };
}

export type TrackSort = "album" | "title" | "artist" | "albumTitle" | "added" | "plays" | "time";

export const details = {
  album: (id: number) => invoke<AlbumExtra | null>("album_extra", { id }),
  /** 1.3 (N3): Album › Files rows, disc and track order */
  albumFiles: (id: number) => invoke<AlbumFile[]>("album_files", { id }),
  artist: (id: number) => invoke<ArtistExtra | null>("artist_extra", { id }),
  /** every credited track id of the artist in the asked order */
  artistTracks: (id: number, sort: TrackSort, dir: 1 | -1) => invoke<number[]>("artist_tracks_sorted", { id, sort, dir }),
  /** compact rows for ids (the scroll path), in the given order */
  /** one entry per id: a track that is gone leaves a gap, not a shifted list */
  rows: (ids: number[]) =>
    invoke<ArrayBuffer>("tracks_rows_bin", { ids }).then((buf) => {
      const byId = new Map(decodeRows(buf).map((r) => [r.id, r]));
      return ids.map((id) => byId.get(id));
    }),
  playlist: (id: number) => invoke<PlaylistExtra>("playlist_extra", { id }),
  /** item positions in the asked order (sorts other than Custom order) */
  /** `sort` null = Playlist order; `filter` keeps tracks whose title, artists or album hold every word (1.3 CR-26) */
  playlistOrder: (id: number, sort: TrackSort | null, dir: 1 | -1, filter = "") => invoke<number[]>("playlist_order", { id, sort, dir, filter }),
  /** rows at these item positions, in order; Added is when the track joined the playlist */
  playlistRowsAt: (id: number, positions: number[]) =>
    invoke<ArrayBuffer>("playlist_rows_at", { id, positions }).then((buf) => decodeRows(buf).map((r, k): PlaylistRow => ({ ...r, pos: positions[k] }))),
};
