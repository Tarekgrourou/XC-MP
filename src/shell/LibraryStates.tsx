// Library states from the States Board: S-01 first run, S-02 first scan strip, S-03 no music found,
// S-09 source disconnected banner, S-10 output device lost (component only; triggered by the engine in Stage 4).
// Rule: a state replaces the content area only, one heading, one sentence, at most one primary action.
import { list, t, tx } from "../i18n";
import { useEffect, useState } from "react";
import { Icon } from "../ui/Icon";
import { Button, IconButton } from "../ui/controls";
import {
  addFolder,
  pickAndAddFolder,
  regrantSource,
  setHideUnavailable,
  setScanPaused,
  sourceName,
  useHideUnavailable,
  useLibraryStatus,
} from "../library/status";
import "./library-states.css";


/** S-01: no sources. The whole window is a drop target. */
export function FirstRun() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    let un: (() => void) | undefined;
    void import("@tauri-apps/api/webview").then(async ({ getCurrentWebview }) => {
      un = await getCurrentWebview().onDragDropEvent((e) => {
        if (e.payload.type === "over" || e.payload.type === "enter") setOver(true);
        else if (e.payload.type === "leave") setOver(false);
        else if (e.payload.type === "drop") {
          setOver(false);
          e.payload.paths.forEach((p) => void addFolder(p));
        }
      });
    });
    return () => un?.();
  }, []);
  return (
    <div className="ls-state" data-drop={over || undefined}>
      <Icon name="folder" size="xl" />
      <h1 className="t-title-2">{t("s01.title")}</h1>
      <p className="t-body ls-sentence">{t("s01.body")}</p>
      <Button variant="primary" size="md" onClick={() => void pickAndAddFolder()}>{t("src.addFolder")}</Button>
      <p className="t-meta ls-note">{t("s01.drop")}</p>
      <p className="t-meta ls-formats" dir="ltr">{/* strings-ok */}FLAC · ALAC · WAV · AIFF · MP3 · AAC · Ogg Vorbis · Opus</p>
    </div>
  );
}

/** S-03: scan finished with nothing playable. Say what was checked; count skipped files. */
export function NoMusicFound({ onOpenSources }: { onOpenSources: () => void }) {
  const { sources } = useLibraryStatus();
  const skipped = sources.reduce((n, s) => n + s.unsupported, 0);
  const names = list(sources.map((s) => sourceName(s.path)));
  return (
    <div className="ls-state">
      <h1 className="t-title-2">{t("s03.title")}</h1>
      <p className="t-body ls-sentence">
        {tx("s03.scanned", { n: sources.length, names: <span dir="auto">{names}</span> })}
      </p>
      {skipped > 0 ? <p className="t-body ls-sentence">{t("s03.skipped", { n: skipped })}</p> : null}
      <div className="ls-actions">
        <Button variant="primary" size="md" onClick={() => void pickAndAddFolder()}>{t("s03.addAnother")}</Button>
        <Button variant="secondary" size="md" onClick={onOpenSources}>{t("s03.openSources")}</Button>
      </div>
    </div>
  );
}

/** S-02: progress strip above the library while a source is being read. The library stays usable. */
export function ScanStrip() {
  const { scanning, sources, paused } = useLibraryStatus();
  if (!scanning) return null;
  const src = sources.find((s) => s.id === scanning.sourceId);
  const total = scanning.toRead || scanning.found;
  return (
    <div className="ls-scan" role="status">
      <Icon name="refresh" size="sm" />
      <span className="t-body-strong">{tx("s02.scanning", { name: <span dir="auto">{src ? sourceName(src.path) : t("s02.folder")}</span> })}</span>
      <span className="t-meta ls-scan-count">
        {scanning.phase === "walking"
          ? t("s02.found", { n: scanning.found })
          : t(scanning.toRead ? "s02.read" : "s02.readAbout", { read: scanning.read, total })}
      </span>
      <Button variant="ghost" onClick={() => void setScanPaused(!paused)}>{t(paused ? "scan.resume" : "scan.pause")}</Button>
    </div>
  );
}

/** S-09: banner on every page while a source is offline. */
export function OfflineBanner() {
  const { sources } = useLibraryStatus();
  const hide = useHideUnavailable();
  const offline = sources.filter((s) => s.status === "offline");
  // A3: the drive is there but the folder is not (renamed or moved): no "until the drive is reconnected"
  const notFound = sources.filter((s) => s.status === "not_found");
  if (!offline.length && !notFound.length) return null;
  const first = offline[0] ?? notFound[0];
  const albums = (list: typeof sources) => list.reduce((n, s) => n + s.albums, 0);
  return (
    <div className="ls-banner" role="status">
      <Icon name={offline.length ? "drive" : "folder"} size="sm" />
      <span className="t-body ls-banner-text">
        {offline.length ? (
          <>
            {offline.length === 1 ? tx("s09.one", { name: <span dir="auto">{sourceName(offline[0].path)}</span> }) : t("s09.many", { n: offline.length })}{" "}
            {t("s09.albums", { n: albums(offline) })}{notFound.length ? " " : ""}
          </>
        ) : null}
        {notFound.length ? (
          <>
            {notFound.length === 1 ? tx("s09.nfOne", { name: <span dir="auto">{sourceName(notFound[0].path)}</span> }) : t("s09.nfMany", { n: notFound.length })}{" "}
            {t("s09.nfAlbums", { n: albums(notFound) })}
          </>
        ) : null}
      </span>
      <Button variant="ghost" onClick={() => void regrantSource(first)}>{t("missing.locate")}</Button>
      <Button variant="ghost" onClick={() => setHideUnavailable(!hide)}>{t(hide ? "s09.show" : "s09.hide")}</Button>
    </div>
  );
}

/** S-10 toast (built now, shown by the playback engine in Stage 4). Never switches devices on its own. */
export function OutputLostToast({ device, onChoose, onClose }: { device: string; onChoose: () => void; onClose: () => void }) {
  return (
    <div className="ls-toast" role="alert">
      <Icon name="warn" size="sm" className="ls-toast-icon" />
      <span className="t-body">
        {tx("s10.lost", { device: <span dir="auto">{device}</span> })}
      </span>
      <Button variant="secondary" onClick={onChoose}>{t("s10.choose")}</Button>
      <IconButton icon="close" label={t("toast.dismiss")} size="xs" onClick={onClose} />
    </div>
  );
}

/** Title-bar health chip text (S-02 / S-06 / S-08 / S-09). */
export function useHealthText(short: boolean): { text: string; tone: "ok" | "busy" | "warn" } {
  const { loaded, scanning, sources } = useLibraryStatus();
  if (!loaded) return { text: "", tone: "ok" };
  // A4: a source that is scanning (or queued for its first scan) counts, not only live progress events
  if (scanning || sources.some((s) => s.status === "scanning")) {
    if (!scanning) return { text: t("health.scanning"), tone: "busy" };
    const pct = scanning.toRead ? Math.round((scanning.read / scanning.toRead) * 100) : null;
    return { text: pct === null ? t("health.scanning") : t("health.scanningPct", { pct }), tone: "busy" };
  }
  if (!sources.length) return { text: "", tone: "ok" }; // S-01: no chip (States Board)
  const offline = sources.filter((s) => s.status === "offline").length;
  if (offline) return { text: t("health.offline", { n: offline }), tone: "warn" };
  const notFound = sources.filter((s) => s.status === "not_found").length;
  if (notFound) return { text: t("health.notFound", { n: notFound }), tone: "warn" };
  const issues = sources.filter((s) => s.status === "cant_read" || s.issue).length;
  if (issues) return { text: t("health.issues", { n: issues }), tone: "warn" };
  if (sources.every((s) => s.tracks === 0)) return { text: t("health.finished"), tone: "warn" }; // S-03: warning dot (States Board)
  const missing = sources.reduce((n, s) => n + s.missing, 0);
  if (missing) return { text: t("health.missing", { n: missing }), tone: "warn" };
  if (short) return { text: t("health.ok"), tone: "ok" };
  const last = Math.max(...sources.map((s) => s.lastScan ?? 0));
  const mins = last ? Math.max(0, Math.round((Date.now() - last) / 60000)) : null;
  return { text: mins === null ? t("health.okLong") : mins < 1 ? t("health.okJustNow") : t("health.okMins", { n: mins }), tone: "ok" };
}
