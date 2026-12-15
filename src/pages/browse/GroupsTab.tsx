// Browse › Artists · Genres · Decades (CR-03). Grouped: one block per group (header + album strip), virtualized,
// with the letter index when sorted by name. Table (Artists, Genres): sortable directory rows, virtualized.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { albumHeads, browse, type GroupKind, type GroupRow, type GroupSort, type GroupsView, type Quality } from "../../library/browse";
import { library } from "../../library/client";
import { actions } from "../../library/actions";
import { num, t, type MessageKey } from "../../i18n";
import { usePrefs } from "../../prefs/prefs";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { railLetter } from "../../library/rail";
import { Button } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { barPad, createRangeStore, scrollToIndexUnder, useQuietVirtualizer, useRemeasure } from "../../ui/quiet-virtual";
import { AlbumArtLive } from "../albums/AlbumArt";
import { formatLength } from "../albums/AlbumTracklist";
import { monogram } from "../artists/ArtistAvatar";
import { relative } from "../home/HomePage";
import { ToolButton } from "../TableControls";
import { BarFilter, CommandBar } from "../../ui/CommandBar";
import { tabSession, updateBrowse, useBrowse, type GroupSortSpec } from "./browse-state";
import { ViewSegment } from "./SongsParts";
import { BoxArt, BoxText, EqBars, enterIsPrimary, useBox } from "../../ui/box";
import { usePlayingAlbum } from "../../library/player";
import { ShelfMore, ShelfRow, shelfGeometry } from "../../ui/Shelf";
import { albums, type AlbumRow } from "../../library/albums";
import { albumMenu } from "../albums/AlbumGrid";

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
const sum = (...names: string[]) => names.reduce((s, n) => s + cssPx(n), 0);
/** Artists Table sorts by name and shows no play numbers until this many plays are counted (CR-13). */
const PLAYS_NEEDED = 20;

type Item = { kind: "letter"; letter: string; n: number } | { kind: "group"; g: GroupRow };

const isUnknown = (kind: GroupKind, g: GroupRow) => (kind === "decades" ? g.key < 0 : g.key === 0);
export function groupName(kind: GroupKind, g: GroupRow): string {
  if (!isUnknown(kind, g)) return g.name ?? "";
  return t(kind === "artists" ? "albums.rail.unknown" : kind === "genres" ? "browse.noGenre" : "browse.unknownYear");
}
export const share = (n: number, of: number) => t("browse.share", { n: of ? (Math.round((n / of) * 1000) / 10).toLocaleString() : "0" });

/** Open a group: its artist, genre or decade page (CR-10). */
function openGroup(kind: GroupKind, g: GroupRow) {
  if (kind === "artists") {
    if (g.key > 0) navigate("artist", { artistId: g.key });
    return;
  }
  const name = groupName(kind, g);
  navigate(kind === "genres" ? "genre" : "decade", kind === "genres" ? { genre: g.key, narrowName: name } : { decade: g.key });
}

const playKind = (kind: GroupKind): "albumArtist" | "genre" | "decade" => (kind === "artists" ? "albumArtist" : kind === "genres" ? "genre" : "decade");

interface Props {
  kind: GroupKind;
  entry: NavEntry;
  scrollRef: RefObject<HTMLElement | null>;
  quality: Quality;
  totalPlays: number;
  /** Browse header (R1) above the command bar */
  header: ReactNode;
  /** Browse tabs: the command bar's first slot */
  tabs: ReactNode;
  /** the Browse Quality dropdown, with this tab's coverage note */
  qualityMenu: (note?: string) => ReactNode;
  /** under the command bar (scan banner) */
  after: ReactNode;
  fitKey: string;
  labelGroup?: string;
  /** a quality chip with no tracks (CR-13) */
  chipEmpty?: ReactNode;
}

export function GroupsTab({ kind, entry, scrollRef, quality, totalPlays, header, tabs, qualityMenu, after, fitKey, labelGroup, chipEmpty }: Props) {
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const { memory } = useBrowse();
  const { density } = usePrefs();
  const viewKind: "grouped" | "table" = kind === "artists" ? memory.artistsView : kind === "genres" ? memory.genresView : memory.decadesView;
  const stored: GroupSortSpec =
    kind === "artists" ? memory.artistsSort[viewKind] : kind === "genres" ? memory.genresSort[viewKind] : viewKind === "table" ? memory.decadesTableSort : memory.decadesSort;
  // CR-13: before 20 counted plays the Artists Table sorts by Artist and shows no play numbers
  const beforePlays = kind === "artists" && viewKind === "table" && totalPlays < PLAYS_NEEDED;
  const sort: GroupSortSpec = beforePlays && (stored.key === "plays" || stored.key === "lastPlayed") ? { key: "name", dir: 1 } : stored;
  const session = tabSession(kind);
  const [filter, setFilter] = useState(session.filter);
  // the rows and the sort they were fetched with (letters follow the rows, not a sort still on its way)
  const [view, setView] = useState<(GroupsView & { byKey: GroupSort }) | null>(null);
  const filterRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    void client.ready.then(() => browse.groups(kind, quality, sort.key, sort.dir, filter)).then((v) => live && setView({ ...v, byKey: sort.key }));
    return () => {
      live = false;
    };
  }, [client, kind, quality, sort.key, sort.dir, filter, changed]);
  useEffect(() => {
    session.filter = filter;
    saveEntry(entry, { filter });
  }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ctrl F focuses the filter
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && filterRef.current) {
        e.preventDefault();
        filterRef.current.focus();
        filterRef.current.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const setSort = (s: GroupSortSpec) => {
    if (kind === "artists") updateBrowse({ artistsSort: { ...memory.artistsSort, [viewKind]: s } });
    else if (kind === "genres") updateBrowse({ genresSort: { ...memory.genresSort, [viewKind]: s } });
    else if (viewKind === "table") updateBrowse({ decadesTableSort: s });
    else updateBrowse({ decadesSort: s });
  };
  const setViewKind = (v: "grouped" | "table") =>
    kind === "artists" ? updateBrowse({ artistsView: v }) : kind === "genres" ? updateBrowse({ genresView: v }) : updateBrowse({ decadesView: v });

  const rows = view?.rows ?? [];
  const byName = view?.byKey === "name" && kind === "artists";
  const items = useMemo<Item[]>(() => {
    if (!byName) return rows.map((g) => ({ kind: "group", g }));
    const out: Item[] = [];
    const counts = new Map<string, number>();
    const letterOf = (g: GroupRow) => (g.key === 0 ? "?" : railLetter(g.name ?? ""));
    for (const g of rows) counts.set(letterOf(g), (counts.get(letterOf(g)) ?? 0) + 1);
    let current = "";
    for (const g of rows) {
      const l = letterOf(g);
      if (l !== current) {
        current = l;
        out.push({ kind: "letter", letter: l, n: counts.get(l) ?? 0 });
      }
      out.push({ kind: "group", g });
    }
    return out;
  }, [rows, byName]);

  const filtered = filter.trim() !== "" || quality !== 0;
  const total = view?.rows.length ?? 0;
  const noun: MessageKey = kind === "artists" ? "browse.count.artists" : kind === "genres" ? "browse.count.genres" : "browse.count.decades";
  const unknown = rows.find((g) => isUnknown(kind, g));
  const tracked = view ? view.tracks - (unknown?.tracks ?? 0) : 0;

  return (
    <div className="page bz-page">
      {header}
      <CommandBar
        label={t(`browse.tab.${kind}` as MessageKey)}
        fitKey={fitKey}
        labelGroup={labelGroup}
        sticky
        tabs={tabs}
        filter={kind !== "decades" ? <BarFilter ref={filterRef} value={filter} onChange={setFilter} placeholder={t(kind === "artists" ? "browse.filter.artists" : "browse.filter.genres")} /> : null}
        count={
          view ? (
            <span data-filtered={filtered || undefined} aria-live="polite">
              {filter.trim() ? t("allMusic.count.filtered", { shown: total, total: total }) : t(noun, { n: total })}
            </span>
          ) : null
        }
        quality={qualityMenu(
          kind === "genres" && view && view.tracks
            ? t("browse.genres.note", { pct: share(tracked, view.tracks) })
            : kind === "decades" && view && view.tracks
              ? t("browse.decades.note", { pct: share(tracked, view.tracks) })
              : undefined,
        )}
        view={
          <ViewSegment
            label={t("browse.view.label")}
            value={viewKind}
            options={[
              { value: "grouped", label: t("browse.view.grouped") },
              { value: "table", label: t("browse.view.table") },
            ]}
            onChange={setViewKind}
          />
        }
        sort={<GroupSortButton kind={kind} table={viewKind === "table"} sort={sort} onChange={setSort} lockedToName={beforePlays} />}
      />
      {after}
      {view && !rows.length && chipEmpty && !filter.trim() ? (
        <div className="tm-empty">{chipEmpty}</div>
      ) : view && !rows.length ? (
        <div className="tm-empty">
          <p className="t-heading">{t("allMusic.empty.noMatch.title")}</p>
        </div>
      ) : viewKind === "table" ? (
        <GroupTable kind={kind} rows={rows} sort={sort} onSort={setSort} tracks={view?.tracks ?? 0} hidePlays={beforePlays} scrollRef={scrollRef} entry={entry} density={density} showRail={byName} items={items} />
      ) : (
        <GroupedList kind={kind} items={items} tracks={view?.tracks ?? 0} quality={quality} scrollRef={scrollRef} entry={entry} density={density} showRail={byName} />
      )}
    </div>
  );
}

// ---------- sort menu ----------

const SORT_KEYS: Record<GroupKind, GroupSort[]> = {
  artists: ["name", "albums", "tracks", "length", "plays", "lastPlayed"],
  genres: ["tracks", "name", "albums", "artists", "plays", "lastPlayed"],
  decades: ["name", "tracks", "albums", "artists", "plays", "lastPlayed"],
};
/** Decades by name read as Newest / Oldest first; every other sort reads as its column name. */
const yearOrder = (kind: GroupKind, s: GroupSortSpec) => kind === "decades" && s.key === "name";
const sortName = (kind: GroupKind, s: GroupSortSpec): string =>
  yearOrder(kind, s) ? t(s.dir === -1 ? "browse.decades.newest" : "browse.decades.oldest") : t(`browse.sort.${s.key}` as MessageKey);

function GroupSortButton({ kind, table, sort, onChange, lockedToName }: { kind: GroupKind; table: boolean; sort: GroupSortSpec; onChange: (s: GroupSortSpec) => void; lockedToName: boolean }) {
  const menu = useMenu();
  const entries: MenuEntry[] =
    kind === "decades" && !table
      ? [
          { id: "new", label: t("browse.decades.newest"), checked: sort.dir === -1, onSelect: () => onChange({ key: "name", dir: -1 }) },
          { id: "old", label: t("browse.decades.oldest"), checked: sort.dir === 1, onSelect: () => onChange({ key: "name", dir: 1 }) },
        ]
      : [
          { kind: "heading", id: "h", label: t("browse.sort.heading") },
          ...SORT_KEYS[kind].map(
            (k): MenuEntry => ({
              id: k,
              label: t(`browse.sort.${k}` as MessageKey),
              checked: sort.key === k,
              disabled: lockedToName && (k === "plays" || k === "lastPlayed"),
              // numbers start biggest first; names A–Z
              onSelect: () => onChange({ key: k, dir: k === "name" ? 1 : -1 }),
            }),
          ),
          { kind: "separator", id: "s" },
          { id: "asc", label: t("sort.ascending"), checked: sort.dir === 1, onSelect: () => onChange({ ...sort, dir: 1 }) },
          { id: "desc", label: t("sort.descending"), checked: sort.dir === -1, onSelect: () => onChange({ ...sort, dir: -1 }) },
          // CR-13: the Artists Table note moved from its own row into this menu (R1 retires the note row)
          ...(lockedToName ? [{ kind: "note", id: "n", label: t("browse.beforePlays", { n: PLAYS_NEEDED }) } as MenuEntry] : []),
        ];
  return (
    <>
      <ToolButton onOpen={(el) => menu.openFromButton(el, "end")} expanded={!!menu.state}>
        <span className="tm-tbtn-key">{t("sort.button")}</span>
        <span className="tm-tbtn-val">
          {sortName(kind, sort)}
          {yearOrder(kind, sort) || sort.key === "name" ? "" : sort.dir === 1 ? " ↑" : " ↓"}
        </span>
      </ToolButton>
      {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={t("sort.button")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
    </>
  );
}

// ---------- shared: virtual list plumbing and the letter index ----------

function useListOffset(ref: RefObject<HTMLElement | null>, deps: unknown[]) {
  const [m, setM] = useState(0);
  useLayoutEffect(() => {
    let el = ref.current as HTMLElement | null;
    let y = 0;
    // offset of the list inside the scrolling workspace
    while (el && !el.classList.contains("workspace")) {
      y += el.offsetTop;
      el = el.offsetParent as HTMLElement | null;
    }
    setM(y);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return m;
}

function LetterRail({ items, onJump }: { items: Item[]; onJump: (i: number) => void }) {
  return (
    <nav className="az-rail bz-rail" aria-label={t("albums.rail.label")}>
      {items.map((it, i) =>
        it.kind === "letter" ? (
          <button key={it.letter} type="button" className="az-letter t-badge" aria-label={t("tree.letter", { letter: it.letter, n: it.n })} onClick={() => onJump(i)}>
            {it.letter}
          </button>
        ) : null,
      )}
    </nav>
  );
}

// ---------- Grouped ----------

interface ListProps {
  kind: GroupKind;
  items: Item[];
  tracks: number;
  scrollRef: RefObject<HTMLElement | null>;
  entry: NavEntry;
  density: string;
  showRail: boolean;
}

function GroupedList({ kind, items, tracks, quality, scrollRef, entry, density, showRail }: ListProps & { quality: Quality }) {
  const listRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // R4 shelf: stretching columns over the list width; the cover is a card wide, so the block grows with it.
  // block: padding · header · gap · cover · caption (title + year) · divider. Letter heading: control.md.
  const geo = shelfGeometry(width);
  const sizes = useMemo(
    () => ({
      block: sum("--space-400", "--space-400", "--control-lg", "--space-300", "--space-150", "--type-body-line", "--type-meta-line", "--border-1") + geo.cardW,
      letter: cssPx("--control-md"),
    }),
    [density, geo.cardW], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // artists: up to 6 covers, more than 6 → 5 + "+N more albums" (CR-03; a short shelf keeps the card width);
  // genres and decades fill the columns, "+N more" in the last one
  const maxTiles = kind === "artists" ? Math.min(6, geo.cols) : geo.cols;
  const margin = useListOffset(listRef, [items.length > 0]);
  const ranges = useMemo(() => createRangeStore(4), []);
  const restored = useRef(!entry.scrollTop);
  const virtualizer = useQuietVirtualizer(
    { count: items.length, getScrollElement: () => scrollRef.current, estimateSize: (i) => (items[i]?.kind === "letter" ? sizes.letter : sizes.block), overscan: 4, scrollMargin: margin },
    (v) => {
      const vi = v.getVirtualItems();
      ranges.set(vi[0]?.index ?? 0, vi[vi.length - 1]?.index ?? -1, v.options.count);
      if (restored.current) saveEntry(entry, { scrollTop: scrollRef.current?.scrollTop ?? 0 });
    },
  );
  useRemeasure(virtualizer, [sizes, items, virtualizer]);
  useLayoutEffect(() => {
    if (restored.current || !items.length || !scrollRef.current) return;
    restored.current = true;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
  });
  const r = useSyncExternalStore(ranges.subscribe, ranges.get);
  useEffect(() => {
    const want: number[] = [];
    for (let i = r.from; i <= r.to; i++) {
      const it = items[i];
      if (it?.kind === "group") want.push(...it.g.strip.slice(0, maxTiles));
    }
    albumHeads.want(want);
  }, [items, r.from, r.to, maxTiles]);

  const out = [];
  const starts = virtualizer.measurementsCache;
  for (let i = r.from; i <= r.to && i < items.length; i++) {
    const it = items[i];
    const y = (starts[i]?.start ?? 0) - margin;
    out.push(
      it.kind === "letter" ? (
        <h2 key={`l${it.letter}`} className="bz-letter t-caption" style={{ translate: `0 ${y}px` }}>
          {it.letter}
        </h2>
      ) : (
        <GroupBlock key={`g${it.g.key}`} kind={kind} g={it.g} y={y} tracks={tracks} quality={quality} maxTiles={maxTiles} cols={geo.cols} />
      ),
    );
  }
  return (
    <div className="bz-body">
      <div
        ref={listRef}
        className="bz-list"
        role="list"
        // R5: bar → content is --gap-bar-content; a group's own top padding would add to it
        style={{ blockSize: virtualizer.getTotalSize(), marginBlockStart: items[0]?.kind === "group" ? "calc(var(--space-400) * -1)" : undefined }}
      >
        {out}
      </div>
      {showRail ? <LetterRail items={items} onJump={(i) => scrollToIndexUnder(virtualizer, i, "start", barPad(listRef.current))} /> : null}
    </div>
  );
}

const GroupBlock = memo(function GroupBlock({ kind, g, y, tracks, quality, maxTiles, cols }: { kind: GroupKind; g: GroupRow; y: number; tracks: number; quality: Quality; maxTiles: number; cols: number }) {
  const name = groupName(kind, g);
  const unknown = isUnknown(kind, g);
  const facts =
    kind === "artists"
      ? [t("albums.meta", { n: g.albums }), t("album.tracks", { n: g.tracks }), formatLength(g.durationMs / 1000)]
      : kind === "genres"
        ? [t("album.tracks", { n: g.tracks }), share(g.tracks, tracks), t("albums.meta", { n: g.albums }), t("browse.count.artists", { n: g.artists })]
        : [t("album.tracks", { n: g.tracks }), share(g.tracks, tracks), t("albums.meta", { n: g.albums })];
  const more = g.albums > maxTiles;
  const shown = more ? g.strip.slice(0, Math.max(0, maxTiles - 1)) : g.strip.slice(0, maxTiles);
  const canOpen = kind !== "artists" || !unknown;
  return (
    <section className="bz-group" role="listitem" aria-label={name} style={{ translate: `0 ${y}px` }}>
      <div className="bz-group-head">
        <span className="bz-mark t-badge" data-unknown={unknown || undefined} aria-hidden>
          {kind === "artists" ? (unknown ? "?" : monogram(name)) : kind === "genres" ? <Icon name="tag" size="sm" /> : unknown ? "?" : `${String(g.key).slice(2)}s`}
        </span>
        <div className="bz-group-text">
          {canOpen ? (
            <button type="button" className="bz-group-name t-heading" dir="auto" onClick={() => openGroup(kind, g)}>
              {name}
            </button>
          ) : (
            <span className="bz-group-name t-heading" dir="auto">{name}</span>
          )}
          <span className="t-meta bz-group-meta">{facts.join(" · ")}</span>
        </div>
        <Button
          variant="secondary"
          icon={kind === "artists" ? "play" : "shuffle"}
          disabled={!actions.available}
          onClick={() => void actions.playGroup(playKind(kind), g.key, name, kind === "artists" ? "play" : "shuffle", quality)}
        >
          {t(kind === "artists" ? "browse.playAll" : "allMusic.shuffle")}
        </Button>
      </div>
      <ShelfRow cols={cols} className="bz-strip" role="presentation">
        {shown.map((id) => (
          <StripTile key={id} id={id} />
        ))}
        {more ? <ShelfMore n={g.albums - shown.length} unit={t("browse.more.albums", { n: g.albums - shown.length })} onOpen={() => openGroup(kind, g)} disabled={!canOpen} /> : null}
      </ShelfRow>
    </section>
  );
});

function StripTile({ id }: { id: number }) {
  // subscribes itself: GroupBlock is memoized and does not re-render when heads arrive
  useSyncExternalStore(albumHeads.subscribe, albumHeads.getVersion);
  const h = albumHeads.get(id);
  const playing = usePlayingAlbum() === id;
  const [hot, setHot] = useState(false);
  const open = () => navigate("album", { albumId: id });
  const box = useBox("album", { open });
  const [ctx, setCtx] = useState<{ x: number; y: number; a: AlbumRow; opener: HTMLElement } | null>(null);
  return (
    <>
    <div
      className="bz-tile"
      onContextMenu={(e) => {
        e.preventDefault();
        const at = { x: e.clientX, y: e.clientY, opener: e.currentTarget as HTMLElement };
        void albums.detail(id).then((a) => a && setCtx({ ...at, a }));
      }}
      role="group"
      tabIndex={0}
      aria-label={h?.title}
      {...box.root}
      data-playing={playing || undefined}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onKeyDown={(e) => enterIsPrimary(e, open)}
    >
      <BoxArt shape="tile" className="bz-tile-art" active={hot} play={() => void actions.playGroup("album", id, h?.title ?? "", "play")} label={t("album.playAlbum", { title: h?.title ?? "" })}>
        <AlbumArtLive id={id} px={256} title={h?.title} />
      </BoxArt>
      <BoxText onClick={box.text.onClick}>
        <span className="bz-tile-line">
          <span className="t-body bz-tile-title box-title" dir="auto">{h?.title ?? ""}</span>
          {playing ? <EqBars /> : null}
        </span>
        <span className="t-meta bz-tile-year">{h?.year ?? ""}</span>
      </BoxText>
    </div>
    {ctx ? <Menu entries={albumMenu(ctx.a)} anchor={{ x: ctx.x, y: ctx.y }} label={t("ctx.label", { name: ctx.a.title })} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
    </>
  );
}

// ---------- Table ----------

interface Col {
  key: GroupSort | "share";
  label: MessageKey;
  end?: boolean;
}
const TABLE_COLS: Record<GroupKind, Col[]> = {
  artists: [
    { key: "name", label: "browse.col.artist" },
    { key: "albums", label: "browse.col.albums", end: true },
    { key: "tracks", label: "browse.col.tracks", end: true },
    { key: "length", label: "browse.col.length", end: true },
    { key: "plays", label: "browse.col.plays", end: true },
    { key: "lastPlayed", label: "browse.col.lastPlayed" },
  ],
  genres: [
    { key: "name", label: "browse.col.genre" },
    { key: "tracks", label: "browse.col.tracks", end: true },
    { key: "share", label: "browse.col.share", end: true },
    { key: "albums", label: "browse.col.albums", end: true },
    { key: "artists", label: "browse.col.artists", end: true },
    { key: "plays", label: "browse.col.plays", end: true },
    { key: "lastPlayed", label: "browse.col.lastPlayed" },
  ],
  // L1 (R1): Decades Table has the Genres columns
  decades: [
    { key: "name", label: "browse.col.decade" },
    { key: "tracks", label: "browse.col.tracks", end: true },
    { key: "share", label: "browse.col.share", end: true },
    { key: "albums", label: "browse.col.albums", end: true },
    { key: "artists", label: "browse.col.artists", end: true },
    { key: "plays", label: "browse.col.plays", end: true },
    { key: "lastPlayed", label: "browse.col.lastPlayed" },
  ],
};

function GroupTable({ kind, rows, sort, onSort, tracks, hidePlays, scrollRef, entry, density, showRail, items }: Omit<ListProps, "items"> & { rows: GroupRow[]; sort: GroupSortSpec; onSort: (s: GroupSortSpec) => void; hidePlays: boolean; items: Item[] }) {
  const cols = TABLE_COLS[kind];
  const genreCols = kind !== "artists";
  const listRef = useRef<HTMLDivElement>(null);
  const rowH = useMemo(() => cssPx("--row-directory"), [density]); // eslint-disable-line react-hooks/exhaustive-deps
  const margin = useListOffset(listRef, [rows.length > 0]);
  const ranges = useMemo(() => createRangeStore(8), []);
  const restored = useRef(!entry.scrollTop);
  const virtualizer = useQuietVirtualizer(
    { count: rows.length, getScrollElement: () => scrollRef.current, estimateSize: () => rowH, overscan: 12, scrollMargin: margin },
    (v) => {
      const vi = v.getVirtualItems();
      ranges.set(vi[0]?.index ?? 0, vi[vi.length - 1]?.index ?? -1, v.options.count);
      if (restored.current) saveEntry(entry, { scrollTop: scrollRef.current?.scrollTop ?? 0 });
    },
  );
  useEffect(() => virtualizer.measure(), [rowH, virtualizer]);
  useLayoutEffect(() => {
    if (restored.current || !rows.length || !scrollRef.current) return;
    restored.current = true;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
  });
  const r = useSyncExternalStore(ranges.subscribe, ranges.get);
  const now = Date.now();
  const click = (c: Col) => {
    if (c.key === "share") return onSort({ key: "tracks", dir: sort.key === "tracks" && sort.dir === -1 ? 1 : -1 });
    if (hidePlays && (c.key === "plays" || c.key === "lastPlayed")) return;
    onSort({ key: c.key, dir: sort.key === c.key ? (sort.dir === 1 ? -1 : 1) : c.key === "name" ? 1 : -1 });
  };
  const sortedCol = (c: Col) => (c.key === "share" ? false : sort.key === c.key);
  const out = [];
  for (let i = r.from; i <= r.to && i < rows.length; i++) {
    const g = rows[i];
    const name = groupName(kind, g);
    const unknown = isUnknown(kind, g);
    out.push(
      <div key={g.key} className="bz-trow" role="row" aria-rowindex={i + 2} style={{ translate: `0 ${i * rowH}px` }}>
        <div role="gridcell" className="bz-tname">
          <span className="bz-mark bz-mark-sm t-badge" data-unknown={unknown || undefined} aria-hidden>
            {kind === "artists" ? (unknown ? "?" : monogram(name)) : kind === "decades" ? (unknown ? "?" : `${String(g.key).slice(2)}s`) : <Icon name="tag" size="xs" />}
          </span>
          {kind === "artists" && unknown ? (
            <span className="t-body meta" dir="auto">{name}</span>
          ) : (
            <button type="button" className="bz-tlink t-body meta" dir="auto" onClick={() => openGroup(kind, g)}>
              {name}
            </button>
          )}
        </div>
        {genreCols ? null : <div role="gridcell" className="t-tech tm-end">{num(g.albums)}</div>}
        {genreCols ? (
          <>
            <div role="gridcell" className="t-tech tm-end">{num(g.tracks)}</div>
            <div role="gridcell" className="t-tech tm-end">{share(g.tracks, tracks)}</div>
            <div role="gridcell" className="t-tech tm-end">{num(g.albums)}</div>
            <div role="gridcell" className="t-tech tm-end">{num(g.artists)}</div>
          </>
        ) : (
          <>
            <div role="gridcell" className="t-tech tm-end">{num(g.tracks)}</div>
            <div role="gridcell" className="t-tech tm-end">{formatLength(g.durationMs / 1000)}</div>
          </>
        )}
        <div role="gridcell" className="t-tech tm-end">{hidePlays ? t("browse.plays.none") : num(g.plays)}</div>
        <div role="gridcell" className="t-meta bz-rel">{hidePlays || !g.lastPlayed ? t("unit.never") : relative(g.lastPlayed, now)}</div>
      </div>,
    );
  }
  return (
    <div className="bz-body">
      <div className="bz-table" role="grid" aria-rowcount={rows.length + 1} data-kind={genreCols ? "genres" : "artists"}>
        <div className="bz-thead" role="row" aria-rowindex={1}>
          {cols.map((c) => (
            <div key={c.key} role="columnheader" className={c.end ? "tm-end" : undefined} aria-sort={sortedCol(c) ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
              <button type="button" className="tm-sort t-caption" onClick={() => click(c)} disabled={hidePlays && (c.key === "plays" || c.key === "lastPlayed")}>
                <span>{t(c.label)}</span>
                {sortedCol(c) ? <Icon name="down" size="xs" className={sort.dir === 1 ? "tm-asc" : undefined} /> : null}
              </button>
            </div>
          ))}
        </div>
        <div ref={listRef} className="bz-tlist" style={{ blockSize: virtualizer.getTotalSize() }}>
          {out}
        </div>
      </div>
      {showRail ? (
        <LetterRail
          items={items}
          onJump={(i) => {
            // the letter's first row in the table: count the groups before it
            const row = items.slice(0, i).filter((x) => x.kind === "group").length;
            scrollToIndexUnder(virtualizer, row, "start", (listRef.current?.parentElement?.querySelector<HTMLElement>(".bz-thead")?.offsetHeight ?? 0) + barPad(listRef.current));
          }}
        />
      ) : null}
    </div>
  );
}
