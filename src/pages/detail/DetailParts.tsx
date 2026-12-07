// CR-09 detail pages (Album, Playlist): info column on the start side + main column, the info cards (Details,
// Your listening, In your playlists, Top artists, Quality mix) and small value helpers.
// The info column narrows (art-xl wide) when the main column would drop below the workspace minimum: with the
// queue open or at 1100 (G4 02, 03, 07).
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { t } from "../../i18n";
import { formatClock, formatDate } from "../../i18n/format";
import { Icon } from "../../ui/Icon";
import "./detail.css";

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;

export function DetailLayout({ info, children, className }: { info: ReactNode | ((narrow: boolean) => ReactNode); children: ReactNode | ((narrow: boolean) => ReactNode); className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < cssPx("--panel-w-min") + cssPx("--space-800") + cssPx("--workspace-w-min")));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className={`dt ${className ?? ""}`} data-narrow={narrow || undefined}>
      <aside className="dt-info">{typeof info === "function" ? info(narrow) : info}</aside>
      <div className="dt-main">{typeof children === "function" ? children(narrow) : children}</div>
    </div>
  );
}

export function DetailCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="dt-card" aria-label={title}>
      <h2 className="t-caption dt-card-title">{title}</h2>
      {children}
    </section>
  );
}

/** Label · value rows; rows with no value are dropped (only metadata the library has). */
export function Facts({ rows }: { rows: [string, ReactNode | undefined | null | false][] }) {
  const shown = rows.filter(([, v]) => v !== undefined && v !== null && v !== false && v !== "");
  if (!shown.length) return null;
  return (
    <dl className="dt-facts t-meta">
      {shown.map(([k, v]) => (
        <div key={k} className="dt-fact">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "Today, 1:12 PM" · "Yesterday, 9:03 AM" · a date. */
export function whenPlayed(ms: number, now = Date.now()): string {
  const day = (x: number) => Math.floor((x - new Date(x).getTimezoneOffset() * 60_000) / 86_400_000);
  const d = day(now) - day(ms);
  if (d === 0) return t("detail.todayAt", { time: formatClock(ms) });
  if (d === 1) return t("detail.yesterdayAt", { time: formatClock(ms) });
  return formatDate(ms);
}

/** "83 · 7th in library" */
export const playsWithRank = (plays: number, rank?: number) => (rank ? t("detail.playsRank", { plays, rank: ordinal(rank) }) : String(plays));

const ordRules = new Intl.PluralRules("en", { type: "ordinal" });
export function ordinal(n: number): string {
  const k = ordRules.select(n);
  return t(k === "one" ? "ord.one" : k === "two" ? "ord.two" : k === "few" ? "ord.few" : "ord.other", { n });
}

/** Average rating as five stars (filled up to the rounded average), with the count. */
export function RatingValue({ avg, n }: { avg: number; n: number }) {
  const full = Math.round(avg);
  return (
    <span className="dt-rating" aria-label={t("detail.rating.label", { avg: Math.round(avg * 10) / 10, max: 5, n })}>
      <span className="dt-stars" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <Icon key={i} name={i <= full ? "star-f" : "star"} size="xs" />
        ))}
      </span>
      <span>{t("detail.rating.avg", { n })}</span>
    </span>
  );
}
