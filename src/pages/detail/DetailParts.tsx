// Detail template (1.3 D1, CR-23; was R2): the band (DetailHeader: art 160, type label, title, byline, facts, actions),
// stacked sections (DetailSection), the About tiles (AboutTiles) and the compact bar on scroll (CompactBar), plus the
// older fact cards (AboutRow, DetailCard; Playlist, Genre, Decade until their stages) and small value helpers.
import { Children, Fragment, useEffect, useState, type ReactNode, type Ref, type RefObject } from "react";
import { t } from "../../i18n";
import { formatClock, formatDate } from "../../i18n/format";
import { useBreakpoint } from "../../shell/breakpoints";
import { Button } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import "./detail.css";

/** Header band: art slot (--art-lg; --art-md under 1100) · eyebrow · title · meta · actions | icons · optional second row.
 *  Bottom-aligned to the art (D-03). `heading` replaces the h1 (playlist rename field). */
export function DetailHeader(p: {
  art: ReactNode;
  round?: boolean;
  eyebrow: string;
  title?: ReactNode;
  heading?: ReactNode;
  /** 1.3 D1: the album's artist on its own line under the title */
  byline?: ReactNode;
  /** the band element, for the compact bar (CR-23) */
  bandRef?: Ref<HTMLElement>;
  titleId?: string;
  meta?: ReactNode[];
  below?: ReactNode;
  actionsLabel: string;
  actions: ReactNode;
  icons?: ReactNode;
  extra?: ReactNode;
}) {
  const narrow = useBreakpoint().mode === "rail";
  const meta = (p.meta ?? []).filter((m) => m !== null && m !== undefined && m !== false && m !== "");
  return (
    <header ref={p.bandRef} className="dh" data-narrow={narrow || undefined}>
      <div className="dh-art" data-round={p.round || undefined}>
        {p.art}
      </div>
      <div className="dh-text">
        <span className="t-caption dh-eyebrow">{p.eyebrow}</span>
        {p.heading ?? (
          <h1 id={p.titleId} className="t-display dh-title" dir="auto">
            {p.title}
          </h1>
        )}
        {p.byline ? <div className="t-body-strong dh-byline">{p.byline}</div> : null}
        {meta.length ? (
          <p className="t-meta dh-meta">
            {meta.map((m, i) => (
              <Fragment key={i}>
                {i ? (
                  <span className="dh-dot" aria-hidden>
                    ·
                  </span>
                ) : null}
                {m}
              </Fragment>
            ))}
          </p>
        ) : null}
        {p.below}
        <div className="dh-actions" role="toolbar" aria-label={p.actionsLabel}>
          {p.actions}
          {p.icons ? (
            <>
              {p.actions ? <span className="dh-div" aria-hidden /> : null}
              {p.icons}
            </>
          ) : null}
        </div>
        {p.extra ? <div className="dh-extra">{p.extra}</div> : null}
      </div>
    </header>
  );
}

/** "About": the page's fact cards side by side (auto-fit, --panel-w-min each), equal height in a row; stacks when narrow. */
export function AboutRow({ id, children }: { id: string; children: ReactNode }) {
  if (!Children.toArray(children).length) return null;
  return (
    <section className="dh-about" aria-labelledby={id}>
      <h2 id={id} className="t-heading dh-about-title">
        {t("detail.about")}
      </h2>
      <div className="dh-about-grid">{children}</div>
    </section>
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

/** 1.3 D1 section (CR-23): 15/600 heading, muted meta, its own controls on the end side. Sections stack; no tabs. */
export function DetailSection({ id, title, meta, controls, children }: { id: string; title: ReactNode; meta?: ReactNode; controls?: ReactNode; children: ReactNode }) {
  return (
    <section className="dt-section" aria-labelledby={id}>
      <div className="dt-section-head">
        <h2 id={id} className="t-heading" dir="auto">
          {title}
        </h2>
        {meta ? <span className="t-meta dt-section-note">{meta}</span> : null}
        {controls ? <div className="dt-section-tools">{controls}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** 1.3 D1 "About": label over value tiles in one row (CR-24, CR-25); tiles with no value are dropped. */
export function AboutTiles({ id, tiles, title }: { id: string; tiles: [string, ReactNode | undefined | null | false][]; title?: string }) {
  const shown = tiles.filter(([, v]) => v !== undefined && v !== null && v !== false && v !== "");
  if (!shown.length) return null;
  return (
    <DetailSection id={id} title={title ?? t("detail.about")}>
      <dl className="dt-tiles">
        {shown.map(([k, v]) => (
          <div key={k} className="dt-tile">
            <dt className="t-meta dt-tile-k">{k}</dt>
            <dd className="t-body-strong dt-tile-v">{v}</dd>
          </div>
        ))}
      </dl>
    </DetailSection>
  );
}

/** 1.3 compact bar (CR-23, open decision 5 = build): pins to the top of the page scroll once the band has scrolled
 *  out above it. Cover 32 · title · Play, nothing else. Takes no room in the page; inert while hidden. */
export function CompactBar({ band, scrollRef, art, title, playLabel, onPlay, disabled }: { band: RefObject<HTMLElement | null>; scrollRef: RefObject<HTMLElement | null>; art: ReactNode; title: string; playLabel: string; onPlay: () => void; disabled?: boolean }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = band.current;
    const root = scrollRef.current;
    if (!el || !root) return;
    const io = new IntersectionObserver(([e]) => setShown(!e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0)), { root, threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [band, scrollRef]);
  return (
    <div className="dh-pin">
      <div className="dh-bar" data-shown={shown || undefined} inert={!shown} aria-hidden={!shown}>
        <div className="dh-bar-art">{art}</div>
        <span className="t-body-strong dh-bar-title" dir="auto">
          {title}
        </span>
        <Button variant="primary" icon="play" size="sm" disabled={disabled} onClick={onPlay}>
          {playLabel}
        </Button>
      </div>
    </div>
  );
}
