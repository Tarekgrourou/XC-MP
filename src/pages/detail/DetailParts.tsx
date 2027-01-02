// Detail template (1.3 D1, CR-23; was R2): the band (DetailHeader: art 160, type label, title, byline, facts, actions),
// stacked sections (DetailSection), the About tiles (AboutTiles) and the compact bar on scroll (CompactBar), plus the
// older fact cards (AboutRow, DetailCard; Playlist, Genre, Decade until their stages) and small value helpers.
import { Fragment, useEffect, useState, type ReactNode, type Ref, type RefObject } from "react";
import { t } from "../../i18n";

import { useBreakpoint } from "../../shell/breakpoints";
import { Button } from "../../ui/controls";
import type { IconName } from "../../ui/icon-names";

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
  /** the actions stay on one line: the row to measure (useFold), and how many are in ⋯ */
  actionsRef?: Ref<HTMLDivElement>;
  folded?: number;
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
        <div ref={p.actionsRef} className="dh-actions" data-fold={p.folded} role="toolbar" aria-label={p.actionsLabel}>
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

/** What the main button says: `name` in full for screen readers when the label is cut. */
export interface MainAction {
  label: ReactNode;
  icon?: IconName;
  tip?: string;
  name?: string;
}

/** 1.3 compact bar (CR-23, open decision 5 = build): pins to the top of the page scroll once the band has scrolled
 *  out above it. Cover 32 · title · Play, nothing else. Takes no room in the page; inert while hidden. */
export function CompactBar({ band, scrollRef, art, title, play, onPlay, disabled }: { band: RefObject<HTMLElement | null>; scrollRef: RefObject<HTMLElement | null>; art: ReactNode; title: string; play: MainAction; onPlay: () => void; disabled?: boolean }) {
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
        <Button variant="primary" icon={play.icon ?? "play"} size="sm" disabled={disabled} title={play.tip} aria-label={play.name} onClick={onPlay}>
          {play.label}
        </Button>
      </div>
    </div>
  );
}
