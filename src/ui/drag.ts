// Drag and drop (README § Interactions): tracks and albums to the queue, a playlist or a pinned playlist; rows
// reorder inside a playlist and the queue. A 2 px accent line marks the drop point, the source dims to 50 %, Esc
// cancels. Pointer-based (not HTML5 drag): WebView2 on Windows hands HTML5 drags to the native file-drop handler.
//
// Sources call `beginDrag` from onPointerDown. Targets are elements with `data-drop="<kind>:<id>"` (whole-element
// targets: a playlist, the queue) or `data-drop-list="<name>"` with rows marked `data-drop-index` (insertion
// targets: the line goes above / below the row under the pointer).
import { useSyncExternalStore, type ReactNode } from "react";

export interface DragPayload {
  /** what is dragged: tracks (ids resolved on drop), or one row of an ordered list */
  kind: "tracks" | "rows";
  label: string;
  ids?: () => Promise<number[]> | number[];
  /** "rows": the list it belongs to and the positions moved */
  list?: string;
  positions?: number[];
  /** shown at the pointer instead of the label chip (the lifted Pinned tile, CR-19) */
  preview?: { node: ReactNode; width: number; height: number };
}

export interface DropHit {
  /** "playlist:12", "queue", or a list name for insertion */
  target: string;
  /** insertion lists: drop before this index (length = end) */
  index?: number;
}

type DropHandler = (p: DragPayload, hit: DropHit) => void;

interface DragState {
  payload: DragPayload;
  x: number;
  y: number;
  hit: DropHit | null;
  /** the line for insertion lists: its rect in viewport coordinates */
  line: { left: number; top: number; width: number; height?: number } | null;
}

let state: DragState | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const handlers = new Map<string, DropHandler>();

/** Registers what happens when something is dropped on a target kind ("playlist", "queue", a list name). */
export function onDrop(kind: string, h: DropHandler) {
  handlers.set(kind, h);
  return () => {
    if (handlers.get(kind) === h) handlers.delete(kind);
  };
}

export const useDrag = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state);

const THRESHOLD = 4;

function locate(x: number, y: number, payload: DragPayload): Pick<DragState, "hit" | "line"> {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const list = el?.closest<HTMLElement>("[data-drop-list]");
  // A5: a row dragged inside its own list reorders it. The list sits inside a whole-element target (Up next is
  // inside the queue panel, data-drop="queue"); checking that first made a reorder an "Add to queue" (a copy).
  const ownList = payload.kind === "rows" && list?.dataset.dropList === payload.list;
  const whole = el?.closest<HTMLElement>("[data-drop]");
  if (!ownList && whole && payload.ids) return { hit: { target: whole.dataset.drop! }, line: null };
  if (!list) return { hit: null, line: null };
  const name = list.dataset.dropList!;
  // rows only reorder inside their own list; tracks can be inserted into a list that accepts them
  if (payload.kind === "rows" && payload.list !== name) return { hit: null, line: null };
  if (payload.kind === "tracks" && list.dataset.dropAccept !== "tracks") return { hit: null, line: null };
  const row = el?.closest<HTMLElement>("[data-drop-index]");
  const lr = list.getBoundingClientRect();
  if (!row) return { hit: null, line: null };
  const r = row.getBoundingClientRect();
  const i = Number(row.dataset.dropIndex);
  // grids (data-drop-axis="x", the Pinned grid): a vertical bar before / after the tile, in reading order
  if (list.dataset.dropAxis === "x") {
    const rtl = getComputedStyle(list).direction === "rtl";
    const after = rtl ? x < r.left + r.width / 2 : x > r.left + r.width / 2;
    const edge = after !== rtl ? r.right : r.left;
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
    const mid = edge + (after !== rtl ? gap / 2 : -gap / 2);
    return { hit: { target: name, index: after ? i + 1 : i }, line: { left: mid, top: r.top, width: 0, height: r.height } };
  }
  const below = y > r.top + r.height / 2;
  return { hit: { target: name, index: below ? i + 1 : i }, line: { left: lr.left, width: lr.width, top: below ? r.bottom : r.top } };
}

/** Starts watching a pointer press; becomes a drag once the pointer moves a few pixels. */
export function beginDrag(e: { clientX: number; clientY: number; button: number; pointerId: number; currentTarget: Element }, payload: () => DragPayload | null) {
  if (e.button !== 0) return;
  const sx = e.clientX;
  const sy = e.clientY;
  const source = e.currentTarget as HTMLElement;
  let started = false;
  const move = (ev: PointerEvent) => {
    if (!started) {
      if (Math.abs(ev.clientX - sx) < THRESHOLD && Math.abs(ev.clientY - sy) < THRESHOLD) return;
      const p = payload();
      if (!p) return stop();
      started = true;
      source.dataset.dragSource = "";
      document.documentElement.dataset.dragging = "";
      state = { payload: p, x: ev.clientX, y: ev.clientY, hit: null, line: null };
    }
    state = { ...state!, x: ev.clientX, y: ev.clientY, ...locate(ev.clientX, ev.clientY, state!.payload) };
    emit();
  };
  const up = () => {
    const s = state;
    stop();
    if (started && s?.hit) {
      const kind = s.hit.target.split(":")[0];
      handlers.get(kind)?.(s.payload, s.hit);
    }
    if (started) {
      // the click that follows a drag must not select / open the source
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    }
  };
  const key = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape") return;
    ev.preventDefault();
    ev.stopPropagation();
    stop();
  };
  const swallow = (ev: MouseEvent) => {
    ev.stopPropagation();
    ev.preventDefault();
  };
  function stop() {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", stop);
    window.removeEventListener("keydown", key, { capture: true });
    delete source.dataset.dragSource;
    delete document.documentElement.dataset.dragging;
    if (state) {
      state = null;
      emit();
    }
  }
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", stop);
  window.addEventListener("keydown", key, { capture: true });
}
