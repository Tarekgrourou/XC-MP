// XC-RightPanel: Queue · Info · Lyrics. Docked at ≥ 1440, overlay drawer below.
import { useState } from "react";
import { Icon } from "../ui/Icon";
import { Button, IconButton, Tabs } from "../ui/controls";
import { setPrefs, usePrefs, type PanelTab } from "../prefs/prefs";
import { player, usePlayer, usePosition, useQueue } from "../library/player";
import type { TrackRow } from "../library/types";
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
      <Icon name="disc" size={size === "xs" ? "sm" : "lg"} />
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
          Paused · <span dir="ltr">0:00 / {formatTime(NOW_PLAYING.durationSec)}</span>
        </span>
      </div>
    </div>
  );
}

function QueueRow({ track, position, of, from }: { track: MockTrack; position: number; of?: number; from?: string }) {
  const label = from
    ? `${track.title} by ${track.artist}, from ${from}, position ${position}`
    : `${track.title} by ${track.artist}, Up next position ${position} of ${of}`;
  return (
    <li className="queue-row" aria-label={label}>
      <Icon name="grip" size="md" className="queue-grip" />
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
            <h3 id="q-next" className="t-caption q-caption">Up next</h3>
            <span className="t-tech q-count">{UP_NEXT.length}</span>
            <Button variant="ghost" className="q-action">Clear</Button>
          </div>
          <p className="t-meta q-note">Added by you · plays before the rest of {CONTEXT_NAME}</p>
          <ol className="q-list">
            {UP_NEXT.map((t, i) => (
              <QueueRow key={t.id} track={t} position={i + 1} of={UP_NEXT.length} />
            ))}
          </ol>
        </section>
        <section className="q-section" aria-labelledby="q-from">
          <div className="q-head">
            <h3 id="q-from" className="t-caption q-caption">Then from</h3>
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
            <span className="t-caption q-caption">History</span>
            <span className="t-tech q-count">0</span>
          </button>
          {historyOpen ? <p className="t-meta q-note">Nothing played yet in this session.</p> : null}
        </section>
      </div>
      <footer className="rp-footer">
        <Button variant="secondary" icon="plus">Save as playlist</Button>
        <span className="t-meta rp-footer-meta">
          {UP_NEXT.length + FROM_CONTEXT.length} tracks · {Math.round([...UP_NEXT, ...FROM_CONTEXT].reduce((s, t) => s + t.durationSec, 0) / 60)} min
        </span>
        <IconButton icon="more" label="More queue actions" size="sm" />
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
          <span className="t-meta np-artist">Nothing playing</span>
        </div>
      </div>
    );
  }
  return (
    <div className="np-card" aria-live="polite">
      <ArtPlaceholder size="sm" />
      <div className="np-text">
        <span className="t-heading np-title meta" dir="auto">{p.track.title}</span>
        {p.track.artist ? <span className="t-meta np-artist meta" dir="auto">{p.track.artist}</span> : null}
        <span className="t-meta np-state">
          <Icon name={p.state === "playing" ? "play" : "pause"} size="xs" />
          {p.state === "playing" ? "Playing" : "Paused"} · <span dir="ltr">{formatTime(pos / 1000)} / {formatTime(p.durationMs / 1000)}</span>
        </span>
      </div>
    </div>
  );
}

function LiveRow({ track, label, onRemove }: { track: TrackRow; label: string; onRemove?: () => void }) {
  return (
    <li className="queue-row" aria-label={label}>
      <Icon name="grip" size="md" className="queue-grip" />
      <ArtPlaceholder size="xs" />
      <div className="queue-text">
        <span className="t-body meta" dir="auto">{track.title}</span>
        {track.artist ? <span className="t-meta queue-sub meta" dir="auto">{track.artist}</span> : null}
      </div>
      {onRemove ? <IconButton icon="close" label={`Remove ${track.title} from the queue`} size="xs" className="queue-remove" onClick={onRemove} /> : null}
      <span className="t-tech queue-time" dir="ltr">{track.durationSec > 0 ? formatTime(track.durationSec) : ""}</span>
    </li>
  );
}

function LiveQueueTab() {
  const q = useQueue();
  const [historyOpen, setHistoryOpen] = useState(false);
  const total = (q?.upNext.length ?? 0) + (q?.contextRemaining ?? 0);
  const mins = Math.round([...(q?.upNext ?? []), ...(q?.contextUpcoming ?? [])].reduce((s, t) => s + t.durationSec, 0) / 60);
  return (
    <>
      <div className="rp-scroll">
        <LiveNowPlaying />
        {q && q.upNext.length ? (
          <section className="q-section" aria-labelledby="q-next">
            <div className="q-head">
              <h3 id="q-next" className="t-caption q-caption">Up next</h3>
              <span className="t-tech q-count">{q.upNext.length}</span>
              <Button variant="ghost" className="q-action" onClick={() => void player.clearUpNext()}>Clear</Button>
            </div>
            <p className="t-meta q-note">Added by you{q.contextName ? ` · plays before the rest of ${q.contextName}` : ""}</p>
            <ol className="q-list">
              {q.upNext.map((t, i) => (
                <LiveRow key={`${t.id}-${i}`} track={t} label={`${t.title}, Up next position ${i + 1} of ${q.upNext.length}`} onRemove={() => void player.removeUpNext(i)} />
              ))}
            </ol>
          </section>
        ) : null}
        {q && q.contextName && q.contextRemaining > 0 ? (
          <section className="q-section" aria-labelledby="q-from">
            <div className="q-head">
              <h3 id="q-from" className="t-caption q-caption">Then from</h3>
              <span className="t-tech q-count">{q.contextRemaining.toLocaleString("en")}</span>
            </div>
            <p className="t-meta q-note q-context">
              <Icon name="disc" size="sm" />
              <span dir="auto">{q.contextName}</span>
            </p>
            <ol className="q-list">
              {q.contextUpcoming.map((t, i) => (
                <LiveRow key={`${t.id}-${i}`} track={t} label={`${t.title}, from ${q.contextName}, position ${i + 1}`} />
              ))}
            </ol>
            {q.contextRemaining > q.contextUpcoming.length ? (
              <p className="t-meta q-note">and {(q.contextRemaining - q.contextUpcoming.length).toLocaleString("en")} more</p>
            ) : null}
          </section>
        ) : null}
        <section className="q-section">
          <button type="button" className="q-head q-toggle" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}>
            <Icon name={historyOpen ? "down" : "chev"} size="xs" className={historyOpen ? undefined : "mirror"} />
            <span className="t-caption q-caption">History</span>
            <span className="t-tech q-count">{q?.history.length ?? 0}</span>
          </button>
          {historyOpen ? (
            q && q.history.length ? (
              <ol className="q-list">
                {q.history.map((t, i) => (
                  <LiveRow key={`${t.id}-${i}`} track={t} label={`${t.title}, played earlier`} />
                ))}
              </ol>
            ) : (
              <p className="t-meta q-note">Nothing played yet in this session.</p>
            )
          ) : null}
        </section>
      </div>
      <footer className="rp-footer">
        <Button variant="secondary" icon="plus" disabled>Save as playlist</Button>
        <span className="t-meta rp-footer-meta">
          {total.toLocaleString("en")} tracks{mins ? ` · ${mins} min` : ""}
        </span>
        <IconButton icon="more" label="More queue actions" size="sm" />
      </footer>
    </>
  );
}

function LiveInfoTab() {
  const p = usePlayer();
  const t = p.track;
  if (!t) {
    return (
      <div className="rp-scroll rp-empty">
        <Icon name="info" size="xl" />
        <p className="t-heading">Nothing playing</p>
        <p className="t-body rp-empty-note">Track details appear here while something plays.</p>
      </div>
    );
  }
  const rows: [string, string | undefined, boolean?][] = [
    ["Title", t.title],
    ["Artist", t.artist],
    ["Album", t.album],
    ["Year", t.year ? String(t.year) : undefined, true],
    ["Duration", t.durationSec > 0 ? formatTime(t.durationSec) : undefined, true],
    ["Format", t.format, true],
    ["Output", p.output?.name],
  ];
  return (
    <div className="rp-scroll">
      <LiveNowPlaying />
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

function InfoTab() {
  const t = NOW_PLAYING;
  const f = t.format;
  // Show only metadata the library has: absent fields are dropped, never "Unknown".
  const rows: [string, string | undefined, boolean?][] = [
    ["Title", t.title],
    ["Artist", t.artist],
    ["Album", t.album],
    ["Duration", formatTime(t.durationSec), true],
    ["Format", formatLabel(f), true],
    ["Sample rate", f?.sampleRateKhz ? `${f.sampleRateKhz} kHz` : undefined, true],
    ["Bit depth", f?.bitDepth ? `${f.bitDepth}-bit` : undefined, true],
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

function LyricsTab() {
  return (
    <div className="rp-scroll rp-empty">
      <Icon name="lyrics" size="xl" />
      <p className="t-heading">No lyrics</p>
      <p className="t-body rp-empty-note">This track has no lyrics in its tags or folder.</p>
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
        <Tabs<PanelTab>
          label="Right panel"
          idPrefix="rp"
          value={panelTab}
          onChange={(v) => setPrefs({ panelTab: v })}
          tabs={[
            { value: "queue", label: "Queue", icon: "queue", count: player.available ? queueCount : UP_NEXT.length + FROM_CONTEXT.length },
            { value: "info", label: "Info", icon: "info" },
            { value: "lyrics", label: "Lyrics", icon: "lyrics" },
          ]}
        />
        <IconButton icon="close" label="Hide panel" size="sm" onClick={onClose} />
      </div>
      <div className="rp-body" role="tabpanel" id="rp-panel" aria-labelledby={`rp-tab-${panelTab}`}>
        {panelTab === "queue" ? (player.available ? <LiveQueueTab /> : <QueueTab />) : panelTab === "info" ? (player.available ? <LiveInfoTab /> : <InfoTab />) : <LyricsTab />}
      </div>
    </>
  );
}
