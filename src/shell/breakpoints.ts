// The only place breakpoints live (var() cannot be used in media queries; check-styles whitelists this file).
// Source: README § Shell layout, INTERACTION-PATTERNS.md "Layout · shell".
import { useSyncExternalStore } from "react";

const BREAKPOINTS = {
  /** ≥ 1440: both panels docked */
  dock: 1440,
  /** 1100–1439: right panel becomes an overlay drawer; < 1100: sidebar becomes the icon rail */
  drawer: 1100,
  /** transport column 480 at ≥ 1280, else 400 */
  transportWide: 1280,
  /** shuffle and repeat write their state in the pill (CR-35) */
  modeWords: 1400,
  /** the player bar writes "Queue" next to its count (CR-36) */
  queueWord: 1600,
  /** minimum window (mirrored in src-tauri/tauri.conf.json, which cannot import this file) */
  minWidth: 960,
  minHeight: 600,
} as const;

export type LayoutMode = "dock" | "drawer" | "rail";

function layoutModeFor(width: number): LayoutMode {
  if (width >= BREAKPOINTS.dock) return "dock";
  if (width >= BREAKPOINTS.drawer) return "drawer";
  return "rail";
}

const subscribe = (cb: () => void) => {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
};

/** Steps of the seek bar's least width in the player bar (CR-36; the widths are in shell.css). */
const SEEK_STEPS = [
  [1920, "xl"],
  [1440, "lg"],
  [1280, "md"],
  [1100, "sm"],
] as const;

/** Breakpoints follow the real window width (INTERACTION-PATTERNS: "Breakpoints follow the window"). */
export function useBreakpoint() {
  const width = useSyncExternalStore(subscribe, () => window.innerWidth);
  return {
    width,
    mode: layoutModeFor(width),
    transport: width >= BREAKPOINTS.transportWide ? ("wide" as const) : ("narrow" as const),
    seek: SEEK_STEPS.find(([from]) => width >= from)?.[1] ?? ("xs" as const),
    modeWords: width >= BREAKPOINTS.modeWords,
    queueWord: width >= BREAKPOINTS.queueWord,
  };
}
