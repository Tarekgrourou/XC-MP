// CR-10 Genre and Decade pages (G4 08–09): a header like the Artist page's, then Albums (the Albums grid, scoped)
// or Songs (Browse › Songs, narrowed). Genre albums sort by artist with the letter rail; decade albums sort by
// year with a year jump row ('10 … '19). No genre tag (0) and Unknown year (-1) get the same page.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { actions } from "../../library/actions";
import type { AlbumScope, AlbumView } from "../../library/albums";
import { browse, type GroupPage as GroupInfo } from "../../library/browse";
import { library } from "../../library/client";
import { player } from "../../library/player";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { t, type MessageKey } from "../../i18n";
import type { NavEntry } from "../../shell/nav";
import { Button, IconButton } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { PinButton } from "../../ui/PinButton";
import { AllMusic } from "../AllMusic";
import { AlbumsPage, type GroupGridHooks } from "../albums/AlbumsPage";
import { updateBrowse, useBrowse, type GroupAlbumSort } from "../browse/browse-state";
import { share } from "../browse/GroupsTab";
import { ViewSegment } from "../browse/SongsParts";
import { ToolButton } from "../TableControls";
import { decadeMark, groupName, type GroupPageKind } from "./group-name";
import "../artists/artists.css";
import "./group.css";

const SORTS: { key: GroupAlbumSort; label: MessageKey }[] = [
  { key: "artist", label: "albums.sort.artist" },
  { key: "title", label: "albums.sort.title" },
  { key: "year", label: "albums.sort.year" },
  { key: "added", label: "albums.sort.added" },
];

export function GroupPage({ kind, entry, scrollRef }: { kind: GroupPageKind; entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const key = kind === "genre" ? (entry.genre ?? 0) : (entry.decade ?? -1);
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const [info, setInfo] = useState<GroupInfo | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void browse.group(kind === "genre" ? "genres" : "decades", key).then((g) => live && setInfo(g));
    return () => {
      live = false;
    };
  }, [kind, key, changed]);
  const { memory } = useBrowse();
  const sort = kind === "genre" ? memory.genreAlbumsSort : memory.decadeAlbumsSort;
  const setSort = (s: typeof sort) => updateBrowse(kind === "genre" ? { genreAlbumsSort: s } : { decadeAlbumsSort: s });
  const view = memory.groupView;
  const name = groupName(kind, key, info?.name ?? entry.narrowName);

  // ---------- year jump row (decade page, Year sort) ----------
  const [albumView, setAlbumView] = useState<AlbumView | null>(null);
  const [topYear, setTopYear] = useState<string | null>(null);
  const jumpRef = useRef<((index: number) => void) | null>(null);
  const railRef = useRef<AlbumView["rail"]>([]);
  railRef.current = albumView?.railKind === "years" ? albumView.rail : [];
  const onTop = useCallback((index: number) => {
    let label: string | null = null;
    for (const r of railRef.current) if (r.index <= index) label = r.label;
    setTopYear((y) => (y === label ? y : label));
  }, []);
  const showYears = kind === "decade" && key >= 0 && view === "albums" && albumView?.railKind === "years";

  const sortMenu = useMenu();
  const sortEntries = (): MenuEntry[] => [
    { kind: "heading", id: "h", label: t("albums.sort.heading") },
    ...SORTS.map((s): MenuEntry => ({ id: s.key, label: t(s.label), checked: sort.key === s.key, onSelect: () => setSort({ key: s.key, dir: sort.dir }) })),
    { kind: "separator", id: "s" },
    { id: "asc", label: t("sort.ascending"), checked: sort.dir === 1, onSelect: () => setSort({ ...sort, dir: 1 }) },
    { id: "desc", label: t("sort.descending"), checked: sort.dir === -1, onSelect: () => setSort({ ...sort, dir: -1 }) },
  ];

  if (info === null) {
    return (
      <div className="page gp-page">
        <p className="t-body tl-muted">{t("group.gone")}</p>
      </div>
    );
  }

  const bar = (
    <div className="gp-bar">
      <ViewSegment
        label={t("group.view")}
        value={view}
        options={[
          { value: "albums", label: t("nav.albums") },
          { value: "songs", label: t("browse.tab.songs") },
        ]}
        onChange={(v) => updateBrowse({ groupView: v })}
      />
      {view === "albums" ? (
        <ToolButton onOpen={(el) => sortMenu.openFromButton(el, "start")} expanded={!!sortMenu.state}>
          <span className="tm-tbtn-key">{t("sort.button")}</span>
          <span className="tm-tbtn-val">
            {t(SORTS.find((s) => s.key === sort.key)!.label)} {sort.dir === 1 ? "↑" : "↓"}
          </span>
        </ToolButton>
      ) : null}
      {sortMenu.state ? <Menu entries={sortEntries()} anchor={sortMenu.state.anchor} label={t("sort.button")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
      {showYears ? <YearJump decade={key} rail={albumView.rail} current={topYear} onJump={(i) => jumpRef.current?.(i)} /> : null}
    </div>
  );
  const top = (
    <>
      <GroupHeader kind={kind} groupKey={key} name={name} info={info} />
      {bar}
    </>
  );

  if (view === "songs") {
    return (
      <AllMusic
        key={`group-songs-${kind}${key}`}
        entry={entry}
        scrollRef={scrollRef}
        songs={{
          top: <div className="gp-top">{top}</div>,
          chips: null,
          narrow: kind === "genre" ? { quality: 0, genre: key } : { quality: 0, decade: key },
          grouped: memory.songsGrouped,
          groupSort: memory.songsSort,
          onGrouped: (on) => updateBrowse({ songsGrouped: on }),
          onGroupSort: (s) => updateBrowse({ songsSort: s }),
          onFilter: () => {},
          scopeTotal: info?.tracks ?? 0,
          label: name,
        }}
      />
    );
  }
  return <GroupAlbums kind={kind} groupKey={key} entry={entry} scrollRef={scrollRef} top={<div className="gp-top">{top}</div>} sort={sort} sortEntries={sortEntries} onView={setAlbumView} jumpRef={jumpRef} onTop={onTop} />;
}

function GroupAlbums(p: { kind: GroupPageKind; groupKey: number; entry: NavEntry; scrollRef: RefObject<HTMLElement | null>; top: ReactNode; sort: { key: GroupAlbumSort; dir: 1 | -1 }; sortEntries: () => MenuEntry[]; onView: (v: AlbumView) => void; jumpRef: GroupGridHooks["jumpRef"]; onTop: (i: number) => void }) {
  const scope: AlbumScope = useMemo(() => ({ kind: p.kind, key: p.groupKey }), [p.kind, p.groupKey]);
  const group: GroupGridHooks = { sort: p.sort.key, dir: p.sort.dir, sortEntries: p.sortEntries, top: p.top, onView: p.onView, jumpRef: p.jumpRef, onTop: p.onTop };
  return <AlbumsPage key={`group-albums-${p.kind}${p.groupKey}`} entry={p.entry} scrollRef={p.scrollRef} scope={scope} group={group} />;
}

function GroupHeader({ kind, groupKey, name, info }: { kind: GroupPageKind; groupKey: number; name: string; info: GroupInfo | undefined }) {
  const menu = useMenu();
  const off = !player.available;
  const play = (mode: "play" | "shuffle" | "next" | "queue") => void actions.playGroup(kind, groupKey, name, mode);
  const more: MenuEntry[] = [playlistMenuEntry(info?.tracks ?? 0, () => actions.groupIds(kind, groupKey), off)];
  const years = kind === "genre" && info?.yearFrom ? (info.yearTo && info.yearTo !== info.yearFrom ? `${info.yearFrom}–${info.yearTo}` : String(info.yearFrom)) : null;
  const meta = info
    ? [t("album.tracks", { n: info.tracks }), share(info.tracks, info.libraryTracks), t("albums.meta", { n: info.albums }), t("browse.count.artists", { n: info.artists }), years].filter(Boolean).join(" · ")
    : "";
  const unknown = kind === "genre" ? groupKey === 0 : groupKey < 0;
  return (
    <header className="ar-head gp-head">
      <span className="gp-tile" data-unknown={unknown || undefined} aria-hidden>
        {kind === "genre" ? <Icon name="tag" size="lg" /> : <span className="t-title-1">{decadeMark(groupKey)}</span>}
      </span>
      <div className="ar-head-text">
        <span className="t-caption ar-eyebrow">{t(kind === "genre" ? "group.genre" : "group.decade")}</span>
        <h1 className="t-display ar-title" dir="auto">
          {name}
        </h1>
        <p className="t-meta ar-counts" dir="auto">
          {meta}
        </p>
        <div className="al-actions" role="toolbar" aria-label={t("group.actions", { name })}>
          <Button variant="primary" icon="play" size="md" disabled={off || !info} onClick={() => play("play")}>
            {t("album.play")}
          </Button>
          <Button variant="secondary" icon="shuffle" size="md" disabled={off || !info} onClick={() => play("shuffle")}>
            {t("album.shuffle")}
          </Button>
          <Button variant="secondary" size="md" disabled={off || !info} onClick={() => play("next")}>
            {t("album.playNext")}
          </Button>
          <Button variant="secondary" size="md" disabled={off || !info} onClick={() => play("queue")}>
            {t("album.addToQueue")}
          </Button>
          <span className="al-actions-div" aria-hidden />
          <PinButton kind={kind} id={groupKey} />
          <IconButton icon="more" size="md" label={t("album.more")} aria-haspopup="menu" onClick={(e) => menu.openFromButton(e.currentTarget)} />
          {menu.state ? <Menu entries={more} anchor={menu.state.anchor} label={t("album.more")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </div>
      </div>
    </header>
  );
}

/** '10 … '19: jumps to a year's first album; years with no album are disabled; the year at the top is marked. */
function YearJump({ decade, rail, current, onJump }: { decade: number; rail: AlbumView["rail"]; current: string | null; onJump: (index: number) => void }) {
  const at = new Map(rail.map((r) => [r.label, r.index]));
  return (
    <nav className="gp-years" aria-label={t("group.years")} dir="ltr">
      {Array.from({ length: 10 }, (_, i) => decade + i).map((y) => {
        const index = at.get(String(y));
        const here = current === String(y);
        return (
          <button
            key={y}
            type="button"
            className="gp-year t-tech"
            disabled={index === undefined}
            aria-current={here || undefined}
            aria-label={t("group.year", { year: String(y) })}
            onClick={() => index !== undefined && onJump(index)}
          >
            {`’${String(y).slice(2)}`}
          </button>
        );
      })}
    </nav>
  );
}
