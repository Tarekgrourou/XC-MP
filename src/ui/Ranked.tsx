// P5 ranked rows for short lists (≤ 50, plain DOM): Favorites › Habits Top artists / genres, Most played Albums /
// Artists. Long track lists use TrackList's "ranked" pattern (virtualised).
import type { ReactNode } from "react";
import { num, t } from "../i18n";
import "./ranked.css";

export interface RankRow {
  key: number;
  name: string;
  sub: string;
  n: number;
  art: ReactNode;
  open: () => void;
}

/** P5 ranked rows (--tl-h-p5): rank · art · name / "n albums" · bar · plays. The leader's bar is ink, the rest grey;
 *  only the leader says "76 plays", the others give the number (CR-28, greyscale only). */
export function Ranked({ rows, label }: { rows: RankRow[]; label: string }) {
  const top = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ol className="hb-ranked" aria-label={label}>
      {rows.map((r, i) => (
        <li key={r.key}>
          <button type="button" className="hb-rank-row" onClick={r.open} aria-label={`${r.name} · ${t("home.rotation.plays", { n: r.n })}`}>
            <span className="t-tech ho-muted hb-rank">{num(i + 1)}</span>
            {r.art}
            <span className="hb-rank-text">
              <span className="t-body fv-ellipsis" dir="auto">
                {r.name}
              </span>
              <span className="t-meta fv-ellipsis hb-rank-sub">{r.sub}</span>
            </span>
            <span className="hb-track" data-lead={i === 0 || undefined} aria-hidden>
              <span style={{ inlineSize: `${(r.n / top) * 100}%` }} />
            </span>
            <span className="t-tech hb-n">{i === 0 ? t("home.rotation.plays", { n: r.n }) : num(r.n)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
