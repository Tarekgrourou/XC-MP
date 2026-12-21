// Settings › Library › Your data (1.4-A): Export writes favorites, ratings, playlists, smart playlists, pins and play
// history to a JSON file; Restore reads one back. Restore first counts what it would add (nothing written), shows that
// in the in-app confirm, and only adds: it never removes or replaces. Results show in the row (role=status), as the
// artwork cache row does: a toast would sit under the modal dialog.
import { useState } from "react";
import { Button } from "../ui/controls";
import { confirm } from "../ui/Confirm";
import { t, type MessageKey } from "../i18n";
import { usingRealLibrary } from "../library/client";
import { sourceName } from "../library/status";
import { Row } from "./SettingsDialog";

const invoke = <T,>(cmd: string, args: Record<string, unknown>) => import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));
// Bench builds only: a gate answers the file dialogs (the native ones can't be driven). Tree-shaken from normal builds.
const gatePick = (): string | null | undefined => (import.meta.env.VITE_BENCH ? (window as unknown as { __xcmpGatePick?: string | null }).__xcmpGatePick : undefined);
const dialog = async () => {
  const pick = gatePick();
  if (pick !== undefined) return { save: async (_o: unknown) => pick, open: async (_o: unknown) => pick };
  return import("@tauri-apps/plugin-dialog");
};

interface Report {
  tracks: number;
  matched: number;
  byTags: number;
  favorites: number;
  ratings: number;
  playlists: number;
  playlistsKept: number;
  pins: number;
  plays: number;
}

const FILTER = () => [{ name: t("set.data.fileType"), extensions: ["json"] }];

/** "3 favorites · 2 playlists · 40 plays": only what is there. */
function added(r: Report): string {
  const parts: [MessageKey, number][] = [
    ["set.data.n.favorites", r.favorites],
    ["set.data.n.ratings", r.ratings],
    ["set.data.n.playlists", r.playlists],
    ["set.data.n.pins", r.pins],
    ["set.data.n.plays", r.plays],
  ];
  return parts
    .filter(([, n]) => n > 0)
    .map(([k, n]) => t(k, { n }))
    .join(" · ");
}
const nothingNew = (r: Report) => r.favorites + r.ratings + r.playlists + r.pins + r.plays === 0;

function failure(e: unknown): string {
  const msg = String(e);
  if (msg.includes("not-an-export")) return t("set.data.notExport");
  if (msg.includes("newer-version")) return t("set.data.newer");
  return t("set.data.readFail");
}

export function ExportRow() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const run = async () => {
    const { save } = await dialog();
    const day = new Date().toISOString().slice(0, 10);
    const path = await save({ defaultPath: t("set.data.fileName", { date: day }), filters: FILTER() });
    if (!path) return;
    setNote(null);
    setBusy(true);
    try {
      await invoke("userdata_export", { path });
      setNote(t("set.data.exported", { name: sourceName(path) }));
    } catch {
      setNote(t("set.data.export.fail"));
    }
    setBusy(false);
  };
  return (
    <Row label={t("set.data.export")} help={note ?? t("set.data.export.help")} status>
      {({ helpId }) => (
        <Button variant="secondary" disabled={!usingRealLibrary || busy} aria-describedby={helpId} onClick={() => void run()}>
          {busy ? t("set.data.exporting") : t("set.data.export.btn")}
        </Button>
      )}
    </Row>
  );
}

export function RestoreRow() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const run = async () => {
    const { open } = await dialog();
    const path = await open({ multiple: false, directory: false, filters: FILTER() });
    if (typeof path !== "string") return;
    const name = sourceName(path);
    setNote(null); // a new attempt: the last result no longer applies
    setBusy(true);
    try {
      const pre = await invoke<Report>("userdata_preview", { path });
      if (nothingNew(pre)) {
        setNote(t("set.data.nothing", { name }));
        return;
      }
      const list = [t("set.data.restore.adds", { list: added(pre) })];
      if (pre.playlistsKept > 0) list.push(t("set.data.n.kept", { n: pre.playlistsKept }));
      const ok = await confirm({
        title: t("set.data.restore.title", { name }),
        body: `${t("set.data.restore.matched", { n: pre.tracks, m: pre.matched })}. ${t("set.data.restore.safe")}`,
        list,
        confirmLabel: t("set.data.restore.go"),
        cancelLabel: t("action.cancel"),
      });
      if (!ok) return;
      const rep = await invoke<Report>("userdata_restore", { path });
      setNote(nothingNew(rep) ? t("set.data.nothing", { name }) : t("set.data.restored", { name, list: added(rep) }));
    } catch (e) {
      setNote(failure(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Row label={t("set.data.restore")} help={note ?? t("set.data.restore.help")} status>
      {({ helpId }) => (
        <Button variant="secondary" disabled={!usingRealLibrary || busy} aria-describedby={helpId} onClick={() => void run()}>
          {busy ? t("set.data.restoring") : t("set.data.restore.btn")}
        </Button>
      )}
    </Row>
  );
}
