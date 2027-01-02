// A row of buttons that stays on one line (1.4 CR-43): says how many of `n` must go into the ⋯ menu, last ones first.
// Worked out before anything is painted, and again when the row's width or `key` (what the buttons say) changes.
import { useLayoutEffect, useRef, useState, type RefObject } from "react";

export function useFold(row: RefObject<HTMLElement | null>, n: number, key: string): number {
  const [folded, setFolded] = useState({ key, n: 0 });
  const now = folded.key === key ? folded.n : 0;
  const width = useRef(0);
  useLayoutEffect(() => {
    const el = row.current;
    if (el && now < n && el.scrollWidth > el.clientWidth + 1) setFolded({ key, n: now + 1 });
  });
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (width.current && width.current !== el.clientWidth) setFolded({ key, n: 0 });
      width.current = el.clientWidth;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [row, key]);
  return now;
}
