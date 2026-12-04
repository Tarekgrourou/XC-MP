// XC-AlbumCard (grid): artwork (contain) · title · artist · year. Single click previews (after the double-click
// window), double-click opens; the play overlay is mounted only on the hovered or focused card.
import { actions } from "../../library/actions";
import { beginDrag } from "../../ui/drag";
import { memo, useRef, useState, type RefObject } from "react";
import type { AlbumRow } from "../../library/albums";
import { t } from "../../i18n";
import { IconButton } from "../../ui/controls";
import { AlbumArt } from "./AlbumArt";
import { FavoriteChip } from "../../ui/Favorite";

export interface CardHandlers {
  toggle: (i: number, a: AlbumRow) => void;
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
}

/** One virtual row of cards. Memoized: while scrolling only rows that enter the viewport render. */
export const CardRow = memo(
  function CardRow({ r, first, cols, top, row, focus, expandedId, handlers, artVersion }: CardRowProps) {
    return (
      <div role="row" aria-rowindex={r + 1} className="al-vrow" style={{ translate: `0 ${top}px`, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {row.map((a, c) =>
          a ? (
            <Card key={a.id} index={first + c} a={a} focused={focus === first + c} expanded={expandedId === a.id} handlers={handlers} artVersion={artVersion} />
          ) : (
            <div key={`s${first + c}`} role="gridcell" className="al-card al-card-skel" aria-busy>
              <span className="xc-art" />
            </div>
          ),
        )}
      </div>
    );
  },
  (a, b) => a.r === b.r && a.cols === b.cols && a.top === b.top && a.idsKey === b.idsKey && a.focus === b.focus && a.expandedId === b.expandedId && a.artVersion === b.artVersion,
);

/** XC-AlbumCard (grid). Single click previews (after the double-click window), double-click opens. */
export const Card = memo(function Card({ index, a, focused, expanded, handlers, artVersion }: { index: number; a: AlbumRow; focused: boolean; expanded: boolean; handlers: RefObject<CardHandlers>; artVersion: number }) {
  const clickTimer = useRef(0);
  // The play overlay is only mounted on the hovered or focused card (cheaper rows while scrolling, as All Music).
  const [hot, setHot] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const sub = [a.artist, a.year].filter(Boolean).join(" · ");
  return (
    <div
      role="gridcell"
      tabIndex={focused ? 0 : -1}
      data-album-index={index}
      className="al-card"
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
      onClick={(e) => {
        if (e.detail > 1) return;
        window.clearTimeout(clickTimer.current);
        clickTimer.current = window.setTimeout(() => handlers.current.toggle(index, a), 280);
      }}
      onDoubleClick={() => {
        window.clearTimeout(clickTimer.current);
        handlers.current.open(a);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        handlers.current.setCtx({ x: e.clientX, y: e.clientY, a, opener: e.currentTarget });
      }}
    >
      <span className="al-card-art">
        <AlbumArt id={a.id} px={256} version={artVersion} title={a.title} />
        <FavoriteChip kind="album" id={a.id} on={a.favorite} />
        {a.offline || !(hot || hasFocus) ? null : (
          <IconButton
            icon="play"
            label={t("album.playAlbum", { title: a.title })}
            size="md"
            look="solid-round"
            tabIndex={-1}
            className="al-card-play"
            onClick={(e) => {
              e.stopPropagation();
              handlers.current.play(a);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          />
        )}
      </span>
      <span className="t-label al-card-title" dir="auto" title={a.title}>
        {a.title}
      </span>
      {sub ? (
        <span className="t-meta al-card-sub" dir="auto" title={sub}>
          {sub}
        </span>
      ) : null}
    </div>
  );
});

