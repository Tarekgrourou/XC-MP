// XC-AlbumCard (grid): artwork (contain) · title · artist · year. R7 exception 3 (Tek, 2026-12-12): a click on the art
// or the text toggles the inline preview at once, the centred ▶ circle plays, a double-click opens the album page;
// Ctrl / Shift click on the text select (Albums page). Playing = accent title + eq bars;
// In queue keeps its badge (CR-05). Play and More are mounted only on the hovered or focused card.
import { RatingAverage } from "../../ui/Rating";
import { actions } from "../../library/actions";
import { beginDrag } from "../../ui/drag";
import { memo, useState, type RefObject } from "react";
import type { AlbumRow } from "../../library/albums";
import { t } from "../../i18n";
import { IconButton } from "../../ui/controls";
import { AlbumArt } from "./AlbumArt";
import { FavoriteChip } from "../../ui/Favorite";
import { BoxArt, BoxText, EqBars, useBox } from "../../ui/box";

export interface CardHandlers {
  /** opens / closes the inline preview under the card's row */
  toggle: (i: number, a: AlbumRow) => void;
  /** Albums page: Ctrl / Shift + click on the text select, with these modifiers (R7) */
  click?: (i: number, a: AlbumRow, mods: { ctrl: boolean; shift: boolean }) => void;
  open: (a: AlbumRow) => void;
  setCtx: (c: { x: number; y: number; a: AlbumRow; opener: HTMLElement }) => void;
  setFocus: (i: number) => void;
  play: (a: AlbumRow) => void;
}

interface CardRowProps {
  r: number;
  first: number;
  cols: number;
  top: number;
  row: (AlbumRow | undefined)[];
  /** album ids in the row, joined: memo compares this instead of the array */
  idsKey: string;
  focus: number;
  expandedId: number;
  handlers: RefObject<CardHandlers>;
  artVersion: number;
  /** Albums page: per card in the row, "s" selected · "p" playing · "q" in queue (joined, for memo) */
  marks?: string;
  px?: 256 | 512;
}

export type CardMark = "playing" | "queued" | undefined;

/** One virtual row of cards. Memoized: while scrolling only rows that enter the viewport render. */
export const CardRow = memo(
  function CardRow({ r, first, cols, top, row, focus, expandedId, handlers, artVersion, marks, px = 256 }: CardRowProps) {
    const m = marks?.split(",") ?? [];
    return (
      <div role="row" aria-rowindex={r + 1} className="al-vrow" style={{ translate: `0 ${top}px`, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {row.map((a, c) =>
          a ? (
            <Card
              key={a.id}
              index={first + c}
              a={a}
              focused={focus === first + c}
              expanded={expandedId === a.id}
              handlers={handlers}
              artVersion={artVersion}
              selected={m[c]?.includes("s")}
              mark={m[c]?.includes("p") ? "playing" : m[c]?.includes("q") ? "queued" : undefined}
              px={px}
            />
          ) : (
            <div key={`s${first + c}`} role="gridcell" className="al-card al-card-skel" aria-busy>
              <span className="xc-art" />
            </div>
          ),
        )}
      </div>
    );
  },
  (a, b) =>
    a.r === b.r && a.cols === b.cols && a.top === b.top && a.idsKey === b.idsKey && a.focus === b.focus && a.expandedId === b.expandedId && a.artVersion === b.artVersion && a.marks === b.marks && a.px === b.px,
);

/** XC-AlbumCard (grid), R7 exception 3: art or text toggles the preview, ▶ plays, double-click opens. */
export const Card = memo(function Card({
  index,
  a,
  focused,
  expanded = false,
  handlers,
  artVersion,
  selected = false,
  mark,
  px = 256,
  sub: subText,
}: {
  index: number;
  a: AlbumRow;
  focused: boolean;
  expanded?: boolean;
  handlers: RefObject<CardHandlers>;
  artVersion: number;
  selected?: boolean;
  mark?: CardMark;
  px?: 256 | 512;
  /** replaces "artist · year" (Home › New in library: "artist · 2 days ago") */
  sub?: string;
}) {
  const now = !!handlers.current.click;
  // The play overlay is only mounted on the hovered or focused card (cheaper rows while scrolling, as All Music).
  const [hot, setHot] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const sub = subText ?? [a.artist, a.year].filter(Boolean).join(" · ");
  const box = useBox("album", {
    open: () => handlers.current.toggle(index, a),
    select: (m) => handlers.current.click?.(index, a, m),
  });
  const toggle = () => handlers.current.toggle(index, a);
  const active = hot || hasFocus;
  return (
    <div
      role="gridcell"
      tabIndex={focused ? 0 : -1}
      data-album-index={index}
      className="al-card"
      {...box.root}
      data-selected={selected || undefined}
      data-playing={mark === "playing" || undefined}
      aria-selected={now ? selected : undefined}
      aria-expanded={expanded}
      aria-label={sub ? t("albums.card.label", { title: a.title, sub }) : a.title}
      aria-description={t("albums.card.hint")}
      data-offline={a.offline || undefined}
      onFocus={() => {
        handlers.current.setFocus(index);
        setHasFocus(true);
      }}
      onBlur={() => setHasFocus(false)}
      onPointerEnter={() => setHot(true)}
      onPointerDown={(e) => !a.offline && beginDrag(e, () => ({ kind: "tracks", label: a.title, ids: () => actions.groupIds("album", a.id) }))}
      onPointerLeave={() => setHot(false)}
      // the second press of a double-click opens the album page right away, before the click ends
      onMouseDown={(e) => {
        if (e.button !== 0 || e.detail !== 2 || (e.target as HTMLElement).closest(".box-play, .al-card-more")) return;
        e.preventDefault();
        handlers.current.open(a);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        handlers.current.setCtx({ x: e.clientX, y: e.clientY, a, opener: e.currentTarget });
      }}
    >
      <BoxArt shape="card" className="al-card-art" active={active} playable={!a.offline} play={() => handlers.current.play(a)} onArt={toggle} label={t("album.playAlbum", { title: a.title })}>
        <AlbumArt id={a.id} px={px} version={artVersion} title={a.title} />
        <FavoriteChip kind="album" id={a.id} on={a.favorite} />
        {mark === "queued" ? <span className="al-card-mark t-badge">{t("albums.mark.inQueue")}</span> : null}
        {now && !a.offline && active ? (
          <IconButton
            icon="more"
            label={t("album.more")}
            size="md"
            look="solid-round"
            tabIndex={-1}
            className="al-card-more"
            onClick={(e) => {
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              handlers.current.setCtx({ x: r.left, y: r.bottom, a, opener: e.currentTarget });
            }}
          />
        ) : null}
      </BoxArt>
      <BoxText className="al-card-text" onClick={(e) => e.detail === 1 && box.text.onClick(e)}>
        <span className="al-card-line">
          <span className="t-label al-card-title box-title" dir="auto" title={a.title}>
            {a.title}
          </span>
          {mark === "playing" ? <EqBars /> : null}
        </span>
        {sub || a.ratingAvg ? (
          <span className="t-meta al-card-subrow">
            {sub ? (
              <span className="al-card-sub" dir="auto" title={sub}>
                {sub}
              </span>
            ) : null}
            {a.ratingAvg ? (
              <>
                {sub ? <span aria-hidden> · </span> : null}
                <RatingAverage avg={a.ratingAvg} />
              </>
            ) : null}
          </span>
        ) : null}
      </BoxText>
    </div>
  );
});

