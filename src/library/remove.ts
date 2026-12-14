// Remove from library (Stage R): the confirm with counts, the menu entries, and the excluded files that Settings
// restores. Library entries only: files on disk are never touched.
import { confirm } from "../ui/Confirm";
import type { MenuEntry } from "../ui/Menu";
import { t } from "../i18n";
import { usingRealLibrary } from "./client";
import { pushInfoToast } from "./player";

const invoke = <T>(cmd: string, args?: Record<string, unknown>) =>
  import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));

interface Impact {
  tracks: number;
  favorites: number;
  playlistEntries: number;
}

export interface ExcludedFile {
  path: string;
  title?: string | null;
  artist?: string | null;
}

export const excluded = {
  /** Newest first; `after` = the last path already loaded. */
  list: (after: string | null, limit: number) => invoke<{ total: number; rows: ExcludedFile[] }>("library_excluded", { after, limit }),
  /** Files that are gone stay excluded and come back in `notFound`. No `paths`: all of them. */
  restore: (paths?: string[]) => invoke<{ restored: number; notFound: string[] }>("library_restore", { paths: paths ?? null }),
};

/** `name`: the track's title (one track) or, with `album`, the album's. Resolves true when the tracks are gone. */
export async function removeFromLibrary(list: number[], name: string, album = false): Promise<boolean> {
  const ids = [...new Set(list)];
  if (!usingRealLibrary || !ids.length) return false;
  const { tracks: n, favorites, playlistEntries } = await invoke<Impact>("library_remove_impact", { ids });
  if (!n) return false;
  const ok = await confirm({
    title: t("rm.title"),
    body: [
      album ? t("rm.body.album", { name, n }) : n === 1 ? t("rm.body.one", { name }) : t("rm.body.many", { n }),
      favorites ? t("src.removeFavs", { n: favorites }) : "",
      playlistEntries ? t("src.removePl", { n: playlistEntries }) : "",
      t("rm.body.files"),
    ]
      .filter(Boolean)
      .join(" "),
    confirmLabel: t("src.remove"),
    cancelLabel: t("src.cancel"),
  });
  if (!ok) return false;
  try {
    await invoke("library_remove", { ids });
  } catch {
    pushInfoToast({ text: t("rm.failed") });
    return false;
  }
  pushInfoToast({ text: t("rm.done", { n }) });
  return true;
}

const entry = (label: string, run: () => Promise<unknown>): MenuEntry[] => [
  { kind: "separator", id: "s-rm" },
  { id: "rm-library", label, icon: "trash", destructive: true, disabled: !usingRealLibrary, onSelect: () => void run() },
];

/** Last group of every track menu. Missing and offline tracks too: clearing dead entries is a main use. */
export const removeMenuEntries = (ids: number[] | (() => Promise<number[]>), title: string, done?: () => void) =>
  entry(t("rm.menu"), async () => {
    if (await removeFromLibrary(typeof ids === "function" ? await ids() : ids, title)) done?.();
  });

/** Last group of the album menus: every track of the album. */
export const removeAlbumMenuEntries = (album: { id: number; title: string }, done?: () => void) =>
  entry(t("rm.menuAlbum"), async () => {
    const ids = await invoke<number[]>("group_track_ids", { kind: "album", id: album.id, quality: 0 });
    if (await removeFromLibrary(ids, album.title, true)) done?.();
  });
