// Playlist page (1.3 CR-26 · E17): band (mosaic, editable name and description, "Made by you · n tracks · length ·
// edited …", Play · Shuffle · Play next · Add to queue, pin, ⋯) → Tracks (Sort · Columns · Filter on the heading)
// → Stats tiles (Most played here · Top artist · Quality · Created). Empty: glyph tile, only ⋯, A5 empty state.
// Rows load in 200-row blocks and render virtualized. Playlist order (default) is the user's: Alt ↑ / Alt ↓ move rows,
// drag the handle. Other sorts and the filter come from Rust as a position order; drag and move are off there. Delete removes with
// Undo. Columns: handle + # · cover + Title (artist below) · Album · Added · ♥ · Plays · Time · ⋯; when the table is
// narrower than the workspace minimum the rows go two-line (artist · album below the title) and Album and Added drop.
import { exportM3uEntry } from "../../library/m3u";
import { rateMenuEntries } from "../../library/rate-menu";
import type { GenreRef } from "../../library/browse";
import { genreEntries, trackGenres } from "../browse/genre-menu";
import { beginDrag, onDrop, type DragPayload, type DropHit } from "../../ui/drag";
import { PinButton } from "../../ui/PinButton";
import { cssMs } from "../../ui/cssTime";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type RefObject } from "react";
import { details, type PlaylistExtra, type TrackSort } from "../../library/details";
import { formatDate } from "../../i18n/format";
import { AboutTiles, DetailHeader, DetailSection } from "../detail/DetailParts";
import { actions, locateTrack } from "../../library/actions";
import { removeMenuEntries } from "../../library/remove";
import { player, pushInfoToast } from "../../library/player";
import { playlists, usePlaylistItemsChanged, usePlaylistsVersion, type PlaylistInfo, type PlaylistRow } from "../../library/collections";
import { deletePlaylist, playlistMenuEntry } from "../../library/playlist-menu";
import { library } from "../../library/client";
import { targetStates, type TrackState } from "../../library/track-state";
import { num, t, type MessageKey } from "../../i18n";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { Button, IconButton } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { same } from "../../ui/tracklist/selection";
import { TrackList, type TLCol, type TrackListApi } from "../../ui/tracklist/TrackList";
import { BarFilter } from "../../ui/CommandBar";
import { ToolButton } from "../TableControls";
import { formatLength } from "../albums/AlbumTracklist";
import { setPrefs, usePrefs } from "../../prefs/prefs";
import { Menu, useMenu, type MenuAnchor, type MenuEntry } from "../../ui/Menu";
import { AlbumArtLive, CoverPlaceholder, lengthParts } from "../albums/AlbumArt";
import { PropertiesDialog } from "../PropertiesDialog";
import "../all-music.css";
import "../favorites/favorites.css";
import "../home/home.css";
import "./playlists.css";

const BLOCK = 200;
type PlSort = "custom" | TrackSort;
const SORTS: { key: PlSort; label: MessageKey; dir: 1 | -1 }[] = [
  { key: "custom", label: "pl.sort.custom", dir: 1 },
  { key: "title", label: "pl.sort.title", dir: 1 },
  { key: "artist", label: "pl.sort.artist", dir: 1 },
  { key: "albumTitle", label: "pl.sort.album", dir: 1 },
  { key: "added", label: "pl.sort.added", dir: -1 },
  { key: "plays", label: "pl.sort.plays", dir: -1 },
  { key: "time", label: "pl.sort.time", dir: -1 },
];

export function PlaylistPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const id = entry.playlistId ?? 0;
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const version = usePlaylistsVersion();
  const items = usePlaylistItemsChanged();
  const [info, setInfo] = useState<PlaylistInfo | null | undefined>(undefined);
  const blocks = useRef(new Map<number, PlaylistRow[]>());
  const pending = useRef(new Set<number>());
  const [rowsVersion, bump] = useState(0);
  const [focus, setFocus] = useState(entry.focus ?? -1);
  const restored = useRef(!entry.scrollTop);
  const [sort, setSort] = useState<PlSort>("custom");
  const sortDir = SORTS.find((x) => x.key === sort)?.dir ?? 1;
  /** the track of every item by playlist position, and display index → position (null in Custom order) */
  const [list, setList] = useState<{ all: number[]; order: number[] | null } | null>(null);
  const order = list?.order ?? null;
  const all = list?.all;
  /** a move is on its way: positions are old until the new list is here */
  const moving = useRef(false);
  const [extra, setExtra] = useState<PlaylistExtra | null>(null);
  const custom = sort === "custom";
  // CR-26 filter on the Tracks heading (title, artists, album); debounced into the order query
  const [filter, setFilter] = useState(entry.filter ?? "");
  const [q, setQ] = useState(filter.trim());
  useEffect(() => {
    const h = setTimeout(() => setQ(filter.trim()), 120);
    saveEntry(entry, { filter: filter || undefined });
    return () => clearTimeout(h);
  }, [filter, entry]);
  /** drag reorder, Alt ↑↓ and drop-to-insert need the whole list in Playlist order */
  const reorder = custom && !q;
  const hide = usePrefs().playlistHide;
  const sortMenu = useMenu();
  const colMenu = useMenu();

  // header facts: on any playlist change; rows: when this playlist's items change (or the library does)
  useEffect(() => {
    let live = true;
    void client.ready.then(() => playlists.detail(id)).then((d) => live && setInfo(d));
    return () => {
      live = false;
    };
  }, [client, id, version, changed]);
  const itemsKey = items.id === id ? items.n : 0;
  useEffect(() => {
    let live = true;
    void client.ready
      .then(() => Promise.all([actions.groupIds("playlist", id), sort === "custom" && !q ? null : details.playlistOrder(id, sort === "custom" ? null : sort, sortDir, q)]))
      .then(([all, order]) => {
        if (!live) return;
        blocks.current = new Map();
        pending.current.clear();
        moving.current = false;
        setList({ all, order });
        bump((x) => x + 1);
      });
    return () => {
      live = false;
    };
  }, [client, id, changed, itemsKey, sort, sortDir, q]);
  // an open row menu names items by position: it closes when the items change under it
  const shownAll = useRef(all);
  useEffect(() => {
    if (all && shownAll.current && !same(all, shownAll.current)) setCtx(null);
    shownAll.current = all;
  }, [all]);
  useEffect(() => {
    let live = true;
    void client.ready
      .then(() => details.playlist(id))
      .then((e) => live && setExtra(e))
      .catch(() => live && setExtra(null));
    return () => {
      live = false;
    };
  }, [client, id, changed, itemsKey]);

  /** each row's position in the playlist: its key in the list (one track can be in a playlist twice) */
  const keys = useMemo(() => order ?? (all ?? []).map((_, i) => i), [order, all]);
  const count = keys.length;
  const posOf = (i: number) => (order ? (order[i] ?? i) : i);
  const getRow = (i: number) => blocks.current.get(Math.floor(i / BLOCK))?.[i % BLOCK];
  const ensure = (from: number, to: number) => {
    for (let b = Math.floor(Math.max(0, from) / BLOCK); b <= Math.floor(Math.min(count - 1, to) / BLOCK); b++) {
      if (blocks.current.has(b) || pending.current.has(b)) continue;
      pending.current.add(b);
      const map = blocks.current;
      const load = order ? details.playlistRowsAt(id, order.slice(b * BLOCK, (b + 1) * BLOCK)) : playlists.rows(id, b * BLOCK, BLOCK);
      void load.then((rows) => {
        pending.current.delete(b);
        if (map !== blocks.current) return; // items changed meanwhile
        map.set(b, rows);
        bump((x) => x + 1);
      });
    }
  };
  const api = useRef<TrackListApi | null>(null);
  const onRange = (first: number, last: number) => {
    ensure(first - BLOCK / 4, last + BLOCK / 2);
    if (restored.current && scrollRef.current) saveEntry(entry, { scrollTop: scrollRef.current.scrollTop });
  };
  useLayoutEffect(() => {
    if (restored.current || !info || !list || !scrollRef.current) return;
    restored.current = true;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
  });
  useEffect(() => saveEntry(entry, { focus }), [entry, focus]);

  // ---------- actions ----------
  const playAt = (i: number) => {
    const r = getRow(i);
    if (!all || !r || r.missing || r.unsupported || r.offline || !player.available) return;
    void player.playIds(order ? order.map((p) => all[p]) : all, i, info?.name ?? "");
    void playlists.played(id);
  };
  const remove = async (positions: number[]) => {
    if (!info || !positions.length) return;
    const removed = await playlists.remove(id, positions);
    api.current?.clear();
    pushInfoToast({
      text: t("pl.removed", { n: removed.length, name: info.name }),
      action: { label: t("toast.undo"), run: () => void playlists.restore(id, removed) },
    });
  };
  /** Moves the items at `from` before position `to`; the moved rows stay selected. Returns the first one's new position. */
  const moveRows = (from: number[], to: number, focused: number): number | null => {
    if (!all || moving.current) return null;
    const out = new Set(from);
    const first = to - from.filter((p) => p < to).length;
    const next = all.filter((_, p) => !out.has(p));
    next.splice(first, 0, ...from.map((p) => all[p]));
    moving.current = true;
    api.current?.place(next, new Set(from.map((_, k) => first + k)), first + Math.max(0, from.indexOf(focused)));
    void playlists.move(id, from, to).catch(() => (moving.current = false));
    return first;
  };
  /** Alt ↑ / Alt ↓: the focused row (or the selected rows) one step. */
  const step = (dir: -1 | 1, from: number[]) => {
    if (!reorder || from[0] + dir < 0 || from[from.length - 1] + dir >= count) return;
    const to = dir < 0 ? from[0] - 1 : from[from.length - 1] + 2;
    const first = moveRows(from, to, focus);
    if (first !== null) api.current?.scrollTo(first + from.indexOf(focus));
  };

  // ---------- drag and drop: reorder rows, or insert tracks dragged from elsewhere ----------
  const dropRef = useRef((_p: DragPayload, _h: DropHit) => {});
  dropRef.current = (p, hit) => {
    if (hit.index === undefined || !info || !reorder) return;
    if (p.kind === "rows" && p.positions?.length) {
      const first = p.positions[0];
      if (p.positions.length === 1 && (hit.index === first || hit.index === first + 1)) return;
      moveRows(p.positions, hit.index, first);
    } else if (p.kind === "tracks") {
      const at = hit.index;
      void Promise.resolve(p.ids?.() ?? []).then((ids) => {
        if (ids.length) void playlists.add(id, ids, at).then(() => pushInfoToast({ text: t("pl.added", { n: ids.length, name: info.name }) }));
      });
    }
  };
  useEffect(() => onDrop("pl", (p, h) => dropRef.current(p, h)), []);
  const startRowDrag = (e: React.PointerEvent, ids: number[], i: number, positions: number[]) => {
    if (!actions.available) return;
    const row = getRow(i);
    if (!reorder) {
      // sorted or filtered: the rows go out as tracks (to another playlist in the sidebar)
      return beginDrag(e, () => ({ kind: "tracks", label: ids.length > 1 ? t("ctx.heading.many", { n: ids.length }) : (row?.title ?? ""), ids: () => ids }));
    }
    beginDrag(e, () => ({
      kind: "rows",
      list: "pl",
      positions,
      label: positions.length > 1 ? t("ctx.heading.many", { n: positions.length }) : (row?.title ?? ""),
      ids: () => ids,
    }));
  };

  const [ctx, setCtx] = useState<{ at: MenuAnchor; rows: TrackState[]; positions: number[]; row: PlaylistRow; opener: HTMLElement | null; genres: GenreRef[] } | null>(null);
  const [propsId, setPropsId] = useState<number | null>(null);
  const openCtx = (at: MenuAnchor, ids: number[], i: number, opener: HTMLElement | null, ts: number[]) => {
    const row = getRow(i);
    if (!row) return;
    const positions = ts.map(posOf).sort((a, b) => a - b);
    void Promise.all([targetStates(ids, ts.map(getRow)), trackGenres(row.id)]).then(([rows, genres]) => rows.length && setCtx({ at, rows, positions, row, opener, genres }));
  };
  /** Alt ↑↓ (Custom order) and Delete: the playlist's own keys before the list's. */
  const onKeyExtra = (e: KeyboardEvent, f: number, ts: number[]) => {
    const k = e.key;
    if (e.altKey && (k === "ArrowUp" || k === "ArrowDown")) {
      if (f >= 0 && actions.available) step(k === "ArrowUp" ? -1 : 1, ts);
      return true;
    }
    if ((k === "Delete" || k === "Backspace") && f >= 0 && actions.available) {
      void remove(ts.map(posOf).sort((a, b) => a - b));
      return true;
    }
    return false;
  };

  const ctxEntries = (c: { rows: TrackState[]; positions: number[]; row: PlaylistRow; genres: GenreRef[] }): MenuEntry[] => {
    const { positions } = c;
    const ids = c.rows.map((r) => r.id);
    const n = ids.length;
    const single = n === 1;
    const live = player.available && !c.row.missing && !c.row.unsupported && !c.row.offline;
    return [
      ...(single ? [] : [{ kind: "heading", id: "head", label: t("ctx.heading.many", { n }) } as MenuEntry]),
      ...(single && c.row.missing ? [{ id: "locate", label: t("missing.locate"), icon: "folder", disabled: !actions.available, onSelect: () => void locateTrack(c.row.id, t("missing.locateTitle", { title: c.row.title }), t("audio.files"), c.row.path) } as MenuEntry, { kind: "separator", id: "s0" } as MenuEntry] : []),
      { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: !live, onSelect: () => void player.add(ids, true) },
      { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: !live, onSelect: () => void player.add(ids, false) },
      playlistMenuEntry(n, ids),
      ...rateMenuEntries(c.rows, { disabled: single && (c.row.missing || c.row.offline) }),
      { kind: "separator", id: "s1" },
      { id: "album", label: t("ctx.goToAlbum"), icon: "disc", disabled: !single || !c.row.albumId, onSelect: () => c.row.albumId && navigate("album", { albumId: c.row.albumId }) },
      { id: "artist", label: t("ctx.goToArtist"), icon: "user", disabled: !single || !c.row.artistId, onSelect: () => c.row.artistId && navigate("artist", { artistId: c.row.artistId }) },
      ...genreEntries(single ? c.genres : []),
      { kind: "separator", id: "s2" },
      { id: "folder", label: t("ctx.showInFolder"), icon: "explorer", disabled: !single || !actions.available || c.row.missing, onSelect: () => void actions.reveal(c.row.id) },
      { kind: "separator", id: "s4" },
      { id: "props", label: t("ctx.properties"), icon: "info", disabled: !single || !actions.available, onSelect: () => setPropsId(c.row.id) },
      { kind: "separator", id: "s3" },
      { id: "remove", label: t("pl.remove"), icon: "close", destructive: true, disabled: !actions.available, onSelect: () => void remove(positions) },
      ...removeMenuEntries(ids, c.row, n, () => api.current?.clear()),
    ];
  };

  if (info === null) {
    return (
      <div className="page">
        <div className="fv-empty">
          <p className="t-heading">{t("pl.notFound")}</p>
        </div>
      </div>
    );
  }
  const sortLabel = t(SORTS.find((x) => x.key === sort)?.label ?? "pl.sort.custom");
  const sortEntries: MenuEntry[] = SORTS.map((x) => ({ id: x.key, checked: x.key === sort, label: t(x.label), onSelect: () => setSort(x.key) }));
  const cols = (["album", "added", "fav", "plays", "time"] as const).filter((c) => !hide.includes(c as "album" | "added" | "plays")) as TLCol[];
  const toggle = (c: "album" | "added" | "plays") => setPrefs({ playlistHide: hide.includes(c) ? hide.filter((x) => x !== c) : [...hide, c] });
  const colEntries: MenuEntry[] = (["album", "added", "plays"] as const).map((c) => ({ id: c, checked: !hide.includes(c), label: t(c === "album" ? "col.album" : c === "added" ? "pl.col.added" : "col.plays"), onSelect: () => toggle(c) }));
  const empty = !!info && info.tracks === 0;
  return (
    <div className="page tm-page pl-page dh-page">
      {info ? <PlaylistHeader info={info} startRename={!!entry.rename} onRenamed={() => saveEntry(entry, { rename: false })} /> : null}
      {empty ? (
        <div className="pl-empty" data-drop={`playlist:${id}`}>
          <Icon name="playlist-new" size="lg" className="pl-empty-glyph" />
          <p className="t-heading">{t("pl.empty.title")}</p>
          <p className="t-body ho-muted">{t("pl.empty.body")}</p>
          <Button variant="secondary" icon="browse" onClick={() => navigate("browse", { tab: "songs" })}>
            {t("pl.empty.action")}
          </Button>
        </div>
      ) : info ? (
        <DetailSection
          id="pl-tracks-h"
          title={t("pl.sec.tracks")}
          meta={
            q ? (
              t("allMusic.count.filtered", { shown: count, total: info.tracks })
            ) : (
              <>
                {num(info.tracks)} · <span dir="ltr">{formatLength(info.durationSec)}</span>
              </>
            )
          }
          controls={
            <>
              <ToolButton onOpen={(el) => sortMenu.openFromButton(el, "end")} expanded={!!sortMenu.state} label={t("artist.sortBy", { key: sortLabel })}>
                <span className="tm-tbtn-val">{t("artist.sortBy", { key: sortLabel })}</span>
              </ToolButton>
              {sortMenu.state ? <Menu entries={sortEntries} anchor={sortMenu.state.anchor} label={t("pl.sort")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
              <IconButton icon="columns" size="md" label={t("columns.tip")} aria-haspopup="menu" aria-expanded={!!colMenu.state} onClick={(e) => colMenu.openFromButton(e.currentTarget, "end")} />
              {colMenu.state ? <Menu entries={colEntries} anchor={colMenu.state.anchor} label={t("columns.button")} onClose={colMenu.close} returnFocus={colMenu.state.opener} /> : null}
              <span className="pl-filter">
                <BarFilter value={filter} onChange={setFilter} placeholder={t("pl.filter")} />
              </span>
            </>
          }
        >
          {list && count === 0 && q ? (
            <p className="t-body ho-muted pl-nomatch">{t("pl.noMatch")}</p>
          ) : count > 0 ? (
            <TrackList
              id="pl"
              label={t("pl.table")}
              pattern="artwork"
              cols={cols}
              keys={keys}
              content={all}
              getRow={getRow}
              version={rowsVersion}
              scrollRef={scrollRef}
              onRange={onRange}
              onPlay={playAt}
              onMenu={openCtx}
              addedLabel={t("pl.col.added")}
              addedOf={(r) => (r.addedAt ? dayLabel(r.addedAt) : "")}
              onDragStart={startRowDrag}
              grip={reorder}
              dropList={reorder ? "pl" : undefined}
              dropAccept={reorder ? "tracks" : undefined}
              onKeyExtra={onKeyExtra}
              initialFocus={entry.focus ?? -1}
              onFocusChange={setFocus}
              apiRef={api}
            />
          ) : null}
        </DetailSection>
      ) : null}
      {info && !empty ? <PlaylistStats info={info} extra={extra} /> : null}
      {ctx ? <Menu entries={ctxEntries(ctx)} anchor={ctx.at} label={t("ctx.label", { name: ctx.row.title })} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
      {propsId !== null ? <PropertiesDialog id={propsId} onClose={() => setPropsId(null)} /> : null}
    </div>
  );
}
const dayLabel = (ms: number) => {
  const day = (x: number) => Math.floor((x - new Date(x).getTimezoneOffset() * 60_000) / 86_400_000);
  const d = day(Date.now()) - day(ms);
  return d === 0 ? t("rel.today") : d === 1 ? t("rel.yesterday") : formatDate(ms);
};

/** Header band: mosaic · "Playlist" eyebrow · name (editable) · description (editable) · counts · Created · Updated ·
 *  actions | pin · more, then Sort on the second row. */
function PlaylistHeader({ info, startRename, onRenamed }: { info: PlaylistInfo; startRename: boolean; onRenamed: () => void }) {
  const [editing, setEditing] = useState<"name" | "description" | null>(startRename ? "name" : null);
  const [draft, setDraft] = useState("");
  const menu = useMenu();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!editing) return;
    setDraft(editing === "name" ? info.name : (info.description ?? ""));
    // after a menu choice the menu hands focus back to ⋯ once it has faded out (--duration-fast): focus the field
    // after that, or the field loses focus at once and its blur commits and closes it
    const h = window.setTimeout(() => requestAnimationFrame(() => inputRef.current?.select()), cssMs("--duration-fast"));
    return () => window.clearTimeout(h);
  }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    const v = draft.trim();
    if (editing === "name" && v && v !== info.name) void playlists.rename(info.id, v, info.description);
    if (editing === "description" && v !== (info.description ?? "")) void playlists.rename(info.id, info.name, v);
    setEditing(null);
    onRenamed();
  };
  const off = !player.available || info.tracks === 0;
  const play = (mode: "play" | "shuffle" | "next" | "queue") => void actions.playGroup("playlist", info.id, info.name, mode);
  const { h, m } = lengthParts(info.durationSec);
  const empty = info.tracks === 0;
  // CR-26: "Made by you · 16 tracks · 1 h 26 min · edited today"; empty: "Made by you · no tracks · created today"
  const facts = [
    t("pl.madeByYou"),
    empty ? t("pl.noTracks") : t("pl.count", { n: info.tracks }),
    ...(info.tracks ? [h ? t("length.hmin", { h, m }) : t("length.min", { m })] : []),
    ...(info.missing ? [t("pl.missing", { n: info.missing })] : []),
    empty ? t("pl.createdWhen", { when: dayLabel(info.createdAt) }) : t("pl.editedWhen", { when: dayLabel(info.updatedAt) }),
  ].join(" · ");
  const cells = [0, 1, 2, 3].map((i) => info.mosaic?.[i]);
  const more: MenuEntry[] = [
    { id: "rename", label: t("pl.rename"), icon: "edit", disabled: !actions.available, onSelect: () => setEditing("name") },
    { id: "describe", label: t("pl.describe"), icon: "edit", disabled: !actions.available, onSelect: () => setEditing("description") },
    exportM3uEntry("playlist", info, empty),
    { kind: "separator", id: "s" },
    { id: "delete", label: t("pl.delete"), icon: "close", destructive: true, disabled: !actions.available, onSelect: () => void deletePlaylist(info) },
  ];
  const field = (label: string, placeholder?: string, cls = "") => (
    <input
      ref={inputRef}
      className={`pl-edit ${cls}`}
      dir="auto"
      aria-label={label}
      placeholder={placeholder}
      value={draft}
      maxLength={200}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        else if (e.key === "Escape") {
          e.stopPropagation();
          setEditing(null);
          onRenamed();
        }
      }}
    />
  );
  return (
    <DetailHeader
      art={
        empty ? (
          <div className="pl-glyph-tile" aria-hidden>
            <Icon name="playlist-new" size="lg" />
          </div>
        ) : (
          <div className="fv-mosaic pl-mosaic" aria-hidden>
            {cells.map((a, i) => (a ? <AlbumArtLive key={`${i}-${a}`} id={a} px={256} /> : <CoverPlaceholder key={`p${i}`} />))}
          </div>
        )
      }
      eyebrow={t("pl.eyebrow")}
      heading={
        editing === "name" ? (
          field(t("pl.renameLabel"), undefined, "t-display")
        ) : (
          <h1 className="t-display dh-title">
            <button type="button" className="pl-name meta" dir="auto" title={t("pl.rename")} disabled={!actions.available} onClick={() => setEditing("name")}>
              {info.name}
            </button>
          </h1>
        )
      }
      meta={[<span>{facts}</span>]}
      below={editing === "description" ? field(t("pl.descriptionLabel"), t("pl.descriptionPlaceholder"), "t-meta") : info.description ? <p className="t-meta dh-desc pl-desc" dir="auto">{info.description}</p> : null}
      actionsLabel={t("pl.actions")}
      actions={
        empty ? null : (
        <>
          <Button variant="primary" icon="play" size="md" disabled={off} onClick={() => play("play")}>
            {t("album.play")}
          </Button>
          <Button variant="secondary" icon="shuffle" size="md" disabled={off} onClick={() => play("shuffle")}>
            {t("album.shuffle")}
          </Button>
          <Button variant="secondary" size="md" disabled={off} onClick={() => play("next")}>
            {t("album.playNext")}
          </Button>
          <Button variant="secondary" size="md" disabled={off} onClick={() => play("queue")}>
            {t("album.addToQueue")}
          </Button>
        </>
        )
      }
      icons={
        <>
          {empty ? null : <PinButton kind="playlist" id={info.id} size="md" />}
          <IconButton icon="more" size="md" label={t("pl.more")} aria-haspopup="menu" onClick={(e) => menu.openFromButton(e.currentTarget)} />
          {menu.state ? <Menu entries={more} anchor={menu.state.anchor} label={t("pl.more")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </>
      }
    />
  );
}

/** CR-26 Stats: Most played here · Top artist · Quality · Created, as label-over-value tiles (no tile without a value). */
function PlaylistStats({ info, extra }: { info: PlaylistInfo; extra: PlaylistExtra | null }) {
  const mp = extra?.mostPlayed;
  const top = extra?.topArtists[0];
  const quality = extra
    ? [
        extra.lossless ? t("pl.q.lossless", { n: num(extra.lossless) }) : "",
        extra.hires ? t("pl.q.hires", { n: num(extra.hires) }) : "",
        extra.lossy ? t("pl.q.lossy", { n: num(extra.lossy) }) : "",
        extra.other ? t("pl.q.other", { n: num(extra.other) }) : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  return (
    <AboutTiles
      id="pl-stats"
      title={t("pl.sec.stats")}
      tiles={[
        [
          t("pl.stat.mostPlayed"),
          mp ? (
            <span className="pl-stat-track">
              {mp.albumId ? <AlbumArtLive id={mp.albumId} px={256} /> : <CoverPlaceholder />}
              <span className="pl-stat-text">
                <span className="fv-ellipsis" dir="auto">
                  {mp.title}
                </span>
                <span className="t-meta ho-muted">{t("cell.plays", { n: mp.plays })}</span>
              </span>
            </span>
          ) : undefined,
        ],
        [
          t("pl.stat.topArtist"),
          top ? (
            <span className="pl-stat-text">
              {top.id ? (
                <button type="button" className="pl-stat-link fv-ellipsis" dir="auto" onClick={() => navigate("artist", { artistId: top.id! })}>
                  {top.name}
                </button>
              ) : (
                <span className="fv-ellipsis" dir="auto">
                  {top.name}
                </span>
              )}
              <span className="t-meta ho-muted">{t("pl.count", { n: top.tracks })}</span>
            </span>
          ) : undefined,
        ],
        [t("pl.stat.quality"), quality || undefined],
        [t("pl.createdLabel"), formatDate(info.createdAt)],
      ]}
    />
  );
}
