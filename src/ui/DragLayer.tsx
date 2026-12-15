// What a drag shows (ui/drag.ts): a label chip at the pointer, the 2 px accent line at the drop point of an ordered
// list, or an accent ring around a whole target (a playlist, the queue). Drawn on top; the page itself is untouched.
import { useDrag } from "./drag";
import "./drag.css";

export function DragLayer() {
  const d = useDrag();
  if (!d) return null;
  const whole = d.hit && d.hit.index === undefined ? document.querySelector<HTMLElement>(`[data-drop="${CSS.escape(d.hit.target)}"]`) : null;
  const ring = whole?.getBoundingClientRect();
  return (
    <div className="drag-layer" aria-hidden>
      {ring ? <div className="drag-ring" style={{ left: ring.left, top: ring.top, width: ring.width, height: ring.height }} /> : null}
      {d.line ? (
        d.line.height !== undefined ? (
          <div className="drag-line" data-axis="x" style={{ left: d.line.left, top: d.line.top, height: d.line.height }} />
        ) : (
          <div className="drag-line" style={{ left: d.line.left, top: d.line.top, width: d.line.width }} />
        )
      ) : null}
      {d.payload.preview ? (
        <div
          className="drag-lift"
          style={{
            translate: `${d.x - d.payload.preview.width / 2}px ${d.y - d.payload.preview.height / 2}px`,
            width: d.payload.preview.width,
            height: d.payload.preview.height,
          }}
        >
          {d.payload.preview.node}
        </div>
      ) : (
        <div className="drag-chip t-label" style={{ translate: `${d.x}px ${d.y}px` }}>
          {d.payload.label}
        </div>
      )}
    </div>
  );
}
