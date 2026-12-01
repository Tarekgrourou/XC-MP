// Library states from the States Board: S-01 first run, S-02 first scan strip, S-03 no music found,
// S-09 source disconnected banner, S-10 output device lost (component only; triggered by the engine in Stage 4).
// Rule: a state replaces the content area only, one heading, one sentence, at most one primary action.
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

const nf = new Intl.NumberFormat("en");
const plural = (n: number, one: string, many = `${one}s`) => `${nf.format(n)} ${n === 1 ? one : many}`;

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
      <h1 className="t-title-2">Add your music</h1>
      <p className="t-body ls-sentence">Choose the folders that hold your music. XC-MP reads files where they are and never moves or changes them.</p>
      <Button variant="primary" size="md" onClick={() => void pickAndAddFolder()}>Add folder…</Button>
      <p className="t-meta ls-note">Or drop a folder anywhere in this window</p>
      <p className="t-meta ls-formats" dir="ltr">FLAC · ALAC · WAV · AIFF · MP3 · AAC · Ogg Vorbis · Opus</p>
    </div>
  );
}

/** S-03: scan finished with nothing playable. Say what was checked; count skipped files. */
export function NoMusicFound({ onOpenSources }: { onOpenSources: () => void }) {
  const { sources } = useLibraryStatus();
  const skipped = sources.reduce((n, s) => n + s.unsupported, 0);
  const names = sources.map((s) => sourceName(s.path)).join(", ");
  return (
    <div className="ls-state">
      <h1 className="t-title-2">No music found</h1>
      <p className="t-body ls-sentence">
        XC-MP scanned {plural(sources.length, "folder")} (<span dir="auto">{names}</span>) and found no audio files it can play.
      </p>
      {skipped > 0 ? <p className="t-body ls-sentence">{plural(skipped, "file was", "files were")} skipped because their format is not supported.</p> : null}
      <div className="ls-actions">
        <Button variant="primary" size="md" onClick={() => void pickAndAddFolder()}>Add another folder…</Button>
        <Button variant="secondary" size="md" onClick={onOpenSources}>Open Sources</Button>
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
      <span className="t-body-strong" dir="auto">Scanning {src ? sourceName(src.path) : "folder"}</span>
      <span className="t-meta ls-scan-count">
        {scanning.phase === "walking"
          ? `${nf.format(scanning.found)} files found so far`
          : `${nf.format(scanning.read)} of ${scanning.toRead ? "" : "about "}${nf.format(total)} files`}
      </span>
      <Button variant="ghost" onClick={() => void setScanPaused(!paused)}>{paused ? "Resume" : "Pause"}</Button>
    </div>
  );
}

/** S-09: banner on every page while a source is offline. */
export function OfflineBanner() {
  const { sources } = useLibraryStatus();
  const hide = useHideUnavailable();
  const offline = sources.filter((s) => s.status === "offline");
  if (!offline.length) return null;
  const first = offline[0];
  const albums = offline.reduce((n, s) => n + s.albums, 0);
  return (
    <div className="ls-banner" role="status">
      <Icon name="drive" size="sm" />
      <span className="t-body ls-banner-text">
        {offline.length === 1 ? (
          <>
            <span dir="auto">{sourceName(first.path)}</span> is disconnected.
          </>
        ) : (
          `${offline.length} sources are disconnected.`
        )}{" "}
        {plural(albums, "album is", "albums are")} unavailable until the drive is reconnected.
      </span>
      <Button variant="ghost" onClick={() => void regrantSource(first)}>Locate…</Button>
      <Button variant="ghost" onClick={() => setHideUnavailable(!hide)}>{hide ? "Show unavailable" : "Hide unavailable"}</Button>
    </div>
  );
}

/** S-10 toast (built now, shown by the playback engine in Stage 4). Never switches devices on its own. */
export function OutputLostToast({ device, onChoose, onClose }: { device: string; onChoose: () => void; onClose: () => void }) {
  return (
    <div className="ls-toast" role="alert">
      <Icon name="warn" size="sm" className="ls-toast-icon" />
      <span className="t-body">
        <span dir="auto">{device}</span> disconnected. Playback paused.
      </span>
      <Button variant="secondary" onClick={onChoose}>Choose output</Button>
      <IconButton icon="close" label="Dismiss" size="xs" onClick={onClose} />
    </div>
  );
}

/** Title-bar health chip text (S-02 / S-06 / S-08 / S-09). */
export function useHealthText(short: boolean) {
  const { loaded, scanning, sources } = useLibraryStatus();
  if (!loaded) return "";
  if (scanning) {
    const pct = scanning.toRead ? Math.round((scanning.read / scanning.toRead) * 100) : null;
    return pct === null ? "Scanning…" : `Scanning… ${pct}%`;
  }
  if (!sources.length) return "No library yet";
  const offline = sources.filter((s) => s.status === "offline").length;
  if (offline) return `${plural(offline, "source")} offline`;
  const issues = sources.filter((s) => s.status === "cant_read" || s.issue).length;
  if (issues) return `Scan finished · ${plural(issues, "issue")}`;
  if (sources.every((s) => s.tracks === 0)) return "Scan finished"; // S-03
  const missing = sources.reduce((n, s) => n + s.missing, 0);
  if (missing) return `${plural(missing, "missing file")}`;
  if (short) return "Up to date";
  const last = Math.max(...sources.map((s) => s.lastScan ?? 0));
  const mins = last ? Math.max(0, Math.round((Date.now() - last) / 60000)) : null;
  return mins === null ? "Library up to date" : `Library up to date · scanned ${mins < 1 ? "just now" : `${mins} min ago`}`;
}

export function healthTone(text: string): "ok" | "busy" | "warn" {
  if (text.startsWith("Scanning")) return "busy";
  if (/offline|issue|missing/.test(text)) return "warn";
  return "ok";
}
