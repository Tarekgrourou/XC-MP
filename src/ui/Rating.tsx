// XC-Rating (1.1 CR-08, G2 06): five 24 × 24 star targets. Filled = the rating, outlines = the rest; shape
// carries the value, not colour. Stars are ink (text.primary), never accent; the hover preview fills to the
// pointer in text.secondary and the tooltip names the value and its key. Clicking the current value clears it.
// Keyboard on the group: ← → move the preview, Enter sets, 0 clears, 1–5 set, Esc cancels.
// Mixed (multi-selection): outlines plus the word "Mixed". Disabled: dashed outlines, no hover, tooltip says why.
import { useRef, useState, type KeyboardEvent } from "react";
import { t } from "../i18n";
import { Icon } from "./Icon";
import "./rating.css";

interface Props {
  value: number;
  onSet: (value: number) => void;
  mixed?: boolean;
  disabled?: boolean;
  /** tooltip when disabled ("File unavailable") */
  reason?: string;
  /** rows own keyboard focus (keys 1–5), so the group stays out of the tab order there */
  tabIndex?: number;
  className?: string;
}

const STARS = [1, 2, 3, 4, 5];

export function RatingStars({ value, onSet, mixed = false, disabled = false, reason, tabIndex = 0, className }: Props) {
  const [preview, setPreview] = useState<number | null>(null);
  const shown = disabled ? (mixed ? 0 : value) : (preview ?? (mixed ? 0 : value));
  const previewing = preview !== null && !disabled;
  const set = (v: number) => {
    setPreview(null);
    if (!disabled) onSet(v);
  };
  const at = useRef<number | null>(null); // the star under the pointer: a click on it is not undone by the next small move
  const over = (n: number | null) => {
    if (disabled || at.current === n) return;
    at.current = n;
    setPreview(n);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const base = preview ?? (mixed ? 0 : value);
    const up = rtl ? "ArrowLeft" : "ArrowRight";
    const down = rtl ? "ArrowRight" : "ArrowLeft";
    if (e.key === up) setPreview(Math.min(5, base + 1));
    else if (e.key === down) setPreview(Math.max(1, base - 1));
    else if (e.key === "Enter" && preview !== null) set(preview);
    else if (e.key === "Escape" && preview !== null) setPreview(null);
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1 && "012345".includes(e.key)) {
      const n = Number(e.key);
      if (n !== value || mixed) set(n);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const text = mixed ? t("rating.mixed") : value ? t("rating.value", { n: value }) : t("rating.none");
  return (
    <div
      className={`rt ${className ?? ""}`}
      role="slider"
      aria-label={t("rating.label")}
      aria-valuemin={0}
      aria-valuemax={5}
      aria-valuenow={mixed ? undefined : value}
      aria-valuetext={previewing ? t("rating.rate", { n: preview! }) : text}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : tabIndex}
      data-disabled={disabled || undefined}
      data-preview={previewing || undefined}
      title={disabled ? reason : undefined}
      dir="ltr"
      onKeyDown={onKey}
      onBlur={() => setPreview(null)}
      onPointerLeave={() => over(null)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {STARS.map((n) => (
        <span
          key={n}
          className="rt-star"
          data-on={n <= shown || undefined}
          title={disabled ? undefined : t("rating.tip", { n })}
          // move, not enter: a row that slides under a still pointer (scroll, a new order) must keep showing its own rating
          onPointerMove={() => over(n)}
          onClick={() => !disabled && set(n === value && !mixed ? 0 : n)}
        >
          <Icon name={n <= shown ? "star-f" : "star"} size="md" />
        </span>
      ))}
      {mixed ? <span className="t-meta rt-mixed">{t("rating.mixed")}</span> : null}
    </div>
  );
}

/** Album average (display only, never editable): one star glyph + the number; `of`: "8 of 11 rated". */
export function RatingAverage({ avg, rated, of }: { avg: number; rated?: number; of?: number }) {
  return (
    <span className="rt-avg t-meta" aria-label={t("rating.avg", { avg: avg.toFixed(1) })}>
      <Icon name="star-f" size="xs" />
      <span dir="ltr">{avg.toFixed(1)}</span>
      {rated !== undefined && of !== undefined ? <span className="rt-avg-of">{t("rating.ratedOf", { n: rated, of })}</span> : null}
    </span>
  );
}
