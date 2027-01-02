// Page navigation with back / forward history (README § Interactions: History).
// Each entry remembers where its page was (scroll, filter, focused row) so Back returns to the same place.
import { t, type MessageKey } from "../i18n";
import { useSyncExternalStore } from "react";
import { getPrefs, setPrefs, type TopPage } from "../prefs/prefs";

/** "all-music" and "artists" are 1.0 routes: navigate() sends them to Browse › Songs / Artists (CR-02). */
export type PageId = "home" | "favorites" | "browse" | "all-music" | "albums" | "album" | "artists" | "artist" | "playlist" | "smart" | "playlists" | "genre" | "decade" | "most-played" | "recently-added" | "removed";

export interface AlbumGridPosition {
  /** the album at the top of the view; `preview`: the open drawer under its row is at the top */
  anchor?: { id: number; index: number; offset: number; preview: boolean };
}

export interface NavEntry {
  page: PageId;
  scrollTop?: number;
  filter?: string;
  focus?: number;
  albumGrid?: AlbumGridPosition;
  /** album page */
  albumId?: number;
  /** album page: scroll to this track and focus its row, once (1.4 N18) */
  focusTrack?: number;
  /** Albums › Split: the album shown in the detail pane */
  splitId?: number;
  /** artist page */
  artistId?: number;
  /** playlist page */
  playlistId?: number;
  /** 1.3 CR-27: the smart playlist page */
  smartId?: number;
  /** playlist page: open with the name field in edit mode (new playlist, Rename) */
  rename?: boolean;
  /** Favorites: overview | loved · Browse: songs | artists | genres | decades */
  tab?: string;
  /** Favorites › Loved & rated: the filter chip (all | loved | five | fourUp | rated | notRated) */
  chip?: string;
  /** Most played, the page and the Favorites tab (1.4 CR-45): all | year | days30 */
  period?: string;
  /** Favorites › Loved & rated: the quality (0 all · 1 lossless · 2 hi-res · 3 lossy); Browse keeps its own */
  lovedQuality?: 0 | 1 | 2 | 3;
  /** genre page (0 = No genre tag) / decade page (-1 = Unknown year), CR-10 */
  genre?: number;
  decade?: number;
  /** genre name as tagged, shown until the page has loaded */
  narrowName?: string;
}

/** Pages record their state into their own entry while they are shown (no re-render). */
export function saveEntry(entry: NavEntry, patch: Omit<Partial<NavEntry>, "page">) {
  Object.assign(entry, patch);
}

interface NavState {
  stack: NavEntry[];
  index: number;
}

const TOP: readonly PageId[] = ["home", "favorites", "browse", "albums"];
/** Settings › General › Open on start. */
function startPage(): PageId {
  const p = getPrefs();
  return p.openOn === "last" ? p.lastPage : p.openOn;
}

let state: NavState = { stack: [{ page: startPage() }], index: 0 };
let lastAlbums = state.stack[0].page === "albums" ? state.stack[0] : undefined;
const listeners = new Set<() => void>();
const emit = () => {
  const current = state.stack[state.index];
  const page = current.page;
  if (page === "albums") lastAlbums = current;
  if (TOP.includes(page) && getPrefs().lastPage !== page) setPrefs({ lastPage: page as TopPage });
  listeners.forEach((l) => l());
};

/** `init` opens the page in a given state (e.g. All Music filtered); it always makes a new history entry. */
export function navigate(page: PageId, init?: Omit<NavEntry, "page" | "scrollTop" | "focus">) {
  if (page === "all-music") return navigate("browse", { tab: "songs", ...init });
  if (page === "artists") return navigate("browse", { tab: "artists", ...init });
  if (state.stack[state.index].page === page && !init) return;
  const entry = page === "albums" && !init ? { ...lastAlbums, page } : { page, ...init };
  state = { stack: [...state.stack.slice(0, state.index + 1), entry], index: state.index + 1 };
  emit();
}

export function goBack() {
  if (state.index === 0) return;
  state = { ...state, index: state.index - 1 };
  emit();
}

export function goForward() {
  if (state.index >= state.stack.length - 1) return;
  state = { ...state, index: state.index + 1 };
  emit();
}

export function useNav() {
  const s = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
  return {
    current: s.stack[s.index],
    index: s.index,
    canBack: s.index > 0,
    canForward: s.index < s.stack.length - 1,
  };
}

/** Alt ← / Alt → and mouse back / forward buttons. Arrow keys are not mirrored by RTL here: Alt ← is always "back". */
export function installHistoryShortcuts() {
  const onKey = (e: KeyboardEvent) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") (e.preventDefault(), goBack());
    if (e.key === "ArrowRight") (e.preventDefault(), goForward());
  };
  const onMouse = (e: MouseEvent) => {
    if (e.button === 3) (e.preventDefault(), goBack());
    if (e.button === 4) (e.preventDefault(), goForward());
  };
  window.addEventListener("keydown", onKey);
  window.addEventListener("mouseup", onMouse);
  return () => {
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("mouseup", onMouse);
  };
}

const TITLE_KEYS: Record<PageId, MessageKey> = {
  home: "nav.home",
  favorites: "nav.favorites",
  browse: "nav.browse",
  "all-music": "nav.allMusic",
  albums: "nav.albums",
  album: "nav.album",
  artists: "nav.artists",
  artist: "nav.artist",
  genre: "group.genre",
  decade: "group.decade",
  playlist: "nav.playlist",
  smart: "sm.eyebrow",
  playlists: "playlists.title",
  "most-played": "mp.title",
  removed: "rb.title",
  "recently-added": "ra.title",
};
/** Page titles in the current language. */
export const PAGE_TITLES = new Proxy({} as Record<PageId, string>, { get: (_, k) => t(TITLE_KEYS[k as PageId]) });
