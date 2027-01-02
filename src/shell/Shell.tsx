// App shell: title bar · sidebar (or rail) · workspace · right panel (dock or drawer) · playback bar.
import { FileDrop } from "./FileDrop";
import { SkippedHost } from "./SkippedFiles";
import { t } from "../i18n";
import { useEffect, useState, type CSSProperties } from "react";
import { setPrefs, usePrefs } from "../prefs/prefs";
import { useBreakpoint } from "./breakpoints";
import { installHistoryShortcuts } from "./nav";
import { SearchPalette, installSearchShortcut } from "./SearchPalette";
import { PlayBar } from "./PlayBar";
import { ResizeHandle } from "./ResizeHandle";
import { RightPanel } from "./RightPanel";
import { Rail, Sidebar } from "./Sidebar";
import { TitleBar } from "./TitleBar";
import { Workspace } from "./Workspace";
import { Toasts } from "./Toasts";
import { ConfirmHost } from "../ui/Confirm";
import { SettingsHost } from "../settings/SettingsDialog";
import { DragLayer } from "../ui/DragLayer";
import { installDropTargets } from "./drop-targets";
import { installPlaybackShortcuts } from "./shortcuts";
import { installModeShortcuts } from "../modes/modes";
import { installMiniBridge } from "../modes/mini";
import { installWindowQuiet } from "./window-quiet";
import { FullScreenPlayer } from "../modes/FullScreenPlayer";
import { Ambient } from "../modes/Ambient";
import "./shell.css";

export function Shell() {
  const prefs = usePrefs();
  const { mode, transport, seek } = useBreakpoint();
  // Docked panel visibility is a preference; the drawer and the rail overlay are session state and start closed.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarOverlay, setSidebarOverlay] = useState(false);

  const docked = mode === "dock";
  const panelOpen = docked ? prefs.panelOpen : drawerOpen;
  const setPanelOpen = (open: boolean) => (docked ? setPrefs({ panelOpen: open }) : setDrawerOpen(open));
  // CR-36: the Queue button goes to the Queue tab; it closes the panel only when that tab is the one shown
  const queueShown = panelOpen && prefs.panelTab === "queue";
  const toggleQueue = () => {
    if (!queueShown) setPrefs({ panelTab: "queue" });
    setPanelOpen(!queueShown);
  };

  useEffect(() => installHistoryShortcuts(), []);
  useEffect(() => installSearchShortcut(), []);
  useEffect(() => installPlaybackShortcuts(), []);
  useEffect(() => installModeShortcuts(), []);
  useEffect(() => installMiniBridge(), []);
  useEffect(() => installWindowQuiet(), []);
  useEffect(() => installDropTargets(), []);
  useEffect(() => {
    if (docked) setDrawerOpen(false);
    if (mode !== "rail") setSidebarOverlay(false);
  }, [docked, mode]);
  useEffect(() => {
    if (!drawerOpen && !sidebarOverlay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setDrawerOpen(false);
      setSidebarOverlay(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen, sidebarOverlay]);

  const style = { "--sb-w": `${prefs.sidebarW}px`, "--rp-w": `${prefs.panelW}px` } as CSSProperties;
  const overlayOpen = drawerOpen || sidebarOverlay;

  return (
    <div className="shell" data-layout={mode} data-transport={transport} data-seek={seek} style={style}>
      <TitleBar mode={mode} />
      <div className="shell-main">
        {mode === "rail" ? <Rail onOpenSidebar={() => setSidebarOverlay(true)} /> : null}
        <aside
          className="sidebar panel"
          data-overlay={mode === "rail" || undefined}
          data-open={mode !== "rail" || sidebarOverlay || undefined}
          aria-label={t("shell.sidebar")}
          aria-hidden={mode === "rail" && !sidebarOverlay ? true : undefined}
          inert={mode === "rail" && !sidebarOverlay}
        >
          <Sidebar />
          {mode !== "rail" ? <ResizeHandle kind="sidebar" label={t("shell.resizeSidebar")} /> : null}
        </aside>
        <Workspace />
        <aside
          className="rpanel panel"
          data-overlay={!docked || undefined}
          data-open={panelOpen || undefined}
          aria-label={t("shell.rightPanel")}
          aria-hidden={!panelOpen || undefined}
          inert={!panelOpen}
        >
          <RightPanel onClose={() => setPanelOpen(false)} />
          {docked ? <ResizeHandle kind="panel" label={t("shell.resizePanel")} /> : null}
        </aside>
        {overlayOpen ? (
          <div
            className="overlay-catcher"
            aria-hidden
            onPointerDown={() => {
              setDrawerOpen(false);
              setSidebarOverlay(false);
            }}
          />
        ) : null}
      </div>
      <PlayBar queueOpen={queueShown} onToggleQueue={toggleQueue} />
      <SearchPalette />
      <DragLayer />
      <FileDrop />
      <SettingsHost />
      <FullScreenPlayer />
      <Ambient />
      <ConfirmHost />
      <SkippedHost />
      <Toasts onChooseOutput={() => document.querySelector<HTMLButtonElement>(".pb-output")?.click()} />
    </div>
  );
}
