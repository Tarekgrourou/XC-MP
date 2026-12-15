// XC-Overlay · dialog: title (title-2) · body · actions right. radius-xl · elev-4 · pad 20 · scrim.
// Focus trap; Esc closes; focus returns to the opener; role=dialog aria-modal.
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "./controls";
import { t } from "../i18n";
import "./dialog.css";

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
  size?: "sm" | "lg" | "settings";
}

const FOCUSABLE = "button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])";

export function Dialog({ title, onClose, children, actions, size = "sm" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(document.activeElement as HTMLElement | null);
  useEffect(() => {
    const first = ref.current?.querySelector<HTMLElement>("[data-autofocus]") ?? ref.current?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const back = opener.current;
    return () => back?.focus();
  }, []);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    } else if (e.key === "Tab") {
      e.stopPropagation(); // a dialog opened from a dialog keeps its own focus trap
      const f = [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
      if (!f.length) return;
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) {
        e.preventDefault();
        f[f.length - 1].focus();
      } else if (!e.shiftKey && i === f.length - 1) {
        e.preventDefault();
        f[0].focus();
      }
    }
  };
  return createPortal(
    <div className="xc-scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="xc-dialog" data-size={size} role="dialog" aria-modal="true" aria-label={title} onKeyDown={onKey}>
        <header className="xc-dialog-head">
          <h2 className="t-title-2">{title}</h2>
          <IconButton icon="close" label={t("action.close")} size="sm" onClick={onClose} />
        </header>
        <div className="xc-dialog-body">{children}</div>
        {actions ? <footer className="xc-dialog-actions">{actions}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}
