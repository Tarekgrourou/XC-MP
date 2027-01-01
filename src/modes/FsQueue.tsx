// Full-screen player · queue (1.4 CR-49): the Repeat one notice, Added by you and Up next, in the panel's order. Every row is
// a button; ↑ ↓ go through both lists as one. No history, disc headings or reorder: those are the panel's.
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { formatTime } from "../i18n/format";
import { artIdOf } from "../library/albums";
import { player, usePlayer, useQueue } from "../library/player";
import type { TrackRow } from "../library/types";
import { AlbumArtLive, CoverPlaceholder } from "../pages/albums/AlbumArt";
import { playUpNext, RepeatOneNotice, useRowKeys } from "../shell/queue-parts";
import { drawnRows, VIRTUAL_OVER } from "../shell/up-next";
import { useQuietVirtualizer, useScrollMargin } from "../ui/quiet-virtual";

const NONE: TrackRow[] = [];

function Row({ track, label, at, stop, onFocus, play }: { track: TrackRow; label: string; at: number; stop: boolean; onFocus: () => void; play: () => void }) {
  const can = !track.missing && !track.unsupported && !track.offline;
  const art = artIdOf(track);
  return (
    <button type="button" className="fs-queue-row" aria-label={label} aria-disabled={!can || undefined} data-q={at} tabIndex={stop ? 0 : -1} onFocus={onFocus} onClick={can ? play : undefined}>
      {art ? <AlbumArtLive id={art} px={256} className="fs-queue-art" /> : <span className="fs-queue-art"><CoverPlaceholder /></span>}
      <span className="fs-queue-text">
        <span className="t-heading fs-ellipsis" dir="auto">{track.title}</span>
        {track.artist ? <span className="t-body fs-muted fs-ellipsis" dir="auto">{track.artist}</span> : null}
      </span>
      <span className="t-tech fs-muted" dir="ltr">{track.durationSec > 0 ? formatTime(track.durationSec) : ""}</span>
    </button>
  );
}

/** `onLost`: the last row was played or the notice went away, so the focus needs another place in the dialog. */
export function FsQueue({ onLost }: { onLost: () => void }) {
  const q = useQueue();
  const { track, repeat } = usePlayer();
  const added = q?.upNext ?? NONE;
  const next = q?.contextName ? q.contextUpcoming : NONE;
  const scrollRef = useRef<HTMLDivElement>(null);
  const addedRef = useRef<HTMLOListElement>(null);
  const keys = useRowKeys(scrollRef, added.length + next.length, q, onLost);

  // a long Added by you draws only the rows in view, like the panel
  const virtual = added.length > VIRTUAL_OVER;
  const [pitch, setPitch] = useState(0);
  const [range, setRange] = useState<[number, number]>([0, -1]);
  const margin = useScrollMargin(addedRef, scrollRef, [virtual]);
  const virtualizer = useQuietVirtualizer({ count: virtual ? added.length : 0, getScrollElement: () => scrollRef.current, estimateSize: () => pitch, overscan: 12, scrollMargin: margin }, (v) => {
    const vi = v.getVirtualItems();
    const [first, last] = [vi[0]?.index ?? 0, vi[vi.length - 1]?.index ?? -1];
    setRange((r) => (r[0] === first && r[1] === last ? r : [first, last]));
  });
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    setPitch(Number.parseFloat(css.getPropertyValue("--fs-queue-row-h")) + Number.parseFloat(css.getPropertyValue("--space-100")));
  }, []);
  useEffect(() => virtualizer.measure(), [pitch, virtualizer]);

  const more = (q?.contextName ? q.contextRemaining : 0) - next.length;
  return (
    <div className="fs-side fs-queue">
      <div ref={scrollRef} className="fs-queue-scroll" onKeyDown={keys.move} onFocus={keys.onFocus} onBlur={keys.onBlur}>
        <RepeatOneNotice onOff={onLost} />
        {added.length ? (
          <section aria-labelledby="fsq-added">
            <h2 id="fsq-added" className="t-caption fs-side-title">{t("q.addedByYou")}</h2>
            <ol ref={addedRef} className="fs-queue-list" data-virtual={virtual || undefined} style={virtual ? { blockSize: added.length * pitch } : undefined}>
              {drawnRows(added.length, range[0], range[1], keys.f).map((i) => (
                <li key={`${added[i].id}-${i}`} style={virtual ? { transform: `translateY(${i * pitch}px)` } : undefined}>
                  <Row track={added[i]} at={i} stop={i === keys.f} onFocus={() => keys.setFocus(i)} label={t("q.posUpNext", { title: added[i].title, i: i + 1, n: added.length })} play={() => void playUpNext(i)} />
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {q && next.length ? (
          <section aria-labelledby="fsq-next">
            <h2 id="fsq-next" className="t-caption fs-side-title">{t("q.upNext")}</h2>
            <ol className="fs-queue-list">
              {next.map((r, i) => {
                const at = added.length + i;
                return (
                  <li key={`${r.id}-${i}`}>
                    <Row track={r} at={at} stop={at === keys.f} onFocus={() => keys.setFocus(at)} label={t("q.posContext", { title: r.title, context: q.contextName ?? "", i: i + 1 })} play={() => void player.jump(q.contextStart + i, r.id)} />
                  </li>
                );
              })}
            </ol>
            {more > 0 ? <p className="t-body fs-muted fs-queue-note">{t("q.andMore", { n: more })}</p> : null}
          </section>
        ) : null}
        {q && !added.length && !next.length && !(track && repeat === "one") ? <p className="t-body fs-muted fs-queue-note">{t("fs.queue.end")}</p> : null}
      </div>
    </div>
  );
}
