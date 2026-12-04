// XC-Favorite: heart outline (off) / heartf filled (on), always state.favorite when on, never accent (INC-02).
// The state is the fill, not the color alone. aria-pressed carries it; the toast announces added / removed.
// Variants: inline (rows: shown on hover / focus when off), button (headers, play bar), chip (artwork, read-only).
import { type MouseEvent } from "react";
import { setFavorites, useFav, type FavKind } from "../library/collections";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { IconButton } from "./controls";

interface Props {
  kind: FavKind;
  id: number;
  /** what the row / header says; later changes this session come from the store */
  on: boolean;
  name: string;
  size?: "xs" | "sm" | "md";
  disabled?: boolean;
  /** rows: the row owns keyboard focus (F), so the button stays out of the tab order */
  tabIndex?: number;
  className?: string;
}

export function FavoriteButton({ kind, id, on, name, size = "sm", disabled, tabIndex, className }: Props) {
  const fav = useFav(kind, id, on);
  return (
    <IconButton
      icon={fav ? "heartf" : "heart"}
      label={t("fav.toggle", { name })}
      size={size}
      aria-pressed={fav}
      disabled={disabled}
      tabIndex={tabIndex}
      className={`${fav ? "fav-on" : "fav-off"} ${className ?? ""}`}
      aria-keyshortcuts={tabIndex === -1 ? "F" : undefined}
      onClick={(e: MouseEvent) => {
        e.stopPropagation();
        void setFavorites(kind, [id], !fav);
      }}
      onDoubleClick={(e: MouseEvent) => e.stopPropagation()}
    />
  );
}

/** Read-only chip on artwork (album cards). */
export function FavoriteChip({ kind, id, on }: { kind: FavKind; id: number; on: boolean }) {
  const fav = useFav(kind, id, on);
  return fav ? (
    <span className="fav-chip">
      <Icon name="heartf" size="xs" label={t("fav.chip")} />
    </span>
  ) : null;
}
