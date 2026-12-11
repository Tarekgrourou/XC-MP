// XC-TableToolbar controls for All Music: density segment · View (saved views) · Sort · Columns.
import { useId, useState, type ReactNode } from "react";
import { Menu, useMenu, type MenuEntry } from "../ui/Menu";
import { Dialog } from "../ui/Dialog";
import { Button, IconButton } from "../ui/controls";
import { Icon } from "../ui/Icon";
import { list, t, type MessageKey } from "../i18n";
import { setPrefs, usePrefs, type Density } from "../prefs/prefs";
import type { SortKey, SortSpec } from "../library/types";
import {
  COLS,
  activeView,
  allViews,
  applyView,
  deleteView,
  isModified,
  renameView,
  resetColumns,
  saveCurrentAs,
  updateActive,
  updateCurrent,
  type AllMusicState,
  type ColId,
  type SavedView,
} from "./all-music-view";

const DENSITIES: { id: Density; label: MessageKey }[] = [
  { id: "compact", label: "density.compact" },
  { id: "balanced", label: "density.balanced" },
  { id: "comfortable", label: "density.comfortable" },
];

export function DensitySegment() {
  const { density } = usePrefs();
  return (
    <div className="tm-dens" role="group" aria-label={t("density.label")}>
      {DENSITIES.map((d) => (
        <button
          key={d.id}
          type="button"
          className="tm-dens-btn"
          aria-pressed={density === d.id}
          aria-label={t(d.label)}
          title={t(d.label)}
          onClick={() => setPrefs({ density: d.id })}
        >
          <Icon name={`dens-${d.id}`} size="sm" />
        </button>
      ))}
    </div>
  );
}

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

export const viewName = (v: SavedView) => (v.builtin ? t(v.builtin) : v.name);

export function ViewButton({ view }: { view: AllMusicState }) {
  const menu = useMenu();
  const [dialog, setDialog] = useState<"save" | "manage" | null>(null);
  const active = activeView(view);
  const modified = isModified(view);
  const custom = !active.builtin;
  const entries: MenuEntry[] = [
    { kind: "heading", id: "h", label: t("view.menu.heading") },
    ...allViews(view).map((v): MenuEntry => ({ id: v.id, label: viewName(v), checked: v.id === view.active, onSelect: () => applyView(v.id) })),
    { kind: "separator", id: "s" },
    { id: "save", label: t("view.saveAs"), icon: "plus", onSelect: () => setDialog("save") },
    ...(custom ? [{ id: "update", label: t("view.update", { name: active.name }), icon: "rescan", disabled: !modified, onSelect: updateActive } as MenuEntry] : []),
    { id: "manage", label: t("view.manage"), icon: "settings", onSelect: () => setDialog("manage") },
  ];
  return (
    <>
      <ToolButton onOpen={(el) => menu.openFromButton(el, "end")} title={t("view.tip")} expanded={!!menu.state}>
        <span className="tm-tbtn-key">{t("view.button")}</span>
        <span className="tm-tbtn-val" dir="auto">{viewName(active)}</span>
        {modified ? <span className="tm-tbtn-mod">{t("view.modifiedLabel")}</span> : null}
      </ToolButton>
      {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={t("view.button")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
      {dialog === "save" ? <SaveViewDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "manage" ? <ManageViewsDialog view={view} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

function SaveViewDialog({ onClose, initial = "", onSave }: { onClose: () => void; initial?: string; onSave?: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const ok = name.trim() !== "";
  const save = () => {
    if (!ok) return;
    (onSave ?? saveCurrentAs)(name.trim());
    onClose();
  };
  return (
    <Dialog
      title={onSave ? t("action.rename") : t("view.saveDialog.title")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>{t("action.cancel")}</Button>
          <Button variant="primary" onClick={save} disabled={!ok}>{onSave ? t("action.rename") : t("view.saveDialog.save")}</Button>
        </>
      }
    >
      <label className="xc-field">
        <span className="t-meta">{t("view.saveDialog.name")}</span>
        <input className="t-body" dir="auto" value={name} data-autofocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
      </label>
    </Dialog>
  );
}

function ManageViewsDialog({ view, onClose }: { view: AllMusicState; onClose: () => void }) {
  const [renaming, setRenaming] = useState<SavedView | null>(null);
  return (
    <>
      <Dialog title={t("view.manageDialog.title")} onClose={onClose} actions={<Button variant="primary" onClick={onClose}>{t("action.close")}</Button>}>
        {view.saved.length === 0 ? (
          <p className="t-body tm-muted">{t("view.manageDialog.none")}</p>
        ) : (
          <ul className="tm-views">
            {view.saved.map((v) => (
              <li key={v.id} className="tm-views-row">
                <span className="t-body tm-views-name" dir="auto">{v.name}</span>
                <IconButton icon="edit" size="sm" label={t("view.manageDialog.rename", { name: v.name })} onClick={() => setRenaming(v)} />
                <IconButton icon="close" size="sm" label={t("view.manageDialog.delete", { name: v.name })} onClick={() => deleteView(v.id)} />
              </li>
            ))}
          </ul>
        )}
      </Dialog>
      {renaming ? <SaveViewDialog initial={renaming.name} onClose={() => setRenaming(null)} onSave={(n) => renameView(renaming.id, n)} /> : null}
    </>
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

/** Columns menu (toolbar button and header right-click). `dropped`: configured but hidden at this width. */
export function columnsEntries(cols: ColId[], dropped: ColId[]): MenuEntry[] {
  const toggle = (id: ColId) => updateCurrent({ cols: cols.includes(id) ? cols.filter((c) => c !== id) : [...cols, id] });
  const locked = (id: string, label: MessageKey): MenuEntry => ({ id, label: t(label), checked: true, disabled: true });
  return [
    { kind: "heading", id: "h", label: t("columns.menu.heading") },
    locked("index", "col.index"),
    locked("title", "col.title"),
    ...COLS.slice(0, 4).map((c): MenuEntry => ({ id: c.id, label: t(c.label), checked: cols.includes(c.id), hint: dropped.includes(c.id) ? t("columns.hiddenTip", { list: t(c.label) }) : undefined, onSelect: () => toggle(c.id) })),
    locked("duration", "col.duration"),
    ...COLS.slice(4).map((c): MenuEntry => ({ id: c.id, label: t(c.label), checked: cols.includes(c.id), hint: dropped.includes(c.id) ? t("columns.hiddenTip", { list: t(c.label) }) : undefined, onSelect: () => toggle(c.id) })),
    { kind: "separator", id: "s" },
    { id: "reset", label: t("columns.reset"), icon: "undo", onSelect: resetColumns },
    { kind: "note", id: "n1", label: t("columns.hint.mouse") },
    { kind: "note", id: "n2", label: t("columns.hint.keyboard") },
  ];
}

export function ColumnsButton({ cols, dropped }: { cols: ColId[]; dropped: ColId[] }) {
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
        <Menu entries={columnsEntries(cols, dropped)} anchor={menu.state.anchor} label={t("columns.button")} onClose={menu.close} returnFocus={menu.state.opener} />
      ) : null}
    </>
  );
}
