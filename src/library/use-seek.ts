// The seek bar of the play bar, mini player, full-screen player and tray menu (T5): one behaviour for all of them.
// While dragging only the thumb and the time move; the engine gets one seek on release. The wheel over the bar seeks 5 s a
// notch (1 s with Shift); quick notches become one seek. A track change drops both.
import { useEffect, useRef, useState } from "react";
import { player, usePlayer, usePosition } from "./player";
import { dragEnd, dragTo, wheelNotches, wheelTarget, type Drag } from "./seek";

/** quiet time after the last wheel notch before the seek is sent */
const WHEEL_SEND_MS = 180;

/** `still`: nobody sees it now (Ambient is over it), so it does not follow the song */
export function useSeek(durMs: number, still = false) {
  const { seq } = usePlayer();
  const live = usePosition(still ? 0 : undefined);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [wheel, setWheel] = useState<{ seq: number; ms: number } | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const dragNow = useRef<Drag | null>(null);
  const put = (d: Drag | null) => {
    dragNow.current = d;
    setDrag(d);
  };

  const dragMs = dragEnd(drag, seq, durMs);
  const wheelMs = wheel && wheel.seq === seq ? wheel.ms : null;
  const posMs = dragMs ?? wheelMs ?? live;
  const now = useRef({ seq, durMs, posMs, dragging: false });
  now.current = { seq, durMs, posMs, dragging: dragMs !== null };

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    let rest = 0;
    let timer = 0;
    let target: { seq: number; ms: number } | null = null;
    const send = () => {
      if (target && target.seq === now.current.seq) void player.seek(target.ms);
      target = null;
      setWheel(null);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const s = now.current;
      if (!player.available || !s.durMs || s.dragging) return;
      const w = wheelNotches(rest, e);
      rest = w.rest;
      if (!w.notches) return;
      const from = target && target.seq === s.seq ? target.ms : s.posMs;
      target = { seq: s.seq, ms: wheelTarget(from, w.notches, e.shiftKey, s.durMs) };
      setWheel(target);
      window.clearTimeout(timer);
      timer = window.setTimeout(send, WHEEL_SEND_MS);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("wheel", onWheel);
    };
  }, []);

  return {
    /** on the element around the slider: the wheel works over it */
    barRef,
    posMs,
    slider: {
      value: durMs ? Math.min(1, posMs / durMs) : 0,
      step: durMs ? 5000 / durMs : 0.01,
      onChange: (v: number, first: boolean) => put(dragTo(dragNow.current, v, now.current.seq, first)),
      /** released: seek there. A key press comes without a drag. */
      onCommit: (v: number, key: boolean) => {
        const { seq: s, durMs: dur } = now.current;
        const ms = dragEnd(key ? { seq: s, at: v } : dragTo(dragNow.current, v, s, false), s, dur);
        put(null);
        if (ms !== null && player.available) void player.seek(ms);
      },
      onCancel: () => put(null),
    },
  };
}
