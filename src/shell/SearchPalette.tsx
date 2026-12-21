// XC-SearchPalette · global search (Ctrl K) over tracks, albums and artists, and (1.3 CR-27) playlists and smart playlists by name.
// role=combobox + listbox · ↑ ↓ move · Enter opens · Ctrl Enter plays (registry, INTERACTION-PATTERNS § Search) · Esc closes.
// Enter on an album or artist opens its page; on a track, All Music filtered to it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { actions, type NamedHit, type SearchResult } from "../library/actions";
import { player } from "../library/player";
import type { TrackRow } from "../library/types";
import { t } from "../i18n";
import { Icon } from "../ui/Icon";
import { BoxArt } from "../ui/box";
import { AlbumArtLive } from "../pages/albums/AlbumArt";
import type { IconName } from "../ui/icon-names";
import { navigate } from "./nav";
import { formatTime } from "../mock/library";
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
  | { kind: "list"; id: number; name: string; smart: boolean; tracks: number; mosaic: number[] }
  | { kind: "all"; n: number };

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
  if (top) out.push({ id: "top", label: t("search.top"), items: [top.kind === "track" ? { kind: "track", row: top.item } : { kind: top.kind, hit: top.item }] });
  const artists = r.artists.filter((a) => !sameAsTop("artist", a.id));
  const albums = r.albums.filter((a) => !sameAsTop("album", a.id));
  const tracks = r.tracks.filter((x) => !sameAsTop("track", x.id));
  if (artists.length) out.push({ id: "artists", label: t("search.artists"), items: artists.map((hit) => ({ kind: "artist", hit })) });
  if (albums.length) out.push({ id: "albums", label: t("search.albums"), items: albums.map((hit) => ({ kind: "album", hit })) });
  if (lists.length) out.push({ id: "lists", label: t("search.playlists"), items: lists });
  if (tracks.length || r.trackTotal > 0) {
    const items: Item[] = tracks.map((row) => ({ kind: "track", row }));
    if (r.trackTotal > 0) items.push({ kind: "all", n: r.trackTotal });
    out.push({ id: "tracks", label: t("search.tracks"), items });
  }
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
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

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
    const q = query.trim().toLocaleLowerCase();
    if (!q) return [];
    const all: Item[] = [
      ...smarts.map((x): Item => ({ kind: "list", id: x.id, name: x.name, smart: true, tracks: x.tracks, mosaic: x.mosaic })),
      ...plain.map((x): Item => ({ kind: "list", id: x.id, name: x.name, smart: false, tracks: x.tracks, mosaic: x.mosaic ?? [] })),
    ];
    const rank = (n: string) => {
      const s = n.toLocaleLowerCase();
      return s.startsWith(q) ? 0 : s.split(/\s+/).some((w) => w.startsWith(q)) ? 1 : s.includes(q) ? 2 : -1;
    };
    return all
      .map((it) => [it, rank((it as { name: string }).name)] as const)
      .filter(([, r]) => r >= 0)
      .sort((a, b) => a[1] - b[1])
      .slice(0, PER_GROUP)
      .map(([it]) => it);
  }, [query, plain, smarts]);
  const groups = useMemo(() => groupsOf(result, lists), [result, lists]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`#sp-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const close = () => closeSearch();
  const all = (filter: string) => {
    close();
    navigate("all-music", { filter });
  };
  const nameOf = (it: Item) => (it.kind === "track" ? it.row.title : it.kind === "all" ? query.trim() : it.kind === "list" ? it.name : it.hit.name);

  /** Enter: open the result. Albums and artists open their page; a track opens All Music filtered to it. */
  const openItem = (it: Item) => {
    if (it.kind === "album") {
      close();
      navigate("album", { albumId: it.hit.id });
    } else if (it.kind === "artist") {
      close();
      navigate("artist", { artistId: it.hit.id });
    } else if (it.kind === "list") {
      close();
      if (it.smart) navigate("smart", { smartId: it.id });
      else navigate("playlist", { playlistId: it.id });
    } else all(it.kind === "all" ? query.trim() : nameOf(it));
  };
  /** Ctrl Enter: play the result. */
  const playItem = (it: Item) => {
    if (!player.available) return;
    close();
    if (it.kind === "track") void player.playIds([it.row.id], 0, t("search.context"));
    else if (it.kind === "artist" || it.kind === "album") void actions.playGroup(it.kind, it.hit.id, it.hit.name, "play");
    else if (it.kind === "list") void actions.playGroup(it.smart ? "smart" : "playlist", it.id, it.name, "play");
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (flat.length) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + flat.length) % flat.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const it = flat[active];
      if (!it) return;
      if (e.ctrlKey || e.metaKey) playItem(it);
      else openItem(it);
    } else if (e.key === "Tab") {
      e.preventDefault(); // the field keeps focus; options are reached with the arrows
    }
  };

  const q = query.trim();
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
            aria-expanded={flat.length > 0}
            aria-controls="sp-list"
            aria-autocomplete="list"
            aria-activedescendant={flat.length ? `sp-opt-${active}` : undefined}
            aria-label={t("search.label")}
            placeholder={t("search.placeholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className="sp-esc t-badge">{t("search.esc")}</kbd>
        </div>
        <div className="sp-scope t-meta">
          <span className="sp-scope-name">{t("search.scope")}</span>
          <span dir="ltr">{t("search.hint.open")}</span>
          <span dir="ltr">{t("search.hint.play")}</span>
          <span className="sp-grow" />
          <span className="sp-scope-tip">{t("search.hint.filterList")}</span>
        </div>

        <div ref={listRef} id="sp-list" className="sp-list" role="listbox" aria-label={t("search.label")}>
          {!q ? <p className="sp-empty t-body">{t("search.empty")}</p> : null}
          {none ? (
            <div className="sp-empty">
              <p className="t-heading">{t("search.noResults.title")}</p>
              <p className="t-body sp-muted">{t("search.noResults.body", { query: q })}</p>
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
                    key={`${g.id}-${it.kind}-${it.kind === "track" ? it.row.id : it.kind === "all" ? "all" : it.kind === "list" ? `${it.smart ? "s" : "p"}${it.id}` : it.hit.id}`}
                    i={i}
                    item={it}
                    query={q}
                    selected={i === active}
                    onHover={() => setActive(i)}
                    onOpen={(play) => (play ? playItem(it) : openItem(it))}
                  />
                );
              })}
            </div>
          ))}
        </div>

        <div className="sp-foot t-meta">
          <span>{t("search.foot")}</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Option({ i, item, query, selected, onHover, onOpen }: { i: number; item: Item; query: string; selected: boolean; onHover: () => void; onOpen: (play: boolean) => void }) {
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
    label = t("search.seeAll", { n: item.n });
    sub = "";
  }
  const playable = item.kind !== "all" && !(item.kind === "list" && item.tracks === 0) && !(item.kind === "track" && (item.row.missing || item.row.unsupported || item.row.offline));
  return (
    <div
      id={`sp-opt-${i}`}
      role="option"
      aria-selected={selected}
      className="sp-opt"
      data-kind={item.kind}
      data-box={item.kind === "track" ? "track" : item.kind === "all" ? undefined : item.kind === "list" ? "playlist" : item.kind}
      onPointerEnter={onHover}
      onClick={(e) => onOpen(e.ctrlKey || e.metaKey)}
    >
      <BoxArt shape={item.kind === "artist" ? "circle" : "cover"} className="sp-art" active={selected} playable={playable} play={() => onOpen(true)} label={t("row.play", { title: label })}>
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
      {selected && playable && trail && !trailLtr ? (
        // E14: the selected row keeps its kind and shows the Enter key
        <span className="sp-trail sp-trail-sel t-meta">
          {trail}
          <kbd className="sp-kbd t-badge" dir="ltr">
            {t("search.key.enter")}
          </kbd>
        </span>
      ) : selected && playable ? (
        <span className="sp-trail sp-trail-sel t-meta">
          <kbd className="sp-kbd t-badge" dir="ltr">
            {t("search.key.enter")}
          </kbd>
        </span>
      ) : trail ? (
        <span className={`sp-trail ${trailLtr ? "t-tech" : "t-meta"}`} dir={trailLtr ? "ltr" : undefined}>
          {trail}
        </span>
      ) : null}
    </div>
  );
}
