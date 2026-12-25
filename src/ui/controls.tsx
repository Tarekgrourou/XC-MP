// Primitives from COMPONENT-REGISTRY: XC-IconButton, XC-Button, XC-Tabs (command look, segmented), PanelTabs (R6), XC-Slider.
import { useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Icon, type IconSize } from "./Icon";
import type { IconName } from "./icon-names";
import { num } from "../i18n";
import "./controls.css";
import "./panel-tabs.css";

type Size = "xs" | "sm" | "md" | "lg";
const ICON_FOR: Record<Size, IconSize> = { xs: "xs", sm: "sm", md: "md", lg: "lg" };

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: IconName;
  label: string;
  size?: Size;
  look?: "ghost" | "solid-round";
  pressed?: boolean;
  /** Mirror the glyph in RTL (back / forward, chevrons, queue actions). */
  mirror?: boolean;
  /** Shortcut shown in the tooltip, e.g. "Ctrl K". */
  shortcut?: string;
}

export function IconButton({ icon, label, size = "sm", look = "ghost", pressed, mirror, shortcut, className, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`xc-icon-btn ${className ?? ""}`}
      data-size={size}
      data-look={look}
      {...rest}
    >
      <Icon name={icon} size={ICON_FOR[size]} className={mirror ? "mirror" : undefined} />
      {pressed && look === "ghost" ? <span className="xc-toggle-dot" aria-hidden /> : null}
    </button>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md";
  icon?: IconName;
  children: ReactNode;
}

export function Button({ variant = "secondary", size = "sm", icon, children, className, ...rest }: ButtonProps) {
  return (
    <button type="button" className={`xc-btn ${className ?? ""}`} data-variant={variant} data-size={size} {...rest}>
      {icon ? <Icon name={icon} size={size === "sm" ? "sm" : "md"} /> : null}
      <span className="xc-btn-label">{children}</span>
    </button>
  );
}

interface TabsProps<T extends string> {
  label: string;
  value: T;
  onChange: (v: T) => void;
  tabs: { value: T; label: string; icon?: IconName; count?: number; /** shortcut tip, e.g. "Ctrl 1" */ hint?: string; keys?: string }[];
  idPrefix: string;
  /** panel (segmented, sidebar / right panel) · underline (page level, h 36) · command (command bar, R1: ink when active) */
  look?: "panel" | "underline" | "command";
}

/** XC-Tabs. Arrow keys move selection (← → Home End). */
export function Tabs<T extends string>({ label, value, onChange, tabs, idPrefix, look = "panel" }: TabsProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const rtl = document.documentElement.dir === "rtl";
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key as "ArrowRight"];
    let next = i;
    if (step) next = (i + step + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return;
    e.preventDefault();
    onChange(tabs[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div className="xc-tabs" role="tablist" aria-label={label} data-look={look}>
      {tabs.map((t, i) => {
        const selected = t.value === value;
        return (
          <button
            key={t.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            id={`${idPrefix}-tab-${t.value}`}
            aria-controls={`${idPrefix}-panel`}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className="xc-tab t-label"
            title={look === "command" ? (t.hint ?? t.label) : t.hint}
            aria-label={look === "command" ? (t.count !== undefined ? `${t.label} ${num(t.count)}` : t.label) : undefined}
            aria-keyshortcuts={t.keys}
            onClick={() => onChange(t.value)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {t.icon ? <Icon name={t.icon} size="sm" /> : null}
            <span>{t.label}</span>
            {t.count !== undefined ? <span className="xc-tab-count t-tech">{num(t.count)}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

interface PanelTabsProps<T extends string> {
  label: string;
  value: T;
  onChange: (v: T) => void;
  tabs: { value: T; label: string; icon: IconName; count?: number }[];
  idPrefix: string;
}

/** PanelTabs (R6, P2): the sidebar and right-panel tab strip. Fits by its own width (container query in
    panel-tabs.css): 300 px or wider every tab shows icon + label (+ count); narrower only the active tab keeps its
    label, the others are icon (+ count) with the full name in the tooltip and aria-label. A label is never
    truncated. Arrow keys move focus (Home / End too); Enter or Space selects. */
export function PanelTabs<T extends string>({ label, value, onChange, tabs, idPrefix }: PanelTabsProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const rtl = document.documentElement.dir === "rtl";
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key as "ArrowRight"];
    let next: number;
    if (step) next = (i + step + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return;
    e.preventDefault();
    refs.current[next]?.focus();
  };
  return (
    <div className="pt-strip" role="tablist" aria-label={label}>
      {tabs.map((t, i) => {
        const selected = t.value === value;
        const name = t.count !== undefined ? t.label + " " + num(t.count) : t.label;
        return (
          <button
            key={t.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={idPrefix + "-tab-" + t.value}
            aria-controls={idPrefix + "-panel"}
            aria-selected={selected}
            aria-label={name}
            title={t.label}
            tabIndex={selected ? 0 : -1}
            className="pt-tab t-label"
            onClick={() => onChange(t.value)}
            onKeyDown={(e) => onKey(e, i)}
          >
            <Icon name={t.icon} size="sm" />
            <span className="pt-label">{t.label}</span>
            {t.count !== undefined ? <span className="pt-count t-tech">{num(t.count)}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

interface SliderProps {
  label: string;
  value: number; // 0..1
  /** Pointer down (`first`), every move, and keys when there is no `onCommit`. */
  onChange: (v: number, first: boolean) => void;
  /** Only the end result counts (seek bar): the pointer was released, or a key was pressed (`key`). */
  onCommit?: (v: number, key: boolean) => void;
  /** Windows took the pointer away: nothing was chosen. */
  onCancel?: () => void;
  valueText: (v: number) => string;
  /** Keyboard step as a fraction of the range. */
  step: number;
  className?: string;
}

/** XC-Slider: track 4 · thumb 12 on hover/drag · hit area 24. Follows the pointer with no easing. */
export function Slider({ label, value, onChange, valueText, step, className, onCommit, onCancel }: SliderProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const fromPointer = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  };
  const byKey = (v: number) => (onCommit ? onCommit(v, true) : onChange(v, true));
  const onKey = (e: KeyboardEvent) => {
    const map: Record<string, number> = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step };
    if (e.key in map) byKey(Math.min(1, Math.max(0, value + map[e.key])));
    else if (e.key === "Home") byKey(0);
    else if (e.key === "End") byKey(1);
    else return;
    e.preventDefault();
  };
  const pct = `${(value * 100).toFixed(3)}%`;
  return (
    <div
      ref={ref}
      className={`xc-slider ${className ?? ""}`}
      data-dragging={dragging || undefined}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      aria-valuetext={valueText(value)}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        onChange(fromPointer(e), true);
      }}
      onPointerMove={(e) => dragging && onChange(fromPointer(e), false)}
      onPointerUp={(e) => {
        if (dragging) onCommit?.(fromPointer(e), false);
        setDragging(false);
      }}
      onPointerCancel={() => {
        setDragging(false);
        onCancel?.();
      }}
    >
      <div className="xc-slider-track">
        <div className="xc-slider-fill" style={{ inlineSize: pct }} />
      </div>
      <div className="xc-slider-thumb" style={{ insetInlineStart: pct }} />
    </div>
  );
}

interface ToggleProps {
  checked: boolean;
  onChange: (v: boolean) => void;
  /** id of the visible label (Settings row) */
  labelledBy?: string;
  describedBy?: string;
  disabled?: boolean;
}

/** XC-Toggle: 32 × 18 track, 14 thumb. role=switch; Space toggles (native button). */
export function Toggle({ checked, onChange, labelledBy, describedBy, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      className="xc-toggle"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="xc-toggle-thumb" aria-hidden />
    </button>
  );
}

interface SegmentedProps<T extends string> {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; lang?: string; dir?: "ltr" | "rtl" | "auto" }[];
  labelledBy?: string;
  describedBy?: string;
}

/** Segmented choice (XC-Tabs panel look) as a radio group: ← → Home End move and select. */
export function Segmented<T extends string>({ value, onChange, options, labelledBy, describedBy }: SegmentedProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const rtl = document.documentElement.dir === "rtl";
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 1, ArrowUp: -1 }[e.key as "ArrowRight"];
    let next = i;
    if (step) next = (i + step + options.length) % options.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = options.length - 1;
    else return;
    e.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div className="xc-tabs xc-seg" role="radiogroup" aria-labelledby={labelledBy} aria-describedby={describedBy} data-look="panel">
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            className="xc-tab t-label"
            lang={o.lang}
            dir={o.dir}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
