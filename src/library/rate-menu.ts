// The inline Rate row for track context menus (1.1 CR-08, G2 06), in its own group after Add to playlist.
// `targets`: the tracks it acts on with their current ratings (a selection may be loaded lazily).
import { t } from "../i18n";
import type { MenuEntry } from "../ui/Menu";
import { actions } from "./actions";
import { ratingOf, setRating } from "./rating";

type Target = { id: number; rating?: number };

export function rateMenuEntries(targets: Target[] | (() => Promise<Target[]>), opts: { known?: Target[]; disabled?: boolean } = {}): MenuEntry[] {
  // what the row shows: every known target's current rating; different values → Mixed
  const known = (Array.isArray(targets) ? targets : (opts.known ?? [])).map((x) => ratingOf(x.id, x.rating));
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
      onRate: (n) =>
        void (Array.isArray(targets) ? Promise.resolve(targets) : targets()).then((list) => {
          const ids = list.filter((x) => ratingOf(x.id, x.rating) !== n).map((x) => x.id);
          if (ids.length) void setRating(ids, n);
        }),
    },
  ];
}
