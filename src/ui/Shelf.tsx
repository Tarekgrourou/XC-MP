// R4 Shelf: as many --album-card-min cards as fit with the gap, cards 1fr, so the last column ends at the section's end
// edge (the section action's end edge). A short shelf keeps the same columns: its cards keep the computed width and
// the rest stays empty. More items than room: columns − 1 cards and "+N more" as the last column (`more`).
// Layout only: each page keeps its own card behaviour (R7). Browse, More by, Discography, Home rows, Recently loved.
import { useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { num, t } from "../i18n";
import "./shelf.css";

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;

export interface ShelfGeometry {
  width: number;
  cols: number;
  cardW: number;
  gap: number;
}

/** Columns and card width for a width (also used where the height must be known up front: Browse virtual rows). */
export function shelfGeometry(width: number): ShelfGeometry {
  const gap = cssPx("--space-300");
  const min = cssPx("--album-card-min");
  const cols = Math.max(1, Math.floor((width + gap) / (min + gap)));
  return { width, cols, gap, cardW: width ? (width - gap * (cols - 1)) / cols : min };
}

/** Geometry of the element's content box, kept current with a ResizeObserver. */
export function useShelfGeometry(ref: RefObject<HTMLElement | null>): ShelfGeometry {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return shelfGeometry(width);
}

/** How many items one row shows: all when they fit, else cols − 1 and the "+N more" column. */
export const shelfShown = (count: number, cols: number, more: boolean) => (more && count > cols ? cols - 1 : Math.min(count, cols));

/** One shelf row: the grid with the shelf's columns. */
export function ShelfRow({ cols, children, className, role = "row" }: { cols: number; children: ReactNode; className?: string; role?: string }) {
  return (
    <div role={role} className={`shelf-row ${className ?? ""}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {children}
    </div>
  );
}

/** "+N more": a cover-sized tile in the last column. */
export function ShelfMore({ n, unit, onOpen, disabled }: { n: number; unit?: string; onOpen: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="shelf-more" onClick={onOpen} disabled={disabled}>
      <span className="t-heading">{t("browse.more.n", { n: num(n) })}</span>
      {unit ? <span className="t-meta">{unit}</span> : null}
    </button>
  );
}
