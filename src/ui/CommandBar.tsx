// R1 (LAYOUT-RULES, decision T4): the page header and the command bar shared by every list or tabbed page.
// Header: h1 + muted meta, page actions pushed to the end. Command bar: one strip in the page content. It scrolls
// away with the page (table heads and rails stick at the workspace top), except with `sticky` (Browse, Tarek
// 2026-12-11; Genre and Decade pages, T8b): pinned at the workspace top with a 1 px rule; heads, rails and jumps sit under it.
// Fixed slot order
//   [tabs] | [filter] [count] [Quality ▾] [extras] ……… [view] [sort]
// A slot a page does not pass collapses. Nothing wraps. Shrink order when the bar is too narrow (R1): Columns
// becomes an icon button, the sort value truncates, the filter shrinks 200 → 140, tab labels hide (icon + count
// stay, label in the tooltip), the count hides, the words "Quality" / "Sort" hide. The steps follow the bar's own
// width, not a window breakpoint. Bars that share a tab group (Browse) hide their labels together: the group
// remembers the widest bar's need (Songs) and every tab compares its width with that, never only its own.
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
  /** tab group whose labels collapse together (e.g. "browse|en"); fitKey names the tab inside it */
  labelGroup?: string;
  /** pinned under the title bar while the page scrolls (Browse, Genre and Decade pages), 1 px rule once pinned */
  sticky?: boolean;
}

/** fit steps: 0 everything · 1 Columns icon only · 2 sort value truncates · 3 filter shrinks · 4 no tab labels ·
    5 no count · 6 no Quality / Sort key words */
const STEPS = 6;
const LABELS = 4;

// per tab group: the width each tab's bar needs to keep its labels (measured at step 3), kept across restarts
const NEEDS_KEY = "xcmp.cmdbar.labelNeeds";
const needs: Record<string, Record<string, number>> = (() => {
  try {
    return JSON.parse(localStorage.getItem(NEEDS_KEY) ?? "{}");
  } catch {
    return {};
  }
})();
const groupNeed = (g: string) => Math.max(0, ...Object.values(needs[g] ?? {}));
function recordNeed(g: string, key: string, w: number) {
  if (needs[g]?.[key] === w) return;
  (needs[g] ??= {})[key] = w;
  try {
    localStorage.setItem(NEEDS_KEY, JSON.stringify(needs));
  } catch {
    /* storage full or blocked: the group still works for this session */
  }
}

export function CommandBar({ label, tabs, filter, count, quality, extras, view, sort, replace, fitKey = "", labelGroup, sticky = false }: CommandBarProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLSpanElement>(null);
  const [pinned, setPinned] = useState(false);
  // pinned: the sentinel just above the bar has scrolled out of the workspace (no scroll listener)
  useEffect(() => {
    const el = sentinel.current;
    const root = el?.closest(".workspace");
    if (!sticky || !el || !root) return;
    const io = new IntersectionObserver(([e]) => setPinned(!e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0)), { root });
    io.observe(el);
    return () => io.disconnect();
  }, [sticky]);
  const [step, setStep] = useState(0);
  const [width, setWidth] = useState(0);
  // the bar's content width at each step that overflowed; a wider bar steps back once it fits again
  const need = useRef<number[]>([]);

  useLayoutEffect(() => {
    need.current = [];
    setStep(0);
  }, [fitKey]);
  // labels hidden for the whole group: another tab's bar (or this one) needs more width than this bar has
  const groupHides = !!labelGroup && width > 0 && groupNeed(labelGroup) > width;
  const eff = groupHides ? Math.max(step, LABELS) : step;

  // after every render: still overflowing → one more step (layout effects run before paint, so no flash)
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const over = el.scrollWidth > el.clientWidth + 1;
    // step 3 with labels showing: what this tab needs to keep them (filter at its minimum, no spacer)
    if (labelGroup && step === LABELS - 1 && !groupHides && !replace) {
      let w = el.scrollWidth;
      if (!over) {
        const sp = el.querySelector<HTMLElement>(":scope > .cmdbar-spacer");
        const f = el.querySelector<HTMLElement>(":scope > .cmdbar-filter");
        const slack = f ? f.offsetWidth - parseFloat(getComputedStyle(f).minInlineSize) : 0;
        w = el.clientWidth - (sp?.offsetWidth ?? 0) - Math.max(0, slack);
      }
      recordNeed(labelGroup, fitKey, Math.ceil(w));
      if (groupNeed(labelGroup) > el.clientWidth) setWidth(el.clientWidth);
    }
    if (step >= STEPS || !over) return;
    need.current[step] = el.scrollWidth;
    setStep(step + 1);
  });
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      setWidth(w);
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
  const bar = (
    <div
      ref={barRef}
      className="cmdbar"
      role="toolbar"
      aria-label={label}
      data-iconcols={eff >= 1 || undefined}
      data-trunc={eff >= 2 || undefined}
      data-shrink={eff >= 3 || undefined}
      data-nolabels={eff >= 4 || undefined}
      data-nocount={step >= 5 || undefined}
      data-nowords={step >= 6 || undefined}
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
          {sort ? <span className="cmdbar-sort">{sort}</span> : null}
        </>
      )}
    </div>
  );
  if (!sticky) return bar;
  return (
    <>
      <span ref={sentinel} className="cmdbar-sentinel" aria-hidden />
      <div className="cmdbar-stick" data-pinned={pinned || undefined}>
        {bar}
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
