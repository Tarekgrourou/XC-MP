// Numeric view of layout.tokens.json for clamping persisted panel widths in JS.
import layout from "../styles/layout.tokens.json";

const px = (v: string) => Number.parseFloat(v);
const L = layout.layout;

export const PANEL_LIMITS = {
  sidebar: { def: px(L["sidebar-w"].$value), min: px(L["sidebar-w-min"].$value), max: px(L["sidebar-w-max"].$value) },
  panel: { def: px(L["panel-w"].$value), min: px(L["panel-w-min"].$value), max: px(L["panel-w-max"].$value) },
} as const;

export type PanelKind = keyof typeof PANEL_LIMITS;

export const clampWidth = (kind: PanelKind, w: number) =>
  Math.round(Math.min(PANEL_LIMITS[kind].max, Math.max(PANEL_LIMITS[kind].min, w)));
