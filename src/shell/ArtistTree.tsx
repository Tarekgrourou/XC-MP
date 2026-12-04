// Sidebar · Artists tab (XC-TreeNode): album artists A–Z → their albums. Virtualized (one flat list of letter
// headings, artists and the children of expanded artists). Keyboard: ↑ ↓ move, → expands / enters, ← collapses /
// goes to the parent, Enter opens (artist page / album page). role=tree / treeitem with aria-expanded.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { artists, type ArtistRow } from "../library/artists";
import type { AlbumRow } from "../library/albums";
import { AlbumArtLive } from "../pages/albums/AlbumArt";
import { library } from "../library/client";
import { t, num } from "../i18n";
import { usePrefs } from "../prefs/prefs";
import { Icon } from "../ui/Icon";
import { createRangeStore, useQuietVirtualizer } from "../ui/quiet-virtual";
import { navigate, useNav } from "./nav";

type Item =
  | { kind: "letter"; key: string; letter: string; n: number }
  | { kind: "artist"; key: string; a: ArtistRow; open: boolean }
  | { kind: "album"; key: string; al: AlbumRow; parent: number };

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
const isRtl = () => document.documentElement.dir === "rtl";

/** Rail letter, matching the backend's grouping: A–Z, "#" for digits / symbols, "…" for other scripts. */
function letterOf(name: string) {
  const c = name.normalize("NFD").replace(/\p{M}/gu, "").trim().charAt(0);
  if (/[a-z]/i.test(c)) return c.toUpperCase();
  return /[\x20-\x7e]/.test(c) ? "#" : "…";
}

export function ArtistTree() {
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const { density } = usePrefs();
  const nav = useNav();
  const [list, setList] = useState<ArtistRow[]>([]);
  const [open, setOpen] = useState<Map<number, AlbumRow[]>>(new Map());
  const [focus, setFocus] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef(-1);

  useEffect(() => {
    let live = true;
    // album artists only (decided 2026-12-02); the whole list at once: a few thousand short rows
    void client.ready.then(() => artists.query("name", 1, "", 0, 1_000_000)).then((v) => live && setList(v.rows));
    return () => {
      live = false;
    };
  }, [client, changed]);

  const items = useMemo(() => {
    const out: Item[] = [];
    let current = "";
    const counts = new Map<string, number>();
    for (const a of list) counts.set(letterOf(a.name), (counts.get(letterOf(a.name)) ?? 0) + 1);
    for (const a of list) {
      const l = letterOf(a.name);
      if (l !== current) {
        current = l;
        out.push({ kind: "letter", key: `l${l}`, letter: l, n: counts.get(l) ?? 0 });
      }
      const kids = open.get(a.id);
      out.push({ kind: "artist", key: `a${a.id}`, a, open: !!kids });
      if (kids) for (const al of kids) out.push({ kind: "album", key: `b${a.id}-${al.id}`, al, parent: a.id });
    }
    return out;
  }, [list, open]);

  const rowH = useMemo(() => cssPx("--row-sidebar"), [density]); // eslint-disable-line react-hooks/exhaustive-deps
  const ranges = useMemo(() => createRangeStore(8), []);
  const virtualizer = useQuietVirtualizer(
    { count: items.length, getScrollElement: () => scrollRef.current, estimateSize: () => rowH, overscan: 10, scrollMargin: 0 },
    (v) => {
      const vi = v.getVirtualItems();
      ranges.set(vi[0]?.index ?? 0, vi[vi.length - 1]?.index ?? -1, v.options.count);
    },
  );
  useEffect(() => virtualizer.measure(), [rowH, virtualizer]);
  const r = useSyncExternalStore(ranges.subscribe, ranges.get);

  useEffect(() => {
    if (pendingFocus.current < 0) return;
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-tree-index="${pendingFocus.current}"]`);
    if (el) {
      pendingFocus.current = -1;
      el.focus({ preventScroll: true });
    }
  });

  const toggle = async (a: ArtistRow) => {
    if (open.has(a.id)) {
      setOpen((m) => {
        const n = new Map(m);
        n.delete(a.id);
        return n;
      });
      return;
    }
    const kids = await artists.albums(a.id);
    setOpen((m) => new Map(m).set(a.id, kids));
  };
  const focusItem = (i: number, headingIndex?: number) => {
    // letter headings are not focusable: skip them in the direction of travel
    let j = Math.max(0, Math.min(items.length - 1, i));
    const dir = i >= focus ? 1 : -1;
    while (items[j]?.kind === "letter" && j + dir >= 0 && j + dir < items.length) j += dir;
    if (items[j]?.kind === "letter") return;
    setFocus(j);
    pendingFocus.current = j;
    virtualizer.scrollToIndex(headingIndex ?? j, { align: headingIndex === undefined ? "auto" : "start" });
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const it = items[focus];
    const into = isRtl() ? "ArrowLeft" : "ArrowRight";
    const out = isRtl() ? "ArrowRight" : "ArrowLeft";
    if (e.key === "ArrowDown") focusItem(focus + 1);
    else if (e.key === "ArrowUp") focusItem(focus - 1);
    else if (e.key === "Home") focusItem(0);
    else if (e.key === "End") focusItem(items.length - 1);
    else if (e.key === into && it?.kind === "artist") (it.open ? focusItem(focus + 1) : void toggle(it.a));
    else if (e.key === out && it?.kind === "artist" && it.open) void toggle(it.a);
    else if (e.key === out && it?.kind === "album") focusItem(items.findIndex((x) => x.kind === "artist" && x.a.id === it.parent));
    else if (e.key === "Enter" && it?.kind === "artist") navigate("artist", { artistId: it.a.id });
    else if (e.key === "Enter" && it?.kind === "album") navigate("album", { albumId: it.al.id });
    else return;
    e.preventDefault();
  };

  const letters = items.filter((x): x is Extract<Item, { kind: "letter" }> => x.kind === "letter");
  const rows = [];
  for (let i = r.from; i <= r.to && i < items.length; i++) {
    const it = items[i];
    const style = { translate: `0 ${i * rowH}px` };
    if (it.kind === "letter") {
      rows.push(
        <div key={it.key} className="lib-letter tree-vrow t-caption" style={style} aria-hidden>
          {it.letter}
        </div>,
      );
    } else if (it.kind === "artist") {
      const selected = nav.current.page === "artist" && nav.current.artistId === it.a.id;
      rows.push(
        <div
          key={it.key}
          role="treeitem"
          aria-level={1}
          aria-expanded={it.open}
          aria-selected={selected}
          tabIndex={i === focus ? 0 : -1}
          data-tree-index={i}
          className="tree-row tree-vrow"
          style={style}
          onFocus={() => setFocus(i)}
          onClick={() => navigate("artist", { artistId: it.a.id })}
        >
          <button
            type="button"
            className="tree-toggle"
            tabIndex={-1}
            aria-label={it.open ? t("tree.collapse", { name: it.a.name }) : t("tree.expand", { name: it.a.name })}
            onClick={(e) => {
              e.stopPropagation();
              void toggle(it.a);
            }}
          >
            <Icon name={it.open ? "down" : "chev"} size="xs" className={it.open ? "tree-chev" : "tree-chev mirror"} />
          </button>
          <span className="tree-label t-body meta" dir="auto">{it.a.name}</span>
          <span className="tree-count t-tech">{num(it.a.albums)}</span>
        </div>,
      );
    } else {
      const selected = nav.current.page === "album" && nav.current.albumId === it.al.id;
      rows.push(
        <div
          key={it.key}
          role="treeitem"
          aria-level={2}
          aria-selected={selected}
          tabIndex={i === focus ? 0 : -1}
          data-tree-index={i}
          className="tree-row tree-child tree-vrow"
          style={style}
          onFocus={() => setFocus(i)}
          onClick={() => navigate("album", { albumId: it.al.id })}
        >
          <span className="tree-art" aria-hidden>
            <AlbumArtLive id={it.al.id} px={256} />
          </span>
          <span className="tree-label t-body meta" dir="auto">{it.al.title}</span>
          {it.al.year ? <span className="tree-count t-tech">{it.al.year}</span> : null}
        </div>,
      );
    }
  }

  return (
    <>
    <p className="lib-note t-meta">{t("tree.note")}</p>
    <div className="lib-tree-wrap">
      <div ref={scrollRef} className="lib-tree" role="tree" aria-label={t("tree.label")} onKeyDown={onKey}>
        <div className="tree-body" style={{ blockSize: virtualizer.getTotalSize() }}>
          {rows}
        </div>
      </div>
      <nav className="az-rail" aria-label={t("tree.rail")}>
        {letters.map((l) => (
          <button
            key={l.letter}
            type="button"
            className="az-letter t-badge"
            aria-label={t("tree.letter", { letter: l.letter, n: l.n })}
            onClick={() => {
              const i = items.indexOf(l);
              focusItem(i + 1, i);
            }}
          >
            {l.letter}
          </button>
        ))}
      </nav>
    </div>
    </>
  );
}
