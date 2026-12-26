// The open album drawer of a page (T2): kept for this session, so Back, Forward and the sidebar find it open again.
// Kept free of React so it can be tested.
import type { NavEntry } from "./nav";

export interface Drawer {
  id: number;
  /** its last measured height: holds the place until the album has loaded, so the scroll position fits */
  height?: number;
}

const open = new Map<string, Drawer>();

/** One drawer per page and grid: every visit to the same artist, genre or decade shares it. */
export function drawerKey(e: Pick<NavEntry, "page" | "artistId" | "genre" | "decade">, grid = ""): string {
  const id = e.page === "artist" ? (e.artistId ?? 0) : e.page === "genre" ? (e.genre ?? 0) : e.page === "decade" ? (e.decade ?? -1) : "";
  return `${e.page}:${id}:${grid}`;
}

export const drawerOf = (key: string): Drawer | undefined => open.get(key);

/** Opens the drawer of album `id`, or closes it (null). */
export function setDrawer(key: string, id: number | null) {
  if (id === null) open.delete(key);
  else if (open.get(key)?.id !== id) open.set(key, { id });
}

export function sizeDrawer(key: string, id: number, height: number) {
  const d = open.get(key);
  if (d?.id === id) d.height = height;
}

/** Where the open album is in the list `ids`; -1: nothing is open, or it left the list (then the drawer closes). */
export function drawerIn(key: string, ids: readonly number[]): number {
  const d = open.get(key);
  if (!d) return -1;
  const i = ids.indexOf(d.id);
  if (i < 0) open.delete(key);
  return i;
}
