// Favorites › Loved & rated (1.1 CR-17, G6 03–04): one table of loved ∪ rated tracks. Command bar (R1): tabs · filter
// (Ctrl F) · count · Show dropdown with counts (All · Loved · 5★ · 4★ and up · Rated · Not rated) · Sort (default
// Loved or rated, newest first). Play n · Add to queue sit in the page header, both on the current filter. Rows 56 px:
// # · cover + title / artist · Album · Rating · ♥ · Loved/rated · Plays · Time · ⋯; narrow: the album joins the
// second line and Album and Loved/rated drop. Rating is always on here. Clearing the rating of a track that is not
// loved removes it (Undo, 10 s); un-loving a rated track keeps it.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { favorites, isFav, useFav, useFavVersion, type ChipCounts, type LovedChip, type LovedView } from "../../library/collections";
import { library } from "../../library/client";
import { actions } from "../../library/actions";
import { player, pushInfoToast, usePlaying } from "../../library/player";
import { ratingKey, ratingOf, restoreRatings, setRating, useRating, useRatingVersion } from "../../library/rating";
import type { SortKey, TrackRow } from "../../library/types";
import { num, t, type MessageKey } from "../../i18n";
import { formatDate } from "../../i18n/format";
import { formatTime } from "../../mock/library";
import { saveEntry, type NavEntry } from "../../shell/nav";
import { Button, IconButton } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { BoxArt, EqBars } from "../../ui/box";
import { Menu, useMenu, type MenuAnchor, type MenuEntry } from "../../ui/Menu";
import { FavoriteButton } from "../../ui/Favorite";
import { RatingStars } from "../../ui/Rating";
import { createRangeStore, scrollToIndexUnder, useQuietVirtualizer, type RangeStore } from "../../ui/quiet-virtual";
import { AlbumArtLive, CoverPlaceholder } from "../albums/AlbumArt";
import { trackMenu } from "../CompactTracks";
import { PropertiesDialog } from "../PropertiesDialog";
import { ToolButton } from "../TableControls";
import { BarFilter, CommandBar } from "../../ui/CommandBar";
import { dayKind } from "./FavoritesPage";
import "../all-music.css";
import "../browse/browse.css";
import "../playlists/playlists.css";
import "./favorites.css";

const BLOCK = 200;
const CHUNK = 8;
const CHIPS: LovedChip[] = ["all", "loved", "five", "fourUp", "rated", "notRated"];
type Sort = { key: SortKey; dir: 1 | -1 } | null;
const SORTS: { key: SortKey | null; label: MessageKey; dir: 1 | -1 }[] = [
  { key: null, label: "fv.sort.lovedRated", dir: -1 },
  { key: "rating", label: "col.rating", dir: -1 },
  { key: "title", label: "col.title", dir: 1 },
  { key: "artist", label: "col.artist", dir: 1 },
  { key: "album", label: "col.album", dir: 1 },
  { key: "plays", label: "col.plays", dir: -1 },
  { key: "duration", label: "col.duration", dir: 1 },
  { key: "added", label: "col.added", dir: -1 },
];
const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
const rowHeight = () => cssPx("--home-row-art") + cssPx("--space-400");

/** "Today" · "Yesterday" · a date */
const shortDay = (ms: number) => {
  const k = dayKind(ms);
  return k === "date" ? formatDate(ms) : t(k === "today" ? "rel.today" : "rel.yesterday");
};

/** `header(actions)`: the Favorites page header with this tab's Play n · Add to queue; `tabs`: the command bar tabs. */
export function LovedTab({ entry, scrollRef, header, tabs, fitKey }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null>; header: (actions?: ReactNode) => ReactNode; tabs: ReactNode; fitKey: string }) {
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const favVersion = useFavVersion();
  const ratingVersion = useRatingVersion();
  const [chip, setChip] = useState<LovedChip>(CHIPS.includes(entry.chip as LovedChip) ? (entry.chip as LovedChip) : "all");
  const [filter, setFilter] = useState(entry.filter ?? "");
  const [sort, setSort] = useState<Sort>(null);
  const [view, setView] = useState<LovedView | null>(null);
  const [counts, setCounts] = useState<ChipCounts | null>(null);
  const [, bump] = useState(0);
  const blocks = useRef(new Map<number, TrackRow[]>());
  const pending = useRef(new Set<number>());
  const [focus, setFocus] = useState(entry.focus ?? -1);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const anchor = useRef(-1);
  const filterRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const sortMenu = useMenu();
  const showMenu = useMenu();
  const pickChip = (c: LovedChip) => {
    setChip(c);
    setSel(new Set());
    setFocus(-1);
    scrollRef.current?.scrollTo({ top: 0 });
  };
  const restored = useRef(false);

  // the query: the chip, the filter (debounced), the sort; ratings and hearts change membership
  const [q, setQ] = useState(filter);
  useEffect(() => {
    const h = setTimeout(() => setQ(filter), 120);
    saveEntry(entry, { filter: filter || undefined });
    return () => clearTimeout(h);
  }, [filter, entry]);
  // the loved / rated dates are the same for every chip, sort and filter: fetched again only when membership may change
  const [dates, setDates] = useState<Map<number, number>>(() => new Map());
  const membership = `${changed}·${favVersion}·${ratingVersion}`;
  const datesFor = useRef("");
  useEffect(() => {
    let live = true;
    const withDates = datesFor.current !== membership;
    const h = setTimeout(
      () =>
        void client.ready
          .then(() => favorites.loved(chip, sort, q, 0, BLOCK, withDates))
          .then((v) => {
            if (!live) return;
            blocks.current = new Map([[0, v.rows]]);
            pending.current.clear();
            if (v.dates) {
              datesFor.current = membership;
              setDates(new Map(v.dates));
            }
            setView(v);
            setCounts(v.counts);
            bump((x) => x + 1);
          }),
      view && withDates ? 200 : 0, // a run of rating keys becomes one query; sort, chip and filter go at once
    );
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [client, membership, chip, sort, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => saveEntry(entry, { chip, focus }), [entry, chip, focus]);

  const count = view?.count ?? 0;
  const getRow = (i: number) => blocks.current.get(Math.floor(i / BLOCK))?.[i % BLOCK];
  const ensure = (from: number, to: number) => {
    if (!view) return;
    for (let b = Math.floor(Math.max(0, from) / BLOCK); b <= Math.floor(Math.min(count - 1, to) / BLOCK); b++) {
      if (blocks.current.has(b) || pending.current.has(b)) continue;
      pending.current.add(b);
      const map = blocks.current;
      void favorites.rows(view.viewId, b * BLOCK, BLOCK).then((rows) => {
        pending.current.delete(b);
        if (map !== blocks.current) return;
        map.set(b, rows);
        bump((x) => x + 1);
      });
    }
  };
  const ensureRef = useRef(ensure);
  ensureRef.current = ensure;

  // narrow (G6 04): the wide columns no longer fit with the title at twice its minimum
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = tableRef.current;
    if (!el) return;
    const need = () =>
      ["--control-md", "--col-title-min", "--col-title-min", "--col-album-min", "--control-xs", "--col-added-w", "--col-plays-w", "--col-time-w", "--control-xs"].reduce((s, v) => s + cssPx(v), 0) + cssPx("--control-xs") * 5 + cssPx("--space-300") * 9;
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < need()));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  const rowH = useMemo(rowHeight, []);
  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    if (listRef.current) setScrollMargin(listRef.current.getBoundingClientRect().top - (scrollRef.current?.getBoundingClientRect().top ?? 0) + (scrollRef.current?.scrollTop ?? 0));
  }, [view !== null, count > 0, narrow]); // eslint-disable-line react-hooks/exhaustive-deps
  const ranges = useMemo(() => createRangeStore(CHUNK), []);
  const virtualizer = useQuietVirtualizer({ count, getScrollElement: () => scrollRef.current, estimateSize: () => rowH, overscan: 12, scrollMargin }, (v) => {
    const vi = v.getVirtualItems();
    const first = vi[0]?.index ?? 0;
    const last = vi[vi.length - 1]?.index ?? -1;
    ranges.set(first, last, v.options.count);
    ensureRef.current(first - BLOCK / 4, last + BLOCK / 2);
    if (restored.current && scrollRef.current) saveEntry(entry, { scrollTop: scrollRef.current.scrollTop });
  });
  useEffect(() => ensureRef.current(ranges.get().first - BLOCK / 4, ranges.get().last + BLOCK / 2), [view, ranges]);
  useLayoutEffect(() => {
    if (restored.current || !view || !scrollRef.current) return;
    restored.current = true;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
  });

  // Ctrl F focuses the filter.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        filterRef.current?.focus();
        filterRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---------- actions ----------
  const allIds = () => (view && count ? favorites.ids(view.viewId, 0, count) : Promise.resolve([] as number[]));
  const playAt = (i: number) => {
    const r = getRow(i);
    if (!r || r.missing || r.unsupported || r.offline || !player.available) return;
    void allIds().then((ids) => ids.length && player.playIds(ids, i, t("fv.title")));
  };
  const playAll = () => void allIds().then((ids) => ids.length && player.playIds(ids, 0, t("fv.title")));
  const queueAll = () => void allIds().then((ids) => ids.length && player.add(ids, false));
  const targets = (i: number): TrackRow[] =>
    (sel.has(i) ? [...sel].sort((a, b) => a - b) : [i])
      .map(getRow)
      .filter((r): r is TrackRow => !!r && !r.missing && !r.offline);
  /** Sets a rating; clearing one that takes rows out of the list shows Undo (10 s, like playlist delete). */
  const rate = async (rows: TrackRow[], n: number) => {
    const ts = rows.filter((x) => ratingOf(x.id, x.rating) !== n);
    if (!ts.length || !actions.available) return;
    const leaving = n === 0 && ts.some((x) => !isFav("track", x.id, x.favorite));
    if (!leaving) return void setRating(
      ts.map((x) => x.id),
      n,
    );
    const prev = await setRating(
      ts.map((x) => x.id),
      0,
      false,
    );
    if (prev) pushInfoToast({ text: t("fv.removed"), action: { label: t("toast.undo"), run: () => void restoreRatings(prev) }, ttl: 10_000 });
  };

  const onRowClick = (e: MouseEvent, i: number) => {
    setFocus(i);
    if (e.shiftKey && anchor.current >= 0) {
      const s = new Set<number>();
      for (let k = Math.min(anchor.current, i); k <= Math.max(anchor.current, i); k++) s.add(k);
      setSel(s);
    } else if (e.ctrlKey || e.metaKey) {
      const s = new Set(sel);
      if (s.has(i)) s.delete(i);
      else s.add(i);
      setSel(s);
      anchor.current = i;
    } else {
      setSel(new Set([i]));
      anchor.current = i;
    }
  };
  const [ctx, setCtx] = useState<{ at: MenuAnchor; row: TrackRow; opener: HTMLElement | null } | null>(null);
  const [propsId, setPropsId] = useState<number | null>(null);
  const openCtx = (at: MenuAnchor, i: number, opener: HTMLElement | null) => {
    const row = getRow(i);
    if (!row) return;
    if (!sel.has(i)) setSel(new Set([i]));
    setFocus(i);
    setCtx({ at, row, opener: opener ?? gridRef.current });
  };
  const ctxEntries = (row: TrackRow): MenuEntry[] =>
    trackMenu(row, setPropsId).map((m) => ("kind" in m && m.kind === "rating" ? { ...m, onRate: (n: number) => void rate([row], n) } : m));

  const move = (i: number) => {
    const n = Math.max(0, Math.min(count - 1, i));
    setFocus(n);
    setSel(new Set([n]));
    anchor.current = n;
    scrollToIndexUnder(virtualizer, n, "auto", gridRef.current?.querySelector<HTMLElement>(".tm-head")?.offsetHeight ?? 0);
  };
  const onKey = (e: KeyboardEvent) => {
    const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? rowH) / rowH) - 1);
    const n = ratingKey(e);
    if (e.key === "ArrowDown") move(focus + 1);
    else if (e.key === "ArrowUp") move(focus - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(count - 1);
    else if (e.key === "PageDown") move(focus + page);
    else if (e.key === "PageUp") move(focus - page);
    else if (e.key === "Enter" && focus >= 0) playAt(focus);
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") setSel(new Set(Array.from({ length: count }, (_, k) => k)));
    else if (n !== null && focus >= 0) void rate(targets(focus), n);
    else if ((e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) && focus >= 0) {
      const el = document.getElementById(`fv-row-${focus}`);
      openCtx({ rect: (el ?? gridRef.current!).getBoundingClientRect(), align: "end" }, focus, el);
    } else return;
    e.preventDefault();
  };

  const stable = useRef({ getRow, onClick: onRowClick, onPlay: playAt, onCtx: openCtx, onRate: rate });
  stable.current = { getRow, onClick: onRowClick, onPlay: playAt, onCtx: openCtx, onRate: rate };
  const cb = useMemo(
    () => ({
      getRow: (i: number) => stable.current.getRow(i),
      onClick: (e: MouseEvent, i: number) => stable.current.onClick(e, i),
      onPlay: (i: number) => stable.current.onPlay(i),
      onCtx: (at: MenuAnchor, i: number, el: HTMLElement | null) => stable.current.onCtx(at, i, el),
      onRate: (r: TrackRow, n: number) => void stable.current.onRate([r], n),
    }),
    [],
  );

  const sortIdx = Math.max(
    0,
    SORTS.findIndex((s) => s.key === (sort?.key ?? null)),
  );
  const sortDir = sort?.dir ?? -1;
  const sortEntries: MenuEntry[] = SORTS.map((s, i) => ({
    id: s.key ?? "lovedRated",
    checked: i === sortIdx,
    label: t(s.label),
    onSelect: () => (s.key === null ? setSort(i === sortIdx ? sort : null) : setSort({ key: s.key, dir: i === sortIdx ? (sortDir === 1 ? -1 : 1) : s.dir })),
  }));
  const filtered = chip !== "all" || q !== "";
  const total = counts?.all ?? 0;
  const columns = (narrow
    ? ["var(--control-md)", "minmax(var(--col-title-min), 1fr)", "calc(var(--control-xs) * 5)", "var(--control-xs)", "var(--col-plays-w)", "var(--col-time-w)", "var(--control-xs)"]
    : ["var(--control-md)", "minmax(var(--col-title-min), 2fr)", "minmax(var(--col-album-min), 1fr)", "calc(var(--control-xs) * 5)", "var(--control-xs)", "var(--col-added-w)", "var(--col-plays-w)", "var(--col-time-w)", "var(--control-xs)"]
  ).join(" ");
  const off = !count || !player.available;

  return (
    <>
      {header(
        <>
          <Button variant="primary" icon="play" disabled={off} onClick={playAll}>
            {t("fv.playN", { n: num(count) })}
          </Button>
          <Button variant="secondary" disabled={off} onClick={queueAll}>
            {t("album.addToQueue")}
          </Button>
        </>,
      )}
      <CommandBar
        label={t("fv.table")}
        fitKey={fitKey}
        tabs={tabs}
        filter={<BarFilter ref={filterRef} value={filter} onChange={setFilter} placeholder={t("fv.filter")} />}
        count={
          view ? (
            <span data-filtered={filtered || undefined} aria-live="polite">
              {filtered ? t("allMusic.count.filtered", { shown: count, total }) : t("pl.count", { n: total })}
            </span>
          ) : null
        }
        extras={
          <>
            <ToolButton onOpen={(el) => showMenu.openFromButton(el, "start")} expanded={!!showMenu.state}>
              <span className="tm-tbtn-key">{t("fv.chips")}</span>
              <span className="tm-tbtn-val">{(({ c }) => t(`fv.chip.${c}` as MessageKey, { n: c === "fourUp" ? 4 : 5 }))({ c: chip })}</span>
            </ToolButton>
            {chip !== "all" ? <IconButton icon="close" size="sm" label={t("fv.chips.clear")} onClick={() => pickChip("all")} /> : null}
            {showMenu.state ? (
              <Menu
                entries={CHIPS.map((c): MenuEntry => ({ id: c, label: t(`fv.chip.${c}` as MessageKey, { n: c === "fourUp" ? 4 : 5 }), checked: c === chip, shortcut: counts ? num(counts[c]) : undefined, onSelect: () => pickChip(c) }))}
                anchor={showMenu.state.anchor}
                label={t("fv.chips")}
                onClose={showMenu.close}
                returnFocus={showMenu.state.opener}
              />
            ) : null}
          </>
        }
        sort={
          <ToolButton onOpen={(el) => sortMenu.openFromButton(el, "end")} expanded={!!sortMenu.state}>
            <span className="tm-tbtn-key">{t("fv.sort")}</span>
            <span className="tm-tbtn-val">
              {t(SORTS[sortIdx].label)} <span aria-hidden>{sortDir === 1 ? "↑" : "↓"}</span>
            </span>
          </ToolButton>
        }
      />
      {sortMenu.state ? <Menu entries={sortEntries} anchor={sortMenu.state.anchor} label={t("fv.sort")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
      <div id="fv-panel" role="tabpanel" aria-labelledby="fv-tab-loved" className="fv-loved">
      <div ref={tableRef} className="tm-table fv-table" data-narrow={narrow || undefined} style={{ "--tm-cols": columns } as CSSProperties}>
        {view && count === 0 ? (
          <p className="t-body ho-muted fv-nomatch">{t("fv.noMatch")}</p>
        ) : (
          <div
            ref={gridRef}
            className="tm-grid"
            role="grid"
            aria-label={t("fv.table")}
            aria-rowcount={count + 1}
            aria-multiselectable
            aria-activedescendant={focus >= 0 ? `fv-row-${focus}` : undefined}
            tabIndex={0}
            onKeyDown={onKey}
            onFocus={() => focus < 0 && count > 0 && setFocus(ranges.get().first)}
          >
            <div className="tm-head" role="row" aria-rowindex={1}>
              <div role="columnheader" className="tm-hcell t-caption tm-num">
                #
              </div>
              <div role="columnheader" className="tm-hcell t-caption">
                {t("col.title")}
              </div>
              {narrow ? null : (
                <div role="columnheader" className="tm-hcell t-caption">
                  {t("col.album")}
                </div>
              )}
              <div role="columnheader" className="tm-hcell t-caption">
                {t("col.rating")}
              </div>
              <div role="columnheader" className="tm-hcell t-caption tm-sr">
                <span className="tm-sr-only">{t("col.favorite")}</span>
              </div>
              {narrow ? null : (
                <div role="columnheader" className="tm-hcell t-caption">
                  {t("fv.col.lovedRated")}
                </div>
              )}
              <div role="columnheader" className="tm-hcell t-caption tm-end">
                {t("detail.col.plays")}
              </div>
              <div role="columnheader" className="tm-hcell t-caption tm-end">
                {t("col.duration")}
              </div>
              <div role="columnheader" className="tm-hcell t-caption tm-sr">
                <span className="tm-sr-only">{t("col.more")}</span>
              </div>
            </div>
            <div ref={listRef} className="tm-list" style={{ blockSize: virtualizer.getTotalSize() }}>
              <Rows ranges={ranges} rowH={rowH} cb={cb} dates={dates} focus={focus} sel={sel} narrow={narrow} />
            </div>
          </div>
        )}
        {view && count ? (
          <div className="t-meta tl-foot" data-page>
            <span />
            <span>{t("fv.count", { n: count })}</span>
          </div>
        ) : null}
      </div>
      </div>
      {ctx ? <Menu entries={ctxEntries(ctx.row)} anchor={ctx.at} label={t("ctx.label", { name: ctx.row.title })} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
      {propsId !== null ? <PropertiesDialog id={propsId} onClose={() => setPropsId(null)} /> : null}
    </>
  );
}

interface Callbacks {
  getRow: (i: number) => TrackRow | undefined;
  onClick: (e: MouseEvent, i: number) => void;
  onPlay: (i: number) => void;
  onCtx: (at: MenuAnchor, i: number, el: HTMLElement | null) => void;
  onRate: (r: TrackRow, n: number) => void;
}

/** Only this layer re-renders while scrolling (quiet virtualizer). */
const Rows = memo(function Rows({ ranges, rowH, cb, dates, focus, sel, narrow }: { ranges: RangeStore; rowH: number; cb: Callbacks; dates: Map<number, number>; focus: number; sel: Set<number>; narrow: boolean }) {
  const r = useSyncExternalStore(ranges.subscribe, ranges.get);
  const playing = usePlaying();
  useFavVersion();
  const out = [];
  for (let i = Math.max(0, r.from); i <= r.to; i++) {
    const row = cb.getRow(i);
    const top = i * rowH;
    if (!row) {
      out.push(<div key={`s${i}`} className="tm-row tm-skeleton" style={{ translate: `0 ${top}px` }} aria-hidden />);
      continue;
    }
    const now = row.id === playing.id && playing.state !== "stopped" ? playing.state : undefined;
    out.push(<LovedRow key={`${i}-${row.id}`} i={i} row={row} top={top} date={dates.get(row.id)} now={now} focused={focus === i} selected={sel.has(i)} narrow={narrow} cb={cb} />);
  }
  return <>{out}</>;
});

const LovedRow = memo(function LovedRow({ i, row, top, date, now, focused, selected, narrow, cb }: { i: number; row: TrackRow; top: number; date?: number; now?: string; focused: boolean; selected: boolean; narrow: boolean; cb: Callbacks }) {
  const [hot, setHot] = useState(false);
  const active = hot || focused;
  const rating = useRating(row.id, row.rating);
  const loved = useFav("track", row.id, row.favorite);
  const off = !actions.available || row.missing || !!row.offline;
  return (
    <div
      id={`fv-row-${i}`}
      role="row"
      aria-rowindex={i + 2}
      aria-selected={selected}
      className="tm-row"
      data-focused={focused || undefined}
      data-now={now}
      data-playing={now}
      data-box="track"
      data-missing={row.missing || undefined}
      style={{ translate: `0 ${top}px` }}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onClick={(e) => cb.onClick(e, i)}
      onDoubleClick={() => cb.onPlay(i)}
      onContextMenu={(e) => {
        e.preventDefault();
        cb.onCtx({ x: e.clientX, y: e.clientY }, i, e.currentTarget);
      }}
    >
      <div role="gridcell" className="tm-lead">
        <span className="t-tech tm-index">{num(i + 1)}</span>
      </div>
      <div role="gridcell" className="tm-title pl-title">
        <BoxArt shape="cover" className="fv-row-art" active={active} playable={!off} play={() => cb.onPlay(i)} label={active ? t("row.play", { title: row.title }) : ""}>
          {row.albumId ? <AlbumArtLive id={row.albumId} px={256} /> : <CoverPlaceholder />}
        </BoxArt>
        {row.missing ? <Icon name="warn" size="sm" className="tm-warn" label={t("missing.fileNotFound")} /> : null}
        <span className="pl-two">
          <span className="pl-line">
            <span className="t-body meta tm-text box-title" dir="auto">
              {row.title}
            </span>
            {now ? <EqBars paused={now === "paused"} /> : null}
          </span>
          <span className="t-meta tm-sub tm-text" dir="auto">
            {row.missing ? t("missing.fileNotFound") : narrow ? [row.artist, row.album].filter(Boolean).join(" · ") : (row.artist ?? "")}
          </span>
        </span>
      </div>
      {narrow ? null : (
        <div role="gridcell" className="t-body meta tm-sub tm-text" dir="auto">
          {row.album ?? ""}
        </div>
      )}
      <div role="gridcell" className="tm-rating">
        {rating || active ? <RatingStars value={rating} tabIndex={-1} disabled={off} reason={t("rating.unavailable")} onSet={(v) => cb.onRate(row, v)} /> : <span className="t-tech tm-sub fv-dash">–</span>}
      </div>
      <div role="gridcell" className="tm-fav" data-on={loved || undefined}>
        {loved || active ? <FavoriteButton kind="track" id={row.id} on={row.favorite} name={row.title} size="xs" tabIndex={-1} disabled={!actions.available || row.offline} /> : null}
      </div>
      {narrow ? null : <div role="gridcell" className="t-tech tm-sub tm-text">{date ? shortDay(date) : ""}</div>}
      <div role="gridcell" className="t-tech tm-sub tm-end">
        {row.plays ? num(row.plays) : ""}
      </div>
      <div role="gridcell" className="t-tech tm-sub tm-end" dir="ltr">
        {row.durationSec > 0 ? formatTime(row.durationSec) : ""}
      </div>
      <div role="gridcell" className="tm-more">
        {active || selected ? (
          <IconButton
            icon="more"
            label={t("ctx.label", { name: row.title })}
            size="xs"
            tabIndex={-1}
            aria-haspopup="menu"
            onClick={(e) => {
              e.stopPropagation();
              cb.onCtx({ rect: e.currentTarget.getBoundingClientRect(), align: "end" }, i, e.currentTarget);
            }}
          />
        ) : null}
      </div>
    </div>
  );
});
