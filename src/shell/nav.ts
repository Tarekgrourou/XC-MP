// Page navigation with back / forward history (README § Interactions: History).
// Each entry remembers where its page was (scroll, filter, focused row) so Back returns to the same place.
import { t, type MessageKey } from "../i18n";
import { useSyncExternalStore } from "react";
import { getPrefs, setPrefs, type TopPage } from "../prefs/prefs";

export type PageId = "home" | "favorites" | "all-music" | "albums" | "album" | "artists" | "artist" | "playlist" | "genres" | "history";

export interface AlbumGridPosition {
  anchor?: { id: number; index: number; offset: number; preview: boolean };
  preview?: { id: number; height?: number };
}

export interface NavEntry {
  page: PageId;
  scrollTop?: number;
  filter?: string;
  focus?: number;
  albumGrid?: AlbumGridPosition;
  /** album page */
  albumId?: number;
  /** artist page */
  artistId?: number;
  /** playlist page */
  playlistId?: number;
  /** playlist page: open with the name field in edit mode (new playlist, Rename) */
  rename?: boolean;
  /** Favorites: overview | tracks | albums | artists */
  tab?: string;
}

/** Pages record their state into their own entry while they are shown (no re-render). */
export function saveEntry(entry: NavEntry, patch: Omit<Partial<NavEntry>, "page">) {
  Object.assign(entry, patch);
}

interface NavState {
  stack: NavEntry[];
  index: number;
}

const TOP: readonly PageId[] = ["home", "favorites", "all-music", "albums", "artists"];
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
  "all-music": "nav.allMusic",
  albums: "nav.albums",
  album: "nav.album",
  artists: "nav.artists",
  artist: "nav.artist",
  playlist: "nav.playlist",
  genres: "nav.genres",
  history: "nav.history",
};
/** Page titles in the current language. */
export const PAGE_TITLES = new Proxy({} as Record<PageId, string>, { get: (_, k) => t(TITLE_KEYS[k as PageId]) });
