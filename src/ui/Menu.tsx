// XC-Menu: one menu for context and dropdown actions (registry XC-Menu).
// radius-xl · pad 4 · item h 28 · min w 200 · body 13 · icon 16 · enter 150 ms / exit 100 ms.
// Opens at the pointer or under an anchor, flips to stay on screen, mirrors in RTL. Keyboard ↑ ↓ Home End
// Enter Esc → ← (submenus); focus returns to the opener.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";
import type { IconName } from "./icon-names";
import "./menu.css";
import { cssMs } from "./cssTime";

export type MenuItem = {
      kind?: "item";
      id: string;
      label: string;
      icon?: IconName;
      shortcut?: string;
      /** second line (grouped menu, e.g. Listening modes) */
      sub?: string;
      checked?: boolean;
      disabled?: boolean;
      /** reason shown as a tooltip when disabled */
      hint?: string;
      destructive?: boolean;
      submenu?: MenuEntry[];
      onSelect?: () => void;
    };
export type MenuEntry =
  | MenuItem
  | { kind: "separator"; id: string }
  | { kind: "heading"; id: string; label: string }
  | { kind: "note"; id: string; label: string };

export type MenuAnchor = { x: number; y: number } | { rect: DOMRect; align?: "start" | "end" };

interface Props {
  entries: MenuEntry[];
  anchor: MenuAnchor;
  label: string;
  onClose: () => void;
  /** element to refocus when the menu closes */
  returnFocus?: HTMLElement | null;
}

const isRtl = () => document.documentElement.dir === "rtl";

function place(el: HTMLElement, anchor: MenuAnchor) {
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const gap = 4;
  let x: number;
  let y: number;
  if ("rect" in anchor) {
    const endAligned = (anchor.align === "end") !== isRtl();
    x = endAligned ? anchor.rect.right - r.width : anchor.rect.left;
    y = anchor.rect.bottom + gap;
    if (y + r.height > vh - gap) y = anchor.rect.top - r.height - gap; // flip up
  } else {
    x = isRtl() ? anchor.x - r.width : anchor.x;
    y = anchor.y;
    if (y + r.height > vh - gap) y = Math.max(gap, anchor.y - r.height);
  }
  x = Math.min(Math.max(gap, x), vw - r.width - gap);
  y = Math.min(Math.max(gap, y), vh - r.height - gap);
  el.style.insetInlineStart = "auto";
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
}

export function Menu({ entries, anchor, label, onClose, returnFocus }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(-1);
  const [sub, setSub] = useState<{ index: number; rect: DOMRect } | null>(null);
  const [closing, setClosing] = useState(false);
  const items = entries.map((e, i) => ({ e, i })).filter(({ e }) => (e.kind ?? "item") === "item" && !(e as { disabled?: boolean }).disabled);

  const close = useCallback(() => {
    setClosing(true);
    const done = () => {
      onClose();
      returnFocus?.focus();
    };
    const dur = cssMs("--duration-fast");
    if (dur > 0) window.setTimeout(done, dur);
    else done();
  }, [onClose, returnFocus]);

  useLayoutEffect(() => {
    if (ref.current) place(ref.current, anchor);
    ref.current?.focus();
  }, [anchor]);

  useEffect(() => {
    const onDown = (ev: PointerEvent) => {
      const t = ev.target as Node;
      if (!ref.current?.contains(t) && !(t as HTMLElement).closest?.(".xc-menu")) close();
    };
    const onBlur = () => close();
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("resize", onBlur);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", onBlur);
    };
  }, [close]);

  const choose = (i: number) => {
    const e = entries[i];
    if ((e.kind ?? "item") !== "item") return;
    const it = e as MenuItem;
    if (it.disabled) return;
    if (it.submenu) {
      const el = ref.current?.querySelector<HTMLElement>(`[data-index="${i}"]`);
      if (el) setSub({ index: i, rect: el.getBoundingClientRect() });
      return;
    }
    close();
    it.onSelect?.();
  };

  const onKey = (ev: React.KeyboardEvent) => {
    const pos = items.findIndex(({ i }) => i === active);
    const move = (d: number) => {
      if (!items.length) return;
      const next = items[(pos + d + items.length) % items.length].i;
      setActive(next);
      ref.current?.querySelector<HTMLElement>(`[data-index="${next}"]`)?.focus();
    };
    const into = isRtl() ? "ArrowLeft" : "ArrowRight";
    const out = isRtl() ? "ArrowRight" : "ArrowLeft";
    if (ev.key === "ArrowDown") move(pos < 0 ? 1 : 1);
    else if (ev.key === "ArrowUp") move(pos < 0 ? 0 : -1);
    else if (ev.key === "Home") move(-pos);
    else if (ev.key === "End") move(items.length - 1 - pos);
    else if (ev.key === "Enter" || ev.key === " " || ev.key === into) {
      if (active >= 0 && (ev.key !== into || (entries[active] as { submenu?: unknown }).submenu)) choose(active);
    } else if (ev.key === "Escape" || ev.key === out) close();
    else if (ev.key === "Tab") close();
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  };

  const body: ReactNode = (
    <div
      ref={ref}
      className="xc-menu"
      data-closing={closing || undefined}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKey}
      onContextMenu={(e) => e.preventDefault()}
    >
      {entries.map((e, i) => {
        const kind = e.kind ?? "item";
        if (kind === "separator") return <div key={e.id} className="xc-menu-sep" role="separator" />;
        if (kind === "heading") return <div key={e.id} className="xc-menu-heading t-caption">{(e as { label: string }).label}</div>;
        if (kind === "note") return <div key={e.id} className="xc-menu-note t-meta">{(e as { label: string }).label}</div>;
        const it = e as MenuItem;
        const role = it.checked !== undefined ? "menuitemcheckbox" : "menuitem";
        return (
          <button
            key={it.id}
            type="button"
            data-index={i}
            role={role}
            aria-checked={it.checked}
            aria-disabled={it.disabled || undefined}
            aria-haspopup={it.submenu ? "menu" : undefined}
            title={it.disabled ? it.hint : undefined}
            tabIndex={-1}
            className="xc-menu-item t-body"
            data-sub={it.sub ? true : undefined}
            data-destructive={it.destructive || undefined}
            data-active={active === i || undefined}
            onMouseEnter={() => setActive(i)}
            onClick={() => choose(i)}
          >
            <span className="xc-menu-icon">{it.checked ? <Icon name="check" size="md" /> : it.icon ? <Icon name={it.icon} size="md" /> : null}</span>
            {it.sub ? (
              <span className="xc-menu-label xc-menu-label-2">
                <span dir="auto">{it.label}</span>
                <span className="t-meta xc-menu-sub" dir="auto">{it.sub}</span>
              </span>
            ) : (
              <span className="xc-menu-label" dir="auto">{it.label}</span>
            )}
            {it.shortcut ? <span className="xc-menu-shortcut t-meta" dir="ltr">{it.shortcut}</span> : null}
            {it.submenu ? <Icon name="chev" size="xs" className="mirror" /> : null}
          </button>
        );
      })}
      {sub ? (
        <Menu
          entries={(entries[sub.index] as { submenu: MenuEntry[] }).submenu}
          anchor={{ x: isRtl() ? sub.rect.left : sub.rect.right, y: sub.rect.top - 4 }}
          label={(entries[sub.index] as { label: string }).label}
          onClose={() => setSub(null)}
          returnFocus={ref.current?.querySelector<HTMLElement>(`[data-index="${sub.index}"]`)}
        />
      ) : null}
    </div>
  );
  // Keep a dialog's menus above its scrim and outside its scrollable content.
  return createPortal(body, returnFocus?.closest(".xc-dialog") ?? document.body);
}

/** Convenience: state + open helpers for a button-anchored menu. */
export function useMenu() {
  const [state, setState] = useState<{ anchor: MenuAnchor; opener: HTMLElement | null } | null>(null);
  return {
    open: (anchor: MenuAnchor, opener: HTMLElement | null = null) => setState({ anchor, opener }),
    openFromButton: (el: HTMLElement, align: "start" | "end" = "start") => setState({ anchor: { rect: el.getBoundingClientRect(), align }, opener: el }),
    close: () => setState(null),
    state,
  };
}
