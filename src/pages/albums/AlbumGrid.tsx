// A small album card grid (artist discography, Home shelves): fluid columns (min 152), R7 two-zone cards; a click
// toggles the inline preview, a full-width row under the clicked card's row (R7 exception 3); arrows between cards. For short lists only; the Albums page
// uses the virtualized grid.
import { pinMenuEntry } from "../../library/pins";
import { actions } from "../../library/actions";
import { removeAlbumMenuEntries } from "../../library/remove";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { AlbumRow } from "../../library/albums";
import { useArtVersion } from "../../library/albums";
import { navigate } from "../../shell/nav";
import { Menu, type MenuEntry } from "../../ui/Menu";
import { t } from "../../i18n";
import { playAlbum } from "./AlbumActions";
import { Card, type CardHandlers } from "./AlbumCard";
import { AlbumPreview } from "./AlbumPreview";
import "./albums.css";
import { usePlayingAlbum } from "../../library/player";

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
const isRtl = () => document.documentElement.dir === "rtl";

export function albumMenu(a: AlbumRow): MenuEntry[] {
  const off = a.offline;
  return [
    { id: "play", label: t("album.play"), icon: "play", disabled: off, onSelect: () => playAlbum(a, "play") },
    { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: off, onSelect: () => playAlbum(a, "next") },
    { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: off, onSelect: () => playAlbum(a, "queue") },
    playlistMenuEntry(a.tracks, () => actions.groupIds("album", a.id), off),
    pinMenuEntry("album", a.id),
    { kind: "separator", id: "s" },
    { id: "open", label: t("album.open"), icon: "disc", shortcut: "Ctrl ↵", onSelect: () => navigate("album", { albumId: a.id }) },
    { id: "artist", label: t("ctx.goToArtist"), icon: "user", disabled: !a.artistId, onSelect: () => a.artistId && navigate("artist", { artistId: a.artistId }) },
    ...removeAlbumMenuEntries(a),
  ];
}

/** `minVar`: the card minimum width token (152 by default; Home's New in your library uses 140). */
/** `oneRow`: only the albums that fit one row (More by on the album page). */
export function AlbumGrid({ albums: all, label, minVar = "--album-card-min", oneRow = false, subOf }: { albums: AlbumRow[]; label: string; minVar?: string; oneRow?: boolean; subOf?: (a: AlbumRow) => string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [expanded, setExpanded] = useState<{ id: number; index: number } | null>(null);
  const [focus, setFocus] = useState(0);
  const [ctx, setCtx] = useState<{ x: number; y: number; a: AlbumRow; opener: HTMLElement } | null>(null);
  const version = useArtVersion();
  const playingAlbum = usePlayingAlbum();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cols = useMemo(() => {
    const min = cssPx(minVar);
    const gap = cssPx("--space-300");
    return Math.max(1, Math.floor((width + gap) / (min + gap)));
  }, [width, minVar]);
  const albums = oneRow ? all.slice(0, cols) : all;

  const handlers = useRef<CardHandlers>(null as unknown as CardHandlers);
  handlers.current = {
    toggle: (index, a) => setExpanded((e) => (e?.id === a.id ? null : { id: a.id, index })),
    open: (a) => navigate("album", { albumId: a.id }),
    setCtx,
    setFocus,
    play: (a) => playAlbum(a, "play"),
  };
  const focusCard = (i: number) => {
    const j = Math.max(0, Math.min(albums.length - 1, i));
    setFocus(j);
    ref.current?.querySelector<HTMLElement>(`[data-album-index="${j}"]`)?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest(".al-preview")) return;
    const fwd = isRtl() ? "ArrowLeft" : "ArrowRight";
    const back = isRtl() ? "ArrowRight" : "ArrowLeft";
    const a = albums[focus];
    if (e.key === fwd) focusCard(focus + 1);
    else if (e.key === back) focusCard(focus - 1);
    else if (e.key === "ArrowDown") focusCard(focus + cols);
    else if (e.key === "ArrowUp") focusCard(focus - cols);
    else if (e.key === "Enter" && a) (e.ctrlKey || e.metaKey ? navigate("album", { albumId: a.id }) : handlers.current.toggle(focus, a));
    else if (e.key === "Escape" && expanded) setExpanded(null);
    else return;
    e.preventDefault();
  };

  const rows: AlbumRow[][] = [];
  for (let i = 0; i < albums.length; i += cols) rows.push(albums.slice(i, i + cols));
  const previewRow = expanded ? Math.floor(expanded.index / cols) : -1;
  return (
    <div ref={ref} className="al-sgrid" role="grid" aria-label={label} onKeyDown={onKey}>
      {rows.map((row, r) => (
        <div key={r} role="presentation">
          <div role="row" className="al-srow" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {row.map((a, c) => {
              const i = r * cols + c;
              return <Card key={a.id} index={i} a={a} focused={i === focus} expanded={expanded?.id === a.id} handlers={handlers} artVersion={version} sub={subOf?.(a)} mark={a.id === playingAlbum ? "playing" : undefined} />;
            })}
          </div>
          {r === previewRow && expanded ? (
            <div role="row">
              <div role="gridcell" aria-colspan={cols}>
                <AlbumPreview
                  id={expanded.id}
                  onClose={() => {
                    const i = expanded.index;
                    setExpanded(null);
                    focusCard(i);
                  }}
                />
              </div>
            </div>
          ) : null}
        </div>
      ))}
      {ctx ? <Menu entries={albumMenu(ctx.a)} anchor={{ x: ctx.x, y: ctx.y }} label={t("ctx.label", { name: ctx.a.title })} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
    </div>
  );
}
