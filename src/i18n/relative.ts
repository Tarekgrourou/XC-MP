import { t } from "./index";

/** "today" · "3 days ago" · "2 months ago" */
export function relative(ms: number, now: number) {
  const d = Math.max(0, Math.floor((now - ms) / 86_400_000));
  if (d === 0) return t("rel.today");
  if (d === 1) return t("rel.yesterday");
  if (d < 14) return t("rel.days", { n: d });
  if (d < 60) return t("rel.weeks", { n: Math.round(d / 7) });
  if (d < 365) return t("rel.months", { n: Math.round(d / 30) });
  return t("rel.years", { n: Math.round(d / 365) });
}
