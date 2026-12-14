// Artist page "All tracks" (CR-09, G4 04): every credited track, virtualized in place in the page scroll, with Sort.
// Rust gives the whole id order (keyed by the sort); rows load in blocks of 200 ids as they come into view.
// Columns: # · Title · Album · Plays · Time, heart when favorite or on hover, More on hover.
import { rateFromKey } from "../../library/rating";
import { rateMenuEntries } from "../../library/rate-menu";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type RefObject } from "react";
import type { GenreRef } from "../../library/browse";
import { actions } from "../../library/actions";
import { removeMenuEntries } from "../../library/remove";
import { details, type TrackSort } from "../../library/details";
import { isFav, setFavorites, useFavVersion } from "../../library/collections";
import { player, usePlaying } from "../../library/player";
import { playlistMenuEntry } from "../../library/playlist-menu";
import type { TrackRow } from "../../library/types";
import { usePrefs } from "../../prefs/prefs";
import { num, t, type MessageKey } from "../../i18n";
import { formatTime } from "../../mock/library";
import { navigate } from "../../shell/nav";
import { Button, IconButton } from "../../ui/controls";
import { FavoriteButton } from "../../ui/Favorite";
import { Icon } from "../../ui/Icon";
import { BoxArt, EqBars } from "../../ui/box";
import { Menu, useMenu, type MenuAnchor, type MenuEntry } from "../../ui/Menu";
import { createRangeStore, useQuietVirtualizer, type RangeStore } from "../../ui/quiet-virtual";
import { genreEntries, trackGenres } from "../browse/genre-menu";
import { PropertiesDialog } from "../PropertiesDialog";
import "../all-music.css";

const BLOCK = 200;
const CHUNK = 8;
const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;

const SORTS: { key: TrackSort; label: MessageKey; dir: 1 | -1 }[] = [
  { key: "album", label: "artist.sort.album", dir: -1 },
  { key: "title", label: "artist.sort.title", dir: 1 },
  { key: "plays", label: "artist.sort.plays", dir: -1 },
  { key: "added", label: "artist.sort.added", dir: -1 },
  { key: "time", label: "artist.sort.time", dir: -1 },
];

export function ArtistTracks({ artistId, name, total, scrollRef, changed }: { artistId: number; name: string; total: number; scrollRef: RefObject<HTMLElement | null>; changed: unknown }) {
  const [sort, setSort] = useState<TrackSort>("album");
  const [ids, setIds] = useState<number[]>([]);
  const blocks = useRef(new Map<number, TrackRow[]>());
  const pending = useRef(new Set<number>());
  const [rowsVersion, bump] = useState(0);
  const [focus, setFocus] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const prefs = usePrefs();
  const sortMenu = useMenu();
  const dir = SORTS.find((s) => s.key === sort)?.dir ?? 1;

  useEffect(() => {
    let live = true;
    void details.artistTracks(artistId, sort, dir).then((x) => {
      if (!live) return;
      blocks.current = new Map();
      pending.current.clear();
      setIds(x);
      bump((v) => v + 1);
    });
    return () => {
      live = false;
    };
  }, [artistId, sort, dir, changed]);

  const count = ids.length;
  const getRow = (i: number) => blocks.current.get(Math.floor(i / BLOCK))?.[i % BLOCK];
  const ensure = (from: number, to: number) => {
    for (let b = Math.floor(Math.max(0, from) / BLOCK); b <= Math.floor(Math.min(count - 1, to) / BLOCK); b++) {
      if (blocks.current.has(b) || pending.current.has(b)) continue;
      pending.current.add(b);
      const map = blocks.current;
      void details.rows(ids.slice(b * BLOCK, (b + 1) * BLOCK)).then((rows) => {
        pending.current.delete(b);
        if (map !== blocks.current) return;
        map.set(b, rows);
        bump((x) => x + 1);
      });
    }
  };
  const ensureRef = useRef(ensure);
  ensureRef.current = ensure;

  const rowH = useMemo(() => cssPx("--row-track"), [prefs.density]); // eslint-disable-line react-hooks/exhaustive-deps
  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    // offset of the list inside the page scroll (sections above may change height as they load)
    const el = listRef.current;
    const sc = scrollRef.current;
    if (!el || !sc) return;
    const ro = new ResizeObserver(() => setScrollMargin(el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop));
    ro.observe(sc.firstElementChild ?? sc);
    return () => ro.disconnect();
  }, [count > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const ranges = useMemo(() => createRangeStore(CHUNK), []);
  const virtualizer = useQuietVirtualizer({ count, getScrollElement: () => scrollRef.current, estimateSize: () => rowH, overscan: 12, scrollMargin }, (v) => {
    const vi = v.getVirtualItems();
    const first = vi[0]?.index ?? 0;
    const last = vi[vi.length - 1]?.index ?? -1;
    ranges.set(first, last, v.options.count);
    ensureRef.current(first - BLOCK / 4, last + BLOCK / 2);
  });
  useEffect(() => virtualizer.measure(), [rowH, virtualizer]);
  useEffect(() => ensureRef.current(ranges.get().first - BLOCK / 4, ranges.get().last + BLOCK / 2), [rowsVersion, count, ranges]);

  const playAt = (i: number) => {
    const r = getRow(i);
    if (!r || r.missing || r.unsupported || r.offline || !player.available) return;
    void player.playIds(ids, i, name);
  };
  const [ctx, setCtx] = useState<{ at: MenuAnchor; row: TrackRow; opener: HTMLElement | null; genres: GenreRef[] } | null>(null);
  const [propsId, setPropsId] = useState<number | null>(null);
  const openCtx = (at: MenuAnchor, i: number, opener: HTMLElement | null) => {
    const row = getRow(i);
    if (!row) return;
    setFocus(i);
    void trackGenres(row.id).then((genres) => setCtx({ at, row, opener: opener ?? gridRef.current, genres }));
  };
  const live = useRef({ getRow, playAt, openCtx, setFocus });
  live.current = { getRow, playAt, openCtx, setFocus };
  const stable = useMemo(
    () => ({
      getRow: (i: number) => live.current.getRow(i),
      onClick: (_e: MouseEvent, i: number) => live.current.setFocus(i),
      onPlay: (i: number) => live.current.playAt(i),
      onCtx: (a: MenuAnchor, i: number, o: HTMLElement | null) => live.current.openCtx(a, i, o),
    }),
    [],
  );
  const moveFocus = (i: number) => {
    if (!count) return;
    const j = Math.max(0, Math.min(count - 1, i));
    setFocus(j);
    virtualizer.scrollToIndex(j, { align: "auto" });
  };
  const pageRows = () => Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? 400) / rowH) - 2);
  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    if (k === "ArrowDown") moveFocus(focus + 1);
    else if (k === "ArrowUp") moveFocus(focus - 1);
    else if (k === "PageDown") moveFocus(focus + pageRows());
    else if (k === "PageUp") moveFocus(focus - pageRows());
    else if (k === "Home") moveFocus(0);
    else if (k === "End") moveFocus(count - 1);
    else if (k === "Enter" && focus >= 0) playAt(focus);
    else if (focus >= 0 && actions.available && rateFromKey(e, [getRow(focus)].filter((x): x is TrackRow => !!x && !x.missing && !x.offline))) {
      /* 1–5 / 0 */
    } else if ((k === "f" || k === "F") && !e.ctrlKey && !e.metaKey && focus >= 0) {
      const r = getRow(focus);
      if (r && actions.available) void setFavorites("track", [r.id], !isFav("track", r.id, r.favorite));
    } else if ((k === "ContextMenu" || (k === "F10" && e.shiftKey)) && focus >= 0) {
      const el = document.getElementById(`ar-row-${focus}`);
      if (el) openCtx({ rect: el.getBoundingClientRect(), align: "end" }, focus, gridRef.current);
    } else return;
    e.preventDefault();
  };
  const ctxEntries = (row: TrackRow, genres: GenreRef[]): MenuEntry[] => {
    const ok = player.available && !row.missing && !row.unsupported && !row.offline;
    return [
      { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: !ok, onSelect: () => void player.add([row.id], true) },
      { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: !ok, onSelect: () => void player.add([row.id], false) },
      playlistMenuEntry(1, [row.id], row.offline),
      ...rateMenuEntries([row], { disabled: row.missing || row.offline }),
      { kind: "separator", id: "s1" },
      { id: "album", label: t("ctx.goToAlbum"), icon: "disc", disabled: !row.albumId, onSelect: () => row.albumId && navigate("album", { albumId: row.albumId }) },
      ...genreEntries(genres),
      { kind: "separator", id: "s2" },
      { id: "folder", label: t("ctx.showInFolder"), icon: "explorer", disabled: !actions.available || row.missing, onSelect: () => void actions.reveal(row.id) },
      { kind: "separator", id: "s3" },
      { id: "props", label: t("ctx.properties"), icon: "info", disabled: !actions.available, onSelect: () => setPropsId(row.id) },
      ...removeMenuEntries([row.id], row.title),
    ];
  };
  const sortEntries: MenuEntry[] = SORTS.map((s) => ({ id: s.key, checked: s.key === sort, label: t(s.label), onSelect: () => setSort(s.key) }));
  const template = ["var(--control-md)", "minmax(var(--col-title-min), 3fr)", "minmax(0, 2fr)", "var(--control-xs)", "var(--col-plays-w)", "var(--col-time-w)", "var(--control-md)"].join(" ");
  const sortLabel = t(SORTS.find((s) => s.key === sort)?.label ?? "artist.sort.album");

  return (
    <section aria-labelledby="ar-all">
      <div className="dt-section-head">
        <h2 id="ar-all" className="t-heading">
          {t("artist.allTracks", { n: total })}
        </h2>
        <Button variant="ghost" size="sm" className="ar-sort" aria-haspopup="menu" onClick={(e) => sortMenu.openFromButton(e.currentTarget)}>
          {t("artist.sortBy", { key: sortLabel })}
          <Icon name="down" size="xs" />
        </Button>
        {sortMenu.state ? <Menu entries={sortEntries} anchor={sortMenu.state.anchor} label={t("artist.sort")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
      </div>
      <div className="tm-table ar-table" style={{ "--tm-cols": template } as CSSProperties}>
        <div
          ref={gridRef}
          className="tm-grid"
          role="grid"
          aria-label={t("artist.allTracks", { n: total })}
          aria-rowcount={count + 1}
          aria-activedescendant={focus >= 0 ? `ar-row-${focus}` : undefined}
          tabIndex={0}
          onKeyDown={onKey}
          onFocus={() => focus < 0 && setFocus(ranges.get().first)}
        >
          <div className="tm-head" role="row" aria-rowindex={1}>
            <div role="columnheader" className="tm-hcell t-caption tm-num">{t("col.index")}</div>
            <div role="columnheader" className="tm-hcell t-caption">{t("col.title")}</div>
            <div role="columnheader" className="tm-hcell t-caption">{t("col.album")}</div>
            <div role="columnheader" className="tm-hcell t-caption tm-sr"><span className="tm-sr-only">{t("col.favorite")}</span></div>
            <div role="columnheader" className="tm-hcell t-caption tm-end">{t("detail.col.plays")}</div>
            <div role="columnheader" className="tm-hcell t-caption tm-end">{t("col.duration")}</div>
            <div role="columnheader" className="tm-hcell t-caption tm-sr"><span className="tm-sr-only">{t("col.more")}</span></div>
          </div>
          <div ref={listRef} className="tm-list" style={{ blockSize: virtualizer.getTotalSize() }}>
            <Rows ranges={ranges} rowH={rowH} getRow={stable.getRow} version={rowsVersion} focus={focus} onClick={stable.onClick} onPlay={stable.onPlay} onCtx={stable.onCtx} />
          </div>
        </div>
      </div>
      {ctx ? <Menu entries={ctxEntries(ctx.row, ctx.genres)} anchor={ctx.at} label={t("ctx.label", { name: ctx.row.title })} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
      {propsId !== null ? <PropertiesDialog id={propsId} onClose={() => setPropsId(null)} /> : null}
    </section>
  );
}

interface RowsProps {
  ranges: RangeStore;
  rowH: number;
  getRow: (i: number) => TrackRow | undefined;
  version: number;
  focus: number;
  onClick: (e: MouseEvent, i: number) => void;
  onPlay: (i: number) => void;
  onCtx: (at: MenuAnchor, i: number, opener: HTMLElement | null) => void;
}

/** Only this layer re-renders while scrolling (quiet virtualizer). */
const Rows = memo(function Rows({ ranges, rowH, getRow, focus, onClick, onPlay, onCtx }: RowsProps) {
  const r = useSyncExternalStore(ranges.subscribe, ranges.get);
  const playing = usePlaying();
  useFavVersion();
  const out = [];
  for (let i = Math.max(0, r.from); i <= r.to; i++) {
    const row = getRow(i);
    const top = i * rowH;
    if (!row) {
      out.push(<div key={`s${i}`} className="tm-row tm-skeleton" style={{ translate: `0 ${top}px` }} aria-hidden />);
      continue;
    }
    const now = row.id === playing.id && playing.state !== "stopped" ? playing.state : undefined;
    out.push(<TrackLine key={`${i}-${row.id}`} i={i} row={row} top={top} now={now} focused={focus === i} onClick={onClick} onPlay={onPlay} onCtx={onCtx} />);
  }
  return <>{out}</>;
});

const TrackLine = memo(function TrackLine({ i, row, top, now, focused, onClick, onPlay, onCtx }: { i: number; row: TrackRow; top: number; now?: string; focused: boolean; onClick: RowsProps["onClick"]; onPlay: RowsProps["onPlay"]; onCtx: RowsProps["onCtx"] }) {
  const [hot, setHot] = useState(false);
  const playable = !row.missing && !row.unsupported && !row.offline;
  const active = hot || focused;
  return (
    <div
      id={`ar-row-${i}`}
      role="row"
      aria-rowindex={i + 2}
      className="tm-row ar-trow"
      data-focused={focused || undefined}
      aria-selected={focused}
      data-missing={row.missing || undefined}
      data-unavailable={row.unsupported || row.offline || undefined}
      data-playing={now}
      data-box="track"
      style={{ translate: `0 ${top}px` }}
      onClick={(e) => onClick(e, i)}
      onDoubleClick={() => playable && onPlay(i)}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onContextMenu={(e) => {
        e.preventDefault();
        onCtx({ x: e.clientX, y: e.clientY }, i, null);
      }}
    >
      <div role="gridcell" className="tm-lead">
        <BoxArt shape="row" active={active} playable={playable} play={() => onPlay(i)} label={active ? t("row.play", { title: row.title }) : ""}>
          <span className="t-tech tm-index">{num(i + 1)}</span>
        </BoxArt>
      </div>
      <div role="gridcell" className="tm-title">
        {row.missing ? <Icon name="warn" size="sm" className="tm-warn" label={t("missing.fileNotFound")} /> : null}
        <span className="t-body meta tm-text box-title" dir="auto">{row.title}</span>
        {now ? <EqBars paused={now === "paused"} /> : null}
      </div>
      <div role="gridcell" className="t-body meta tm-sub tm-text" dir="auto">{row.album ?? ""}</div>
      <div role="gridcell" className="tm-fav">
        {active || isFav("track", row.id, row.favorite) ? <FavoriteButton kind="track" id={row.id} on={row.favorite} name={row.title} size="xs" tabIndex={-1} disabled={!actions.available || row.offline} /> : null}
      </div>
      <div role="gridcell" className="t-tech tm-sub tm-end">{row.plays ? num(row.plays) : ""}</div>
      <div role="gridcell" className="t-tech tm-sub tm-end" dir="ltr">{row.durationSec > 0 ? formatTime(row.durationSec) : ""}</div>
      <div role="gridcell" className="tm-more">
        {active ? (
          <IconButton
            icon="more"
            label={t("ctx.label", { name: row.title })}
            size="xs"
            tabIndex={-1}
            aria-haspopup="menu"
            onClick={(e) => {
              e.stopPropagation();
              onCtx({ rect: e.currentTarget.getBoundingClientRect(), align: "end" }, i, e.currentTarget);
            }}
          />
        ) : null}
      </div>
    </div>
  );
});
