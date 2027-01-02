// CR-10 Genre and Decade pages (G4 08–09): the R2 header band (no About row: no such cards yet, see STATUS), then Albums (the Albums grid, scoped)
// or Songs (Browse › Songs, narrowed). Genre albums sort by artist with the letter rail; decade albums sort by
// year with a year jump row ('10 … '19). No genre tag (0) and Unknown year (-1) get the same page.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { actions } from "../../library/actions";
import type { AlbumScope, AlbumView, FormatFilter } from "../../library/albums";
import { browse, type GroupPage as GroupInfo, type Quality } from "../../library/browse";
import { library } from "../../library/client";
import { player } from "../../library/player";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { t, type MessageKey } from "../../i18n";
import type { NavEntry } from "../../shell/nav";
import { Button, IconButton, Tabs } from "../../ui/controls";
import { QualityMenu } from "../../ui/CommandBar";
import { Icon } from "../../ui/Icon";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { PinButton } from "../../ui/PinButton";
import { DetailHeader } from "../detail/DetailParts";
import { AllMusic } from "../AllMusic";
import { AlbumsPage, type GroupGridHooks } from "../albums/AlbumsPage";
import { setQuality, updateBrowse, useBrowse, type GroupAlbumSort } from "../browse/browse-state";
import { share } from "../browse/GroupsTab";
import { decadeMark, groupName, type GroupPageKind } from "./group-name";
import { yearAt } from "./years";
import "../artists/artists.css";
import "./group.css";

const QUALITY_NAMES: MessageKey[] = ["browse.chip.all", "browse.chip.lossless", "browse.chip.hires", "browse.chip.lossy"];
const FORMATS: FormatFilter[] = ["all", "lossless", "hiRes", "lossy"];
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
  const { memory, quality } = useBrowse();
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
  // a pressed year stays marked until the user scrolls by hand (the jump's own scroll and the measuring that
  // follows it never move the mark back); then the mark follows the row at the top of the view
  const held = useRef<string | null>(null);
  const onTop = useCallback((index: number) => {
    if (held.current !== null) return;
    const label = yearAt(railRef.current, index);
    setTopYear((y) => (y === label ? y : label));
  }, []);
  const jumpToYear = useCallback((label: string, index: number) => {
    held.current = label;
    setTopYear(label);
    jumpRef.current?.(index);
  }, []);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const release = () => {
      held.current = null;
    };
    const opts = { passive: true, capture: true };
    for (const ev of ["wheel", "touchstart", "pointerdown", "keydown"] as const) el.addEventListener(ev, release, opts);
    return () => {
      for (const ev of ["wheel", "touchstart", "pointerdown", "keydown"] as const) el.removeEventListener(ev, release, opts);
    };
  }, [scrollRef]);
  const showYears = kind === "decade" && key >= 0 && view === "albums" && albumView?.railKind === "years";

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

  // R1: Albums · Songs are the command bar's tabs; Quality is Browse's (it stays on across Browse and these pages)
  const tabs = (
    <Tabs<"albums" | "songs">
      label={t("group.view")}
      idPrefix="gp"
      look="command"
      value={view}
      onChange={(v) => updateBrowse({ groupView: v })}
      tabs={[
        { value: "albums", icon: "albums", label: t("nav.albums"), count: info?.albums },
        { value: "songs", icon: "note", label: t("browse.tab.songs"), count: info?.tracks },
      ]}
    />
  );
  // counts of what the tab lists: albums or tracks
  const qualityCounts = view === "albums" ? albumView?.qualityCounts : info?.qualityCounts;
  const qualityMenu = (
    <QualityMenu<Quality> value={quality} all={0} options={QUALITY_NAMES.map((label, q) => ({ value: q as Quality, label: t(label), count: qualityCounts?.[q] }))} onChange={setQuality} />
  );
  const header = <GroupHeader kind={kind} groupKey={key} name={name} info={info} />;
  const fitKey = `${view}${document.documentElement.lang}`;

  if (view === "songs") {
    return (
      <AllMusic
        key={`group-songs-${kind}${key}`}
        entry={entry}
        scrollRef={scrollRef}
        songs={{
          header,
          tabs,
          quality: qualityMenu,
          fitKey,
          sticky: true,
          narrow: kind === "genre" ? { quality, genre: key } : { quality, decade: key },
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
  const group: GroupGridHooks = {
    sort: sort.key,
    dir: sort.dir,
    sortEntries,
    format: FORMATS[quality],
    onFormat: (f) => setQuality(FORMATS.indexOf(f) as Quality),
    header,
    tabs,
    quality: qualityMenu,
    extras: showYears ? <YearJump decade={key} rail={albumView.rail} current={topYear} onJump={jumpToYear} /> : null,
    fitKey,
    onView: setAlbumView,
    jumpRef,
    onTop,
  };
  return <GroupAlbums kind={kind} groupKey={key} entry={entry} scrollRef={scrollRef} group={group} />;
}

function GroupAlbums(p: { kind: GroupPageKind; groupKey: number; entry: NavEntry; scrollRef: RefObject<HTMLElement | null>; group: GroupGridHooks }) {
  const scope: AlbumScope = useMemo(() => ({ kind: p.kind, key: p.groupKey }), [p.kind, p.groupKey]);
  return <AlbumsPage key={`group-albums-${p.kind}${p.groupKey}`} entry={p.entry} scrollRef={p.scrollRef} scope={scope} group={p.group} />;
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
    <DetailHeader
      art={
        <span className="gp-tile" data-unknown={unknown || undefined} aria-hidden>
          {kind === "genre" ? <Icon name="tag" size="lg" /> : <span className="t-display">{decadeMark(groupKey)}</span>}
        </span>
      }
      eyebrow={t(kind === "genre" ? "group.genre" : "group.decade")}
      title={name}
      meta={[meta ? <span dir="auto">{meta}</span> : null]}
      below={
        <p className="t-meta dh-desc">
          {kind === "genre" ? t(unknown ? "genre.rule.none" : "genre.rule") : unknown ? t("decade.rule.none") : t("decade.rule", { a: String(groupKey), b: String(groupKey + 9) })}
        </p>
      }
      actionsLabel={t("group.actions", { name })}
      actions={
        <>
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
        </>
      }
      icons={
        <>
          <PinButton kind={kind} id={groupKey} />
          <IconButton icon="more" size="md" label={t("album.more")} aria-haspopup="menu" onClick={(e) => menu.openFromButton(e.currentTarget)} />
          {menu.state ? <Menu entries={more} anchor={menu.state.anchor} label={t("album.more")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </>
      }
    />
  );
}

/** '10 … '19: jumps to a year's first album; years with no album are disabled; the year at the top is marked. */
function YearJump({ decade, rail, current, onJump }: { decade: number; rail: AlbumView["rail"]; current: string | null; onJump: (label: string, index: number) => void }) {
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
            onClick={() => index !== undefined && onJump(String(y), index)}
          >
            {`’${String(y).slice(2)}`}
          </button>
        );
      })}
    </nav>
  );
}
