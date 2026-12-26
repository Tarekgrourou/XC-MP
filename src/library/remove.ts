// Stage R. Remove from library: library entries only, files on disk are never touched; Settings restores them.
// Delete file: files go to the Windows Recycle Bin, then their tracks leave the library. Both confirm with counts.
import { confirm } from "../ui/Confirm";
import type { MenuEntry } from "../ui/Menu";
import { t } from "../i18n";
import { usingRealLibrary } from "./client";
import { formatSize } from "../i18n/format";
import { act, pushInfoToast, pushProgressToast } from "./player";
import { navigate } from "../shell/nav";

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
  restore: (paths?: string[]) => invoke<RestoreReport>("library_restore", { paths: paths ?? null }),
};

export interface RestoreReport {
  restored: number;
  notFound: string[];
}

/** 1.3 Removed page (CR-30). */
export type RemovedSort = "recent" | "title";
export interface RemovedTrack {
  path: string;
  title: string;
  artist?: string | null;
  album?: string | null;
  /** when it was removed (ms) */
  at: number;
  /** its album, when still in the library (the cover) */
  albumId?: number | null;
}
export interface RemovedAlbum {
  key: string;
  title: string;
  artist?: string | null;
  tracks: number;
  at: number;
}
export interface RemovedPage {
  total: number;
  tracks: number;
  albums: RemovedAlbum[];
}
export const removed = {
  page: (sort: RemovedSort) => invoke<RemovedPage>("library_removed_page", { sort }),
  /** Tracks section, `limit` rows after the row with path `after` */
  tracks: (sort: RemovedSort, after: string | null, limit: number) => invoke<RemovedTrack[]>("library_removed_tracks", { sort, after, limit }),
  restoreAlbums: (keys: string[]) => invoke<RestoreReport>("library_restore_albums", { keys }),
  reveal: (path: string) => act(invoke<void>("library_reveal_removed", { path })),
};

/** `name`: the track's title (one track) or, with `album`, the album's. Resolves true when the tracks are gone. */
export async function removeFromLibrary(list: number[], name: string, album = false): Promise<boolean> {
  const ids = [...new Set(list)];
  if (!usingRealLibrary || !ids.length) return false;
  const { tracks: n, favorites, playlistEntries } = await act(invoke<Impact>("library_remove_impact", { ids }));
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
    pushInfoToast({ text: t("rm.failed"), failed: true });
    return false;
  }
  pushInfoToast({ text: t("rm.done", { n }), action: { label: t("rm.view"), icon: "fwd", run: () => navigate("removed") } });
  return true;
}

interface DeleteImpact extends Omit<Impact, "tracks"> {
  files: number;
  bytes: number;
  skippedMissing: number;
  names: string[];
}

export interface SkippedFile {
  id: number;
  path: string;
  reason: "playing" | "inUse" | "denied" | "notLocal" | "noBin" | "notFound" | "failed";
}

// the Details list of the last deletion (shown by SkippedHost)
let skipped: SkippedFile[] | null = null;
const listeners = new Set<() => void>();
export const skippedFiles = {
  get: () => skipped,
  set: (l: SkippedFile[] | null) => {
    skipped = l;
    listeners.forEach((f) => f());
  },
  subscribe: (f: () => void) => (listeners.add(f), () => void listeners.delete(f)),
};

/** Moves the tracks' files to the Recycle Bin; those tracks then leave the library. Resolves true when any did. */
export async function deleteFiles(list: number[], album?: string): Promise<boolean> {
  const ids = [...new Set(list)];
  if (!usingRealLibrary || !ids.length) return false;
  const i = await act(invoke<DeleteImpact>("library_delete_impact", { ids }));
  const n = i.files;
  if (!n) {
    pushInfoToast({ text: t("del.hint") });
    return false;
  }
  const size = formatSize(i.bytes);
  const ok = await confirm({
    title: t("del.title"),
    body: [
      album !== undefined ? t("del.body.album", { name: album, n, size }) : t("del.body", { n, size }),
      i.favorites ? t("src.removeFavs", { n: i.favorites }) : "",
      i.playlistEntries ? t("src.removePl", { n: i.playlistEntries }) : "",
      i.skippedMissing ? t("del.leftOut", { n: i.skippedMissing }) : "",
    ]
      .filter(Boolean)
      .join(" "),
    list: n > 1 ? i.names : undefined,
    more: n > i.names.length ? t("missing.list.more", { n: n - i.names.length }) : undefined,
    confirmLabel: t("del.confirm"),
    cancelLabel: t("src.cancel"),
    defaultFocus: "cancel",
  });
  if (!ok) return false;
  const { listen } = await import("@tauri-apps/api/event");
  const stop = n > 50 ? await listen<[number, number]>("delete-progress", (e) => pushProgressToast(t("del.progress", { done: e.payload[0], n: e.payload[1] }))) : null;
  try {
    if (stop) pushProgressToast(t("del.progress", { done: 0, n }));
    const r = await invoke<{ recycled: number[]; skipped: SkippedFile[] }>("library_delete_files", { ids });
    stop?.();
    const moved = r.recycled.length;
    const k = r.skipped.length;
    pushInfoToast({
      text: [moved ? t("del.done", { n: moved }) : t("del.none"), k ? t("del.skipped", { n: k }) : ""].filter(Boolean).join(" · ") + (moved ? ` · ${t("del.undo")}` : ""),
      action: k ? { label: t("del.details"), icon: "info", run: () => skippedFiles.set(r.skipped) } : undefined,
      ttl: k ? 10_000 : undefined,
    });
    return moved > 0;
  } catch {
    stop?.();
    pushInfoToast({ text: t("del.failed"), failed: true });
    return false;
  }
}

/** Last group of every track menu: Remove from library, then Delete file. Remove works for missing and offline tracks
    too (clearing dead entries is a main use); there is no file to delete for those. `n`: rows the menu acts on. */
export const removeMenuEntries = (ids: number[] | (() => Promise<number[]>), row: { title: string; missing?: boolean; offline?: boolean }, n = 1, done?: () => void): MenuEntry[] => {
  const list = async () => (typeof ids === "function" ? await act(Promise.resolve(ids())) : ids);
  const noFile = n === 1 && !!(row.missing || row.offline);
  return [
    { kind: "separator", id: "s-rm" },
    { id: "rm-library", label: t("rm.menu"), icon: "trash", destructive: true, disabled: !usingRealLibrary, onSelect: () => void list().then((l) => removeFromLibrary(l, row.title)).then((ok) => ok && done?.()) },
    { id: "del-file", label: t(n === 1 ? "del.menu" : "del.menuMany"), destructive: true, disabled: !usingRealLibrary || noFile, hint: noFile ? t("del.hint") : undefined, onSelect: () => void list().then((l) => deleteFiles(l)).then((ok) => ok && done?.()) },
  ];
};

/** Last group of the album menus: every track of the album. `done`: runs when nothing of it is left. */
export const removeAlbumMenuEntries = (album: { id: number; title: string; offline?: boolean }, done?: () => void): MenuEntry[] => {
  const list = () => act(invoke<number[]>("group_track_ids", { kind: "album", id: album.id, quality: 0 }));
  return [
    { kind: "separator", id: "s-rm" },
    { id: "rm-library", label: t("rm.menuAlbum"), icon: "trash", destructive: true, disabled: !usingRealLibrary, onSelect: () => void list().then((l) => removeFromLibrary(l, album.title, true)).then((ok) => ok && done?.()) },
    {
      id: "del-file",
      label: t("del.menuAlbum"),
      destructive: true,
      disabled: !usingRealLibrary || !!album.offline,
      hint: album.offline ? t("del.hint") : undefined,
      onSelect: () =>
        void list()
          .then((l) => deleteFiles(l, album.title))
          // skipped files keep the album: its page stays open then
          .then(async (ok) => ok && !(await list()).length && done?.()),
    },
  ];
};
