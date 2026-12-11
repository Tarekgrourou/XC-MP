// Year jump row on a Decade page (Albums, sort Year): which year a scroll position belongs to. Pure, so it is
// unit-tested (scripts/tests/years.test.mjs). The rail lists each year once with the index of its first album,
// in index order (ascending or descending years both give ascending indexes).

export interface YearEntry {
  label: string;
  index: number;
}

/** The album that decides the year at the top: the last album of the top row, so a year that starts mid-row
    (the row a jump to it lands on) is the one marked. */
export function deciderIndex(topRow: number, cols: number, count: number): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, topRow * cols + cols - 1));
}

/** The year of album `index`: the last rail entry starting at or before it; null before the first. */
export function yearAt(rail: readonly YearEntry[], index: number): string | null {
  let label: string | null = null;
  for (const r of rail) {
    if (r.index > index) break;
    label = r.label;
  }
  return label;
}

/** The top row a jump to `label` lands on (its first album's row), or undefined when the year has no album. */
export function jumpRow(rail: readonly YearEntry[], label: string, cols: number): number | undefined {
  const hit = rail.find((r) => r.label === label);
  return hit === undefined ? undefined : Math.floor(hit.index / Math.max(1, cols));
}
