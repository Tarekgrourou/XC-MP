// Scroll plumbing shared by virtualized lists (All Music, Albums grid).
// TanStack Virtual without useVirtualizer's re-render on every scroll event: the virtualizer reports to a
// small range store, and only the rows layer re-renders, and only when the rendered range changes.
import { Virtualizer, elementScroll, observeElementOffset, observeElementRect, type VirtualizerOptions } from "@tanstack/react-virtual";
import { useLayoutEffect, useRef, useState } from "react";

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

/** Space a programmatic scroll must leave above a row: the page's sticky command bar (R1) plus a sticky table head. */
export function stickyPad(list: HTMLElement | null, head?: HTMLElement | null): number {
  const stick = list?.closest(".page")?.querySelector<HTMLElement>(":scope > .cmdbar-stick");
  return (stick?.offsetHeight ?? 0) + (head?.offsetHeight ?? 0);
}

/** scrollToIndex that keeps the row clear of the sticky things above the list. */
export function scrollToIndexUnder(v: Virtualizer<HTMLElement, Element>, index: number, align: "start" | "auto", pad: number) {
  v.setOptions({ ...v.options, scrollPaddingStart: pad });
  v.scrollToIndex(index, { align });
}
