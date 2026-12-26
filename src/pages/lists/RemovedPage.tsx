// 1.3 CR-30 N6 · Removed from library (E17 `rb`, option A): files the user removed from the library. Nothing is
// deleted: the files stay on disk and scans leave them out, so there is no countdown and no Empty. Band with Restore
// all → Tracks (keyset pages, virtualized) → Albums (albums removed whole, one row each). Restore on hover or focus,
// ⋯ for Restore and Show in folder. Opened from Settings › Library sources and from the notice after a removal.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { num, t, type MessageKey } from "../../i18n";
import { relative } from "../../i18n/relative";
import { library } from "../../library/client";
import { pushInfoToast } from "../../library/player";
import { excluded, removed, type RemovedAlbum, type RemovedPage as Page, type RemovedSort, type RemovedTrack, type RestoreReport } from "../../library/remove";
import { saveEntry, type NavEntry } from "../../shell/nav";
import { confirm } from "../../ui/Confirm";
import { Button, IconButton } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { Menu, useMenu, type MenuAnchor, type MenuEntry } from "../../ui/Menu";
import { createRangeStore, useQuietVirtualizer, useScrollMargin } from "../../ui/quiet-virtual";
import { AlbumArtLive, CoverPlaceholder } from "../albums/AlbumArt";
import { DetailHeader, DetailSection } from "../detail/DetailParts";
import { ToolButton } from "../TableControls";
import "../../ui/tracklist/tracklist.css";
import "./lists.css";

const PAGE = 200;
const SORTS: { key: RemovedSort; label: MessageKey }[] = [
  { key: "recent", label: "rb.sort.recent" },
  { key: "title", label: "rb.sort.title" },
];
/** files Restore did not find in this session: they stay listed and say so */
const gone = new Set<string>();

/** One row of either section. */
interface Item {
  key: string;
  title: string;
  sub: string;
  at: number;
  art: ReactNode;
  restore: () => void;
  reveal?: () => void;
  gone?: boolean;
}

export function RemovedPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const [sort, setSort] = useState<RemovedSort>(entry.tab === "title" ? "title" : "recent");
  const [page, setPage] = useState<Page | null>(null);
  const [rows, setRows] = useState<RemovedTrack[]>([]);
  const [busy, setBusy] = useState(false);
  const loading = useRef<string | null>(null);
  const menu = useMenu();
  useEffect(() => saveEntry(entry, { tab: sort }), [entry, sort]);

  // the page and the first block of Tracks, again after any library change (a restore, a removal elsewhere)
  useEffect(() => {
    let live = true;
    void client.ready
      .then(() => Promise.all([removed.page(sort), removed.tracks(sort, null, PAGE)]))
      .then(([p, r]) => {
        if (!live) return;
        loading.current = null;
        setPage(p);
        setRows(r);
      });
    return () => {
      live = false;
    };
  }, [client, sort, changed]);

  const more = (last: number) => {
    if (!page || rows.length >= page.tracks || last < rows.length - 40) return;
    const after = rows[rows.length - 1]?.path ?? null;
    if (loading.current === after) return;
    loading.current = after;
    void removed.tracks(sort, after, PAGE).then((r) => {
      if (loading.current !== after) return;
      setRows((have) => (have[have.length - 1]?.path === after ? [...have, ...r] : have));
    }, (e) => {
      if (loading.current === after) loading.current = null; // the next scroll asks again
      throw e;
    });
  };

  const run = async (go: () => Promise<RestoreReport>, paths: string[]) => {
    setBusy(true);
    try {
      const r = await go();
      for (const p of paths) gone.delete(p);
      for (const p of r.notFound) gone.add(p);
      pushInfoToast({ text: [r.restored ? t("rm.restored", { n: r.restored }) : "", r.notFound.length ? t("rm.notFound", { n: r.notFound.length }) : ""].filter(Boolean).join(" ") });
    } catch {
      pushInfoToast({ text: t("rm.restoreFailed"), failed: true });
    } finally {
      setBusy(false);
    }
  };
  const restoreAll = async () => {
    if (!page) return;
    const ok = await confirm({ title: t("rm.restoreAll"), body: [t("rm.restoreAll.body", { n: page.total }), t("rm.excluded.body")].join(" "), confirmLabel: t("rm.restore"), cancelLabel: t("src.cancel") });
    if (ok) await run(() => excluded.restore(), []);
  };

  const now = Date.now();
  const trackItem = (r: RemovedTrack): Item => ({
    key: r.path,
    title: r.title,
    sub: [r.artist, r.album].filter(Boolean).join(" · "),
    at: r.at,
    art: r.albumId ? <AlbumArtLive id={r.albumId} px={256} title={r.album ?? undefined} /> : <CoverPlaceholder title={r.album ?? r.title} />,
    restore: () => void run(() => excluded.restore([r.path]), [r.path]),
    reveal: () => void removed.reveal(r.path),
    gone: gone.has(r.path),
  });
  const albumItem = (a: RemovedAlbum): Item => ({
    key: a.key,
    title: a.title,
    sub: [a.artist, t("rb.album.tracks", { n: a.tracks })].filter(Boolean).join(" · "),
    at: a.at,
    art: <CoverPlaceholder title={a.title} />,
    restore: () => void run(() => removed.restoreAlbums([a.key]), []),
  });

  if (!page) return <div className="page ls-page dh-page" aria-busy />;
  const title = t("rb.title");
  const sortLabel = t(SORTS.find((s) => s.key === sort)!.label);
  const entries: MenuEntry[] = SORTS.map((s) => ({ id: s.key, checked: s.key === sort, label: t(s.label), onSelect: () => setSort(s.key) }));
  const sortTool = (
    <>
      <ToolButton onOpen={(el) => menu.openFromButton(el, "end")} expanded={!!menu.state} label={t("artist.sortBy", { key: sortLabel })}>
        <span className="tm-tbtn-val">{t("artist.sortBy", { key: sortLabel })}</span>
      </ToolButton>
      {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={t("artist.sort")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
    </>
  );
  return (
    <div className="page ls-page dh-page">
      <DetailHeader
        art={
          <div className="ls-glyph-tile" aria-hidden>
            <Icon name="trash" size="lg" />
          </div>
        }
        eyebrow={t("rb.eyebrow")}
        title={title}
        meta={[<span key="m">{page.total ? t("rb.meta", { n: page.total }) : t("rb.meta.none")}</span>]}
        actionsLabel={t("ls.actions", { name: title })}
        actions={
          page.total ? (
            <Button variant="primary" icon="undo" size="md" disabled={busy} onClick={() => void restoreAll()}>
              {t("rm.restoreAll")}
            </Button>
          ) : null
        }
      />
      {!page.total ? <p className="t-body ho-muted ls-none">{t("rb.empty")}</p> : null}
      {page.tracks ? (
        <DetailSection id="rb-tracks-h" title={t("ls.sec.tracks")} meta={num(page.tracks)} controls={sortTool}>
          <RemovedRows id="rb-tracks" label={t("ls.sec.tracks")} count={page.tracks} item={(i) => (rows[i] ? trackItem(rows[i]) : undefined)} version={rows} scrollRef={scrollRef} onRange={more} busy={busy} now={now} />
        </DetailSection>
      ) : null}
      {page.albums.length ? (
        <DetailSection id="rb-albums-h" title={t("ls.sec.albums")} meta={num(page.albums.length)} controls={page.tracks ? null : sortTool}>
          <RemovedRows id="rb-albums" label={t("ls.sec.albums")} count={page.albums.length} item={(i) => albumItem(page.albums[i])} version={page} scrollRef={scrollRef} busy={busy} now={now} />
        </DetailSection>
      ) : null}
    </div>
  );
}

/** Virtualized rows on the workspace scroller: cover · title / subline · Removed · Restore (hover, focus) · ⋯. */
function RemovedRows(p: { id: string; label: string; count: number; item: (i: number) => Item | undefined; version: unknown; scrollRef: RefObject<HTMLElement | null>; onRange?: (last: number) => void; busy: boolean; now: number }) {
  const listRef = useRef<HTMLDivElement>(null);
  const scrollMargin = useScrollMargin(listRef, p.scrollRef, [p.count > 0]);
  const ranges = useMemo(() => createRangeStore(20), []);
  const range = useSyncExternalStore(
    (l) => ranges.subscribe(l),
    () => ranges.get(),
  );
  const rowH = useRef(0);
  const v = useQuietVirtualizer(
    { count: p.count, getScrollElement: () => p.scrollRef.current, estimateSize: () => rowH.current || 56, overscan: 12, scrollMargin },
    (inst) => {
      const vi = inst.getVirtualItems();
      ranges.set(vi[0]?.index ?? 0, vi[vi.length - 1]?.index ?? -1, inst.options.count);
      p.onRange?.(vi[vi.length - 1]?.index ?? -1);
    },
  );
  // row height follows density (--tl-h-p3)
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const h = parseFloat(getComputedStyle(el).getPropertyValue("--tl-h-p3"));
    if (h && h !== rowH.current) {
      rowH.current = h;
      v.measure();
    }
  });
  useEffect(() => p.onRange?.(ranges.get().last), [p.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ctx, setCtx] = useState<{ item: Item; at: MenuAnchor; opener: HTMLElement } | null>(null);
  const out: ReactNode[] = [];
  for (let i = range.from; i <= range.to && i < p.count; i++) {
    const it = p.item(i);
    const y = i * (rowH.current || 56);
    out.push(
      <div key={it?.key ?? `s${i}`} role="listitem" className="rb-row" aria-setsize={p.count} aria-posinset={i + 1} style={{ translate: `0 ${y}px` }}>
        {it ? (
          <>
            <span className="tk-cover rb-cover">{it.art}</span>
            <span className="rb-text">
              <span className="t-body rb-title" dir="auto">
                {it.title}
              </span>
              {it.sub ? (
                <span className="t-meta rb-sub" dir="auto">
                  {it.sub}
                </span>
              ) : null}
            </span>
            <span className="t-meta rb-when">
              {it.gone ? (
                <span className="rb-gone">
                  <Icon name="warn" size="xs" />
                  {t("missing.fileNotFound")}
                </span>
              ) : (
                relative(it.at, p.now)
              )}
            </span>
            <Button variant="secondary" size="sm" icon="undo" className="rb-restore" disabled={p.busy} aria-label={t("rm.restoreOne", { name: it.title })} onClick={it.restore}>
              {t("rm.restore")}
            </Button>
            <IconButton icon="more" size="sm" label={t("ctx.label", { name: it.title })} aria-haspopup="menu" onClick={(e) => setCtx({ item: it, at: { rect: e.currentTarget.getBoundingClientRect(), align: "end" }, opener: e.currentTarget })} />
          </>
        ) : null}
      </div>,
    );
  }
  return (
    <div ref={listRef} className="rb-list">
      <div className="rb-head t-label" aria-hidden>
        <span />
        <span>{t("col.title")}</span>
        <span>{t("rb.col.removed")}</span>
      </div>
      <div id={p.id} role="list" aria-label={p.label} className="rb-rows" style={{ blockSize: p.count * (rowH.current || 56) }}>
        {out}
      </div>
      {ctx ? (
        <Menu
          entries={[
            { id: "restore", label: t("rm.restore"), icon: "undo", onSelect: ctx.item.restore, disabled: p.busy },
            ...(ctx.item.reveal ? [{ id: "reveal", label: t("ctx.showInFolder"), icon: "folder" as const, onSelect: ctx.item.reveal }] : []),
          ]}
          anchor={ctx.at}
          label={t("ctx.label", { name: ctx.item.title })}
          onClose={() => setCtx(null)}
          returnFocus={ctx.opener}
        />
      ) : null}
    </div>
  );
}
