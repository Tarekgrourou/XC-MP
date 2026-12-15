// Albums › Split (CR-05): album list on the start side, the current album on the end side (compact header,
// actions, "Open album page ›", tracklist). ↑↓ move the current album, Enter plays it. Both panes scroll on their
// own inside the visible workspace. Below panel-w-min the list drops to cover + title.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { albums, type AlbumDetail } from "../../library/albums";
import { t } from "../../i18n";
import { usePrefs } from "../../prefs/prefs";
import { saveEntry } from "../../shell/nav";
import { Icon } from "../../ui/Icon";
import { createRangeStore, useQuietVirtualizer } from "../../ui/quiet-virtual";
import { AlbumArt } from "./AlbumArt";
import { playAlbum } from "./AlbumActions";
import { AlbumHeader } from "./AlbumHeader";
import { AlbumTracklist } from "./AlbumTracklist";
import { isSelected, selectionKeys, type ViewProps } from "./AlbumsPage";
import { BoxArt, EqBars } from "../../ui/box";

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;

export function AlbumSplit(p: ViewProps) {
  const { data, scrollRef, entry } = p;
  const prefs = usePrefs();
  const view = data?.view ?? null;
  const count = view?.count ?? 0;
  const getAlbum = data?.getAlbum ?? (() => undefined);
  // the current album: from history (located in the view), else the first
  const [cur, setCur] = useState(() => view?.positions[1] ?? 0);
  useEffect(() => {
    if (view) setCur(view.positions[1] ?? 0);
  }, [view]);
  const current = getAlbum(cur);
  useEffect(() => {
    if (current) saveEntry(entry, { splitId: current.id, focus: cur });
  }, [entry, current, cur]);

  // ---------- both panes fill the visible workspace ----------
  const rootRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const sc = scrollRef.current;
    const el = rootRef.current;
    if (!sc || !el) return;
    sc.scrollTop = 0;
    const fit = () => setHeight(Math.max(0, sc.clientHeight - (el.getBoundingClientRect().top - sc.getBoundingClientRect().top) - cssPx("--space-400")));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(sc);
    return () => ro.disconnect();
  }, [scrollRef]);
  const listRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < cssPx("--panel-w-min")));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---------- list ----------
  const rowH = useMemo(() => cssPx("--row-directory"), [prefs.density]); // eslint-disable-line react-hooks/exhaustive-deps
  const ranges = useMemo(() => createRangeStore(1), []);
  const ensureRef = useRef(data?.ensure);
  ensureRef.current = data?.ensure;
  const virtualizer = useQuietVirtualizer(
    { count, getScrollElement: () => listRef.current, estimateSize: () => rowH, overscan: 8, getItemKey: (i) => `s${i}` },
    (v) => {
      const vi = v.getVirtualItems();
      const first = vi[0]?.index ?? 0;
      const last = vi[vi.length - 1]?.index ?? -1;
      ranges.set(first, last, v.options.count);
      if (vi.length) ensureRef.current?.(first - 20, last + 40);
    },
  );
  useEffect(() => virtualizer.measure(), [rowH, virtualizer]);
  useSyncExternalStore(ranges.subscribe, ranges.get);
  // keep the current album in view when the view arrives (history)
  const shown = useRef(false);
  useLayoutEffect(() => {
    if (shown.current || !view || !height) return;
    shown.current = true;
    virtualizer.scrollToIndex(cur, { align: "center" });
  });
  const move = (i: number) => {
    const j = Math.max(0, Math.min(count - 1, i));
    setCur(j);
    virtualizer.scrollToIndex(j, { align: "auto" });
  };
  const page = Math.max(1, Math.floor(height / rowH) - 1);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (selectionKeys(e, p)) return e.preventDefault();
    if (e.key === "ArrowDown") move(cur + 1);
    else if (e.key === "ArrowUp") move(cur - 1);
    else if (e.key === "PageDown") move(cur + page);
    else if (e.key === "PageUp") move(cur - page);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(count - 1);
    else if (e.key === "Enter" && current) p.open(current);
    else if (e.key === " ") p.select(cur, { ctrl: true, shift: e.shiftKey });
    else return;
    e.preventDefault();
  };

  // ---------- detail ----------
  const [detail, setDetail] = useState<AlbumDetail | null>(null);
  const currentId = current?.id ?? -1;
  useEffect(() => {
    if (currentId < 0) return;
    let live = true;
    // a short wait so holding ↓ does not load every album on the way
    const timer = window.setTimeout(() => void albums.detail(currentId).then((d) => live && setDetail(d)), 60);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [currentId, p.artVersion]);
  const openPage = useCallback(() => current && p.open(current), [current, p]);

  return (
    <div ref={rootRef} className="al-split" style={{ blockSize: height || undefined }}>
      <div
        ref={listRef}
        className="al-split-list"
        data-narrow={narrow || undefined}
        role="listbox"
        tabIndex={0}
        aria-label={t("albums.grid.label")}
        aria-multiselectable
        aria-activedescendant={current ? `al-split-${cur}` : undefined}
        onKeyDown={onKey}
      >
        <div className="al-sizer" style={{ blockSize: virtualizer.getTotalSize() }} />
        {virtualizer.getVirtualItems().map((v) => {
          const a = getAlbum(v.index);
          if (!a) return <div key={v.key} className="al-split-row al-split-skel" style={{ transform: `translateY(${v.start}px)` }} aria-hidden />;
          const meta = [a.artist, a.year ? String(a.year) : null].filter(Boolean).join(" · ");
          return (
            <div
              key={v.key}
              id={`al-split-${v.index}`}
              className="al-split-row"
              role="option"
              aria-selected={v.index === cur || isSelected(p.sel, v.index)}
              data-current={v.index === cur || undefined}
              data-playing={a.id === p.playingAlbum || undefined}
              data-box="album"
              data-album-index={v.index}
              style={{ transform: `translateY(${v.start}px)` }}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey) return p.select(v.index, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });
                if (p.sel.all || p.sel.set.size > 0) p.clearSel();
                setCur(v.index);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                p.openCtx({ x: e.clientX, y: e.clientY, a, index: v.index, opener: e.currentTarget });
              }}
            >
              <BoxArt shape="cover" className="al-split-art" active playable={!a.offline} play={() => playAlbum(a, "play")} label={t("album.playAlbum", { title: a.title })}>
                <AlbumArt id={a.id} px={256} version={p.artVersion} />
              </BoxArt>
              <span className="al-split-text">
                <span className="al-split-line">
                  <span className="t-body-strong al-split-title box-title" dir="auto" title={a.title}>
                    {a.title}
                  </span>
                  {a.id === p.playingAlbum ? <EqBars /> : null}
                </span>
                {meta && !narrow ? (
                  <span className="t-meta al-split-meta" dir="auto">
                    {meta}
                  </span>
                ) : null}
              </span>
            </div>
          );
        })}
      </div>
      <section className="al-split-detail" role="region" aria-label={t("albums.split.label")}>
        {detail && detail.id === currentId ? (
          <>
            <AlbumHeader
              album={detail}
              compact
              aside={
                <button type="button" className="al-open t-label" onClick={openPage}>
                  {t("album.openPage")}
                  <Icon name="chev" size="sm" className="mirror" />
                </button>
              }
            />
            <AlbumTracklist album={detail} />
          </>
        ) : (
          <div className="al-preview-skeleton" aria-busy />
        )}
      </section>
    </div>
  );
}
