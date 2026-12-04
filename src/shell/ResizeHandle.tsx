// Panel edge: 1 px line, 8 px hit area. Drag follows the pointer with no easing; double-click resets.
// Width is written straight to the shell's CSS variable while dragging and saved to prefs on release.
import { t } from "../i18n";
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { setPrefs, usePrefs } from "../prefs/prefs";
import { PANEL_LIMITS, clampWidth, type PanelKind } from "./layout-tokens";

const KEY_STEP = 8;
const VAR: Record<PanelKind, string> = { sidebar: "--sb-w", panel: "--rp-w" };
const PREF: Record<PanelKind, "sidebarW" | "panelW"> = { sidebar: "sidebarW", panel: "panelW" };

interface Props {
  kind: PanelKind;
  label: string;
}

export function ResizeHandle({ kind, label }: Props) {
  const prefs = usePrefs();
  const width = prefs[PREF[kind]];
  const drag = useRef<{ x: number; w: number; last: number } | null>(null);
  const shell = () => document.querySelector<HTMLElement>(".shell");

  // Sidebar grows toward inline-end, the right panel toward inline-start. RTL flips screen direction.
  const sign = () => (document.documentElement.dir === "rtl" ? -1 : 1) * (kind === "sidebar" ? 1 : -1);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, w: width, last: width };
    shell()?.setAttribute("data-resizing", "");
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    d.last = clampWidth(kind, d.w + (e.clientX - d.x) * sign());
    shell()?.style.setProperty(VAR[kind], `${d.last}px`);
  };
  const end = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    shell()?.removeAttribute("data-resizing");
    setPrefs({ [PREF[kind]]: d.last });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const s = sign();
    const map: Record<string, number> = { ArrowRight: KEY_STEP * s, ArrowLeft: -KEY_STEP * s };
    if (e.key in map) setPrefs({ [PREF[kind]]: clampWidth(kind, width + map[e.key]) });
    else if (e.key === "Home") setPrefs({ [PREF[kind]]: PANEL_LIMITS[kind].min });
    else if (e.key === "End") setPrefs({ [PREF[kind]]: PANEL_LIMITS[kind].max });
    else if (e.key === "Enter") setPrefs({ [PREF[kind]]: PANEL_LIMITS[kind].def });
    else return;
    e.preventDefault();
  };

  return (
    <div
      className="resize-handle"
      data-kind={kind}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={PANEL_LIMITS[kind].min}
      aria-valuemax={PANEL_LIMITS[kind].max}
      aria-valuenow={width}
      tabIndex={0}
      title={t("shell.resetHint", { label })}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => setPrefs({ [PREF[kind]]: PANEL_LIMITS[kind].def })}
      onKeyDown={onKeyDown}
    />
  );
}
