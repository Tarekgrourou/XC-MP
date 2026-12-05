// Browse › Songs pieces (CR-03): the album group header row, the view segment (Grouped · Flat / Table) and the
// grouped sort menu. The track table itself is the 1.0 All Music table (AllMusic.tsx, `songs` mode).
import { memo, useSyncExternalStore } from "react";
import { albumHeads } from "../../library/browse";
import { actions } from "../../library/actions";
import { t, type MessageKey } from "../../i18n";
import { navigate } from "../../shell/nav";
import { IconButton } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { AlbumArtLive, CoverPlaceholder } from "../albums/AlbumArt";
import { formatLength } from "../albums/AlbumTracklist";
import { ToolButton } from "../TableControls";
import type { GroupedSortKey } from "./browse-state";
import type { SortDir } from "../../library/types";

/** One album header in the Songs list: cover, title (→ album page), artist · year · tracks · length, format, Play album. */
export const GroupHead = memo(function GroupHead({ albumId, top }: { albumId: number; top: number }) {
  useSyncExternalStore(albumHeads.subscribe, albumHeads.getVersion);
  const h = albumHeads.get(albumId);
  const style = { translate: `0 ${top}px` };
  if (albumId === 0) {
    // tracks the scanner could not give an album (files it can't play)
    return (
      <div className="bz-head" role="row" style={style}>
        <span className="bz-head-art" aria-hidden>
          <CoverPlaceholder />
        </span>
        <div className="bz-head-text" role="gridcell">
          <span className="t-body-strong">{t("row.cantPlay")}</span>
        </div>
      </div>
    );
  }
  const facts = h ? [h.artist ?? t("albums.rail.unknown"), h.year ? String(h.year) : null, t("album.tracks", { n: h.tracks }), formatLength(h.durationMs / 1000)].filter(Boolean) : [];
  return (
    <div className="bz-head" role="row" aria-label={h?.title} style={style}>
      <span className="bz-head-art" aria-hidden>
        <AlbumArtLive id={albumId} px={256} title={h?.title} />
      </span>
      <div className="bz-head-text" role="gridcell">
        <button type="button" className="bz-head-title t-body-strong" dir="auto" tabIndex={-1} onClick={() => navigate("album", { albumId })}>
          {h?.title ?? ""}
        </button>
        <span className="t-meta bz-head-meta" dir="auto">{facts.join(" · ")}</span>
      </div>
      <div className="bz-head-end" role="gridcell">
        {h?.format ? <span className="tm-badge t-badge" dir="ltr">{h.format}</span> : null}
        <IconButton
          icon="play"
          size="sm"
          className="bz-head-play"
          tabIndex={-1}
          label={t("browse.playAlbum", { title: h?.title ?? "" })}
          disabled={!actions.available}
          onClick={() => void actions.playGroup("album", albumId, h?.title ?? "", "play")}
        />
      </div>
    </div>
  );
});

/** Grouped · Flat (Songs) or Grouped · Table (Artists, Genres): a small segmented toggle. */
export function ViewSegment<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="tm-dens bz-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className="tm-dens-btn bz-seg-btn t-meta" onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const GROUPED_SORTS: { key: GroupedSortKey; label: MessageKey }[] = [
  { key: "albumArtist", label: "albums.sort.artist" },
  { key: "album", label: "albums.sort.title" },
  { key: "year", label: "albums.sort.year" },
];

/** Songs › Grouped sort: Album artist (default) · Album · Year. Other sorts switch to Flat from the column headers. */
export function GroupedSortButton({ sort, onChange }: { sort: { key: GroupedSortKey; dir: SortDir }; onChange: (s: { key: GroupedSortKey; dir: SortDir }) => void }) {
  const menu = useMenu();
  const entries: MenuEntry[] = [
    { kind: "heading", id: "h", label: t("browse.sort.albumsBy") },
    ...GROUPED_SORTS.map((s): MenuEntry => ({ id: s.key, label: t(s.label), checked: sort.key === s.key, onSelect: () => onChange({ key: s.key, dir: sort.dir }) })),
    { kind: "separator", id: "s1" },
    { id: "asc", label: t("sort.ascending"), checked: sort.dir === 1, onSelect: () => onChange({ ...sort, dir: 1 }) },
    { id: "desc", label: t("sort.descending"), checked: sort.dir === -1, onSelect: () => onChange({ ...sort, dir: -1 }) },
    { kind: "note", id: "n", label: t("browse.sort.flatNote") },
  ];
  const label = GROUPED_SORTS.find((s) => s.key === sort.key)!.label;
  return (
    <>
      <ToolButton onOpen={(el) => menu.openFromButton(el, "end")} expanded={!!menu.state}>
        <span className="tm-tbtn-key">{t("sort.button")}</span>
        <span className="tm-tbtn-val">
          {t(label)}
          {sort.dir === 1 ? " ↑" : " ↓"}
        </span>
      </ToolButton>
      {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={t("sort.button")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
    </>
  );
}

/** Genre or decade narrowing from a Browse group (until the Stage E pages): a removable pill in the toolbar. */
export function NarrowPill({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="bz-pill t-meta">
      <Icon name="tag" size="xs" />
      <span dir="auto">{label}</span>
      <IconButton icon="close" size="xs" label={t("browse.narrow.clear", { name: label })} onClick={onClear} />
    </span>
  );
}
