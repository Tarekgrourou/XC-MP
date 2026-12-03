// XC-TitleBar: back · forward · (drag area) · library health · search (Ctrl K) · queue toggle · settings · window controls.
import { openSettings } from "../settings/SettingsDialog";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { IconButton } from "../ui/controls";
import { goBack, goForward, useNav } from "./nav";
import type { LayoutMode } from "./breakpoints";
import { useHealthText } from "./LibraryStates";
import { MissingPopover } from "./MissingPopover";
import { openSearch } from "./SearchPalette";
import { t } from "../i18n";
import { useLibraryStatus } from "../library/status";

const isTauri = "__TAURI_INTERNALS__" in window;
const appWindow = async () => (await import("@tauri-apps/api/window")).getCurrentWindow();
// Outside Tauri (browser preview) the window controls do nothing.
const windowAction = (fn: (w: Awaited<ReturnType<typeof appWindow>>) => Promise<void>) => () => {
  if (isTauri) void appWindow().then(fn);
};

function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (!isTauri) return;
    let unlisten: (() => void) | undefined;
    void appWindow().then(async (w) => {
      setMaximized(await w.isMaximized());
      unlisten = await w.onResized(async () => setMaximized(await w.isMaximized()));
    });
    return () => unlisten?.();
  }, []);
  return (
    <div className="tb-window">
      <IconButton icon="min" label={t("tb.minimize")} size="md" onClick={windowAction((w) => w.minimize())} />
      <IconButton
        icon={maximized ? "restore" : "max"}
        label={t(maximized ? "tb.restore" : "tb.maximize")}
        size="md"
        onClick={windowAction((w) => w.toggleMaximize())}
      />
      <IconButton icon="close" label={t("tb.close")} size="md" onClick={windowAction((w) => w.close())} />
    </div>
  );
}

interface Props {
  mode: LayoutMode;
  queueOpen: boolean;
  onToggleQueue: () => void;
}

export function TitleBar({ mode, queueOpen, onToggleQueue }: Props) {
  const nav = useNav();
  const health = useHealthText(mode !== "dock");
  const status = useLibraryStatus();
  const noLibrary = status.loaded && status.sources.length === 0; // S-01: search disabled
  const missing = status.sources.reduce((n, s) => n + s.missing, 0);
  const chipRef = useRef<HTMLButtonElement>(null);
  const [missingOpen, setMissingOpen] = useState(false);
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="tb-history">
        <IconButton icon="back" label={t("tb.back")} shortcut="Alt ←" size="md" mirror disabled={!nav.canBack} onClick={goBack} />
        <IconButton icon="fwd" label={t("tb.forward")} shortcut="Alt →" size="md" mirror disabled={!nav.canForward} onClick={goForward} />
      </div>
      <div className="tb-drag" data-tauri-drag-region />
      <button
        ref={chipRef}
        type="button"
        className="tb-health"
        hidden={!health.text}
        aria-label={t("tb.health")}
        aria-haspopup={missing > 0 ? "dialog" : undefined}
        aria-expanded={missing > 0 ? missingOpen : undefined}
        onClick={() => missing > 0 && setMissingOpen((o) => !o)}
      >
        <span className="tb-health-dot" data-tone={health.tone} aria-hidden />
        <span className="t-meta">{health.text}</span>
      </button>
      <button type="button" className="tb-search" aria-label={t("search.placeholder")} aria-keyshortcuts="Control+K" disabled={noLibrary} onClick={() => openSearch()}>
        <Icon name="search" size="sm" />
        <span className="tb-search-text t-body">{t("search.placeholder")}</span>
        <kbd className="tb-kbd t-badge" dir="ltr">Ctrl K</kbd>
      </button>
      <IconButton icon="queue" label={t("tb.queue")} size="md" mirror pressed={queueOpen} onClick={onToggleQueue} />
      <IconButton icon="settings" label={t("tb.settings")} size="md" onClick={() => openSettings()} />
      <WindowControls />
      {missingOpen && missing > 0 && chipRef.current ? <MissingPopover anchor={chipRef.current} total={missing} onClose={() => setMissingOpen(false)} /> : null}
    </header>
  );
}
