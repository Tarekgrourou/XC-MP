// Seek bar rules (T5), without React so they can be tested: a drag sends one seek on release, the thumb stays there until
// the engine reports the new place, and the wheel adds its notches together. Used by use-seek.ts and the player store.

/** A drag: the play it belongs to and where the pointer is (0–1). */
export interface Drag {
  seq: number;
  at: number;
}

/** The pointer went down (`first`) or moved. A drag that began on another play is dropped. */
export const dragTo = (d: Drag | null, at: number, seq: number, first: boolean): Drag | null => (first || (d && d.seq === seq) ? { seq, at } : null);

/** The place to seek to on release (ms), or null when the track changed meanwhile. */
export const dragEnd = (d: Drag | null, seq: number, durMs: number): number | null => (d && d.seq === seq && durMs > 0 ? Math.round(d.at * durMs) : null);

/** A seek the engine has not confirmed yet. */
export interface PendingSeek {
  seq: number;
  ms: number;
  /** when it was sent (performance.now) */
  at: number;
}
/** An engine that never confirms (a file on a drive that is gone) does not hold the thumb longer than this. */
export const SEEK_HOLD_MS = 3000;

/** The position to show for a report from the engine, and what is still pending: reports from before the seek are not shown. */
export function settle(p: PendingSeek | null, report: { seq: number; positionMs: number; playing: boolean }, now: number): { positionMs: number; pending: PendingSeek | null } {
  if (!p || p.seq !== report.seq) return { positionMs: report.positionMs, pending: null };
  const since = now - p.at;
  const arrived = report.positionMs >= p.ms - 50 && report.positionMs <= p.ms + since + 500;
  if (arrived || since > SEEK_HOLD_MS) return { positionMs: report.positionMs, pending: null };
  return { positionMs: p.ms, pending: p };
}

const NOTCH = 100; // px per wheel notch (Chromium on Windows)

/** Whole notches in a wheel event, up = positive. Touchpads send small deltas: `rest` carries over to the next event. */
export function wheelNotches(rest: number, e: { deltaX: number; deltaY: number; deltaMode: number; shiftKey: boolean }): { notches: number; rest: number } {
  // Shift turns a vertical wheel into a horizontal one in Chromium
  const d = e.deltaY || (e.shiftKey ? e.deltaX : 0);
  const sum = rest + (e.deltaMode === 1 ? d * (NOTCH / 3) : e.deltaMode === 2 ? d * NOTCH : d);
  const n = Math.trunc(sum / NOTCH);
  return { notches: n ? -n : 0, rest: sum - n * NOTCH };
}

/** Where the wheel takes the track: 5 s a notch, 1 s with Shift, up = forward. */
export const wheelTarget = (fromMs: number, notches: number, fine: boolean, durMs: number) => Math.min(durMs, Math.max(0, fromMs + notches * (fine ? 1000 : 5000)));
