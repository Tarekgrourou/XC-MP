// Favorites › Loved & rated (1.1 CR-17, G6 03–04; 1.3 CR-28): one list of loved ∪ rated tracks. Command bar (R1): tabs ·
// filter (Ctrl F) · count · Quality · Show dropdown with counts (All · Loved · 5★ · 4★ and up · Rated · Not rated) · Sort (default
// Loved or rated, newest first). The page header plays favorites (From menu); this tab adds no play buttons. Artwork
// rows + H1 header: # · cover · title / artist · Album · "loved yesterday" / "rated Dec 10" · Rating · ♥ · Plays · Time · ⋯; narrow: the album
// joins the second line and Album and the date drop. Rating is always on here. Clearing the rating of a track that is not
// loved removes it (Undo, 10 s); un-loving a rated track keeps it.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { favorites, isFav, useFavVersion, type ChipCounts, type LovedChip, type LovedView } from "../../library/collections";
import type { Quality } from "../../library/browse";
import { library } from "../../library/client";
import { BlockLoads } from "../../library/loads";
import { actions } from "../../library/actions";
import { player, pushInfoToast } from "../../library/player";
import { ratingOf, restoreRatings, setRating, useRatingVersion } from "../../library/rating";
import { targetStates, type TrackState } from "../../library/track-state";
import type { SortKey, TrackRow } from "../../library/types";
import { num, t, type MessageKey } from "../../i18n";
import { formatDate } from "../../i18n/format";
import { saveEntry, type NavEntry } from "../../shell/nav";
import { IconButton } from "../../ui/controls";
import { Menu, useMenu, type MenuAnchor, type MenuEntry } from "../../ui/Menu";
import { trackMenu } from "../../ui/tracklist/track-menu";
import { TrackList, type TrackListApi } from "../../ui/tracklist/TrackList";
import { beginDrag } from "../../ui/drag";
import { PropertiesDialog } from "../PropertiesDialog";
import { ToolButton } from "../TableControls";
import { BarFilter, CommandBar, QualityMenu } from "../../ui/CommandBar";
import { dayKind } from "./FavoritesPage";
import "../all-music.css";
import "../browse/browse.css";
import "../playlists/playlists.css";
import "./favorites.css";

const BLOCK = 200;
const CHIPS: LovedChip[] = ["all", "loved", "five", "fourUp", "rated", "notRated"];
const QUALITIES: MessageKey[] = ["browse.chip.all", "browse.chip.lossless", "browse.chip.hires", "browse.chip.lossy"];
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

/** "today" · "yesterday" · a date, for "loved yesterday" / "rated Dec 10" (CR-28) */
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
  const [quality, setQuality] = useState<Quality>(entry.lovedQuality ?? 0);
  const [filter, setFilter] = useState(entry.filter ?? "");
  const [sort, setSort] = useState<Sort>(null);
  const [view, setView] = useState<LovedView | null>(null);
  /** every track of the view, in order */
  const [ids, setIds] = useState<number[]>([]);
  const [ver, bump] = useState(0);
  const blocks = useRef(new Map<number, (TrackRow | undefined)[]>());
  const loads = useRef(new BlockLoads());
  const [focus, setFocus] = useState(entry.focus ?? -1);
  const api = useRef<TrackListApi | null>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const sortMenu = useMenu();
  const showMenu = useMenu();
  const toStart = () => {
    api.current?.clear();
    scrollRef.current?.scrollTo({ top: 0 });
  };
  const pickChip = (c: LovedChip) => {
    setChip(c);
    toStart();
  };
  const pickQuality = (v: Quality) => {
    setQuality(v);
    toStart();
  };
  const restored = useRef(false);

  // the query: the chip, the quality, the filter (debounced), the sort; ratings and hearts change membership
  const [q, setQ] = useState(filter);
  useEffect(() => {
    const h = setTimeout(() => setQ(filter), 120);
    saveEntry(entry, { filter: filter || undefined });
    return () => clearTimeout(h);
  }, [filter, entry]);
  // the loved / rated dates are the same for every chip, quality, sort and filter: fetched again only when membership may change
  const [dates, setDates] = useState<Map<number, [number, boolean]>>(() => new Map());
  const membership = `${changed}·${favVersion}·${ratingVersion}`;
  const datesFor = useRef("");
  useEffect(() => {
    let live = true;
    const withDates = datesFor.current !== membership;
    const h = setTimeout(
      () =>
        void client.ready
          .then(() => favorites.loved(chip, quality, sort, q, 0, BLOCK, withDates))
          .then(async (v) => ({ v, all: v.count ? await favorites.ids(v.viewId, 0, v.count) : [] }))
          .then(({ v, all }) => {
            if (!live) return;
            blocks.current = new Map([[0, v.rows]]);
            loads.current.clear();
            if (v.dates) {
              datesFor.current = membership;
              setDates(new Map(v.dates.map(([id, at, loved]) => [id, [at, loved]])));
            }
            setView(v);
            setIds(all);
            bump((x) => x + 1);
          }),
      view && withDates ? 200 : 0, // a run of rating keys becomes one query; sort, chip and filter go at once
    );
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [client, membership, chip, quality, sort, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => saveEntry(entry, { chip, lovedQuality: quality, focus }), [entry, chip, quality, focus]);

  const count = view?.count ?? 0;
  const getRow = (i: number) => blocks.current.get(Math.floor(i / BLOCK))?.[i % BLOCK];
  const ensure = (from: number, to: number) => {
    if (!view) return;
    for (let b = Math.floor(Math.max(0, from) / BLOCK); b <= Math.floor(Math.min(count - 1, to) / BLOCK); b++) {
      if (blocks.current.has(b)) continue;
      loads.current.load(
        b,
        () => favorites.rows(view.viewId, b * BLOCK, BLOCK),
        (rows) => {
          blocks.current.set(b, rows);
          bump((x) => x + 1);
        },
      );
    }
  };
  const onRange = (first: number, last: number) => {
    ensure(first - BLOCK / 4, last + BLOCK / 2);
    if (restored.current && scrollRef.current) saveEntry(entry, { scrollTop: scrollRef.current.scrollTop });
  };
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
  const playAt = (i: number) => {
    const r = getRow(i);
    if (!r || r.missing || r.unsupported || r.offline || !player.available) return;
    void player.playIds(ids, i, t("fv.title"));
  };
  /** Sets a rating; clearing one that takes rows out of the list shows Undo (10 s, like playlist delete). */
  const rate = async (rows: TrackState[], n: number) => {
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

  const [ctx, setCtx] = useState<{ at: MenuAnchor; rows: TrackState[]; head: TrackRow; opener: HTMLElement | null } | null>(null);
  const [propsId, setPropsId] = useState<number | null>(null);
  const openCtx = (at: MenuAnchor, picked: number[], i: number, opener: HTMLElement | null, ts: number[]) => {
    const head = getRow(i);
    if (head) void targetStates(picked, ts.map(getRow)).then((rows) => rows.length && setCtx({ at, rows, head, opener }));
  };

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
  const filtered = chip !== "all" || quality !== 0 || q !== "";
  const counts: ChipCounts | undefined = view?.counts;
  const total = view?.all ?? 0;

  return (
    <>
      {header()}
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
        quality={<QualityMenu<Quality> value={quality} all={0} options={QUALITIES.map((label, i) => ({ value: i as Quality, label: t(label), count: view?.qualityCounts[i] }))} onChange={pickQuality} />}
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
      {view && count === 0 ? (
        <p className="t-body ho-muted fv-nomatch">{t("fv.noMatch")}</p>
      ) : (
        <TrackList
          id="fv"
          label={t("fv.table")}
          pattern="artwork"
          header
          cols={["album", "added", "rating", "fav", "plays", "time"]}
          keys={ids}
          getRow={getRow}
          version={`${view?.viewId}·${ver}·${dates.size}`}
          scrollRef={scrollRef}
          onRange={onRange}
          onPlay={playAt}
          onMenu={openCtx}
          addedLabel={t("fv.col.lovedRated")}
          addedOf={(r) => {
            const d = dates.get(r.id);
            return d ? t(d[1] ? "fv.cell.loved" : "fv.cell.rated", { when: shortDay(d[0]) }) : "";
          }}
          rate={(rows, n) => void rate(rows, n)}
          onDragStart={(e, picked, i) => {
            if (!actions.available) return;
            beginDrag(e, () => ({ kind: "tracks", label: picked.length > 1 ? t("ctx.heading.many", { n: picked.length }) : (getRow(i)?.title ?? ""), ids: () => picked }));
          }}
          initialFocus={entry.focus ?? -1}
          onFocusChange={setFocus}
          apiRef={api}
        />
      )}
      {view && count ? (
        <div className="t-meta tk-foot">
          <span />
          <span>{t("fv.count", { n: count })}</span>
        </div>
      ) : null}
      </div>
      {ctx ? (
        <Menu
          entries={trackMenu(ctx.rows, ctx.head, { onProps: setPropsId, rate: (rows, n) => void rate(rows, n), done: () => api.current?.clear() })}
          anchor={ctx.at}
          label={ctx.rows.length === 1 ? t("ctx.label", { name: ctx.head.title }) : t("ctx.heading.many", { n: ctx.rows.length })}
          onClose={() => setCtx(null)}
          returnFocus={ctx.opener}
        />
      ) : null}
      {propsId !== null ? <PropertiesDialog id={propsId} onClose={() => setPropsId(null)} /> : null}
    </>
  );
}

