// Leaving Ambient (1.5 CR-58): any key, click, wheel, or a mouse move of more than 8 px. What made it leave does
// nothing else. Media keys still control the music and don't leave.
const MOVE_PX = 8;
const MOUSE_AFTER_MS = 500;
/** a pointer that rests this long starts a new move, so an hour of tiny shakes doesn't add up */
const REST_MS = 1000;
/** the rest of a wheel turn */
const WHEEL_MS = 400;

const MEDIA = /^(Media|Audio|Launch|BrightnessUp|BrightnessDown)/;
const ALONE = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph"]);
const MOUSE = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "auxclick", "contextmenu", "dblclick"] as const;

export function watchLeave(leave: () => void): () => void {
  const opened = performance.now();
  const all = { capture: true, passive: false } as const;
  let pressed: string | null = null; // a modifier on its own: it leaves when let go, so Shift F11 is one key
  let from: { x: number; y: number; at: number } | null = null;
  const stop = (e: Event) => {
    if (e.cancelable) e.preventDefault();
    e.stopImmediatePropagation();
  };
  const early = () => performance.now() - opened < MOUSE_AFTER_MS;

  const onKeyDown = (e: KeyboardEvent) => {
    if (MEDIA.test(e.key)) return;
    stop(e);
    if (e.repeat) return; // the key that opened it, still held
    if (ALONE.has(e.key)) return void (pressed = e.key);
    swallowKey(e.code);
    leave();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (MEDIA.test(e.key)) return;
    stop(e);
    if (pressed && e.key === pressed) leave();
  };
  const onMouse = (e: Event) => {
    stop(e);
    // the button is up by then: nothing of the click reaches the page behind
    if (!early() && (e.type === "click" || e.type === "auxclick" || e.type === "contextmenu")) leave();
  };
  const onMove = (e: PointerEvent) => {
    e.stopImmediatePropagation();
    if (early()) return;
    const now = performance.now();
    if (!from || now - from.at > REST_MS) return void (from = { x: e.screenX, y: e.screenY, at: now });
    from.at = now;
    if (Math.hypot(e.screenX - from.x, e.screenY - from.y) > MOVE_PX) leave();
  };
  const onWheel = (e: WheelEvent) => {
    stop(e);
    if (early()) return;
    swallowWheel();
    leave();
  };

  window.addEventListener("keydown", onKeyDown, all);
  window.addEventListener("keyup", onKeyUp, all);
  for (const m of MOUSE) window.addEventListener(m, onMouse, all);
  window.addEventListener("pointermove", onMove, all);
  window.addEventListener("wheel", onWheel, all);
  return () => {
    window.removeEventListener("keydown", onKeyDown, all);
    window.removeEventListener("keyup", onKeyUp, all);
    for (const m of MOUSE) window.removeEventListener(m, onMouse, all);
    window.removeEventListener("pointermove", onMove, all);
    window.removeEventListener("wheel", onWheel, all);
  };
}

/** The key that left is still down: its repeats and its release are not for the page behind. */
function swallowKey(code: string) {
  const on = (e: KeyboardEvent) => {
    const same = e.code === code;
    if (same && (e.type === "keyup" || e.repeat)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    if (!same || e.type === "keyup" || !e.repeat) off();
  };
  const off = () => {
    window.removeEventListener("keydown", on, true);
    window.removeEventListener("keyup", on, true);
  };
  // after this very press has passed
  queueMicrotask(() => {
    window.addEventListener("keydown", on, true);
    window.addEventListener("keyup", on, true);
  });
}

function swallowWheel() {
  const on = (e: WheelEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  window.addEventListener("wheel", on, { capture: true, passive: false });
  window.setTimeout(() => window.removeEventListener("wheel", on, true), WHEEL_MS);
}
