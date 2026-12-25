// The inline Rate row for track context menus (1.1 CR-08, G2 06), in its own group after Add to playlist.
// `targets`: the tracks it acts on with their current ratings.
import { t } from "../i18n";
import type { MenuEntry } from "../ui/Menu";
import { actions } from "./actions";
import { rateTargets, ratingOf } from "./rating";

type Target = { id: number; rating?: number };

export function rateMenuEntries(targets: Target[], opts: { disabled?: boolean } = {}): MenuEntry[] {
  // what the row shows: every target's current rating; different values → Mixed
  const known = targets.map((x) => ratingOf(x.id, x.rating));
  const mixed = known.length > 1 && known.some((r) => r !== known[0]);
  return [
    { kind: "separator", id: "s-rate" },
    {
      kind: "rating",
      id: "rate",
      label: t("ctx.rate"),
      value: mixed ? 0 : (known[0] ?? 0),
      mixed,
      disabled: opts.disabled || !actions.available,
      onRate: (n) => rateTargets(n, targets),
    },
  ];
}
