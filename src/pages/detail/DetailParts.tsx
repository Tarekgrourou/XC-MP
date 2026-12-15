// R2 detail template (Album, Playlist, Artist, Genre, Decade, Favorites): a full-width header band (DetailHeader)
// and an About row of fact cards (AboutRow), plus the cards (Details, Your listening, In your playlists, Top artists,
// Quality mix) and small value helpers. No column beside content of unknown length (R2, R4).
import { Children, Fragment, type ReactNode } from "react";
import { t } from "../../i18n";
import { formatClock, formatDate } from "../../i18n/format";
import { useBreakpoint } from "../../shell/breakpoints";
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
    <header className="dh" data-narrow={narrow || undefined}>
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
              <span className="dh-div" aria-hidden />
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
