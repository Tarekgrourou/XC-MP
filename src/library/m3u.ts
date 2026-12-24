// M3U playlists (1.4-C): "Export as M3U…" on a playlist or smart playlist, "Import playlist…" next to New playlist.
// Import makes a playlist of the entries that are in the library and says how many were found; it adds no files.
import { t } from "../i18n";
import { navigate } from "../shell/nav";
import type { MenuEntry } from "../ui/Menu";
import { usingRealLibrary } from "./client";
import { fileDialog } from "./file-dialog";
import { pushInfoToast } from "./player";
import { sourceName } from "./status";

const invoke = <T,>(cmd: string, args: Record<string, unknown>) => import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));

interface Imported {
  id: number | null;
  name: string;
  total: number;
  matched: number;
}

/** A playlist name as a file name: what Windows does not allow becomes a dash. */
const fileName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/[. ]+$/, "") || t("pl.newName");

async function exportM3u(kind: "playlist" | "smart", id: number, name: string) {
  const { save } = await fileDialog();
  const path = await save({ defaultPath: `${fileName(name)}.m3u8`, filters: [{ name: t("m3u.fileType"), extensions: ["m3u8"] }] });
  if (!path) return;
  try {
    await invoke<number>("playlist_export", { kind, id, path });
    pushInfoToast({ text: t("m3u.exported", { name: sourceName(path) }) });
  } catch {
    pushInfoToast({ text: t("set.data.export.fail"), failed: true });
  }
}

export async function importM3u() {
  const { open } = await fileDialog();
  const path = await open({ multiple: false, directory: false, filters: [{ name: t("m3u.fileType"), extensions: ["m3u8", "m3u"] }] });
  if (typeof path !== "string") return;
  try {
    const r = await invoke<Imported>("playlist_import", { path });
    const file = sourceName(path);
    if (r.id === null) {
      pushInfoToast({ text: r.total ? t("m3u.none", { name: file }) : t("m3u.empty", { name: file }), failed: true });
      return;
    }
    navigate("playlist", { playlistId: r.id });
    pushInfoToast({ text: r.matched === r.total ? t("m3u.imported", { name: r.name }) : t("m3u.importedSome", { name: r.name, m: r.matched, n: r.total }) });
  } catch {
    pushInfoToast({ text: t("set.data.readFail"), failed: true });
  }
}

export const exportM3uEntry = (kind: "playlist" | "smart", p: { id: number; name: string }, empty: boolean): MenuEntry => ({
  id: "export",
  label: t("m3u.export"),
  icon: "export",
  disabled: !usingRealLibrary || empty,
  onSelect: () => void exportM3u(kind, p.id, p.name),
});
