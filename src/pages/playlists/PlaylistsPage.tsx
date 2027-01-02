// All playlists (CR-06; 1.3 E14 pls, P4 table): one row per playlist and smart playlist. Mosaic 32 (2 × 2 of the
// first 4 different albums, else the first cover, else the playlist or smart glyph) · name (smart and pin marks) ·
// Tracks · Length · Updated. Sort: Updated (default), Last played, Name, Date created; Name and Updated also sort
// from their headers. Tabs All · Made by hand · Smart (1.4 CR-46), kept for Back. Filter (Ctrl F), New smart playlist, New playlist. Rows are virtualized (lists over 80).
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { actions } from "../../library/actions";
import type { PlaylistInfo } from "../../library/collections";
import { isPinned, usePins } from "../../library/pins";
import { importM3u } from "../../library/m3u";
import { newPlaylistWith, usePlaylists } from "../../library/playlist-menu";
import { useSmartList } from "../../library/smart";
import { smartMenu } from "../../shell/PlaylistsList";
import { SmartRuleEditor } from "./SmartRuleEditor";
import { player } from "../../library/player";
import { num, t, type MessageKey } from "../../i18n";
import { setPrefs, usePrefs, type Prefs } from "../../prefs/prefs";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { playlistMenu } from "../../shell/PlaylistsList";
import { Icon } from "../../ui/Icon";
import { Button, IconButton, Tabs } from "../../ui/controls";
import { Menu, useMenu, type MenuAnchor, type MenuEntry } from "../../ui/Menu";
import { createRangeStore, useQuietVirtualizer, useScrollMargin, useRemeasure } from "../../ui/quiet-virtual";
import { ToolButton } from "../TableControls";
import { BarFilter, CommandBar, PageHeader } from "../../ui/CommandBar";
import { AlbumArt, lengthParts } from "../albums/AlbumArt";
import { useArtVersion } from "../../library/albums";
import { relative } from "../home/HomePage";
import "../all-music.css";
import "./playlists.css";
import { BoxArt, BoxText, useBox } from "../../ui/box";

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
type SortKey = Prefs["playlistsSort"];
const SORTS: { key: SortKey; label: MessageKey }[] = [
  { key: "updated", label: "playlists.sort.updated" },
  { key: "lastPlayed", label: "playlists.sort.lastPlayed" },
  { key: "name", label: "playlists.sort.name" },
  { key: "created", label: "playlists.sort.created" },
];
const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
const byName = (a: PlaylistInfo, b: PlaylistInfo) => collator.compare(a.name, b.name);

function sortPlaylists<T extends PlaylistInfo>(list: T[], key: SortKey) {
  const out = [...list];
  if (key === "name") out.sort(byName);
  else if (key === "created") out.sort((a, b) => b.createdAt - a.createdAt || byName(a, b));
  else if (key === "updated") out.sort((a, b) => b.updatedAt - a.updatedAt || byName(a, b));
  else out.sort((a, b) => (b.playedAt ?? -1) - (a.playedAt ?? -1) || b.updatedAt - a.updatedAt || byName(a, b));
  return out;
}

/** 1.4 CR-46 */
const KINDS = ["all", "plain", "smart"] as const;
type Kind = (typeof KINDS)[number];

/** a playlist tile, or a smart playlist's (1.3 CR-27: same facts, its own page, menu and pin kind) */
type Entry = PlaylistInfo & { smart?: boolean; counted?: boolean };

export function PlaylistsPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: React.RefObject<HTMLElement | null> }) {
  const plain = usePlaylists();
  const smarts = useSmartList();
  const all = useMemo<Entry[]>(
    () => [...plain, ...smarts.map((x): Entry => ({ id: x.id, name: x.name, tracks: x.tracks, durationSec: x.durationSec, missing: 0, createdAt: x.createdAt, updatedAt: x.updatedAt, playedAt: x.playedAt, mosaic: x.mosaic, smart: true, counted: x.counted }))],
    [plain, smarts],
  );
  const [editor, setEditor] = useState(false);
  const pins = usePins();
  const prefs = usePrefs();
  const artVersion = useArtVersion();
  const [filter, setFilter] = useState("");
  const filterRef = useRef<HTMLInputElement>(null);
  const q = filter.trim().toLocaleLowerCase();
  const [kind, setKind] = useState<Kind>(KINDS.find((k) => k === entry.tab) ?? "all");
  const ofKind = useMemo(() => (kind === "all" ? all : all.filter((p) => !!p.smart === (kind === "smart"))), [all, kind]);
  const list = useMemo(() => sortPlaylists(q ? ofKind.filter((p) => p.name.toLocaleLowerCase().includes(q)) : ofKind, prefs.playlistsSort), [ofKind, q, prefs.playlistsSort]);
  const choose = (k: Kind) => {
    if (k === kind) return;
    saveEntry(entry, { tab: k, scrollTop: 0 });
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setFocus(0);
    setKind(k);
  };
  const totalTracks = useMemo(() => all.reduce((n, p) => n + p.tracks, 0), [all]);
  const now = Date.now();

  // Ctrl F: the filter
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && filterRef.current) {
        e.preventDefault();
        filterRef.current.focus();
        filterRef.current.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---------- E14 pls: P4 table, one row per playlist, virtualized on the workspace scroller ----------
  const bodyRef = useRef<HTMLDivElement>(null);
  const rowH = useMemo(() => cssPx("--tl-h-p4"), [prefs.density]); // eslint-disable-line react-hooks/exhaustive-deps
  const scrollMargin = useScrollMargin(bodyRef, scrollRef, [list.length > 0]);
  const ranges = useMemo(() => createRangeStore(1), []);
  const restored = useRef(false);
  const virtualizer = useQuietVirtualizer(
    { count: list.length, getScrollElement: () => scrollRef.current, estimateSize: () => rowH, overscan: 8, scrollMargin, getItemKey: (i) => `p${i}` },
    (v) => {
      const vi = v.getVirtualItems();
      ranges.set(vi[0]?.index ?? 0, vi[vi.length - 1]?.index ?? -1, v.options.count);
      if (restored.current && scrollRef.current) saveEntry(entry, { scrollTop: scrollRef.current.scrollTop });
    },
  );
  useRemeasure(virtualizer, [rowH, virtualizer]);
  useSyncExternalStore(ranges.subscribe, ranges.get);
  useLayoutEffect(() => {
    if (restored.current || !scrollRef.current || !all.length) return;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
    restored.current = true;
  });

  // ---------- interaction ----------
  const [focus, setFocus] = useState(0);
  const pendingFocus = useRef(-1);
  useEffect(() => {
    if (pendingFocus.current < 0) return;
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-pl-index="${pendingFocus.current}"]`);
    if (el) {
      pendingFocus.current = -1;
      el.focus({ preventScroll: true });
    }
  });
  const move = (i: number) => {
    const j = Math.max(0, Math.min(list.length - 1, i));
    setFocus(j);
    virtualizer.scrollToIndex(j, { align: "auto" });
    pendingFocus.current = j;
  };
  const [ctx, setCtx] = useState<{ at: MenuAnchor; p: Entry; opener: HTMLElement } | null>(null);
  const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? rowH * 10) / rowH) - 1);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const p = list[focus];
    if (e.key === "ArrowDown") move(focus + 1);
    else if (e.key === "ArrowUp") move(focus - 1);
    else if (e.key === "PageDown") move(focus + page);
    else if (e.key === "PageUp") move(focus - page);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(list.length - 1);
    else if (e.key === "Enter" && p) openEntry(p);
    else if ((e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) && p) {
      const el = e.target as HTMLElement;
      setCtx({ at: { rect: el.getBoundingClientRect(), align: "start" }, p, opener: el });
    } else return;
    e.preventDefault();
  };
  const create = async () => {
    const id = await newPlaylistWith([]);
    navigate("playlist", { playlistId: id, rename: true });
  };
  const sortMenu = useMenu();
  const sortEntries: MenuEntry[] = [
    { kind: "heading", id: "h", label: t("playlists.sort.heading") },
    ...SORTS.map((s): MenuEntry => ({ id: s.key, label: t(s.label), checked: prefs.playlistsSort === s.key, onSelect: () => setPrefs({ playlistsSort: s.key }) })),
  ];

  const sortedBy = prefs.playlistsSort;
  const head = (key: SortKey | null, label: MessageKey, end = false) => (
    <div className={`tm-hcell t-label${end ? " tm-end" : ""}`} aria-sort={key && sortedBy === key ? (key === "name" ? "ascending" : "descending") : undefined}>
      {key ? (
        <button type="button" className="tm-sort" onClick={() => setPrefs({ playlistsSort: key })}>
          {t(label)}
          {sortedBy === key ? <Icon name="down" size="sm" className={key === "name" ? "tm-asc" : undefined} /> : null}
        </button>
      ) : (
        t(label)
      )}
    </div>
  );
  return (
    <div className="page pls-page">
      <PageHeader
        title={t("playlists.title")}
        meta={all.length ? [t("playlists.meta", { n: all.length }), t("pl.count", { n: totalTracks })].join(" · ") : null}
        actions={
          <>
            <Button variant="secondary" icon="folder-open" disabled={!actions.available} onClick={() => void importM3u()}>
              {t("m3u.import")}
            </Button>
            <Button variant="secondary" icon="filter" disabled={!actions.available} onClick={() => setEditor(true)}>
              {t("sm.ed.newTitle")}
            </Button>
            <Button variant="primary" icon="plus" disabled={!actions.available} onClick={() => void create()}>
              {t("playlists.new")}
            </Button>
          </>
        }
      />
      <CommandBar
        label={t("playlists.title")}
        fitKey={document.documentElement.lang}
        tabs={
          <Tabs<Kind>
            look="command"
            idPrefix="pls"
            label={t("pls.kind")}
            value={kind}
            onChange={choose}
            tabs={KINDS.map((k) => ({ value: k, label: t(`pls.${k}`), count: k === "all" ? all.length : k === "smart" ? smarts.length : plain.length }))}
          />
        }
        filter={<BarFilter ref={filterRef} value={filter} onChange={setFilter} placeholder={t("playlists.filter")} />}
        count={filter.trim() && ofKind.length ? <span data-filtered aria-live="polite">{t("allMusic.count.filtered", { shown: list.length, total: ofKind.length })}</span> : null}
        sort={
          <ToolButton onOpen={(el) => sortMenu.openFromButton(el, "end")} expanded={!!sortMenu.state}>
            <span className="tm-tbtn-key">{t("sort.button")}</span>
            <span className="tm-tbtn-val">{t(SORTS.find((s) => s.key === prefs.playlistsSort)!.label)}</span>
          </ToolButton>
        }
      />
      {sortMenu.state ? <Menu entries={sortEntries} anchor={sortMenu.state.anchor} label={t("playlists.sort.heading")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
      <div id="pls-panel" role="tabpanel" aria-labelledby={`pls-tab-${kind}`}>
      {!ofKind.length ? (
        <div className="al-empty">
          <p className="t-heading">{t(kind === "smart" ? "pls.none.smart" : "playlists.none.title")}</p>
          {kind === "smart" ? null : <p className="t-body tl-muted">{t("playlists.none.body")}</p>}
          {kind === "all" ? null : (
            <Button variant="secondary" icon={kind === "smart" ? "filter" : "plus"} disabled={!actions.available} onClick={() => (kind === "smart" ? setEditor(true) : void create())}>
              {t(kind === "smart" ? "sm.ed.newTitle" : "playlists.new")}
            </Button>
          )}
        </div>
      ) : !list.length ? (
        <div className="al-empty">
          <p className="t-body tl-muted">{t("playlists.noMatch", { q: filter.trim() })}</p>
        </div>
      ) : null}
      {list.length ? (
        <div className="tm-table pls-table">
          <div className="tm-head" role="presentation">
            {head("name", "playlists.col.playlist")}
            {head(null, "playlists.col.tracks", true)}
            {head(null, "playlists.col.length", true)}
            {head("updated", "playlists.col.updated")}
            <div className="tm-hcell" />
          </div>
          <div ref={bodyRef} className="tm-grid pls-body" role="grid" aria-label={t("playlists.grid.label")} aria-rowcount={list.length} onKeyDown={onKey} style={{ blockSize: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((v) => {
              const p = list[v.index];
              return (
                <Row
                  key={`${p.smart ? "s" : "p"}${p.id}`}
                  p={p}
                  index={v.index}
                  top={v.start - scrollMargin}
                  focused={focus === v.index}
                  pinned={isPinned(pins, p.smart ? "smart" : "playlist", p.id)}
                  now={now}
                  artVersion={artVersion}
                  onFocus={() => setFocus(v.index)}
                  onCtx={(at, opener) => setCtx({ at, p, opener })}
                />
              );
            })}
          </div>
        </div>
      ) : null}
      </div>
      {ctx ? <Menu entries={ctx.p.smart ? smartMenu(smarts.find((x) => x.id === ctx.p.id)!) : playlistMenu(ctx.p)} anchor={ctx.at} label={ctx.p.name} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
      {editor ? <SmartRuleEditor onClose={() => setEditor(false)} /> : null}
    </div>
  );
}

const openEntry = (p: Entry) => (p.smart ? navigate("smart", { smartId: p.id }) : navigate("playlist", { playlistId: p.id }));

/** E14 pls row (P4): mosaic 32 · name (smart and pin marks) · Tracks · Length · Updated · ⋯. A smart playlist's
    counts arrive after the row draws (names first); until then those two cells stay empty. */
function Row({ p, index, top, focused, pinned, now, artVersion, onFocus, onCtx }: {
  p: Entry;
  index: number;
  top: number;
  focused: boolean;
  pinned: boolean;
  now: number;
  artVersion: number;
  onFocus: () => void;
  onCtx: (at: MenuAnchor, opener: HTMLElement) => void;
}) {
  const [hot, setHot] = useState(false);
  const mosaic = p.mosaic ?? [];
  const { h, m } = lengthParts(p.durationSec);
  const pending = p.counted === false;
  const length = pending || !p.tracks ? "" : h ? t("length.hmin", { h, m }) : t("length.min", { m });
  const updated = t("playlists.updated", { when: relative(p.updatedAt, now) });
  const off = !player.available || (!pending && p.tracks === 0);
  const box = useBox("playlist", { open: () => openEntry(p) });
  return (
    <div
      className="tm-row pls-row"
      role="row"
      aria-rowindex={index + 1}
      tabIndex={focused ? 0 : -1}
      data-pl-index={index}
      data-focused={focused || undefined}
      aria-label={[p.name, pending ? null : t("pl.count", { n: p.tracks }), length || null, updated].filter(Boolean).join(", ")}
      style={{ transform: `translateY(${top}px)` }}
      onFocus={onFocus}
      onMouseEnter={() => setHot(true)}
      onMouseLeave={() => setHot(false)}
      {...box.root}
      onContextMenu={(e) => {
        e.preventDefault();
        onCtx({ x: e.clientX, y: e.clientY }, e.currentTarget);
      }}
    >
      <div role="gridcell" className="pls-cell pls-name">
        <BoxArt shape="cover" className="pls-art" active={hot} playable={!off} play={() => void actions.playGroup(p.smart ? "smart" : "playlist", p.id, p.name, "play")} label={t("row.play", { title: p.name })}>
          <span className="pls-mosaic" data-kind={mosaic.length >= 4 ? "mosaic" : mosaic.length ? "single" : "icon"}>
            {mosaic.length >= 4 ? (
              mosaic.slice(0, 4).map((a) => <AlbumArt key={a} id={a} px={256} version={artVersion} />)
            ) : mosaic.length ? (
              <AlbumArt id={mosaic[0]} px={256} version={artVersion} />
            ) : (
              <Icon name={p.smart ? "filter" : "playlists"} size="sm" />
            )}
          </span>
        </BoxArt>
        <BoxText className="pls-text" onClick={box.text.onClick}>
          <span className="t-body-strong pls-name-text box-title" dir="auto" title={p.name}>
            {p.name}
          </span>
        </BoxText>
        {p.smart ? (
          <span className="pls-smart t-label">
            <Icon name="filter" size="xs" />
            {t("pls.smart")}
          </span>
        ) : null}
        {pinned ? <Icon name="pin" size="sm" className="pls-mark" label={t("playlists.pinned")} /> : null}
      </div>
      <div role="gridcell" className="pls-cell tm-end t-body tm-sub" aria-busy={pending || undefined}>
        {pending ? "" : num(p.tracks)}
      </div>
      <div role="gridcell" className="pls-cell tm-end t-body tm-sub" dir="ltr">
        {length}
      </div>
      <div role="gridcell" className="pls-cell t-body tm-sub">
        {updated}
      </div>
      <div role="gridcell" className="pls-cell tm-end">
        <IconButton
          icon="more"
          size="sm"
          className="tm-more"
          label={t("playlists.more", { name: p.name })}
          aria-haspopup="menu"
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            onCtx({ x: r.left, y: r.bottom }, e.currentTarget);
          }}
        />
      </div>
    </div>
  );
}
