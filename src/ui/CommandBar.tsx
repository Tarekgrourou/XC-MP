// R1 (LAYOUT-RULES, decision T4): the page header and the command bar shared by every list or tabbed page.
// Header: h1 + muted meta, page actions pushed to the end. Command bar: one sticky strip, fixed slot order
//   [tabs] | [filter] [count] [Quality ▾] [extras] ……… [view] [sort]
// A slot a page does not pass collapses. Nothing wraps: when the bar is too narrow, tab labels hide first
// (icon + count stay, label in the tooltip), then the filter shrinks, then the count hides, then the words
// "Quality" / "Sort". The steps follow the bar's own width, not a window breakpoint.
import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { num, t } from "../i18n";
import { ToolButton } from "../pages/TableControls";
import { IconButton } from "./controls";
import { Icon } from "./Icon";
import { Menu, useMenu, type MenuEntry } from "./Menu";
import "./command-bar.css";

export function PageHeader({ title, meta, metaFiltered, actions, titleId }: { title: ReactNode; meta?: ReactNode; metaFiltered?: boolean; actions?: ReactNode; titleId?: string }) {
  return (
    <header className="page-header ph">
      <h1 className="t-title-1" id={titleId}>
        {title}
      </h1>
      {meta ? (
        <span className="t-meta page-meta" data-filtered={metaFiltered || undefined}>
          {meta}
        </span>
      ) : null}
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

export interface CommandBarProps {
  /** toolbar name for assistive tech */
  label: string;
  tabs?: ReactNode;
  filter?: ReactNode;
  count?: ReactNode;
  quality?: ReactNode;
  extras?: ReactNode;
  view?: ReactNode;
  sort?: ReactNode;
  /** shown in place of every slot (the selection bar replaces the toolbar) */
  replace?: ReactNode;
  /** content that changes the bar's natural width (tab, language): the fit steps are measured again */
  fitKey?: string;
}

/** fit steps: 0 everything · 1 no tab labels · 2 filter shrinks · 3 no count · 4 no "Quality" / "Sort" words */
const STEPS = 4;

export function CommandBar({ label, tabs, filter, count, quality, extras, view, sort, replace, fitKey = "" }: CommandBarProps) {
  const sentinel = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const [step, setStep] = useState(0);
  // the bar's content width at each step that overflowed; a wider bar steps back once it fits again
  const need = useRef<number[]>([]);

  // pinned: the sentinel just above the bar has scrolled out of the workspace (no scroll listener)
  useEffect(() => {
    const el = sentinel.current;
    const root = el?.closest(".workspace");
    if (!el || !root) return;
    const io = new IntersectionObserver(([e]) => setPinned(!e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0)), { root });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useLayoutEffect(() => {
    need.current = [];
    setStep(0);
  }, [fitKey]);
  // after every render: still overflowing → one more step (layout effects run before paint, so no flash)
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el || step >= STEPS || el.scrollWidth <= el.clientWidth + 1) return;
    need.current[step] = el.scrollWidth;
    setStep(step + 1);
  });
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      setStep((s) => {
        let n = s;
        while (n > 0 && need.current[n - 1] !== undefined && need.current[n - 1] <= w) n--;
        return n;
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const left = filter || count || quality || extras;
  return (
    <>
      <span ref={sentinel} className="cmdbar-sentinel" aria-hidden />
      <div className="cmdbar-stick" data-pinned={pinned || undefined}>
        <div
          ref={barRef}
          className="cmdbar"
          role="toolbar"
          aria-label={label}
          data-nolabels={step >= 1 || undefined}
          data-shrink={step >= 2 || undefined}
          data-nocount={step >= 3 || undefined}
          data-nowords={step >= 4 || undefined}
        >
          {replace ?? (
            <>
              {tabs}
              {tabs && left ? <span className="cmdbar-div" aria-hidden /> : null}
              {filter}
              {count ? <span className="t-meta cmdbar-count">{count}</span> : null}
              {quality}
              {extras}
              <span className="cmdbar-spacer" />
              {view}
              {sort}
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** Filter slot: 200 wide (R1), Esc clears. Ctrl F stays with the page (it knows which input is live). */
export const BarFilter = forwardRef<HTMLInputElement, { value: string; onChange: (v: string) => void; placeholder: string; label?: string }>(function BarFilter({ value, onChange, placeholder, label }, ref) {
  return (
    <label className="tm-filter cmdbar-filter">
      <Icon name="filter" size="sm" />
      <input
        ref={ref}
        className="t-body"
        type="search"
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        aria-keyshortcuts="Control+F"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            onChange("");
          }
        }}
      />
    </label>
  );
});

export interface QualityOption<T> {
  value: T;
  label: string;
  /** tracks in this class; pages without per-quality counts leave it out */
  count?: number;
}

/** R1 Quality dropdown: All · Lossless · Hi-Res · Lossy (counts where the page has them), the coverage note at the
    bottom. A quality other than All shows its name in the button and a clear ×. */
export function QualityMenu<T extends string | number>({ value, all, options, note, onChange }: { value: T; all: T; options: QualityOption<T>[]; note?: string; onChange: (v: T) => void }) {
  const menu = useMenu();
  const current = options.find((o) => o.value === value) ?? options[0];
  const entries: MenuEntry[] = [
    ...options.map((o): MenuEntry => ({ id: String(o.value), label: o.label, checked: o.value === value, shortcut: o.count !== undefined ? num(o.count) : undefined, onSelect: () => onChange(o.value) })),
    ...(note ? [{ kind: "separator", id: "s" } as MenuEntry, { kind: "note", id: "n", label: note } as MenuEntry] : []),
  ];
  return (
    <span className="cmdbar-quality">
      <ToolButton onOpen={(el) => menu.openFromButton(el, "start")} expanded={!!menu.state}>
        <span className="tm-tbtn-key">{t("browse.quality")}</span>
        <span className="tm-tbtn-val">{current.label}</span>
      </ToolButton>
      {value !== all ? <IconButton icon="close" size="sm" label={t("cmdbar.clearQuality")} onClick={() => onChange(all)} /> : null}
      {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={t("browse.quality")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
    </span>
  );
}
