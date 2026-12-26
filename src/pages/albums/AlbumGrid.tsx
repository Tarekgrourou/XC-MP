// A small album card grid on the R4 Shelf (More by, Discography, Home rows): stretching columns (min 152, the last
// card ends at the section action), R7 two-zone cards; a click
// toggles the inline preview, a full-width row under the clicked card's row (R7 exception 3); arrows between cards. For short lists only; the Albums page
// uses the virtualized grid.
import { pinMenuEntry } from "../../library/pins";
import { actions } from "../../library/actions";
import { removeAlbumMenuEntries } from "../../library/remove";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ShelfMore, ShelfRow, shelfShown, useShelfGeometry } from "../../ui/Shelf";
import type { AlbumRow } from "../../library/albums";
import { useArtVersion } from "../../library/albums";
import { drawerIn, drawerOf, setDrawer } from "../../shell/drawer";
import { navigate } from "../../shell/nav";
import { Menu, type MenuEntry } from "../../ui/Menu";
import { t } from "../../i18n";
import { playAlbum } from "./AlbumActions";
import { Card, type CardHandlers } from "./AlbumCard";
import { AlbumPreview } from "./AlbumPreview";
import "./albums.css";
import { usePlayingAlbum } from "../../library/player";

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

/** `oneRow`: one shelf row (More by, Home rows); with `more`, "+N more" takes the last column when they don't fit.
    `total`: the full count behind `albums` (the "+N" counts from it). Without `oneRow` the shelf wraps (Discography).
    `drawer`: the page remembers the open album under this key (T2); without it the drawer closes with the page. */
export function AlbumGrid({ albums: all, label, oneRow = false, subOf, more, total, drawer }: { drawer?: string; albums: AlbumRow[]; label: string; oneRow?: boolean; subOf?: (a: AlbumRow) => string; more?: { unit?: (n: number) => string; onOpen: () => void }; total?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [openId, setOpenId] = useState<number | null>(() => (drawer === undefined ? null : (drawerOf(drawer)?.id ?? null)));
  const byUser = useRef(false); // opened by a click or Enter here, not found open: only then it takes the focus
  const setExpanded = (id: number | null) => {
    byUser.current = true;
    if (drawer !== undefined) setDrawer(drawer, id);
    setOpenId(id);
  };
  const [focus, setFocus] = useState(0);
  const [ctx, setCtx] = useState<{ x: number; y: number; a: AlbumRow; opener: HTMLElement } | null>(null);
  const version = useArtVersion();
  const playingAlbum = usePlayingAlbum();
  const { cols } = useShelfGeometry(ref);
  const count = total ?? all.length;
  const shown = oneRow ? shelfShown(count, cols, !!more) : all.length;
  const albums = all.slice(0, shown);
  // by id, so a new order keeps the drawer under its album; one that left the list closes it
  const at = openId === null ? -1 : all.findIndex((a) => a.id === openId);
  const expanded = openId !== null && at >= 0 && at < shown ? { id: openId, index: at } : null;
  useEffect(() => {
    if (drawer !== undefined) drawerIn(drawer, all.map((a) => a.id));
    if (openId !== null && at < 0) setOpenId(null);
  }, [drawer, all, openId, at]);
  const rest = oneRow && more && count > shown ? count - shown : 0;

  const handlers = useRef<CardHandlers>(null as unknown as CardHandlers);
  handlers.current = {
    toggle: (_index, a) => setExpanded(expanded?.id === a.id ? null : a.id),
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
          <ShelfRow cols={cols} className="al-srow">
            {row.map((a, c) => {
              const i = r * cols + c;
              return <Card key={a.id} index={i} a={a} focused={i === focus} expanded={expanded?.id === a.id} handlers={handlers} artVersion={version} sub={subOf?.(a)} mark={a.id === playingAlbum ? "playing" : undefined} />;
            })}
            {rest && r === rows.length - 1 && more ? (
              <div role="gridcell">
                <ShelfMore n={rest} unit={more.unit?.(rest)} onOpen={more.onOpen} />
              </div>
            ) : null}
          </ShelfRow>
          {r === previewRow && expanded ? (
            <div role="row">
              <div role="gridcell" aria-colspan={cols}>
                <AlbumPreview
                  id={expanded.id}
                  drawer={drawer}
                  takeFocus={byUser.current}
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
