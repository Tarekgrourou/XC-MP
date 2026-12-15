// Browse memory (CR-03): the last tab, each tab's view and sort (persisted in prefs), and each tab's filter and
// scroll (this session). The quality chip stays on across tabs for the session.
import { useSyncExternalStore } from "react";
import { getPrefs, setPrefs } from "../../prefs/prefs";
import type { GroupSort, Quality } from "../../library/browse";
import type { SortDir } from "../../library/types";
import type { AlbumSortKey } from "../../library/albums";

export type BrowseTab = "songs" | "artists" | "genres" | "decades";
export const TABS: readonly BrowseTab[] = ["songs", "artists", "genres", "decades"];
export type GroupedSortKey = "albumArtist" | "album" | "year";

export interface GroupSortSpec {
  key: GroupSort;
  dir: SortDir;
}

export interface BrowseMemory {
  tab: BrowseTab;
  /** Songs: grouped by album (default) or the 1.0 flat table; the flat sort lives in the All Music view config */
  songsGrouped: boolean;
  songsSort: { key: GroupedSortKey; dir: SortDir };
  artistsView: "grouped" | "table";
  artistsSort: { grouped: GroupSortSpec; table: GroupSortSpec };
  genresView: "grouped" | "table";
  genresSort: { grouped: GroupSortSpec; table: GroupSortSpec };
  decadesSort: GroupSortSpec;
  /** L1 (R1): Decades gets Grouped / Table like Genres; the Table keeps its own sort */
  decadesView: "grouped" | "table";
  decadesTableSort: GroupSortSpec;
  /** Genre and Decade pages (CR-10): Albums or Songs, and each page kind's album sort */
  groupView: "albums" | "songs";
  genreAlbumsSort: { key: GroupAlbumSort; dir: SortDir };
  decadeAlbumsSort: { key: GroupAlbumSort; dir: SortDir };
}

export type GroupAlbumSort = Extract<AlbumSortKey, "artist" | "title" | "year" | "added">;
const GROUP_ALBUM_SORTS: readonly GroupAlbumSort[] = ["artist", "title", "year", "added"];

export const DEFAULTS: BrowseMemory = {
  tab: "songs",
  songsGrouped: true,
  songsSort: { key: "albumArtist", dir: 1 },
  artistsView: "grouped",
  artistsSort: { grouped: { key: "name", dir: 1 }, table: { key: "plays", dir: -1 } },
  genresView: "grouped",
  genresSort: { grouped: { key: "tracks", dir: -1 }, table: { key: "tracks", dir: -1 } },
  decadesSort: { key: "name", dir: -1 },
  decadesView: "grouped",
  decadesTableSort: { key: "name", dir: -1 },
  groupView: "albums",
  genreAlbumsSort: { key: "artist", dir: 1 },
  decadeAlbumsSort: { key: "year", dir: 1 },
};

const GROUP_SORTS: readonly GroupSort[] = ["name", "tracks", "albums", "artists", "length", "plays", "lastPlayed"];
const dirOf = (v: unknown): SortDir => (v === -1 ? -1 : 1);
const sortOf = (v: unknown, d: GroupSortSpec): GroupSortSpec => {
  const o = v as Partial<GroupSortSpec> | undefined;
  return o && GROUP_SORTS.includes(o.key as GroupSort) ? { key: o.key as GroupSort, dir: dirOf(o.dir) } : d;
};

function albumSortOf(v: unknown, d: BrowseMemory["genreAlbumsSort"]): BrowseMemory["genreAlbumsSort"] {
  const o = v as Partial<BrowseMemory["genreAlbumsSort"]> | undefined;
  return o && GROUP_ALBUM_SORTS.includes(o.key as GroupAlbumSort) ? { key: o.key as GroupAlbumSort, dir: dirOf(o.dir) } : d;
}

function sanitize(raw: unknown): BrowseMemory {
  const p = (raw && typeof raw === "object" ? raw : {}) as Partial<BrowseMemory>;
  const ss = p.songsSort as BrowseMemory["songsSort"] | undefined;
  return {
    tab: TABS.includes(p.tab as BrowseTab) ? (p.tab as BrowseTab) : DEFAULTS.tab,
    songsGrouped: typeof p.songsGrouped === "boolean" ? p.songsGrouped : DEFAULTS.songsGrouped,
    songsSort: ss && ["albumArtist", "album", "year"].includes(ss.key) ? { key: ss.key, dir: dirOf(ss.dir) } : DEFAULTS.songsSort,
    artistsView: p.artistsView === "table" ? "table" : "grouped",
    artistsSort: { grouped: sortOf(p.artistsSort?.grouped, DEFAULTS.artistsSort.grouped), table: sortOf(p.artistsSort?.table, DEFAULTS.artistsSort.table) },
    genresView: p.genresView === "table" ? "table" : "grouped",
    genresSort: { grouped: sortOf(p.genresSort?.grouped, DEFAULTS.genresSort.grouped), table: sortOf(p.genresSort?.table, DEFAULTS.genresSort.table) },
    decadesSort: sortOf(p.decadesSort, DEFAULTS.decadesSort),
    decadesView: p.decadesView === "table" ? "table" : "grouped",
    decadesTableSort: sortOf(p.decadesTableSort, DEFAULTS.decadesTableSort),
    groupView: p.groupView === "songs" ? "songs" : "albums",
    genreAlbumsSort: albumSortOf(p.genreAlbumsSort, DEFAULTS.genreAlbumsSort),
    decadeAlbumsSort: albumSortOf(p.decadeAlbumsSort, DEFAULTS.decadeAlbumsSort),
  };
}

let memory = sanitize(getPrefs().browse);
let quality: Quality = 0;
/** session only: filter text and scroll position per tab */
const session: Record<BrowseTab, { filter: string; scrollTop: number }> = {
  songs: { filter: "", scrollTop: 0 },
  artists: { filter: "", scrollTop: 0 },
  genres: { filter: "", scrollTop: 0 },
  decades: { filter: "", scrollTop: 0 },
};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let snapshot: { memory: BrowseMemory; quality: Quality } = { memory, quality };

export function updateBrowse(patch: Partial<BrowseMemory>) {
  memory = { ...memory, ...patch };
  snapshot = { memory, quality };
  setPrefs({ browse: memory });
  emit();
}

export function setQuality(q: Quality) {
  quality = q;
  snapshot = { memory, quality };
  emit();
}

export const tabSession = (tab: BrowseTab) => session[tab];

export function useBrowse() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => snapshot,
  );
}
