// XC-RightPanel: Queue · Info · Lyrics. Docked at ≥ 1440, overlay drawer below.
import { useState } from "react";
import { Icon } from "../ui/Icon";
import { Button, IconButton, Tabs } from "../ui/controls";
import { setPrefs, usePrefs, type PanelTab } from "../prefs/prefs";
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
  return (
    <>
      <div className="rp-head">
        <Tabs<PanelTab>
          label="Right panel"
          idPrefix="rp"
          value={panelTab}
          onChange={(v) => setPrefs({ panelTab: v })}
          tabs={[
            { value: "queue", label: "Queue", icon: "queue", count: UP_NEXT.length + FROM_CONTEXT.length },
            { value: "info", label: "Info", icon: "info" },
            { value: "lyrics", label: "Lyrics", icon: "lyrics" },
          ]}
        />
        <IconButton icon="close" label="Hide panel" size="sm" onClick={onClose} />
      </div>
      <div className="rp-body" role="tabpanel" id="rp-panel" aria-labelledby={`rp-tab-${panelTab}`}>
        {panelTab === "queue" ? <QueueTab /> : panelTab === "info" ? <InfoTab /> : <LyricsTab />}
      </div>
    </>
  );
}
