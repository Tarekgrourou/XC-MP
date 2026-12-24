// Files and folders dropped on the window from Windows (Stage D): they join the library where they are, then play; on
// the queue panel they go to Up next instead. While they hover, the same ring and chip as in-app drags (DragLayer).
// First run (S-01): a dropped folder becomes a library folder, as that screen says.
import { useEffect, useState } from "react";
import { t } from "../i18n";
import { usingRealLibrary } from "../library/client";
import { pushInfoToast, pushProgressToast } from "../library/player";
import { addFolder, isFirstRun } from "../library/status";
import "../ui/drag.css";

interface DropReport {
  ids: number[];
  added: number[];
  exists: number;
  folders: string[];
}

const invoke = <T,>(cmd: string, args?: Record<string, unknown>) => import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));

const onQueue = (x: number, y: number) => !!document.elementFromPoint(x, y)?.closest('[data-drop="queue"]');

async function undo(ids: number[]) {
  try {
    await invoke("library_remove", { ids });
    pushInfoToast({ text: t("rm.done", { n: ids.length }) });
  } catch {
    pushInfoToast({ text: t("rm.failed"), failed: true });
  }
}

async function take(paths: string[], queue: boolean) {
  const { listen } = await import("@tauri-apps/api/event");
  const stop = await listen<[number, number]>("drop-progress", (e) => {
    const [done, n] = e.payload;
    if (done < n) pushProgressToast(t("drop.progress", { done, n }));
  });
  let r: DropReport;
  try {
    r = await invoke<DropReport>("library_drop", { paths, queue, firstRun: isFirstRun() });
  } catch {
    pushInfoToast({ text: t("drop.failed"), failed: true });
    return;
  } finally {
    stop();
  }
  for (const f of r.folders) await addFolder(f);
  if (!r.ids.length) {
    if (!r.folders.length) pushInfoToast({ text: t("drop.none") });
    return;
  }
  const n = r.added.length;
  pushInfoToast({
    text: [n ? t("drop.added", { n }) : "", r.exists ? t("drop.exists", { n: r.exists }) : ""].filter(Boolean).join(" · "),
    action: n ? { label: t("toast.undo"), run: () => void undo(r.added) } : undefined,
  });
}

export function FileDrop() {
  const [at, setAt] = useState<{ x: number; y: number; queue: boolean } | null>(null);
  useEffect(() => {
    if (!usingRealLibrary) return;
    let off = false;
    let un: (() => void) | undefined;
    let last = Promise.resolve();
    void import("@tauri-apps/api/webview").then(async ({ getCurrentWebview }) => {
      un = await getCurrentWebview().onDragDropEvent(({ payload: e }) => {
        if (e.type === "leave") return setAt(null);
        const x = e.position.x / window.devicePixelRatio;
        const y = e.position.y / window.devicePixelRatio;
        if (e.type !== "drop") return setAt({ x, y, queue: onQueue(x, y) });
        setAt(null);
        const queue = onQueue(x, y);
        last = last.then(() => take(e.paths, queue)); // one drop after the other
      });
      if (off) un();
    });
    return () => {
      off = true;
      un?.();
    };
  }, []);
  if (!at) return null;
  const ring = document.querySelector(at.queue ? '[data-drop="queue"]' : ".workspace")?.getBoundingClientRect();
  return (
    <div className="drag-layer" aria-hidden>
      {ring ? <div className="drag-ring" style={{ left: ring.left, top: ring.top, width: ring.width, height: ring.height }} /> : null}
      <div className="drag-chip t-label" style={{ translate: `${at.x}px ${at.y}px` }}>
        {t(isFirstRun() ? "drop.hintFirst" : at.queue ? "drop.hintQueue" : "drop.hint")}
      </div>
    </div>
  );
}
