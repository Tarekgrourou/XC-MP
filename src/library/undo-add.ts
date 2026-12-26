// Undo after "Add to playlist": which rows to take out. Kept free of React so it can be tested.

/** Positions of the tracks `ids` that were added from position `first` on, in the playlist as it is now (`all`: the
    track of every row). The whole run where it is nearest to `first`; else only rows that still hold their track. */
export function addedAt(all: readonly number[], first: number, ids: readonly number[]): number[] {
  const here = ids.map((_, k) => first + k);
  const runAt = (at: number) => at >= 0 && ids.every((id, k) => all[at + k] === id);
  for (let d = 0; d <= Math.max(first, all.length); d++) {
    for (const at of [first + d, first - d]) if (runAt(at)) return ids.map((_, k) => at + k);
  }
  return here.filter((p, k) => all[p] === ids[k]);
}
