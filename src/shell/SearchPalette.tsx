// XC-SearchPalette · global search (Ctrl K) over songs, artists, albums, playlists and genres (1.4 CR-47).
// role=combobox + listbox · ↑ ↓ move · Enter opens · Ctrl Enter plays (registry, INTERACTION-PATTERNS § Search) · Esc closes.
// Empty field: the recent searches (1.4 CR-48); Enter runs one, Delete removes it.
// Enter opens the result's page; a song opens its album at that song. The same is on the selected row as Play and Open, for the mouse.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { actions, type GenreHit, type NamedHit, type SearchResult } from "../library/actions";
import { player } from "../library/player";
import type { TrackRow } from "../library/types";
import { t } from "../i18n";
import { Icon } from "../ui/Icon";
import { Button, IconButton } from "../ui/controls";
import { getPrefs, setPrefs, usePrefs } from "../prefs/prefs";
import { addRecent, fold, rankName } from "./search-text";
import { BoxArt } from "../ui/box";
import { AlbumArtLive } from "../pages/albums/AlbumArt";
import type { IconName } from "../ui/icon-names";
import { navigate } from "./nav";
import { formatTime } from "../i18n/format";
import { initials } from "../pages/artists/ArtistAvatar";
import { usePlaylists } from "../library/playlist-menu";
import { useSmartList } from "../library/smart";
import "./search.css";

// ---------- open state (title bar field, Ctrl K, "Search whole library") ----------
let openState: { query: string } | null = null;
const listeners = new Set<() => void>();
export function openSearch(query = "") {
  openState = { query };
  listeners.forEach((l) => l());
}
function closeSearch() {
  openState = null;
  listeners.forEach((l) => l());
}
const useSearchOpen = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => openState);

/** Ctrl K anywhere (also while typing in a field). */
export function installSearchShortcut() {
  const onKey = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSearch(openState?.query ?? "");
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}

// ---------- results model ----------
type Item =
  | { kind: "artist"; hit: NamedHit }
  | { kind: "album"; hit: NamedHit }
  | { kind: "track"; row: TrackRow }
  | { kind: "genre"; hit: GenreHit }
  | { kind: "list"; id: number; name: string; smart: boolean; tracks: number; mosaic: number[] }
  | { kind: "all"; of: "songs" | "artists"; n: number };

interface Group {
  id: string;
  label: string;
  items: Item[];
}

const PER_GROUP = 5;

function groupsOf(r: SearchResult | null, lists: Item[]): Group[] {
  if (!r) return [];
  const top = r.top;
  const sameAsTop = (kind: string, id: number) => top !== null && top.kind === kind && top.item.id === id;
  const out: Group[] = [];
  if (top) out.push({ id: "top", label: t("search.top"), items: [top.kind === "track" ? { kind: "track", row: top.item } : top.kind === "genre" ? { kind: "genre", hit: top.item } : { kind: top.kind, hit: top.item }] });
  const artists = r.artists.filter((a) => !sameAsTop("artist", a.id));
  const albums = r.albums.filter((a) => !sameAsTop("album", a.id));
  const tracks = r.tracks.filter((x) => !sameAsTop("track", x.id));
  const genres = r.genres.filter((g) => !sameAsTop("genre", g.id));
  // "View all" only when there is more than what is listed
  if (tracks.length) {
    const items: Item[] = tracks.map((row) => ({ kind: "track", row }));
    if (r.trackTotal > r.tracks.length) items.push({ kind: "all", of: "songs", n: r.trackTotal });
    out.push({ id: "tracks", label: t("search.tracks"), items });
  }
  if (artists.length) {
    const items: Item[] = artists.map((hit) => ({ kind: "artist", hit }));
    if (r.artistTotal > r.artists.length) items.push({ kind: "all", of: "artists", n: r.artistTotal });
    out.push({ id: "artists", label: t("search.artists"), items });
  }
  if (albums.length) out.push({ id: "albums", label: t("search.albums"), items: albums.map((hit) => ({ kind: "album", hit })) });
  if (lists.length) out.push({ id: "lists", label: t("search.playlists"), items: lists });
  if (genres.length) out.push({ id: "genres", label: t("search.genres"), items: genres.map((hit) => ({ kind: "genre", hit })) });
  return out;
}

/** Case- and accent-insensitive match, kept on original character positions so the highlight lines up. */
function highlight(text: string, query: string) {
  const q = fold(query.trim());
  if (!q) return [text, "", ""];
  let folded = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const f = fold(text[i]);
    for (let k = 0; k < f.length; k++) at.push(i);
    folded += f;
  }
  const j = folded.indexOf(q);
  if (j < 0) return [text, "", ""];
  const a = at[j];
  const b = (at[j + q.length - 1] ?? text.length - 1) + 1;
  return [text.slice(0, a), text.slice(a, b), text.slice(b)];
}

function Label({ text, query }: { text: string; query: string }) {
  const [pre, hit, post] = highlight(text, query);
  return (
    <span className="sp-label t-body" dir="auto">
      {pre}
      {hit ? <mark className="sp-hit">{hit}</mark> : null}
      {post}
    </span>
  );
}

// ---------- palette ----------
export function SearchPalette() {
  const open = useSearchOpen();
  return open ? <Palette initial={open.query} /> : null;
}

function Palette({ initial }: { initial: string }) {
  const [query, setQuery] = useState(initial);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const opener = useRef(document.activeElement as HTMLElement | null);
  const seq = useRef(0);

  useLayoutEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
    const back = opener.current;
    return () => back?.focus();
  }, []);

  useEffect(() => {
    const q = query.trim();
    const id = ++seq.current;
    if (!q || !actions.available) {
      setResult(null);
      setActive(0);
      return;
    }
    void actions.search(q, PER_GROUP).then((r) => {
      if (id !== seq.current) return; // a newer query is on its way
      setResult(r);
      setActive(0);
    });
  }, [query]);

  const plain = usePlaylists();
  const smarts = useSmartList();
  // playlists by name (a few hundred at most: matched here, word starts first)
  const lists = useMemo<Item[]>(() => {
    const q = fold(query.trim());
    if (!q) return [];
    const all: Item[] = [
      ...smarts.map((x): Item => ({ kind: "list", id: x.id, name: x.name, smart: true, tracks: x.tracks, mosaic: x.mosaic })),
      ...plain.map((x): Item => ({ kind: "list", id: x.id, name: x.name, smart: false, tracks: x.tracks, mosaic: x.mosaic ?? [] })),
    ];
    return all
      .map((it) => [it, rankName(fold((it as { name: string }).name), q)] as const)
      .filter(([, r]) => r >= 0)
      .sort((a, b) => a[1] - b[1])
      .slice(0, PER_GROUP)
      .map(([it]) => it);
  }, [query, plain, smarts]);
  const groups = useMemo(() => groupsOf(result, lists), [result, lists]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const q = query.trim();
  const saved = usePrefs().recentSearches;
  const recent = q ? [] : saved;
  const rows = q ? flat.length : recent.length;

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`#sp-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  // the pointer selects a row only when it moves: rows also pass under a still one while the arrows scroll the list
  const pointer = useRef("");
  const hover = (i: number) => (e: React.PointerEvent) => {
    const at = `${e.clientX},${e.clientY}`;
    if (pointer.current && pointer.current !== at) setActive(i);
    pointer.current = at;
  };

  const close = () => closeSearch();
  const clear = () => {
    setQuery("");
    setActive(0);
    inputRef.current?.focus();
  };
  /** a recent search: fill the field and run it */
  const run = (text: string) => {
    setQuery(text);
    inputRef.current?.focus();
  };
  const setRecent = (recentSearches: string[]) => {
    setPrefs({ recentSearches });
    setActive((a) => Math.max(0, Math.min(a, recentSearches.length - 1)));
    inputRef.current?.focus();
  };
  const remove = (text: string) => setRecent(saved.filter((x) => x !== text));
  /** saved when a result is opened or played, not while typing */
  const remember = () => setPrefs({ recentSearches: addRecent(getPrefs().recentSearches, query) });

  /** Enter or a click: the result's page. */
  const openItem = (it: Item) => {
    remember();
    close();
    if (it.kind === "album") navigate("album", { albumId: it.hit.id });
    else if (it.kind === "artist") navigate("artist", { artistId: it.hit.id });
    else if (it.kind === "genre") navigate("genre", { genre: it.hit.id, narrowName: it.hit.name });
    else if (it.kind === "list") it.smart ? navigate("smart", { smartId: it.id }) : navigate("playlist", { playlistId: it.id });
    else if (it.kind === "all") navigate(it.of === "songs" ? "all-music" : "artists", { filter: query.trim() });
    else if (it.row.albumId) navigate("album", { albumId: it.row.albumId, focusTrack: it.row.id });
    else navigate("all-music", { filter: it.row.title }); // its tags can't be read: no album
  };
  /** Ctrl Enter: play the result. */
  const playItem = (it: Item) => {
    if (!canPlay(it)) return;
    remember();
    close();
    if (it.kind === "track") void player.playIds([it.row.id], 0, t("search.context"));
    else if (it.kind === "artist" || it.kind === "album" || it.kind === "genre") void actions.playGroup(it.kind, it.hit.id, it.hit.name, "play");
    else if (it.kind === "list") void actions.playGroup(it.smart ? "smart" : "playlist", it.id, it.name, "play");
  };

  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const onButton = e.target !== inputRef.current; // Clear: Enter presses it
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      inputRef.current?.focus();
      if (rows) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + rows) % rows);
    } else if (e.key === "Enter" && !onButton) {
      e.preventDefault();
      if (!q) return recent[active] === undefined ? undefined : run(recent[active]);
      const it = flat[active];
      if (!it) return;
      if (e.ctrlKey || e.metaKey) playItem(it);
      else openItem(it);
    } else if (e.key === "Delete" && !onButton && !q && recent[active] !== undefined) {
      e.preventDefault();
      remove(recent[active]);
    } else if (e.key === "Tab") {
      e.preventDefault(); // between the field and the buttons that are not in a row; rows are reached with the arrows
      const stops = [inputRef.current!, ...e.currentTarget.querySelectorAll<HTMLElement>("button:not([tabindex='-1'])")];
      stops[(stops.indexOf(e.target as HTMLElement) + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
    }
  };

  const none = q !== "" && result !== null && flat.length === 0;
  let index = -1;

  return createPortal(
    <div className="sp-scrim" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="sp" role="dialog" aria-modal="true" aria-label={t("search.label")} onKeyDown={onKey}>
        <div className="sp-field">
          <Icon name="search" size="md" />
          <input
            ref={inputRef}
            className="t-body"
            type="text"
            dir="auto"
            role="combobox"
            aria-expanded={rows > 0}
            aria-controls="sp-list"
            aria-autocomplete="list"
            aria-activedescendant={rows ? `sp-opt-${active}` : undefined}
            aria-label={t("search.label")}
            placeholder={t("tb.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query ? (
            <Button variant="ghost" onClick={clear}>
              {t("search.clear")}
            </Button>
          ) : null}
          <kbd className="sp-esc t-badge">{t("search.esc")}</kbd>
        </div>
        <div className="sp-scope t-meta">
          <span className="sp-scope-name">{t("search.scope")}</span>
          <span className="sp-grow" />
          <span className="sp-scope-tip">{t("search.hint.filterList")}</span>
        </div>

        <div ref={listRef} onMouseDown={(e) => e.preventDefault() /* the field keeps the focus */} id="sp-list" className="sp-list" role="listbox" aria-label={t("search.label")}>
          {!q && !recent.length ? <p className="sp-empty t-body">{t("search.empty")}</p> : null}
          {recent.length ? (
            <div role="group" aria-labelledby="sp-g-recent">
              <div className="sp-group sp-recent-head" role="presentation">
                <span id="sp-g-recent" className="t-caption">
                  {t("search.recent")}
                </span>
                <Button variant="ghost" onClick={() => setRecent([])}>
                  {t("search.recentClear")}
                </Button>
              </div>
              {recent.map((text, i) => (
                <div key={text} id={`sp-opt-${i}`} role="option" aria-selected={i === active} className="sp-opt sp-recent" onPointerMove={hover(i)} onClick={() => run(text)}>
                  <Icon name="clock" size="md" />
                  <span className="sp-text">
                    <span className="sp-label t-body" dir="auto">
                      {text}
                    </span>
                  </span>
                  <IconButton icon="close" label={t("search.recentRemove", { q: text })} size="xs" tabIndex={-1} onClick={(e) => (e.stopPropagation(), remove(text))} />
                </div>
              ))}
            </div>
          ) : null}
          {none ? (
            <div className="sp-empty">
              <p className="t-heading">{t("search.noResults.title")}</p>
              <p className="t-body sp-muted">{t("search.noResults.body", { query: q })}</p>
              <Button onClick={clear}>{t("search.clearSearch")}</Button>
            </div>
          ) : null}
          {groups.map((g) => (
            <div key={g.id} role="group" aria-labelledby={`sp-g-${g.id}`}>
              <div id={`sp-g-${g.id}`} className="sp-group t-caption" role="presentation">
                {g.label}
              </div>
              {g.items.map((it) => {
                const i = ++index;
                return (
                  <Option
                    key={`${g.id}-${it.kind}-${it.kind === "track" ? it.row.id : it.kind === "all" ? it.of : it.kind === "list" ? `${it.smart ? "s" : "p"}${it.id}` : it.hit.id}`}
                    i={i}
                    item={it}
                    query={q}
                    selected={i === active}
                    onHover={hover(i)}
                    onOpen={(play) => (play ? playItem(it) : openItem(it))}
                  />
                );
              })}
            </div>
          ))}
        </div>

        <div className="sp-foot t-meta">
          {([["↑ ↓", "search.move"], ["Enter", "search.open"], ["Ctrl Enter", "search.play"]] as const).map(([k, label]) => (
            <span key={k} className="sp-key">
              <kbd className="sp-kbd t-badge" dir="ltr">{k}</kbd>
              {t(label)}
            </span>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

const canPlay = (it: Item) =>
  player.available && it.kind !== "all" && !(it.kind === "list" && it.tracks === 0) && !(it.kind === "track" && (it.row.missing || it.row.unsupported || it.row.offline));

function Option({ i, item, query, selected, onHover, onOpen }: { i: number; item: Item; query: string; selected: boolean; onHover: (e: React.PointerEvent) => void; onOpen: (play: boolean) => void }) {
  // E14 search (P3 songs, P4 entities): two lines, then the kind (or a song's time) at the trailing edge
  let icon: IconName;
  let label: string;
  let sub: string;
  let trail = "";
  let trailLtr = false;
  if (item.kind === "track") {
    icon = "note";
    label = item.row.title;
    sub = [item.row.artist, item.row.album].filter(Boolean).join(" · ");
    trail = item.row.durationSec > 0 ? formatTime(item.row.durationSec) : "";
    trailLtr = true;
  } else if (item.kind === "album") {
    icon = "disc";
    label = item.hit.name;
    sub = [item.hit.sub, item.hit.year ? String(item.hit.year) : null].filter(Boolean).join(" · ");
    trail = t("search.kind.album");
  } else if (item.kind === "genre") {
    icon = "tag";
    label = item.hit.name;
    sub = [t("album.tracks", { n: item.hit.tracks }), t("albums.meta", { n: item.hit.albums })].join(" · ");
    trail = t("search.kind.genre");
  } else if (item.kind === "list") {
    icon = item.smart ? "filter" : "playlists";
    label = item.name;
    sub = t("pl.count", { n: item.tracks });
    trail = t(item.smart ? "sm.eyebrow" : "search.kind.playlist");
  } else if (item.kind === "artist") {
    icon = "user";
    label = item.hit.name;
    sub = item.hit.tracks !== undefined ? `${t("search.artist.meta", { n: item.hit.count })} · ${t("album.tracks", { n: item.hit.tracks })}` : t("search.artist.meta", { n: item.hit.count });
    trail = t("search.kind.artist");
  } else {
    icon = "list";
    label = item.of === "songs" ? t("search.allSongs", { n: item.n }) : t("search.allArtists");
    sub = "";
  }
  return (
    <div
      id={`sp-opt-${i}`}
      role="option"
      aria-selected={selected}
      className="sp-opt"
      data-kind={item.kind}
      data-box={item.kind === "track" ? "track" : item.kind === "all" ? undefined : item.kind === "list" ? "playlist" : item.kind}
      onPointerMove={onHover}
      onClick={(e) => onOpen(e.ctrlKey || e.metaKey)}
    >
      <BoxArt shape={item.kind === "artist" ? "circle" : "cover"} className="sp-art" active={false} label={label}>
        {/* A6: tracks and albums show their album artwork (placeholder when there is none) */}
        {item.kind === "album" ? (
          <AlbumArtLive id={item.hit.id} px={256} />
        ) : item.kind === "list" && item.mosaic.length ? (
          <AlbumArtLive id={item.mosaic[0]} px={256} />
        ) : item.kind === "track" && item.row.albumId ? (
          <AlbumArtLive id={item.row.albumId} px={256} />
        ) : item.kind === "artist" ? (
          <span className="sp-initials t-label" aria-hidden>
            {initials(item.hit.name)}
          </span>
        ) : (
          <Icon name={icon} size="md" />
        )}
      </BoxArt>
      <span className="sp-text">
        {item.kind === "all" ? <span className="sp-label t-body">{label}</span> : <Label text={label} query={query} />}
        {sub ? <span className="sp-sub t-meta" dir="auto">{sub}</span> : null}
      </span>
      {trail ? (
        <span className={`sp-trail ${trailLtr ? "t-tech" : "t-meta"}`} dir={trailLtr ? "ltr" : undefined}>
          {trail}
        </span>
      ) : null}
      {selected && item.kind !== "all" ? (
        // mouse helpers: the keys do the same, so no tab stops and nothing extra to read out
        <span className="sp-acts" aria-hidden>
          {canPlay(item) ? (
            <Button tabIndex={-1} onClick={(e) => (e.stopPropagation(), onOpen(true))}>
              {t("search.play")}
            </Button>
          ) : null}
          <Button tabIndex={-1} onClick={(e) => (e.stopPropagation(), onOpen(false))}>
            {t("search.open")}
          </Button>
        </span>
      ) : null}
    </div>
  );
}
