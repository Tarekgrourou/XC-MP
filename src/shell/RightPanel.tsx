// XC-RightPanel: Queue · Info · Lyrics. Docked at ≥ 1440, overlay drawer below.
import { rateFromKey, setRating, useRating } from "../library/rating";
import { useFav } from "../library/collections";
import { RatingStars } from "../ui/Rating";
import { AlbumArtLive } from "../pages/albums/AlbumArt";
import { artIdOf } from "../library/albums";
import { beginDrag, onDrop } from "../ui/drag";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { Menu, type MenuAnchor, type MenuEntry } from "../ui/Menu";
import { t as tr, num } from "../i18n";
import { formatBits, formatDate, formatDateTime, formatKbps, formatKhz } from "../i18n/format";
import { actions, type Properties } from "../library/actions";
import { useQuietVirtualizer, useScrollMargin } from "../ui/quiet-virtual";
import { LyricsTab } from "./LyricsTab";
import { drawnRows, VIRTUAL_OVER } from "./up-next";
import { Icon } from "../ui/Icon";
import { Button, IconButton, PanelTabs } from "../ui/controls";
import { setPrefs, usePrefs, type PanelTab } from "../prefs/prefs";
import { player, usePlayer, usePosition, useQueue } from "../library/player";
import type { TrackRow } from "../library/types";
import { BoxArt, BoxText, EqBars } from "../ui/box";
import { usePlayHistory } from "../library/lists";
import {
  CONTEXT_NAME,
  FROM_CONTEXT,
  NOW_PLAYING,
  UP_NEXT,
  formatLabel,
  formatTime,
  type MockTrack,
} from "../mock/library";

function ArtPlaceholder({ size }: { size: "xs" | "sm" }) {
  return (
    <span className={`art-ph art-ph-${size}`} aria-hidden>
      <Icon name="note" size={size === "xs" ? "sm" : "md"} />
    </span>
  );
}

/** A6 / B2: the album's artwork from the user's files; the note glyph when the track has no album (missing cover B). */
function Thumb({ artId, size }: { artId?: number; size: "xs" | "sm" }) {
  if (!artId) return <ArtPlaceholder size={size} />;
  return (
    <span className={`art-ph art-ph-${size} art-thumb`} aria-hidden>
      <AlbumArtLive id={artId} px={256} />
    </span>
  );
}

function NowPlayingCard() {
  return (
    <div className="np-card" aria-live="polite">
      <ArtPlaceholder size="sm" />
      <div className="np-text">
        <span className="t-heading np-title meta" dir="auto">{NOW_PLAYING.title}</span>
        <span className="t-meta np-artist meta" dir="auto">{NOW_PLAYING.artist}</span>
        <span className="t-meta np-state">
          <Icon name="pause" size="xs" />
          {tr("np.paused")} · <span dir="ltr">0:00 / {formatTime(NOW_PLAYING.durationSec)}</span>
        </span>
      </div>
    </div>
  );
}

function QueueRow({ track, position, of, from }: { track: MockTrack; position: number; of?: number; from?: string }) {
  const label = from
    ? tr("q.posContext", { title: track.title, context: from, i: position })
    : tr("q.posUpNext", { title: track.title, i: position, n: of ?? 0 });
  return (
    <li className="queue-row" aria-label={label}>
      <ArtPlaceholder size="xs" />
      <div className="queue-text">
        <span className="t-body meta" dir="auto">{track.title}</span>
        <span className="t-meta queue-sub meta" dir="auto">{track.artist}</span>
      </div>
      <span className="t-tech queue-time" dir="ltr">{formatTime(track.durationSec)}</span>
    </li>
  );
}

function QueueTab() {
  const [historyOpen, setHistoryOpen] = useState(false);
  return (
    <>
      <div className="rp-scroll">
        <NowPlayingCard />
        <section className="q-section" aria-labelledby="q-next">
          <div className="q-head">
            <h3 id="q-next" className="t-caption q-caption">{tr("q.upNext")}</h3>
            <span className="t-tech q-count">{UP_NEXT.length}</span>
            <Button variant="ghost" className="q-action">{tr("q.clear")}</Button>
          </div>
          <p className="t-meta q-note">{tr("q.addedBefore", { context: CONTEXT_NAME })}</p>
          <ol className="q-list">
            {UP_NEXT.map((t, i) => (
              <QueueRow key={t.id} track={t} position={i + 1} of={UP_NEXT.length} />
            ))}
          </ol>
        </section>
        <section className="q-section" aria-labelledby="q-from">
          <div className="q-head">
            <h3 id="q-from" className="t-caption q-caption">{tr("q.thenFrom")}</h3>
            <span className="t-tech q-count">{FROM_CONTEXT.length}</span>
          </div>
          <p className="t-meta q-note q-context">
            <Icon name="disc" size="sm" />
            <span dir="auto">{CONTEXT_NAME}</span>
          </p>
          <ol className="q-list">
            {FROM_CONTEXT.map((t, i) => (
              <QueueRow key={t.id} track={t} position={i + 1} from={CONTEXT_NAME} />
            ))}
          </ol>
        </section>
        <section className="q-section">
          <button type="button" className="q-head q-toggle" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}>
            <Icon name={historyOpen ? "down" : "chev"} size="xs" className={historyOpen ? undefined : "mirror"} />
            <span className="t-caption q-caption">{tr("q.history")}</span>
            <span className="t-tech q-count">0</span>
          </button>
          {historyOpen ? <p className="t-meta q-note">{tr("q.historyEmpty")}</p> : null}
        </section>
      </div>
      <footer className="rp-footer">
        <Button variant="secondary" icon="plus">{tr("q.save")}</Button>
        <span className="t-meta rp-footer-meta">
          {tr("q.minutes", { n: UP_NEXT.length + FROM_CONTEXT.length, m: Math.round([...UP_NEXT, ...FROM_CONTEXT].reduce((s, t) => s + t.durationSec, 0) / 60) })}
        </span>
        <IconButton icon="more" label={tr("q.more")} size="sm" />
      </footer>
    </>
  );
}

// ---------- live queue (Rust engine) ----------

function LiveNowPlaying() {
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
    <div className="np-card" data-live aria-live="polite">
      <Thumb artId={artIdOf(p.track)} size="sm" />
      <div className="np-text">
        <span className="t-heading np-title meta" dir="auto">{p.track.title}</span>
        {p.track.artist ? <span className="t-meta np-artist meta" dir="auto">{[p.track.artist, p.track.album].filter(Boolean).join(" · ")}</span> : null}
        <span className="t-meta np-state">
          <EqBars paused={p.state !== "playing"} />
          <span dir="ltr">{formatTime(pos / 1000)} / {formatTime(p.durationMs / 1000)}</span>
        </span>
      </div>
    </div>
  );
}

/** Queue row, R7 two zones: the cover plays (Up next: moves the entry to the front and skips to it), the text
    selects; double-click plays. A context row jumps to its place in the list. */
function LiveRow({ track, label, style, onRemove, index, tabIndex, onFocus, onContext, onPointerDown, play, selected, onSelect }: { track: TrackRow; label: string; style?: CSSProperties; onRemove?: () => void; index?: number; tabIndex?: number; onFocus?: () => void; onContext?: (e: MouseEvent<HTMLLIElement>) => void; onPointerDown?: (e: PointerEvent<HTMLLIElement>) => void; play?: () => void; selected?: boolean; onSelect?: () => void }) {
  const [hot, setHot] = useState(false);
  const playable = !!play && !track.missing && !track.unsupported && !track.offline;
  return (
    <li
      className="queue-row"
      style={style}
      aria-label={label}
      data-q={index}
      data-drop-index={index}
      data-box="track"
      data-selected={selected || undefined}
      tabIndex={tabIndex}
      onFocus={onFocus}
      onContextMenu={onContext}
      onPointerDown={onPointerDown}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onDoubleClick={playable ? play : undefined}
      aria-keyshortcuts={index !== undefined ? "Alt+ArrowUp Alt+ArrowDown Delete" : undefined}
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

/** Play an Up next entry now: move it to the front, then skip to it (no queue jump command yet). */
async function playUpNext(i: number) {
  if (!player.available) return;
  if (i > 0) await player.moveUpNext(i, 0);
  await player.next();
  await player.resume();
}

/** Up next ("Added by you"): ↑ ↓ move focus, Alt ↑ / Alt ↓ move the entry (build value, 2026-12-02), Delete removes,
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
          <LiveRow
            key={`${t.id}-${i}`}
            track={t}
            style={virtual ? { transform: `translateY(${i * rowH}px)` } : undefined}
            index={i}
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

function LiveQueueTab() {
  const q = useQueue();
  const [historyOpen, setHistoryOpen] = useState(false);
  const history = usePlayHistory(historyOpen);
  const scrollRef = useRef<HTMLDivElement>(null);
  const total = (q?.upNext.length ?? 0) + (q?.contextRemaining ?? 0);
  const mins = Math.round((q?.remainingMs ?? 0) / 60000);
  return (
    <>
      <div ref={scrollRef} className="rp-scroll" data-drop="queue">
        <h3 className="t-caption q-caption q-now">{tr("q.nowPlaying")}</h3>
        <LiveNowPlaying />
        {q && q.upNext.length ? (
          <section className="q-section" aria-labelledby="q-next">
            <div className="q-head">
              <h3 id="q-next" className="t-caption q-caption">{tr("q.upNext")}</h3>
              <span className="t-tech q-count">{num(q.upNext.length)}</span>
              <Button variant="ghost" className="q-action" onClick={() => void player.clearUpNext()}>{tr("q.clear")}</Button>
            </div>
            <p className="t-meta q-note">{q.contextName ? tr("q.addedBefore", { context: q.contextName }) : tr("q.addedByYou")}</p>
            <UpNextList tracks={q.upNext} scrollRef={scrollRef} />
          </section>
        ) : null}
        {q && q.contextName && q.contextRemaining > 0 ? (
          <section className="q-section" aria-labelledby="q-from">
            <div className="q-head">
              <h3 id="q-from" className="t-caption q-caption">{tr("q.thenFrom")}</h3>
              <span className="t-meta q-from-name meta" dir="auto">{q.contextName}</span>
            </div>
            <ol className="q-list">
              {q.contextUpcoming.map((t, i) => (
                <LiveRow key={`${t.id}-${i}`} track={t} label={tr("q.posContext", { title: t.title, context: q.contextName ?? "", i: i + 1 })} play={() => void player.jump(q.contextStart + i, t.id)} />
              ))}
            </ol>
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
                  <LiveRow key={`${t.id}-${i}`} track={t} label={tr("q.played", { title: t.title })} play={() => void player.playIds(history.map((h) => h.id), i, tr("q.history"))} />
                ))}
              </ol>
            ) : (
              <p className="t-meta q-note">{tr("q.historyEmpty")}</p>
            )
          ) : null}
        </section>
      </div>
      <footer className="rp-footer">
        <Button variant="secondary" icon="plus" disabled>{tr("q.save")}</Button>
        <span className="t-meta rp-footer-meta">
          {tr("q.minutes", { n: total, m: mins })}
        </span>
        <IconButton icon="more" label={tr("q.more")} size="sm" />
      </footer>
    </>
  );
}

type Fact = [string, string | null | undefined, ("ltr" | "auto")?];

/** XC-MetaFacts · collapsible group (Info panel, B8): label 104 · value, only fields the library has. */
function FactGroup({ title, rows, extra, lead }: { title: string; rows: Fact[]; extra?: React.ReactNode; lead?: React.ReactNode }) {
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
    </section>
  );
}

/** 1.1 (G2 02, 06): "Your library" first: Rating (Clear only when rated), Favorite, Plays, Added. App data only. */
function LibraryGroup({ track, props }: { track: TrackRow; props: Properties | null }) {
  const rating = useRating(track.id, track.rating);
  const fav = useFav("track", track.id, track.favorite);
  const off = !actions.available || track.missing || !!track.offline;
  const plays = props ? (props.lastPlayed ? tr("info.playsLast", { n: num(props.plays), when: formatDateTime(props.lastPlayed) }) : num(props.plays)) : null;
  return (
    <FactGroup
      title={tr("info.grp.library")}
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
        [tr("info.favorite"), tr(fav ? "info.yes" : "info.no")],
        [tr("info.plays"), plays],
        [tr("info.added"), props ? formatDate(props.addedAt) : null],
      ]}
    />
  );
}

function CopyPath({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(id);
  }, [copied]);
  return (
    <div className="kv-row info-path">
      <dt className="t-meta kv-key">{tr("props.path")}</dt>
      <dd className="t-tech kv-val info-path-val" dir="ltr">{path}</dd>
      <IconButton
        icon={copied ? "check" : "dup"}
        label={tr(copied ? "info.copied" : "info.copyPath")}
        size="xs"
        onClick={() => void navigator.clipboard.writeText(path).then(() => setCopied(true))}
      />
    </div>
  );
}

function LiveInfoTab() {
  const p = usePlayer();
  const t = p.track;
  const [props, setProps] = useState<Properties | null>(null);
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
  return (
    <div className="rp-scroll">
      <LiveNowPlaying />
      {/* not for a file opened from Windows that is not in the library (negative id): no rating, heart or plays */}
      {t.id >= 0 ? <LibraryGroup track={t} props={f} /> : null}
      <FactGroup
        title={tr("info.grp.track")}
        rows={[
          [tr("info.title"), t.title],
          [tr("info.artist"), t.artist],
          [tr("info.album"), t.album],
          [tr("props.albumArtist"), f?.albumArtist && f.albumArtist !== t.artist ? f.albumArtist : null],
          [tr("props.disc"), f?.disc ? num(f.disc) : null, "ltr"],
          [tr("props.track"), f?.trackNo ? num(f.trackNo) : null, "ltr"],
          [tr("info.duration"), t.durationSec > 0 ? formatTime(t.durationSec) : null, "ltr"],
          [tr("info.year"), t.year ? String(t.year) : null, "ltr"],
          [tr("props.genre"), t.genre ?? f?.genre],
        ]}
      />
      <FactGroup
        title={tr("info.grp.source")}
        rows={[
          [tr("props.format"), f?.codec ?? t.format, "ltr"],
          [tr("props.sampleRate"), f?.sampleRate ? formatKhz(f.sampleRate) : null, "ltr"],
          [tr("props.bitDepth"), f?.bitDepth ? formatBits(f.bitDepth) : null, "ltr"],
          [tr("props.bitrate"), f?.bitrate ? formatKbps(f.bitrate) : null, "ltr"],
        ]}
      />
      <FactGroup title={tr("props.file")} rows={[]} extra={f?.path ? <CopyPath path={f.path} /> : null} />
      <FactGroup title={tr("info.output")} rows={[[tr("info.output"), p.output?.name]]} />
    </div>
  );
}

function InfoTab() {
  const t = NOW_PLAYING;
  const f = t.format;
  // Show only metadata the library has: absent fields are dropped, never "Unknown".
  const rows: [string, string | undefined, boolean?][] = [
    [tr("info.title"), t.title],
    [tr("info.artist"), t.artist],
    [tr("info.album"), t.album],
    [tr("info.duration"), formatTime(t.durationSec), true],
    [tr("info.format"), formatLabel(f), true],
    [tr("info.sampleRate"), f?.sampleRateKhz ? `${f.sampleRateKhz} kHz` : undefined, true],
    [tr("info.bitDepth"), f?.bitDepth ? formatBits(f.bitDepth) : undefined, true],
  ];
  return (
    <div className="rp-scroll">
      <NowPlayingCard />
      <dl className="kv">
        {rows
          .filter(([, v]) => v)
          .map(([k, v, tech]) => (
            <div key={k} className="kv-row">
              <dt className="t-meta kv-key">{k}</dt>
              <dd className={`${tech ? "t-tech" : "t-body"} kv-val meta`} dir={tech ? "ltr" : "auto"}>{v}</dd>
            </div>
          ))}
      </dl>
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
            { value: "queue", label: tr("rp.tab.queue"), icon: "queue", count: player.available ? queueCount : UP_NEXT.length + FROM_CONTEXT.length },
            { value: "info", label: tr("rp.tab.info"), icon: "info" },
            { value: "lyrics", label: tr("rp.tab.lyrics"), icon: "lyrics" },
          ]}
        />
        <IconButton icon="close" label={tr("rp.hide")} size="sm" onClick={onClose} />
      </div>
      <div className="rp-body" role="tabpanel" id="rp-panel" aria-labelledby={`rp-tab-${panelTab}`}>
        {panelTab === "queue" ? (player.available ? <LiveQueueTab /> : <QueueTab />) : panelTab === "info" ? (player.available ? <LiveInfoTab /> : <InfoTab />) : <LyricsTab />}
      </div>
    </>
  );
}
