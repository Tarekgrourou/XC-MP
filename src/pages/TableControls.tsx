// XC-TableToolbar controls for All Music: density segment · View (saved views) · Sort · Columns.
import { useId, type ReactNode } from "react";
import { Menu, useMenu, type MenuEntry } from "../ui/Menu";
import { Icon } from "../ui/Icon";
import { list, t, type MessageKey } from "../i18n";
import type { SortKey, SortSpec } from "../library/types";
import { COLS, resetColumns, updateCurrent, type ColId } from "./all-music-view";

/** `labelledBy`: a visible label elsewhere (Settings rows); the button then reads as "label, value". */
export function ToolButton({ onOpen, title, children, expanded, labelledBy, label, className }: { onOpen: (el: HTMLElement) => void; title?: string; children: ReactNode; expanded: boolean; labelledBy?: string; label?: string; className?: string }) {
  const id = useId();
  return (
    <button type="button" id={id} className={["tm-tbtn t-meta", className].filter(Boolean).join(" ")} title={title} aria-label={label} aria-haspopup="menu" aria-expanded={expanded} aria-labelledby={labelledBy ? `${labelledBy} ${id}` : undefined} onClick={(e) => onOpen(e.currentTarget)}>
      {children}
      <Icon name="down" size="sm" className="tm-tbtn-chev" />
    </button>
  );
}

const SORTS: { key: SortKey; label: MessageKey }[] = [
  { key: "title", label: "col.title" },
  { key: "artist", label: "col.artist" },
  { key: "album", label: "col.album" },
  { key: "year", label: "col.year" },
  { key: "duration", label: "col.duration" },
  { key: "format", label: "col.format" },
];
export const sortLabel = (key: SortKey): MessageKey =>
  key === "library" ? "sort.library" : key === "title" ? "col.title" : key === "duration" ? "col.duration" : COLS.find((c) => c.id === key)!.label;

export function SortButton({ sort }: { sort: SortSpec }) {
  const menu = useMenu();
  const set = (s: SortSpec) => updateCurrent({ sort: s });
  const lib = sort.key === "library";
  const entries: MenuEntry[] = [
    { kind: "heading", id: "h", label: t("sort.menu.heading") },
    ...SORTS.map((s): MenuEntry => ({ id: s.key, label: t(s.label), checked: sort.key === s.key, onSelect: () => set({ key: s.key, dir: sort.dir }) })),
    { kind: "separator", id: "s1" },
    { id: "asc", label: t("sort.ascending"), checked: !lib && sort.dir === 1, disabled: lib, onSelect: () => set({ ...sort, dir: 1 }) },
    { id: "desc", label: t("sort.descending"), checked: !lib && sort.dir === -1, disabled: lib, onSelect: () => set({ ...sort, dir: -1 }) },
    { kind: "separator", id: "s2" },
    { id: "library", label: t("sort.library"), checked: lib, onSelect: () => set({ key: "library", dir: 1 }) },
  ];
  return (
    <>
      <ToolButton onOpen={(el) => menu.openFromButton(el, "end")} expanded={!!menu.state}>
        <span className="tm-tbtn-key">{t("sort.button")}</span>
        <span className="tm-tbtn-val">
          {t(sortLabel(sort.key))}
          {lib ? "" : sort.dir === 1 ? " ↑" : " ↓"}
        </span>
      </ToolButton>
      {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={t("sort.button")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
    </>
  );
}

/** Columns menu (toolbar button and header right-click). `dropped`: configured but hidden at this width.
 *  `grouped`: Album is off and unavailable, its name is in the heading (1.4 CR-42). */
export function columnsEntries(cols: ColId[], dropped: ColId[], grouped: boolean): MenuEntry[] {
  const toggle = (id: ColId) => updateCurrent({ cols: cols.includes(id) ? cols.filter((c) => c !== id) : [...cols, id] });
  const locked = (id: string, label: MessageKey): MenuEntry => ({ id, label: t(label), checked: true, disabled: true });
  return [
    { kind: "heading", id: "h", label: t("columns.menu.heading") },
    locked("index", "col.index"),
    locked("title", "col.title"),
    ...COLS.slice(0, 4).map((c): MenuEntry => grouped && c.id === "album" ? { id: c.id, label: t(c.label), checked: false, disabled: true, sub: t("columns.inHeading") } : ({ id: c.id, label: t(c.label), checked: cols.includes(c.id), hint: dropped.includes(c.id) ? t("columns.hiddenTip", { list: t(c.label) }) : undefined, onSelect: () => toggle(c.id) })),
    locked("duration", "col.duration"),
    ...COLS.slice(4).map((c): MenuEntry => ({ id: c.id, label: t(c.label), checked: cols.includes(c.id), hint: dropped.includes(c.id) ? t("columns.hiddenTip", { list: t(c.label) }) : undefined, onSelect: () => toggle(c.id) })),
    { kind: "separator", id: "s" },
    { id: "reset", label: t("columns.reset"), icon: "undo", onSelect: resetColumns },
    { kind: "note", id: "n1", label: t("columns.hint.mouse") },
    { kind: "note", id: "n2", label: t("columns.hint.keyboard") },
  ];
}

export function ColumnsButton({ cols, dropped, grouped }: { cols: ColId[]; dropped: ColId[]; grouped: boolean }) {
  const menu = useMenu();
  const labels = dropped.map((id) => t(COLS.find((c) => c.id === id)!.label));
  return (
    <>
      <ToolButton
        onOpen={(el) => menu.openFromButton(el, "end")}
        expanded={!!menu.state}
        title={dropped.length ? t("columns.hiddenTip", { list: list(labels) }) : t("columns.tip")}
        label={dropped.length ? t("columns.hidden", { n: dropped.length }) : t("columns.button")}
        className="tm-cols"
      >
        <Icon name="columns" size="sm" className="tm-tbtn-ico" />
        <span className="tm-tbtn-val">{dropped.length ? t("columns.hidden", { n: dropped.length }) : t("columns.button")}</span>
      </ToolButton>
      {menu.state ? (
        <Menu entries={columnsEntries(cols, dropped, grouped)} anchor={menu.state.anchor} label={t("columns.button")} onClose={menu.close} returnFocus={menu.state.opener} />
      ) : null}
    </>
  );
}
