// How an output is shown in the picker (1.5 CR-57): the part that tells devices apart is the title, and the icon is
// what Windows says the device is, never a guess from its name.
import type { IconName } from "../ui/icon-names";
import type { OutputDevice } from "./player";

export interface DeviceRow {
  id: string;
  title: string;
  sub: string | null;
  icon: IconName;
  /** as Windows writes it, for the tooltip */
  full: string;
  missing: boolean;
}

const ICONS: Record<OutputDevice["kind"], IconName> = { speakers: "speaker", headphones: "headphones", hdmi: "monitor", digital: "digital-out", other: "speaker" };

export function deviceRow(d: OutputDevice): DeviceRow {
  const base = { id: d.id, icon: ICONS[d.kind], full: d.name, missing: d.missing };
  if (!d.adapter) return { ...base, title: d.name, sub: null };
  return d.kind === "speakers" || d.kind === "headphones" ? { ...base, title: d.adapter, sub: d.label } : { ...base, title: d.label, sub: d.adapter };
}

/** Rows that would read the same get the full Windows name. */
export function deviceRows(list: OutputDevice[]): DeviceRow[] {
  const rows = list.map(deviceRow);
  const key = (r: DeviceRow) => `${r.title}\n${r.sub}`;
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(key(r), (seen.get(key(r)) ?? 0) + 1);
  return rows.map((r) => (seen.get(key(r))! > 1 ? { ...r, title: r.full, sub: null } : r));
}
