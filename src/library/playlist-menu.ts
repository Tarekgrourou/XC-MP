// "Add to playlist" (README context menu order): a submenu with "New playlist with N tracks", then every playlist.
// The playlist list is cached here (refreshed on every playlists change) because menus are built while rendering.
import { useEffect, useState } from "react";
import { actions } from "./actions";
import { addedAt } from "./undo-add";
import { playlists, usePlaylistsVersion, type PlaylistInfo } from "./collections";
import { act, pushInfoToast } from "./player";
import { usingRealLibrary } from "./client";
import { t } from "../i18n";
import type { MenuEntry } from "../ui/Menu";

let cache: PlaylistInfo[] = [];
let loadedAt = -1;

/** Playlists by name, kept current. Call once in a component near the root (the sidebar) and anywhere a list shows. */
export function usePlaylists(): PlaylistInfo[] {
  const version = usePlaylistsVersion();
  const [list, setList] = useState(cache);
  useEffect(() => {
    if (!usingRealLibrary) return;
    let live = true;
    if (loadedAt === version) {
      setList(cache);
      return;
    }
    void playlists.list().then((l) => {
      // versions only grow: a late reply to an older one does not replace a newer list
      if (version >= loadedAt) {
        cache = l;
        loadedAt = version;
      }
      if (live) setList(l);
    });
    return () => {
      live = false;
    };
  }, [version]);
  return list;
}

/** A playlist's name from the last loaded list (drop targets know only the id). */
export const playlistName = (id: number) => cache.find((p) => p.id === id)?.name ?? "";

/** Adds tracks to a playlist (end), then a toast with Undo. */
export async function addToPlaylist(p: { id: number; name: string }, ids: number[]) {
  if (!ids.length) return;
  const first = await playlists.add(p.id, ids);
  pushInfoToast({
    text: t("pl.added", { n: ids.length, name: p.name }),
    action: { label: t("toast.undo"), run: () => void undoAdd(p.id, first, ids) },
  });
}

/** The playlist may have changed since: only rows that still hold the added tracks go out. */
async function undoAdd(id: number, first: number, ids: number[]) {
  const at = addedAt(await act(actions.groupIds("playlist", id)), first, ids);
  if (at.length) await playlists.remove(id, at);
}

/** A new playlist holding `ids` (default name; renamed on its page). */
export async function newPlaylistWith(ids: number[]) {
  const id = await playlists.create(t("pl.newName"), ids);
  pushInfoToast({ text: t("pl.created", { n: ids.length }) });
  return id;
}

/** Delete with Undo (10 s, decided 2026-12-02): hidden now, removed for good at the next start. */
export async function deletePlaylist(p: { id: number; name: string }) {
  await playlists.setDeleted(p.id, true);
  pushInfoToast({ text: t("pl.deleted", { name: p.name }), ttl: 10_000, action: { label: t("toast.undo"), run: () => void playlists.setDeleted(p.id, false) } });
}

/** The "Add to playlist" entry. `n`: how many tracks (labels); `ids`: resolved when an item is chosen. */
export function playlistMenuEntry(n: number, idsOrFn: number[] | (() => Promise<number[]> | number[]), disabled = false): MenuEntry {
  const list = cache;
  const ids = typeof idsOrFn === "function" ? idsOrFn : () => idsOrFn;
  return {
    id: "playlist",
    label: t("ctx.addToPlaylist"),
    icon: "playlists",
    disabled: disabled || !usingRealLibrary,
    submenu: [
      { id: "pl-new", label: n > 0 ? t("pl.newWith", { n }) : t("pl.new"), icon: "plus", onSelect: () => void act(Promise.resolve(ids())).then(newPlaylistWith) },
      ...(list.length ? [{ kind: "separator", id: "pl-s" } as MenuEntry] : []),
      ...list.map((p): MenuEntry => ({ id: `pl-${p.id}`, label: p.name, onSelect: () => void act(Promise.resolve(ids())).then((x) => addToPlaylist(p, x)) })),
    ],
  };
}
