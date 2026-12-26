// Settings › Library › Clear artwork cache: the thumbnail cache's size, and a button that empties it. Thumbnails
// are the app's own copies, made again from the music files when shown; the user's files are never touched,
// so this needs no confirm (it is not a file-changing action). The result shows in the row (role=status): a toast
// would sit under the modal dialog.
import { useEffect, useState } from "react";
import { Button } from "../ui/controls";
import { t } from "../i18n";
import { formatSize } from "../i18n/format";
import { usingRealLibrary } from "../library/client";
import { act } from "../library/player";
import { Row } from "./SettingsDialog";

const invoke = <T,>(cmd: string) => import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd));

export function ArtworkCacheRow() {
  const [bytes, setBytes] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [freed, setFreed] = useState<number | null>(null);
  useEffect(() => {
    if (usingRealLibrary) void invoke<number>("art_cache_size").then(setBytes);
  }, []);
  const clear = async () => {
    setBusy(true);
    const freed = await act(invoke<number>("art_cache_clear")).finally(() => setBusy(false));
    setBytes(await invoke<number>("art_cache_size"));
    setFreed(freed);
  };
  const empty = !bytes;
  const help = freed !== null ? t("set.cache.cleared", { size: formatSize(freed) }) : empty ? t("set.cache.helpEmpty") : t("set.cache.help", { size: formatSize(bytes ?? 0) });
  return (
    <Row label={t("set.cache")} help={help} status>
      {({ helpId }) => (
        <Button variant="secondary" disabled={!usingRealLibrary || empty || busy} aria-describedby={helpId} onClick={() => void clear()}>
          {busy ? t("set.cache.clearing") : t("set.cache.clear")}
        </Button>
      )}
    </Row>
  );
}
