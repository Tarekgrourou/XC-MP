// The only place breakpoints live (var() cannot be used in media queries; check-styles whitelists this file).
// Source: README § Shell layout, INTERACTION-PATTERNS.md "Layout · shell".
import { useSyncExternalStore } from "react";

export const BREAKPOINTS = {
  /** ≥ 1440: both panels docked */
  dock: 1440,
  /** 1100–1439: right panel becomes an overlay drawer; < 1100: sidebar becomes the icon rail */
  drawer: 1100,
  /** transport column 480 at ≥ 1280, else 400 */
  transportWide: 1280,
  /** minimum window (mirrored in src-tauri/tauri.conf.json, which cannot import this file) */
  minWidth: 960,
  minHeight: 600,
} as const;

export type LayoutMode = "dock" | "drawer" | "rail";

export function layoutModeFor(width: number): LayoutMode {
  if (width >= BREAKPOINTS.dock) return "dock";
  if (width >= BREAKPOINTS.drawer) return "drawer";
  return "rail";
}

const subscribe = (cb: () => void) => {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
};

/** Breakpoints follow the real window width (INTERACTION-PATTERNS: "Breakpoints follow the window"). */
export function useBreakpoint() {
  const width = useSyncExternalStore(subscribe, () => window.innerWidth);
  return {
    width,
    mode: layoutModeFor(width),
    transport: width >= BREAKPOINTS.transportWide ? ("wide" as const) : ("narrow" as const),
  };
}
