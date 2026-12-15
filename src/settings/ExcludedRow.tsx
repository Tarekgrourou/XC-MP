// Settings › Library › Excluded files (Stage R): files removed from the library, with Restore per file and Restore all.
// Results show in the dialog (role=status): a toast would sit under it.
import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { t } from "../i18n";
import { library, usingRealLibrary } from "../library/client";
import { excluded, type ExcludedFile } from "../library/remove";
import { Button } from "../ui/controls";
import { confirm } from "../ui/Confirm";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { Row } from "./SettingsDialog";

const PAGE = 200;
/** files Restore did not find, for this session (they stay in the list and say so) */
const gone = new Set<string>();

export function ExcludedRow() {
  const changed = useSyncExternalStore(library().subscribeChanged, library().getChanged);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState(false);
  const refresh = useCallback(() => {
    if (usingRealLibrary) void excluded.list(null, 1).then((l) => setTotal(l.total));
  }, []);
  useEffect(refresh, [changed, refresh]);
  return (
    <Row label={t("rm.excluded", { n: total })} help={t("rm.excluded.help")}>
      {({ helpId }) => (
        <>
          <Button variant="secondary" disabled={!total && !open} aria-haspopup="dialog" aria-describedby={helpId} onClick={() => setOpen(true)}>
            {t("rm.excluded.show")}
          </Button>
          {open ? <ExcludedDialog onClose={() => setOpen(false)} /> : null}
        </>
      )}
    </Row>
  );
}

function ExcludedDialog({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<ExcludedFile[] | null>(null);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const loading = useRef(false);

  const load = useCallback((have: ExcludedFile[], n = PAGE) => {
    loading.current = true;
    return excluded.list(have.length ? have[have.length - 1].path : null, n).then((l) => {
      loading.current = false;
      setTotal(l.total);
      setRows([...have, ...l.rows]);
    });
  }, []);
  useEffect(() => void load([]), [load]);

  const list = rows ?? [];
  const v = useVirtualizer({ count: list.length, getScrollElement: () => scroller.current, estimateSize: () => 64, overscan: 6, getItemKey: (i) => list[i].path });
  const items = v.getVirtualItems();
  const last = items.length ? items[items.length - 1].index : -1;
  useEffect(() => {
    if (rows && last >= rows.length - 20 && rows.length < total && !loading.current) void load(rows);
  }, [last, rows, total, load]);

  const restore = async (paths?: string[]) => {
    setBusy(true);
    try {
      const r = await excluded.restore(paths);
      for (const p of paths ?? []) gone.delete(p);
      for (const p of r.notFound) gone.add(p);
      setNote([r.restored ? t("rm.restored", { n: r.restored }) : "", r.notFound.length ? t("rm.notFound", { n: r.notFound.length }) : ""].filter(Boolean).join(" "));
      await load([], Math.max(PAGE, list.length));
    } catch {
      setNote(t("rm.restoreFailed"));
    } finally {
      setBusy(false);
      if (!scroller.current?.contains(document.activeElement)) scroller.current?.focus(); // the pressed button left with its row
    }
  };
  const restoreAll = async () => {
    const ok = await confirm({ title: t("rm.restoreAll"), body: [t("rm.restoreAll.body", { n: total }), t("rm.excluded.body")].join(" "), confirmLabel: t("rm.restore"), cancelLabel: t("src.cancel") });
    if (ok) await restore();
  };

  return (
    <Dialog
      title={t("rm.excluded", { n: total })}
      size="lg"
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>{t("action.close")}</Button>
          <Button variant="primary" disabled={busy || !total} onClick={() => void restoreAll()}>{t("rm.restoreAll")}</Button>
        </>
      }
    >
      <p className="t-body set-row-help ex-body">{t("rm.excluded.body")}</p>
      <div ref={scroller} className="ex-list" tabIndex={-1} aria-busy={busy || undefined}>
        {rows && !rows.length ? <p className="t-body set-row-help ex-empty">{t("rm.excluded.empty")}</p> : null}
        <ul className="ex-rows" style={{ blockSize: v.getTotalSize() }}>
          {items.map((it) => {
            const f = list[it.index];
            const name = f.title || f.path.replace(/^.*[\\/]/, "");
            return (
              <li key={it.key} ref={v.measureElement} data-index={it.index} className="ex-row" style={{ transform: `translateY(${it.start}px)` }} aria-setsize={total} aria-posinset={it.index + 1}>
                <div className="ex-text">
                  <span className="t-body ex-title" dir="auto">{name}</span>
                  {f.artist ? <span className="t-meta ex-sub" dir="auto">{f.artist}</span> : null}
                  <span className="t-meta ex-sub ex-path" dir="ltr" title={f.path}>{f.path}</span>
                  {gone.has(f.path) ? (
                    <span className="t-meta ex-gone">
                      <Icon name="warn" size="xs" />
                      {t("missing.fileNotFound")}
                    </span>
                  ) : null}
                </div>
                <Button variant="secondary" size="sm" disabled={busy} aria-label={t("rm.restoreOne", { name })} onClick={() => void restore([f.path])}>
                  {t("rm.restore")}
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="t-meta set-row-help ex-note" role="status">{busy ? t("rm.restoring") : note}</p>
    </Dialog>
  );
}
