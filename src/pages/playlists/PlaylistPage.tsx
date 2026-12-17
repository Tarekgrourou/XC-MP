// Playlist page (R2): header band (mosaic, editable name and description, counts, Created · Updated, actions, Sort)
// → playlist table → About (Top artists · Quality mix · Your listening).
// Rows load in 200-row blocks and render virtualized. Custom order (default) is the user's: Alt ↑ / Alt ↓ move rows,
// drag the handle. Other sorts come from Rust as a position order; drag and move are off there. Delete removes with
// Undo. Columns: handle + # · cover + Title (artist below) · Album · Added · ♥ · Plays · Time · ⋯; when the table is
// narrower than the workspace minimum the rows go two-line (artist · album below the title) and Album and Added drop.
import { rateMenuEntries } from "../../library/rate-menu";
import type { GenreRef } from "../../library/browse";
import { genreEntries, trackGenres } from "../browse/genre-menu";
import { beginDrag, onDrop, type DragPayload, type DropHit } from "../../ui/drag";
import { PinButton } from "../../ui/PinButton";
import { cssMs } from "../../ui/cssTime";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type RefObject } from "react";
import { details, type PlaylistExtra, type TrackSort } from "../../library/details";
import { formatDate } from "../../i18n/format";
import { AboutRow, DetailCard, DetailHeader, Facts, whenPlayed } from "../detail/DetailParts";
import { ArtistAvatar } from "../artists/ArtistAvatar";
import { actions, locateTrack } from "../../library/actions";
import { removeMenuEntries } from "../../library/remove";
import { player, pushInfoToast } from "../../library/player";
import { playlists, usePlaylistItemsChanged, usePlaylistsVersion, type PlaylistInfo, type PlaylistRow } from "../../library/collections";
import { deletePlaylist, playlistMenuEntry } from "../../library/playlist-menu";
import { library } from "../../library/client";
import { num, t, type MessageKey } from "../../i18n";
import { formatTime } from "../../mock/library";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { Button, IconButton } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { TrackList, type TrackListApi } from "../../ui/tracklist/TrackList";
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
  /** display index → playlist position (null in Custom order) */
  const [order, setOrder] = useState<number[] | null>(null);
  const [extra, setExtra] = useState<PlaylistExtra | null>(null);
  const custom = sort === "custom";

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
    const reset = (o: number[] | null) => {
      if (!live) return;
      blocks.current = new Map();
      pending.current.clear();
      setOrder(o);
      bump((x) => x + 1);
    };
    if (sort === "custom") reset(null);
    else void details.playlistOrder(id, sort, sortDir).then(reset);
    return () => {
      live = false;
    };
  }, [id, changed, itemsKey, sort, sortDir]);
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

  const count = order ? order.length : (info?.tracks ?? 0);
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
    if (restored.current || !info || !scrollRef.current) return;
    restored.current = true;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
  });
  useEffect(() => saveEntry(entry, { focus }), [entry, focus]);

  // ---------- actions ----------
  const allIds = () => actions.groupIds("playlist", id);
  const playAt = (i: number) => {
    const r = getRow(i);
    if (!r || r.missing || r.unsupported || r.offline || !player.available) return;
    void allIds().then((ids) => player.playIds(order ? order.map((p) => ids[p]) : ids, i, info?.name ?? ""));
    void playlists.played(id);
  };
  const remove = async (positions: number[]) => {
    if (!info || !positions.length) return;
    const removed = await playlists.remove(id, positions);
    api.current?.setSelection(new Set());
    pushInfoToast({
      text: t("pl.removed", { n: removed.length, name: info.name }),
      action: { label: t("toast.undo"), run: () => void playlists.restore(id, removed) },
    });
  };
  /** Alt ↑ / Alt ↓: the focused row (or the selected rows) one step. */
  const step = async (dir: -1 | 1, from: number[]) => {
    if (!custom || from[0] + dir < 0 || from[from.length - 1] + dir >= count) return;
    const to = dir < 0 ? from[0] - 1 : from[from.length - 1] + 2;
    const first = await playlists.move(id, from, to);
    const moved = new Set(from.map((_, k) => first + k));
    api.current?.setSelection(from.length > 1 ? moved : new Set([first + from.indexOf(focus)]));
    const f = first + from.indexOf(focus);
    api.current?.setFocus(f);
    api.current?.scrollTo(f);
  };

  // ---------- drag and drop: reorder rows, or insert tracks dragged from elsewhere ----------
  const dropRef = useRef((_p: DragPayload, _h: DropHit) => {});
  dropRef.current = (p, hit) => {
    if (hit.index === undefined || !info || !custom) return;
    if (p.kind === "rows" && p.positions?.length) {
      const first = p.positions[0];
      if (p.positions.length === 1 && (hit.index === first || hit.index === first + 1)) return;
      void playlists.move(id, p.positions, hit.index).then((at) => {
        api.current?.setSelection(new Set(p.positions!.map((_, k) => at + k)));
        api.current?.setFocus(at);
      });
    } else if (p.kind === "tracks") {
      const at = hit.index;
      void Promise.resolve(p.ids?.() ?? []).then((ids) => {
        if (ids.length) void playlists.add(id, ids, at).then(() => pushInfoToast({ text: t("pl.added", { n: ids.length, name: info.name }) }));
      });
    }
  };
  useEffect(() => onDrop("pl", (p, h) => dropRef.current(p, h)), []);
  const startRowDrag = (e: React.PointerEvent, positions: number[], i: number) => {
    if (!actions.available) return;
    const row = getRow(i);
    if (!custom) {
      // sorted: the rows go out as tracks (to another playlist in the sidebar)
      const ids = positions.map((p) => getRow(p)?.id).filter((x): x is number => x !== undefined);
      return beginDrag(e, () => ({ kind: "tracks", label: ids.length > 1 ? t("ctx.heading.many", { n: ids.length }) : (row?.title ?? ""), ids: () => ids }));
    }
    beginDrag(e, () => ({
      kind: "rows",
      list: "pl",
      positions,
      label: positions.length > 1 ? t("ctx.heading.many", { n: positions.length }) : (row?.title ?? ""),
      ids: () => positions.map((p) => getRow(p)?.id).filter((x): x is number => x !== undefined),
    }));
  };

  const [ctx, setCtx] = useState<{ at: MenuAnchor; i: number; ts: number[]; row: PlaylistRow; opener: HTMLElement | null; genres: GenreRef[] } | null>(null);
  const [propsId, setPropsId] = useState<number | null>(null);
  const openCtx = (at: MenuAnchor, ts: number[], i: number, opener: HTMLElement | null) => {
    const row = getRow(i);
    if (!row) return;
    void trackGenres(row.id).then((genres) => setCtx({ at, i, ts, row, opener, genres }));
  };
  /** Alt ↑↓ (Custom order) and Delete: the playlist's own keys before the list's. */
  const onKeyExtra = (e: KeyboardEvent, f: number, ts: number[]) => {
    const k = e.key;
    if (e.altKey && (k === "ArrowUp" || k === "ArrowDown")) {
      if (f >= 0 && actions.available) void step(k === "ArrowUp" ? -1 : 1, ts);
      return true;
    }
    if ((k === "Delete" || k === "Backspace") && f >= 0 && actions.available) {
      void remove(ts.map(posOf).sort((a, b) => a - b));
      return true;
    }
    return false;
  };

  const rated = (pos: number[]) => pos.map((p) => getRow(p)).filter((r): r is PlaylistRow => !!r).map((r) => ({ id: r.id, rating: r.rating }));
  const ctxEntries = (c: { i: number; ts: number[]; row: PlaylistRow; genres: GenreRef[] }): MenuEntry[] => {
    const pos = c.ts;
    const single = pos.length === 1;
    const positions = pos.map(posOf).sort((a, b) => a - b);
    const live = player.available && !c.row.missing && !c.row.unsupported && !c.row.offline;
    const ids = () => Promise.all(pos.map((p) => getRow(p)?.id)).then((x) => x.filter((v): v is number => v !== undefined));
    return [
      ...(single ? [] : [{ kind: "heading", id: "head", label: t("ctx.heading.many", { n: pos.length }) } as MenuEntry]),
      ...(single && c.row.missing ? [{ id: "locate", label: t("missing.locate"), icon: "folder", disabled: !actions.available, onSelect: () => void locateTrack(c.row.id, t("missing.locateTitle", { title: c.row.title }), t("audio.files"), c.row.path) } as MenuEntry, { kind: "separator", id: "s0" } as MenuEntry] : []),
      { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: !live, onSelect: () => void ids().then((x) => player.add(x, true)) },
      { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: !live, onSelect: () => void ids().then((x) => player.add(x, false)) },
      playlistMenuEntry(pos.length, ids),
      ...rateMenuEntries(rated(pos), { disabled: single && (c.row.missing || c.row.offline) }),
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
      // by position from the whole list: a selection can reach rows that are not loaded
      ...removeMenuEntries(() => actions.groupIds("playlist", id).then((all) => positions.map((p) => all[p])), c.row, pos.length, () => api.current?.setSelection(new Set())),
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
  const sortEntries: MenuEntry[] = SORTS.map((x) => ({ id: x.key, checked: x.key === sort, label: t(x.label), onSelect: () => setSort(x.key) }));
  return (
    <div className="page tm-page pl-page dh-page">
      {info ? (
        <PlaylistHeader info={info} startRename={!!entry.rename} onRenamed={() => saveEntry(entry, { rename: false })} sortLabel={t(SORTS.find((x) => x.key === sort)?.label ?? "pl.sort.custom")} sortEntries={sortEntries} />
      ) : null}
      <div>
            {info && count === 0 ? (
              <div className="fv-empty">
                <p className="t-heading">{t("pl.empty.title")}</p>
                <p className="t-body ho-muted">{t("pl.empty.body")}</p>
                <Button variant="secondary" onClick={() => navigate("all-music")}>
                  {t("pl.empty.action")}
                </Button>
              </div>
            ) : null}
            {count > 0 ? (
              <>
                <TrackList
                  id="pl"
                  label={t("pl.table")}
                  pattern="artwork"
                  cols={["album", "added", "fav", "plays", "time"]}
                  count={count}
                  getRow={getRow}
                  version={rowsVersion}
                  scrollRef={scrollRef}
                  onRange={onRange}
                  onPlay={playAt}
                  onMenu={openCtx}
                  addedLabel={t("pl.col.added")}
                  addedOf={(r) => (r.addedAt ? formatDate(r.addedAt) : "")}
                  onDragStart={startRowDrag}
                  grip={custom}
                  dropList={custom ? "pl" : undefined}
                  dropAccept={custom ? "tracks" : undefined}
                  onKeyExtra={onKeyExtra}
                  initialFocus={entry.focus ?? -1}
                  onFocusChange={setFocus}
                  apiRef={api}
                />
                {info ? (
                  <div className="t-meta tk-foot">
                    <span />
                    <span>
                      {t("pl.count", { n: info.tracks })} · <span dir="ltr">{formatTime(info.durationSec)}</span>
                    </span>
                  </div>
                ) : null}
              </>
            ) : null}
      </div>
      {info ? <PlaylistAbout info={info} extra={extra} /> : null}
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
function PlaylistHeader({ info, startRename, onRenamed, sortLabel, sortEntries }: { info: PlaylistInfo; startRename: boolean; onRenamed: () => void; sortLabel: string; sortEntries: MenuEntry[] }) {
  const [editing, setEditing] = useState<"name" | "description" | null>(startRename ? "name" : null);
  const [draft, setDraft] = useState("");
  const menu = useMenu();
  const sortMenu = useMenu();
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
  const facts = [
    t("pl.count", { n: info.tracks }),
    ...(info.tracks ? [h ? t("length.hmin", { h, m }) : t("length.min", { m })] : []),
    ...(info.missing ? [t("pl.missing", { n: info.missing })] : []),
  ].join(" · ");
  const cells = [0, 1, 2, 3].map((i) => info.mosaic?.[i]);
  const more: MenuEntry[] = [
    { id: "rename", label: t("pl.rename"), icon: "edit", disabled: !actions.available, onSelect: () => setEditing("name") },
    { id: "describe", label: t("pl.describe"), icon: "edit", disabled: !actions.available, onSelect: () => setEditing("description") },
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
        <div className="fv-mosaic pl-mosaic" aria-hidden>
          {cells.map((a, i) => (a ? <AlbumArtLive key={`${i}-${a}`} id={a} px={256} /> : <CoverPlaceholder key={`p${i}`} />))}
        </div>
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
      meta={[<span>{facts}</span>, <span>{t("pl.createdUpdated", { created: formatDate(info.createdAt), updated: dayLabel(info.updatedAt) })}</span>]}
      below={editing === "description" ? field(t("pl.descriptionLabel"), t("pl.descriptionPlaceholder"), "t-meta") : info.description ? <p className="t-meta dh-desc pl-desc" dir="auto">{info.description}</p> : null}
      actionsLabel={t("pl.actions")}
      actions={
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
      }
      icons={
        <>
          <PinButton kind="playlist" id={info.id} size="md" />
          <IconButton icon="more" size="md" label={t("pl.more")} aria-haspopup="menu" onClick={(e) => menu.openFromButton(e.currentTarget)} />
          {menu.state ? <Menu entries={more} anchor={menu.state.anchor} label={t("pl.more")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </>
      }
      extra={
        <>
          <Button variant="secondary" size="sm" className="pl-sort" aria-haspopup="menu" onClick={(e) => sortMenu.openFromButton(e.currentTarget)}>
            <span className="pl-sort-k">{t("pl.sort")}</span>
            <span className="pl-sort-v">{sortLabel}</span>
            <Icon name="down" size="xs" />
          </Button>
          {sortMenu.state ? <Menu entries={sortEntries} anchor={sortMenu.state.anchor} label={t("pl.sort")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
        </>
      }
    />
  );
}

/** About row: Top artists · Quality mix · Your listening. */
function PlaylistAbout({ info, extra }: { info: PlaylistInfo; extra: PlaylistExtra | null }) {
  const q = extra ? extra.hires + extra.lossless + extra.lossy + extra.other : 0;
  return (
    <AboutRow id="pl-about">
      {extra?.topArtists.length ? (
        <DetailCard title={t("pl.topArtists")}>
          <ul className="pl-artists">
            {extra.topArtists.map((a) => (
              <li key={a.id ?? a.name}>
                <button type="button" className="pl-artist" disabled={!a.id} onClick={() => a.id && navigate("artist", { artistId: a.id })}>
                  <ArtistAvatar name={a.name} size="sm" />
                  <span className="t-meta pl-artist-name" dir="auto">
                    {a.name}
                  </span>
                  <span className="t-meta pl-artist-n">{num(a.tracks)}</span>
                </button>
              </li>
            ))}
          </ul>
        </DetailCard>
      ) : null}
      {extra && q > 0 ? (
        <DetailCard title={t("pl.qualityMix")}>
          <div className="pl-qbar" aria-hidden>
            {extra.hires ? <span data-q="hires" style={{ flexGrow: extra.hires }} /> : null}
            {extra.lossless ? <span data-q="lossless" style={{ flexGrow: extra.lossless }} /> : null}
            {extra.lossy ? <span data-q="lossy" style={{ flexGrow: extra.lossy }} /> : null}
            {extra.other ? <span data-q="other" style={{ flexGrow: extra.other }} /> : null}
          </div>
          <Facts
            rows={[
              [t("albums.format.hiRes"), extra.hires ? <QualityKey q="hires" n={extra.hires} /> : undefined],
              [t("albums.format.lossless"), extra.lossless ? <QualityKey q="lossless" n={extra.lossless} /> : undefined],
              [t("albums.format.lossy"), extra.lossy ? <QualityKey q="lossy" n={extra.lossy} /> : undefined],
              [t("pl.quality.other"), extra.other ? <QualityKey q="other" n={extra.other} /> : undefined],
            ]}
          />
        </DetailCard>
      ) : null}
      <DetailCard title={t("detail.listening")}>
        <Facts
          rows={[
            [t("detail.lastPlayed"), info.playedAt ? whenPlayed(info.playedAt) : undefined],
            [t("pl.createdLabel"), formatDate(info.createdAt)],
            [t("pl.updated"), dayLabel(info.updatedAt)],
          ]}
        />
      </DetailCard>
    </AboutRow>
  );
}

/** Count with the bar's key swatch (shape + label: the color is not the only cue). */
function QualityKey({ q, n }: { q: string; n: number }) {
  return (
    <span className="pl-qkey">
      <span className="pl-qswatch" data-q={q} aria-hidden />
      {t("pl.count", { n })}
    </span>
  );
}
