// XC-RightPanel: Queue · Info · Lyrics. Docked at ≥ 1440, overlay drawer below.
import { rateFromKey, setRating, useRating } from "../library/rating";
import { useFav } from "../library/collections";
import { RatingStars } from "../ui/Rating";
import { AlbumArtLive } from "../pages/albums/AlbumArt";
import { artIdOf } from "../library/albums";
import { albumHeads } from "../library/browse";
import { beginDrag, onDrop } from "../ui/drag";
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { Menu, type MenuAnchor, type MenuEntry } from "../ui/Menu";
import { t as tr, tx, num } from "../i18n";
import { formatBits, formatDate, formatDateTime, formatKbps, formatKhz, formatSize, formatTime } from "../i18n/format";
import { actions, type Properties } from "../library/actions";
import { useQuietVirtualizer, useScrollMargin } from "../ui/quiet-virtual";
import { LyricsTab } from "./LyricsTab";
import { drawnRows, restOf, VIRTUAL_OVER } from "./up-next";
import { playUpNext, RepeatOneNotice, useRowKeys } from "./queue-parts";
import { formatLength } from "../pages/albums/AlbumTracklist";
import { Icon } from "../ui/Icon";
import { Button, IconButton, PanelTabs } from "../ui/controls";
import { CopyPathButton } from "../ui/CopyPath";
import { setPrefs, usePrefs, type PanelTab } from "../prefs/prefs";
import { player, usePlayer, usePosition, useQueue, type QueueView } from "../library/player";
import type { TrackRow } from "../library/types";
import { BoxArt, BoxText, ArtBars } from "../ui/box";
import { usePlayHistory } from "../library/lists";

function ArtPlaceholder({ size }: { size: "xs" | "sm" }) {
  return (
    <span className={`art-ph art-ph-${size}`} aria-hidden>
      <Icon name="note" size={size === "xs" ? "sm" : "md"} />
    </span>
  );
}

/** A6 / B2: the album's artwork from the user's files; the note glyph when the track has no album (missing cover B). */
function Thumb({ artId, size, now }: { artId?: number; size: "xs" | "sm"; now?: boolean }) {
  if (!artId && !now) return <ArtPlaceholder size={size} />;
  return (
    <span className={`art-ph art-ph-${size} art-thumb`}>
      {artId ? <AlbumArtLive id={artId} px={256} /> : <Icon name="note" size="md" />}
      {now ? <ArtBars /> : null}
    </span>
  );
}

function NowPlaying({ cardRef }: { cardRef?: RefObject<HTMLDivElement | null> }) {
  const p = usePlayer();
  const pos = usePosition();
  if (!p.track) {
    return (
      <div className="np-card">
        <ArtPlaceholder size="sm" />
        <div className="np-text">
          <span className="t-meta np-artist">{tr("np.nothing")}</span>
        </div>
      </div>
    );
  }
  return (
    <div ref={cardRef} tabIndex={cardRef ? -1 : undefined} className="np-card" data-live>
      <Thumb artId={artIdOf(p.track)} size="sm" now />
      <div className="np-text">
        {/* a new track is announced; the running time below is not */}
        <span className="t-heading np-title meta" dir="auto" aria-live="polite">{p.track.title}</span>
        {p.track.artist ? <span className="t-meta np-artist meta" dir="auto" aria-live="polite">{[p.track.artist, p.track.album].filter(Boolean).join(" · ")}</span> : null}
        <span className="t-meta np-state">
          <span dir="ltr">{formatTime(pos / 1000)} / {formatTime(p.durationMs / 1000)}</span>
        </span>
      </div>
    </div>
  );
}

/** Queue row, R7 two zones: the cover plays (Up next: moves the entry to the front and skips to it), the text
    selects; double-click plays. A context row jumps to its place in the list. */
function QueueRow({ track, label, style, onRemove, index, keys, tabIndex, onFocus, onContext, onPointerDown, play, selected, onSelect }: { track: TrackRow; label: string; style?: CSSProperties; onRemove?: () => void; index?: number; keys?: string; tabIndex?: number; onFocus?: () => void; onContext?: (e: MouseEvent<HTMLLIElement>) => void; onPointerDown?: (e: PointerEvent<HTMLLIElement>) => void; play?: () => void; selected?: boolean; onSelect?: () => void }) {
  const [hot, setHot] = useState(false);
  const playable = !!play && !track.missing && !track.unsupported && !track.offline;
  return (
    <li
      className="queue-row"
      style={style}
      aria-label={label}
      data-q={index}
      data-drop-index={onRemove ? index : undefined}
      data-box="track"
      data-selected={selected || undefined}
      tabIndex={tabIndex}
      onFocus={onFocus}
      onContextMenu={onContext}
      onPointerDown={onPointerDown}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onDoubleClick={playable ? play : undefined}
      aria-keyshortcuts={keys}
    >
      <BoxArt shape="cover" className="queue-art" active={hot} playable={playable} play={play} label={tr("row.play", { title: track.title })}>
        <Thumb artId={artIdOf(track)} size="xs" />
      </BoxArt>
      <BoxText className="queue-text" onClick={() => onSelect?.()}>
        <span className="t-body meta box-title" dir="auto">{track.title}</span>
        {track.artist ? <span className="t-meta queue-sub meta" dir="auto">{track.artist}</span> : null}
      </BoxText>
      <span className="t-tech queue-time" dir="ltr">{track.durationSec > 0 ? formatTime(track.durationSec) : ""}</span>
      {onRemove ? (
        <span className="queue-tools">
          <IconButton icon="close" label={tr("q.removeItem", { title: track.title })} size="xs" className="queue-remove" tabIndex={-1} onClick={onRemove} />
          <Icon name="grip" size="sm" className="queue-grip" />
        </span>
      ) : null}
    </li>
  );
}

/** Added by you: ↑ ↓ move focus, Alt ↑ / Alt ↓ move the entry (build value, 2026-12-02), Delete removes,
    Shift F10 / menu key / right-click: Move up · Move down · Remove from queue. Focus follows the moved entry.
    M10: over 80 entries only the rows in view are drawn. */
function UpNextList({ tracks, scrollRef }: { tracks: TrackRow[]; scrollRef: RefObject<HTMLElement | null> }) {
  const n = tracks.length;
  const [focus, setFocus] = useState(0);
  const [sel, setSel] = useState(-1);
  const [ctx, setCtx] = useState<{ at: MenuAnchor; i: number; opener: HTMLElement } | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const want = useRef(-1);
  // focus moves to the entry's new place once the queue that holds it arrives (the rows re-mount then)
  const wantFor = useRef<TrackRow[] | null>(null);
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const f = Math.min(focus, n - 1);
  const { density } = usePrefs();
  const rowH = useMemo(() => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--row-queue")) || 0, [density]); // eslint-disable-line react-hooks/exhaustive-deps
  const virtual = n > VIRTUAL_OVER;
  const scrollMargin = useScrollMargin(listRef, scrollRef, [virtual]);
  const [range, setRange] = useState<[number, number]>([0, -1]);
  const virtualizer = useQuietVirtualizer({ count: virtual ? n : 0, getScrollElement: () => scrollRef.current, estimateSize: () => rowH, overscan: 12, scrollMargin }, (v) => {
    const vi = v.getVirtualItems();
    const first = vi[0]?.index ?? 0;
    const last = vi[vi.length - 1]?.index ?? -1;
    setRange((r) => (r[0] === first && r[1] === last ? r : [first, last]));
  });
  useEffect(() => virtualizer.measure(), [rowH, virtualizer]);
  useEffect(() => {
    if (want.current < 0 || tracks === wantFor.current) return;
    listRef.current?.querySelector<HTMLElement>(`[data-q="${want.current}"]`)?.focus();
    want.current = -1;
  });
  const move = (i: number, dir: -1 | 1) => {
    if (i + dir < 0 || i + dir >= n) return;
    want.current = i + dir;
    wantFor.current = tracks;
    setFocus(i + dir);
    void player.moveUpNext(i, dir < 0 ? i - 1 : i + 2);
  };
  const remove = (i: number) => {
    want.current = Math.min(i, n - 2);
    wantFor.current = tracks;
    setFocus(Math.max(0, Math.min(i, n - 2)));
    void player.removeUpNext(i);
  };
  const entries = (i: number): MenuEntry[] => [
    { id: "up", label: tr("queue.moveUp"), shortcut: "Alt ↑", disabled: i === 0, onSelect: () => move(i, -1) },
    { id: "down", label: tr("queue.moveDown"), shortcut: "Alt ↓", disabled: i === n - 1, onSelect: () => move(i, 1) },
    { kind: "separator", id: "s" },
    { id: "remove", label: tr("queue.remove"), icon: "close", shortcut: "Del", destructive: true, onSelect: () => remove(i) },
  ];
  useEffect(
    () =>
      onDrop("upnext", (p, hit) => {
        const from = p.positions?.[0];
        if (from === undefined || hit.index === undefined || hit.index === from || hit.index === from + 1) return;
        want.current = hit.index > from ? hit.index - 1 : hit.index;
        wantFor.current = tracksRef.current;
        setFocus(want.current);
        void player.moveUpNext(from, hit.index);
      }),
    [],
  );
  const onKey = (e: KeyboardEvent<HTMLOListElement>) => {
    const i = Number((document.activeElement as HTMLElement | null)?.dataset.q ?? -1);
    if (i < 0) return;
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) move(i, e.key === "ArrowUp" ? -1 : 1);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const j = Math.max(0, Math.min(n - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
      want.current = j;
      setFocus(j);
    } else if (e.key === "Enter") void playUpNext(i);
    else if (e.key === "Delete" || e.key === "Backspace") remove(i);
    else if (actions.available && rateFromKey(e, [tracks[i]].filter((x) => x && !x.missing && !x.offline))) {
      /* 1–5 / 0 (G2 06: queue rows) */
    } else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      const el = document.activeElement as HTMLElement;
      setCtx({ at: { rect: el.getBoundingClientRect(), align: "end" }, i, opener: el });
    } else return;
    e.preventDefault();
  };
  return (
    <>
      <ol ref={listRef} className="q-list" onKeyDown={onKey} data-drop-list="upnext" data-virtual={virtual || undefined} style={virtual ? { blockSize: n * rowH } : undefined}>
        {drawnRows(n, range[0], range[1], f).map((i) => [tracks[i], i] as const).map(([t, i]) => (
          <QueueRow
            key={`${t.id}-${i}`}
            track={t}
            style={virtual ? { transform: `translateY(${i * rowH}px)` } : undefined}
            index={i}
            keys="Alt+ArrowUp Alt+ArrowDown Delete"
            tabIndex={i === f ? 0 : -1}
            label={tr("q.posUpNext", { title: t.title, i: i + 1, n })}
            onFocus={() => setFocus(i)}
            onPointerDown={(e) => beginDrag(e, () => ({ kind: "rows", list: "upnext", positions: [i], ids: () => [t.id], label: t.title }))}
            onContext={(e) => {
              e.preventDefault();
              setCtx({ at: { x: e.clientX, y: e.clientY }, i, opener: e.currentTarget as HTMLElement });
            }}
            onRemove={() => remove(i)}
            selected={sel === i}
            onSelect={() => setSel(i)}
            play={() => void playUpNext(i)}
          />
        ))}
      </ol>
      {ctx ? <Menu entries={entries(ctx.i)} anchor={ctx.at} label={tracks[ctx.i]?.title ?? ""} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
    </>
  );
}

/** Up next: what is left of the list that plays, at most the 100 tracks the queue sends. ↑ ↓ move, Enter, a double-click
    or the cover plays from there; no reorder or remove (1.4 README, decision 3). */
function RestList({ q }: { q: QueueView }) {
  const rows = q.contextUpcoming;
  const ref = useRef<HTMLOListElement>(null);
  const keys = useRowKeys(ref, rows.length, rows);
  const { discAt } = restOf(q);
  const play = (i: number) => void player.jump(q.contextStart + i, rows[i].id);
  const canPlay = (t: TrackRow) => !t.missing && !t.unsupported && !t.offline;
  return (
    <ol
      ref={ref}
      className="q-list"
      onFocus={keys.onFocus}
      onBlur={keys.onBlur}
      onKeyDown={(e) => {
        if (keys.move(e) || e.key !== "Enter") return;
        e.preventDefault();
        if (rows[keys.f] && canPlay(rows[keys.f])) play(keys.f);
      }}
    >
      {rows.map((t, i) => (
        <Fragment key={`${t.id}-${i}`}>
          {discAt[i] ? (
            <li className="q-disc t-meta">
              <Icon name="disc" size="xs" />
              {tr("album.disc", { n: discAt[i] })}
            </li>
          ) : null}
          <QueueRow
            track={t}
            index={i}
            tabIndex={i === keys.f ? 0 : -1}
            onFocus={() => keys.setFocus(i)}
            label={tr("q.posContext", { title: t.title, context: q.contextName ?? "", i: i + 1 })}
            play={() => play(i)}
          />
        </Fragment>
      ))}
    </ol>
  );
}

/** "3 · 1 h 5 min"; only the count when the length isn't known. */
const countAndLength = (n: number, sec: number | null) => (sec ? `${num(n)} · ${formatLength(sec)}` : num(n));

function QueueTab() {
  const q = useQueue();
  const { track, repeat } = usePlayer();
  const nowRef = useRef<HTMLDivElement>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const history = usePlayHistory(historyOpen);
  const scrollRef = useRef<HTMLDivElement>(null);
  const total = (q?.upNext.length ?? 0) + (q?.contextRemaining ?? 0);
  const mins = Math.round((q?.remainingMs ?? 0) / 60000);
  const rest = q && q.contextName && q.contextRemaining > 0 ? restOf(q) : null;
  return (
    <>
      <div ref={scrollRef} className="rp-scroll" data-drop="queue">
        <h3 className="t-caption q-caption q-now">{tr("q.nowPlaying")}</h3>
        <NowPlaying cardRef={nowRef} />
        <RepeatOneNotice onOff={() => nowRef.current?.focus()} />
        {q && q.upNext.length ? (
          <section className="q-section" aria-labelledby="q-next">
            <div className="q-head">
              <h3 id="q-next" className="t-caption q-caption">{tr("q.addedByYou")}</h3>
              <span className="t-meta q-count">{countAndLength(q.upNext.length, q.upNext.reduce((s, t) => s + t.durationSec, 0))}</span>
              <Button variant="ghost" className="q-action" onClick={() => void player.clearUpNext()}>{tr("q.clear")}</Button>
            </div>
            <p className="t-meta q-note">{tr("q.addedNote")}</p>
            <UpNextList tracks={q.upNext} scrollRef={scrollRef} />
          </section>
        ) : null}
        {q && rest ? (
          <section className="q-section" aria-labelledby="q-from">
            <div className="q-head">
              <h3 id="q-from" className="t-caption q-caption">{tr("q.upNext")}</h3>
              <span className="t-meta q-count q-count-end">{countAndLength(q.contextRemaining, rest.sec)}</span>
            </div>
            <p className="t-meta q-note q-source">
              {tx(rest.album ? "q.restAlbum" : "q.from", { name: <span key="name" className="meta" dir="auto">{q.contextName}</span> })}
              {q.shuffle ? ` · ${tr("q.shuffled")}` : null}
            </p>
            <RestList q={q} />
            {q.contextRemaining > q.contextUpcoming.length ? (
              <p className="t-meta q-note">{tr("q.andMore", { n: q.contextRemaining - q.contextUpcoming.length })}</p>
            ) : null}
          </section>
        ) : null}
        <section className="q-section">
          <button type="button" className="q-head q-toggle" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}>
            <Icon name={historyOpen ? "down" : "chev"} size="xs" className={historyOpen ? undefined : "mirror"} />
            <span className="t-caption q-caption">{tr("q.history")}</span>
            {history ? <span className="t-tech q-count">{num(history.length)}</span> : null}
          </button>
          {historyOpen ? (
            history === null ? null : history.length ? (
              <ol className="q-list">
                {history.map((t, i) => (
                  <QueueRow key={`${t.id}-${i}`} track={t} label={tr("q.played", { title: t.title })} play={() => void player.playIds(history.map((h) => h.id), i, tr("q.history"))} />
                ))}
              </ol>
            ) : (
              <p className="t-meta q-note">{tr("q.historyEmpty")}</p>
            )
          ) : null}
        </section>
      </div>
      <footer className="rp-footer">
        <span className="t-meta rp-footer-meta">
          {track && repeat === "one" ? tr("q.one.waiting") : tr("q.minutes", { n: total, m: mins })}
        </span>
      </footer>
    </>
  );
}

type Fact = [string, string | null | undefined, ("ltr" | "auto")?];

/** XC-MetaFacts · collapsible group (Info panel, B8): label 104 · value, only fields the library has. */
function FactGroup({ title, rows, extra, lead, foot }: { title: string; rows: Fact[]; extra?: React.ReactNode; lead?: React.ReactNode; /** under the list: an action */ foot?: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  const shown = rows.filter(([, v]) => v);
  if (!shown.length && !extra && !lead) return null;
  return (
    <section className="q-section info-group">
      <button type="button" className="q-head q-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? "down" : "chev"} size="xs" className={open ? undefined : "mirror"} />
        <span className="t-caption q-caption">{title}</span>
      </button>
      {open ? (
        <dl className="kv">
          {lead}
          {shown.map(([k, v, dir]) => (
            <div key={k} className="kv-row">
              <dt className="t-meta kv-key">{k}</dt>
              <dd className={`${dir === "ltr" ? "t-tech" : "t-body"} kv-val meta`} dir={dir ?? "auto"}>{v}</dd>
            </div>
          ))}
          {extra}
        </dl>
      ) : null}
      {open ? foot : null}
    </section>
  );
}

/** Listening stats (G2 02, 06; 1.4 CR-39): Rating (Clear only when rated), Loved, Plays, Last played, Added. App data only. */
function StatsGroup({ track, props }: { track: TrackRow; props: Properties | null }) {
  const rating = useRating(track.id, track.rating);
  const fav = useFav("track", track.id, track.favorite);
  const off = !actions.available || track.missing || !!track.offline;
  return (
    <FactGroup
      title={tr("info.grp.stats")}
      lead={
        <div className="kv-row info-rating">
          <dt className="t-meta kv-key">{tr("rating.label")}</dt>
          <dd className="kv-val info-rating-val">
            <RatingStars value={rating} disabled={off} reason={tr("rating.unavailable")} onSet={(v) => void setRating([track.id], v)} />
            {rating && !off ? (
              <button type="button" className="t-meta info-rating-clear" onClick={() => void setRating([track.id], 0)}>
                {tr("rating.clear")}
              </button>
            ) : null}
          </dd>
        </div>
      }
      rows={[
        [tr("info.loved"), tr(fav ? "info.yes" : "info.no")],
        [tr("info.plays"), props ? num(props.plays) : null],
        [tr("info.lastPlayed"), props?.lastPlayed ? formatDateTime(props.lastPlayed) : null],
        [tr("info.added"), props ? formatDate(props.addedAt) : null],
      ]}
    />
  );
}

/** A value with its Copy button (File › Name, Folder). */
function CopyFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="kv-row">
      <dt className="t-meta kv-key">{label}</dt>
      <dd className="t-tech kv-val" dir="ltr">{value}</dd>
      <CopyPathButton path={value} what={label} />
    </div>
  );
}

function InfoTab() {
  const p = usePlayer();
  const t = p.track;
  const [props, setProps] = useState<Properties | null>(null);
  const albumId = t?.albumId;
  useSyncExternalStore(albumHeads.subscribe, albumHeads.getVersion);
  const head = albumId ? albumHeads.get(albumId) : undefined;
  useEffect(() => {
    if (albumId && !head) albumHeads.want([albumId]);
  }, [albumId, head]);
  useEffect(() => {
    setProps(null);
    let live = true;
    if (t) void actions.properties(t.id).then((x) => live && setProps(x)).catch(() => {});
    return () => {
      live = false;
    };
  }, [t?.id]);
  if (!t) {
    return (
      <div className="rp-scroll rp-empty">
        <Icon name="info" size="xl" />
        <p className="t-heading">{tr("np.nothing")}</p>
        <p className="t-body rp-empty-note">{tr("info.empty")}</p>
      </div>
    );
  }
  const f = props;
  const path = f?.path ?? t.path ?? "";
  const cut = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/")) + 1;
  // "D:\\Music", but "D:\\" for a file at the top of the drive
  const folder = path.slice(0, cut).replace(/(?<=[^:])[\\/]$/, "");
  const size = f?.size ?? t.size;
  const disc = t.disc ?? f?.disc;
  const no = t.trackNo ?? f?.trackNo;
  // an album in the library says how many discs it has (on its way at first: no position yet, rather than one that changes)
  const discs = t.albumId ? head?.discs : 1;
  const position = !discs ? null : discs > 1 && disc ? (no ? tr("info.pos.disc", { d: disc, n: no }) : tr("album.disc", { n: disc })) : no ? tr("info.pos.track", { n: no }) : null;
  const contents = head ? [tr("album.tracks", { n: head.tracks }), head.discs > 1 ? tr("info.discs", { n: head.discs }) : "", head.durationMs ? formatLength(head.durationMs / 1000) : ""].filter(Boolean).join(" · ") : null;
  return (
    <div className="rp-scroll">
      <NowPlaying />
      <FactGroup
        title={tr("info.grp.track")}
        rows={[
          [tr("info.title"), t.title],
          [tr("info.artist"), t.artist],
          [tr("info.position"), position],
          [tr("info.duration"), t.durationSec > 0 ? formatTime(t.durationSec) : null, "ltr"],
          [tr("props.genre"), t.genre ?? f?.genre],
        ]}
      />
      <FactGroup
        title={tr("info.grp.album")}
        rows={[
          [tr("info.album"), t.album],
          [tr("props.albumArtist"), f?.albumArtist],
          [tr("info.year"), t.year ? String(t.year) : null, "ltr"],
          [tr("info.contents"), contents],
        ]}
      />
      <FactGroup
        title={tr("info.grp.audio")}
        rows={[
          [tr("props.format"), f?.codec ?? t.format, "ltr"],
          [tr("props.sampleRate"), f?.sampleRate ? formatKhz(f.sampleRate) : null, "ltr"],
          [tr("props.bitDepth"), f?.bitDepth ? formatBits(f.bitDepth) : null, "ltr"],
          [tr("props.bitrate"), f?.bitrate ? formatKbps(f.bitrate) : null, "ltr"],
          [tr("info.plays.through"), p.output?.name],
        ]}
      />
      <FactGroup
        title={tr("info.grp.file")}
        rows={[]}
        extra={
          path ? (
            <>
              <CopyFact label={tr("info.name")} value={path.slice(cut)} />
              {folder ? <CopyFact label={tr("info.folder")} value={folder} /> : null}
              {size ? (
                <div className="kv-row">
                  <dt className="t-meta kv-key">{tr("info.size")}</dt>
                  <dd className="t-tech kv-val" dir="ltr">{formatSize(size)}</dd>
                </div>
              ) : null}
            </>
          ) : null
        }
        foot={
          path && t.id >= 0 ? (
            <Button icon="explorer" className="info-reveal" disabled={!actions.available || t.missing || !!t.offline} onClick={() => void actions.reveal(t.id)}>
              {tr("ctx.showInFolder")}
            </Button>
          ) : null
        }
      />
      {/* not for a file opened from Windows that is not in the library (negative id): no rating, heart or plays */}
      {t.id >= 0 ? <StatsGroup track={t} props={f} /> : null}
    </div>
  );
}

export function RightPanel({ onClose }: { onClose: () => void }) {
  const { panelTab } = usePrefs();
  const q = useQueue();
  const queueCount = (q?.upNext.length ?? 0) + (q?.contextRemaining ?? 0);
  return (
    <>
      <div className="rp-head">
        <PanelTabs<PanelTab>
          label={tr("rp.label")}
          idPrefix="rp"
          value={panelTab}
          onChange={(v) => setPrefs({ panelTab: v })}
          tabs={[
            { value: "queue", label: tr("rp.tab.queue"), icon: "queue", count: queueCount },
            { value: "info", label: tr("rp.tab.info"), icon: "info" },
            { value: "lyrics", label: tr("rp.tab.lyrics"), icon: "lyrics" },
          ]}
        />
        <IconButton icon="close" label={tr("rp.hide")} size="sm" onClick={onClose} />
      </div>
      <div className="rp-body" role="tabpanel" id="rp-panel" aria-labelledby={`rp-tab-${panelTab}`}>
        {panelTab === "queue" ? <QueueTab /> : panelTab === "info" ? <InfoTab /> : <LyricsTab />}
      </div>
    </>
  );
}
