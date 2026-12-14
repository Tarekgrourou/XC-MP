// In-app confirm (XC-Overlay dialog sm): follows the theme and the interface direction, unlike a native OS dialog.
// confirm() resolves true on the confirm button, false on Cancel, Esc, the close button or a click on the scrim.
import { useSyncExternalStore } from "react";
import { Dialog } from "./Dialog";
import { Button } from "./controls";

interface Request {
  title: string;
  body: string;
  /** shown under the body, e.g. file names (left to right), then `more` */
  list?: string[];
  more?: string;
  /** where Enter lands; "cancel" for actions on files */
  defaultFocus?: "confirm" | "cancel";
  confirmLabel: string;
  cancelLabel: string;
  resolve: (ok: boolean) => void;
}

let current: Request | null = null;
const listeners = new Set<() => void>();
const set = (r: Request | null) => {
  current = r;
  for (const l of listeners) l();
};

export function confirm(o: Omit<Request, "resolve">): Promise<boolean> {
  current?.resolve(false);
  return new Promise((resolve) => set({ ...o, resolve }));
}

export function ConfirmHost() {
  const req = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
  );
  if (!req) return null;
  const done = (ok: boolean) => {
    set(null);
    req.resolve(ok);
  };
  return (
    <Dialog
      title={req.title}
      onClose={() => done(false)}
      actions={
        <>
          <Button variant="secondary" data-autofocus={req.defaultFocus === "cancel" || undefined} onClick={() => done(false)}>{req.cancelLabel}</Button>
          <Button variant="primary" data-autofocus={req.defaultFocus !== "cancel" || undefined} onClick={() => done(true)}>{req.confirmLabel}</Button>
        </>
      }
    >
      <p className="t-body">{req.body}</p>
      {req.list?.length ? (
        <ul className="xc-dialog-list t-meta">
          {req.list.map((x, i) => (
            <li key={i} dir="auto" title={x}>{x}</li>
          ))}
          {req.more ? <li>{req.more}</li> : null}
        </ul>
      ) : null}
    </Dialog>
  );
}
