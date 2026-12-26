// Scroll plumbing shared by virtualized lists (All Music, Albums grid).
// TanStack Virtual without useVirtualizer's re-render on every scroll event: the virtualizer reports to a
// small range store, and only the rows layer re-renders, and only when the rendered range changes.
import { Virtualizer, elementScroll, observeElementOffset, observeElementRect, type VirtualizerOptions } from "@tanstack/react-virtual";
import { useLayoutEffect, useReducer, useRef, useState, type DependencyList, type RefObject } from "react";

export interface Range {
  first: number;
  last: number;
  /** rendered range, widened to `chunk` boundaries */
  from: number;
  to: number;
}

/** `chunk`: the rendered range moves in steps of this many items, so small scrolls don't re-render. */
export function createRangeStore(chunk: number) {
  let r: Range = { first: 0, last: -1, from: 0, to: -1 };
  const listeners = new Set<() => void>();
  return {
    get: () => r,
    set(first: number, last: number, count: number) {
      const from = Math.max(0, Math.floor(first / chunk) * chunk);
      const to = Math.min(count - 1, Math.ceil((last + 1) / chunk) * chunk - 1);
      const renderChanged = from !== r.from || to !== r.to;
      if (renderChanged) {
        r = { first, last, from, to };
        listeners.forEach((l) => l());
      } else {
        // same snapshot object: useSyncExternalStore must not see a change when nothing it renders changed
        // (a new object here loops when the store's reader also drives the virtualizer)
        r.first = first;
        r.last = last;
      }
    },
    /** re-render the layer without a range change (e.g. item sizes changed) */
    touch() {
      r = { ...r };
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}
export type RangeStore = ReturnType<typeof createRangeStore>;

export type QuietOptions = Pick<VirtualizerOptions<HTMLElement, Element>, "count" | "getScrollElement" | "estimateSize" | "overscan" | "scrollMargin" | "getItemKey" | "useAnimationFrameWithResizeObserver">;

export function useQuietVirtualizer(options: QuietOptions, onRange: (v: Virtualizer<HTMLElement, Element>) => void) {
  const onRangeRef = useRef(onRange);
  onRangeRef.current = onRange;
  const [v] = useState(
    () =>
      new Virtualizer<HTMLElement, Element>({
        ...options,
        observeElementRect,
        observeElementOffset,
        scrollToFn: elementScroll,
        onChange: (inst) => onRangeRef.current(inst),
      }),
  );
  v.setOptions({ ...v.options, ...options, onChange: (inst) => onRangeRef.current(inst) });
  useLayoutEffect(() => v._didMount(), [v]);
  useLayoutEffect(() => {
    const cleanup = v._willUpdate();
    onRangeRef.current(v); // count / size / margin may have changed without a scroll
    return cleanup;
  });
  return v;
}

/** Re-measure when a row size changes (width, density, columns) and render the new positions in the same frame:
    measure() alone only notifies the range store, which doesn't re-render when the visible range stays the same,
    so rows kept their old offsets and overlapped (L5). */
export function useRemeasure(v: Virtualizer<HTMLElement, Element>, deps: DependencyList) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    v.measure();
    bump();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Height of a pinned command bar above the list (CommandBar sticky: Browse, Genre and Decade pages); 0 on every other page. */
export function barPad(list: HTMLElement | null): number {
  return list?.closest(".page")?.querySelector<HTMLElement>(":scope > .cmdbar-stick")?.offsetHeight ?? 0;
}

/** scrollToIndex that keeps the row clear of what sticks above the list: a table head, and the pinned
    command bar (pass their height, see barPad; grids without either use plain scrollToIndex). */
export function scrollToIndexUnder(v: Virtualizer<HTMLElement, Element>, index: number, align: "start" | "auto", headHeight: number) {
  v.setOptions({ ...v.options, scrollPaddingStart: headHeight });
  v.scrollToIndex(index, { align });
}

/** A list's top inside its scroll element. offsetTop is not it: it counts only to the nearest positioned ancestor
    (e.g. .al-body), which put album jumps one header-and-bar too high (Decade year row, A–Z rail). */
export function offsetIn(el: HTMLElement, scroller: HTMLElement | null): number {
  if (!scroller) return el.offsetTop;
  return Math.round(el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop);
}

/** scrollMargin for a virtual list on the workspace scroller, measured again whenever the page above it changes
    height (a header whose details load late, a bar that steps down). */
export function useScrollMargin(ref: RefObject<HTMLElement | null>, scrollRef: RefObject<HTMLElement | null>, deps: unknown[]): number {
  const [m, setM] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setM(offsetIn(el, scrollRef.current));
    measure();
    const page = el.closest<HTMLElement>(".page") ?? el.parentElement;
    if (!page) return;
    const ro = new ResizeObserver(measure);
    for (const c of page.children) if (c instanceof HTMLElement && !c.contains(el)) ro.observe(c);
    return () => ro.disconnect();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return m;
}
