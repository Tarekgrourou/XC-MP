// Songs: Browse › Songs and the Songs tab of a genre or decade page. The command bar (filter, count, view, sort, columns,
// selection), the query and the row menu are here; rows, keys, selection and scrolling are the shared list
// (ui/tracklist/TrackList.tsx, `big`), its columns and head are in songs-columns.tsx.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode, type RefObject } from "react";
import { library, type ViewInfo } from "../library/client";
import { useHideUnavailable } from "../library/status";
import { act, player } from "../library/player";
import { rateMenuEntries } from "../library/rate-menu";
import { navigate, saveEntry, type NavEntry } from "../shell/nav";
import { openSearch } from "../shell/SearchPalette";
import { allLoved, targetStates, trackStates, type TrackState } from "../library/track-state";
import type { Narrow, SortDir, SortKey, SortSpec, TrackRow } from "../library/types";
import { albumHeads, type GenreRef } from "../library/browse";
import { genreEntries, trackGenres } from "./browse/genre-menu";
import { GroupHead, GroupedSortButton, ViewSegment } from "./browse/SongsParts";
import type { GroupedSortKey } from "./browse/browse-state";
import { usePrefs } from "../prefs/prefs";
import { Button, IconButton } from "../ui/controls";
import { beginDrag } from "../ui/drag";
import { Menu, useMenu, type MenuAnchor, type MenuEntry, type MenuItem } from "../ui/Menu";
import { playlistMenuEntry } from "../library/playlist-menu";
import { Dialog } from "../ui/Dialog";
import { actions, locateTrack } from "../library/actions";
import { removeMenuEntries } from "../library/remove";
import { t } from "../i18n";
import { AllMusic as OldSongs } from "./AllMusicOld";
import { PropertiesDialog } from "./PropertiesDialog";
import { updateCurrent, useAllMusicView } from "./all-music-view";
import { SongsHead, songLabel, songTitle, useSongColumns } from "./songs-columns";
import { ColumnsButton, SortButton, columnsEntries } from "./TableControls";
import { BarFilter, CommandBar } from "../ui/CommandBar";
import { isFav, toggleFavorites, useFavVersion } from "../library/collections";
import { follow, has, prune, selectNone, selectedKeys, sizeOf, start, targetKeys, type ListState } from "../ui/tracklist/selection";
import { TrackList, type BigList, type Groups } from "../ui/tracklist/TrackList";

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;

interface Props {
  /** history entry: scroll, filter and focused row are restored from it (Back / Forward) */
  entry: NavEntry;
  scrollRef: RefObject<HTMLElement | null>;
  /** Browse › Songs (CR-03) or a genre / decade page's Songs view (CR-10). The 1.0 All Music route opens Browse › Songs. */
  songs: SongsMode;
}

interface SongsMode {
  /** page header (R1), above the command bar */
  header: ReactNode;
  /** command bar slots the page owns (R1): tabs and the Quality dropdown */
  tabs?: ReactNode;
  quality?: ReactNode;
  /** under the command bar (scan banner) */
  after?: ReactNode;
  /** command bar fit key from the page (tab, language) */
  fitKey?: string;
  labelGroup?: string;
  /** the bar stays pinned (Browse, Genre, Decade) */
  sticky?: boolean;
  narrow: Narrow;
  grouped: boolean;
  groupSort: { key: GroupedSortKey; dir: SortDir };
  onGrouped: (on: boolean) => void;
  onGroupSort: (s: { key: GroupedSortKey; dir: SortDir }) => void;
  onFilter: (filter: string) => void;
  /** genre / decade page (CR-10): the narrowing is the page, not a filter; counts are of its tracks */
  scopeTotal?: number;
  /** a quality chip with no tracks (CR-13): replaces the list */
  chipEmpty?: ReactNode;
  /** queue name */
  label: string;
}

/** M16, until the old list is removed: a bench build can show it, to measure both in one program. */
export function AllMusic(p: Props) {
  return import.meta.env.VITE_BENCH && localStorage.getItem("xcmp.oldSongs") ? <OldSongs {...p} /> : <Songs {...p} />;
}

function Songs({ entry, scrollRef, songs }: Props) {
  const client = library();
  const viewState = useAllMusicView();
  const cfg = viewState.current;
  const grouped = !!songs?.grouped;
  const gKey = songs?.groupSort.key;
  const gDir = songs?.groupSort.dir;
  const sort: SortSpec = useMemo(() => (grouped && gKey && gDir ? { key: gKey, dir: gDir } : cfg.sort), [grouped, gKey, gDir, cfg.sort]);
  const narrowKey = songs ? JSON.stringify(songs.narrow) : "";
  const [filter, setFilter] = useState(entry.filter ?? "");
  const restored = useRef(!entry.scrollTop);
  const [view, setView] = useState<ViewInfo | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  // the list's selection, focused row and Shift anchor; rows are named by their track id
  const listState = useState<ListState>(() => start([], undefined, entry.focus));
  const [st, setSt] = listState;
  const stRef = useRef(st);
  stRef.current = st;
  const clearSelection = () => setSt(selectNone);
  const filterRef = useRef<HTMLInputElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const focusList = () => pageRef.current?.querySelector<HTMLElement>(".tm-grid")?.focus({ preventScroll: true });
  const { shown, dropped, cols, template, onWidth, onDrag } = useSongColumns(cfg);
  const { density } = usePrefs();
  /** the first row drawn: its block comes back with a new view */
  const firstRow = useRef(0);

  // Query on sort / filter change, and again whenever the library changes (scan progress, rescan).
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const hideUnavailable = useHideUnavailable();
  useEffect(() => {
    let live = true;
    let marks: number[] = [];
    void client.ready.then(() =>
      // The block at the current scroll position comes back with the view (one round trip).
      client.query({ sort, filter, hideUnavailable, grouped, narrow: songs.narrow }, restored.current ? firstRow.current : Math.floor((entry.scrollTop ?? 0) / cssPx("--row-track")), () => (marks = viewRef.current ? [stRef.current.focus, stRef.current.anchor] : [])).then((v) => {
        if (!live || !v) return;
        setView(v);
        // the focused row and the Shift anchor stay on their tracks (H1), unless the user moved on meanwhile
        if (v.marks) setSt((s) => follow(s, marks, v.marks!));
      }),
    );
    return () => {
      live = false;
    };
  }, [client, sort, filter, hideUnavailable, changed, grouped, narrowKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const firstFilter = useRef(true);
  useEffect(() => {
    saveEntry(entry, { filter });
    songs?.onFilter(filter);
    if (firstFilter.current) {
      firstFilter.current = false;
      return;
    }
    setSt(start([])); // a new filter means a different list
  }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => saveEntry(entry, { focus: st.focus }), [entry, st.focus]);

  // "all" is all of the list it was chosen in: another genre, quality or decade is another list
  const listKey = `${narrowKey}${hideUnavailable}`;
  const shownKey = useRef(listKey);
  useEffect(() => {
    if (shownKey.current !== listKey) setSt((s) => (s.all ? selectNone(s) : s));
    shownKey.current = listKey;
  }, [listKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // selected tracks that left the list are let go, so the count is what an action gets
  useEffect(() => {
    if (!view || !stRef.current.sel.size) return;
    let live = true;
    void client.ids(0, view.count).then((all) => {
      if (!live) return;
      const there = new Set(all);
      setSt((s) => prune(s, there));
    });
    return () => {
      live = false;
    };
  }, [client, view]); // eslint-disable-line react-hooks/exhaustive-deps

  const count = view?.count ?? 0;
  const big: BigList = {
    count,
    keyAt: (i) => client.getRow(i)?.id,
    keys: (from, to) => act(client.ids(from, to)),
    state: listState,
    subscribe: client.subscribe,
    getVersion: client.getVersion,
  };
  const bigRef = useRef(big);
  bigRef.current = big;
  // Songs › Grouped: album headers sit in the same virtual list, above the first track of each album
  const starts = grouped ? view?.groups : undefined;
  const groupAlbums = grouped ? view?.groupAlbums : undefined;
  const groups = useMemo<Groups | undefined>(
    () =>
      starts?.length && groupAlbums
        ? {
            starts,
            // cover (art.sm) with space.150 above and below
            height: cssPx("--art-sm") + 2 * cssPx("--space-150"),
            draw: (n, top) => <GroupHead key={`h${starts[n]}`} albumId={groupAlbums[n]} top={top} />,
            want: (ns) => albumHeads.want(ns.map((n) => groupAlbums[n])),
          }
        : undefined,
    [starts, groupAlbums, density], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // History restore: once the list has its height, scroll back to where this entry was.
  useLayoutEffect(() => {
    if (restored.current || !view || !scrollRef.current) return;
    restored.current = true;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
  });

  // Ctrl F focuses the filter.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        filterRef.current?.focus();
        filterRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onSort = (key: SortKey) => {
    if (songs && grouped) {
      // album columns keep the groups; any other column switches to Flat (CR-03)
      const g: GroupedSortKey | null = key === "artist" ? "albumArtist" : key === "album" ? "album" : key === "year" ? "year" : null;
      if (g) return songs.onGroupSort({ key: g, dir: songs.groupSort.key === g ? (songs.groupSort.dir === 1 ? -1 : 1) : 1 });
      songs.onGrouped(false);
      return updateCurrent({ sort: { key, dir: 1 } });
    }
    updateCurrent({ sort: sort.key === key ? { key, dir: sort.dir === 1 ? -1 : 1 } : { key, dir: 1 } });
  };
  const [colMenu, setColMenu] = useState<{ x: number; y: number } | null>(null);

  // Play within this list, in its current sort and filter order (the queue snapshots it)
  const labelRef = useRef(songs.label);
  labelRef.current = songs.label;
  const getRow = useCallback((i: number) => client.getRow(i), [client]);
  const playAt = useCallback((index: number) => {
    const v = viewRef.current;
    if (v && index >= 0 && player.available) void player.playView(v.viewId, index, labelRef.current);
  }, []);

  // ---------- row context menu (README order) · Properties · S-06 Locate… ----------
  const [ctx, setCtx] = useState<{ at: MenuAnchor; opener: HTMLElement | null; row: TrackRow; genres: GenreRef[]; /** the tracks it acts on, as when it was opened */ rows: TrackState[] } | null>(null);
  const [propsId, setPropsId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const plMenu = useMenu();
  /** Selected ids in list order (for Play N / queue actions). */
  const selectionIds = () => selectedKeys(stRef.current, bigRef.current);
  const openContext = (at: MenuAnchor, opener: HTMLElement | null, index: number) => {
    const row = client.getRow(index);
    if (!row) return;
    // the selection when the row is part of it, else the row alone
    const targets = targetKeys(st, big, index).then((ids) => targetStates(ids, ids.length === 1 ? [row] : []));
    // Go to genre needs the track's genres as tagged (CR-12); one small lookup before the menu opens
    void Promise.all([trackGenres(row.id), targets]).then(([genres, rows]) => rows.length && setCtx({ at, opener, row, genres, rows }));
  };
  const locate = async (row: TrackRow) => {
    const r = await locateTrack(row.id, t("missing.locateTitle", { title: row.title }), t("audio.files"), row.path);
    if (r === "outside") setNotice(t("missing.outsideSources"));
  };
  // drag a row (or the selection it belongs to) to a playlist or the queue
  const onDragStart = (e: PointerEvent, index: number) => {
    const row = client.getRow(index);
    if (!actions.available || !row) return;
    const many = has(st, row.id) && selectedCount > 1;
    beginDrag(e, () => ({ kind: "tracks", label: many ? t("ctx.heading.many", { n: selectedCount }) : row.title, ids: () => (many ? selectionIds() : [row.id]) }));
  };
  const locateRef = useRef(locate);
  locateRef.current = locate;
  const title = useMemo(() => songTitle((row) => void locateRef.current(row)), []);

  const contextEntries = (row: TrackRow, genres: GenreRef[], rows: TrackState[]): MenuEntry[] => {
    const ids = rows.map((r) => r.id);
    const n = ids.length;
    const single = n === 1;
    const live = actions.available;
    const sep = (id: string): MenuEntry => ({ kind: "separator", id });
    return [
      ...(single ? [] : [{ kind: "heading", id: "head", label: t("ctx.heading.many", { n }) } as MenuEntry]),
      ...(single && row.missing ? [{ id: "locate", label: t("missing.locate"), icon: "folder", disabled: !live, onSelect: () => void locate(row) } as MenuEntry, sep("s0")] : []),
      { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: !player.available, onSelect: () => void player.add(ids, true) },
      { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: !player.available, onSelect: () => void player.add(ids, false) },
      playlistMenuEntry(n, ids),
      ...rateMenuEntries(rows, { disabled: single && (row.missing || row.offline) }),
      sep("s1"),
      { id: "album", label: t("ctx.goToAlbum"), icon: "disc", disabled: !single || !row.albumId, onSelect: () => row.albumId && navigate("album", { albumId: row.albumId }) },
      { id: "artist", label: t("ctx.goToArtist"), icon: "user", disabled: !single || !row.artistId, onSelect: () => row.artistId && navigate("artist", { artistId: row.artistId }) },
      ...genreEntries(single ? genres : []),
      sep("s2"),
      { id: "folder", label: t("ctx.showInFolder"), icon: "explorer", disabled: !single || !live || row.missing, onSelect: () => void actions.reveal(row.id) },
      sep("s3"),
      { id: "props", label: t("ctx.properties"), icon: "info", disabled: !single || !live, onSelect: () => setPropsId(row.id) },
      ...removeMenuEntries(ids, row, n, clearSelection),
    ];
  };

  /** The selection bar: any track that is off turns them all on; otherwise all go off. */
  const favoriteSelection = () => void selectionIds().then(trackStates).then((items) => toggleFavorites("track", items));

  const scoped = songs?.scopeTotal !== undefined;
  const filtered = view !== null && (filter.trim() !== "" || (songs && !scoped ? songs.narrow.quality !== 0 || songs.narrow.genre !== undefined || songs.narrow.decade !== undefined : false));
  const selectedCount = sizeOf(st, count);

  return (
    <div ref={pageRef} className="page tm-page">
      {songs.header}
      <CommandBar
        label={t("allMusic.toolbar.label")}
        fitKey={songs.fitKey}
        labelGroup={songs.labelGroup}
        sticky={songs.sticky}
        tabs={songs.tabs}
        filter={<BarFilter ref={filterRef} value={filter} onChange={setFilter} placeholder={t("allMusic.filter.placeholder")} label={t("allMusic.filter.label")} />}
        count={
          view ? (
            <span data-filtered={filtered || undefined} aria-live="polite">
              {filtered ? t("allMusic.count.filtered", { shown: view.count, total: songs.scopeTotal ?? view.total }) : t("allMusic.count.all", { n: view.count })}
            </span>
          ) : null
        }
        quality={songs.quality}
        view={
          <ViewSegment
            label={t("browse.view.label")}
            value={grouped ? "grouped" : "flat"}
            options={[
              { value: "grouped", label: t("browse.view.grouped") },
              { value: "flat", label: t("browse.view.flat") },
            ]}
            onChange={(v) => songs.onGrouped(v === "grouped")}
          />
        }
        sort={
          <>
            {grouped ? <GroupedSortButton sort={songs.groupSort} onChange={songs.onGroupSort} /> : <SortButton sort={sort} />}
            <ColumnsButton cols={cfg.cols} dropped={dropped} />
          </>
        }
        replace={
          selectedCount > 1 ? (
            <div
              className="tm-selbar"
              role="group"
              aria-label={t("selection.label")}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                e.stopPropagation();
                clearSelection();
                focusList();
              }}
            >
              <span className="t-meta tm-selcount" aria-live="polite">{t("selection.count", { n: selectedCount })}</span>
              <Button variant="primary" icon="play" disabled={!player.available} onClick={() => void selectionIds().then((ids) => player.playIds(ids, 0, t("allMusic.title")))}>
                {t("selection.play", { n: selectedCount })}
              </Button>
              <Button variant="secondary" icon="pnext" disabled={!player.available} onClick={() => void selectionIds().then((ids) => player.add(ids, true))}>
                {t("ctx.playNext")}
              </Button>
              <Button variant="secondary" icon="addq" disabled={!player.available} onClick={() => void selectionIds().then((ids) => player.add(ids, false))}>
                {t("ctx.addToQueue")}
              </Button>
              <Button variant="secondary" icon="playlists" disabled={!actions.available} aria-haspopup="menu" onClick={(e) => plMenu.openFromButton(e.currentTarget)}>
                {t("ctx.addToPlaylist")}
              </Button>
              <SelectionFavorite st={st} count={selectedCount} states={() => selectionIds().then(trackStates)} disabled={!actions.available} onClick={() => favoriteSelection()} />
              <span className="tm-spacer" />
              <IconButton icon="close" size="sm" label={t("selection.clear")} aria-keyshortcuts="Escape" onClick={clearSelection} />
            </div>
          ) : undefined
        }
      />
      {plMenu.state && selectedCount > 1 ? (
        <Menu
          entries={(playlistMenuEntry(selectedCount, selectionIds) as MenuItem).submenu!}
          anchor={plMenu.state.anchor}
          label={t("ctx.addToPlaylist")}
          onClose={plMenu.close}
          returnFocus={plMenu.state.opener}
        />
      ) : null}
      {songs.after}

      <TrackList
        id="tm"
        label={t("allMusic.grid.label")}
        pattern="table"
        big={big}
        columns={{
          template,
          cols,
          title,
          rowLabel: songLabel,
          head: <SongsHead cfg={cfg} shown={shown} sort={sort} onSort={onSort} onDrag={onDrag} />,
          onHeadMenu: (e) => {
            e.preventDefault();
            setColMenu({ x: e.clientX, y: e.clientY });
          },
          onWidth,
        }}
        groups={groups}
        empty={
          view && count === 0 && songs?.chipEmpty && !filter.trim() ? (
            <div className="tm-empty" role="row">
              <div role="gridcell">{songs.chipEmpty}</div>
            </div>
          ) : view && count === 0 && (filter.trim() || hideUnavailable) ? (
            <div className="tm-empty" role="row">
              <div role="gridcell">
                {filter.trim() ? (
                  <>
                    <p className="t-heading">{t("allMusic.empty.noMatch.title")}</p>
                    <p className="t-body tm-empty-note">
                      {t(hideUnavailable ? "allMusic.empty.noMatch.bodyHidden" : "allMusic.empty.noMatch.body", { query: filter.trim() })}
                    </p>
                    <Button variant="secondary" icon="search" onClick={() => openSearch(filter.trim())}>
                      {t("allMusic.empty.searchAll")}
                    </Button>
                  </>
                ) : (
                  <>
                    <p className="t-heading">{t("allMusic.empty.allHidden.title")}</p>
                    <p className="t-body tm-empty-note">{t("allMusic.empty.allHidden.body")}</p>
                  </>
                )}
              </div>
            </div>
          ) : null
        }
        getRow={getRow}
        version={view}
        scrollRef={scrollRef}
        onRange={(first, last, direction) => {
          firstRow.current = first;
          client.ensure(first, last, count, direction);
          if (restored.current) saveEntry(entry, { scrollTop: scrollRef.current?.scrollTop ?? 0 });
        }}
        onPlay={playAt}
        onMenu={(at, _ids, i, opener) => openContext(at, opener, i)}
        onDragStart={(e, _ids, i) => onDragStart(e, i)}
      />

      {ctx ? (
        <Menu
          entries={contextEntries(ctx.row, ctx.genres, ctx.rows)}
          anchor={ctx.at}
          label={t("ctx.label", { name: ctx.row.title })}
          onClose={() => setCtx(null)}
          returnFocus={ctx.opener}
        />
      ) : null}
      {colMenu ? (
        <Menu entries={columnsEntries(cfg.cols, dropped)} anchor={colMenu} label={t("columns.button")} onClose={() => setColMenu(null)} returnFocus={pageRef.current?.querySelector<HTMLElement>(".tm-grid") ?? null} />
      ) : null}
      {propsId !== null ? <PropertiesDialog id={propsId} onClose={() => setPropsId(null)} /> : null}
      {notice ? (
        <Dialog
          title={t("missing.locate")}
          onClose={() => setNotice(null)}
          actions={<Button variant="primary" onClick={() => setNotice(null)} data-autofocus>{t("action.close")}</Button>}
        >
          <p className="t-body">{notice}</p>
        </Dialog>
      ) : null}
    </div>
  );
}

/** Selection bar: "Add N to Favorites", or "Remove N" when every loaded selected row already is one. */
function SelectionFavorite({ st, count, states, disabled, onClick }: { st: ListState; count: number; /** every selected track, from Rust */ states: () => Promise<TrackState[]>; disabled: boolean; onClick: () => void }) {
  const favVersion = useFavVersion();
  const [allOn, setAllOn] = useState(false);
  useEffect(() => {
    let live = true;
    void allLoved(count, library().loaded().filter((r) => has(st, r.id)), (r) => isFav("track", r.id, r.favorite), states).then((on) => live && setAllOn(on));
    return () => {
      live = false;
    };
  }, [st.sel, st.all, count, favVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Button variant="secondary" icon={allOn ? "heartf" : "heart"} disabled={disabled} aria-keyshortcuts="F" onClick={onClick}>
      {t(allOn ? "selection.favorite.off" : "selection.favorite.on", { n: count })}
    </Button>
  );
}
