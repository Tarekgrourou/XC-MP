// XC-SignalPath · settings variant: source → device stages and a verdict in text (never colour alone).
// v1 plays in WASAPI shared mode only, so the Windows mixer is always a stage and the verdict is never bit-perfect.
import { t, list } from "../i18n";
import { formatKhz } from "../i18n/format";
import { usePlayer } from "../library/player";
import { usePrefs } from "../prefs/prefs";

export function SignalPath() {
  const p = usePlayer();
  const prefs = usePrefs();
  const track = p.track;
  const stages: { k: string; v: string }[] = [];
  if (track && !p.outputLost) {
    stages.push({ k: t("set.sig.mixer"), v: t("set.sig.mixerValue") });
    if (track.sampleRate && p.outRate && track.sampleRate !== p.outRate)
      stages.push({ k: t("set.sig.resampler"), v: t("set.sig.resamplerValue", { from: formatKhz(track.sampleRate), to: formatKhz(p.outRate) }) });
    if (p.gainDb !== null && prefs.replayGain !== "off")
      stages.push({ k: t("set.sig.rg"), v: t("set.sig.rgValue", { mode: t(prefs.replayGain === "album" ? "set.rg.album" : "set.rg.track"), db: (p.gainDb > 0 ? "+" : "") + p.gainDb.toFixed(1) }) });
    if (prefs.muted || prefs.volume < 1)
      stages.push({ k: t("set.sig.volume"), v: prefs.muted ? t("set.sig.muted") : t("set.sig.volumeValue", { pct: `${Math.round(prefs.volume * 100)}%` }) });
  }
  const verdict = !track ? "idle" : p.outputLost ? "lost" : "modified";
  const [label, sub] =
    verdict === "idle" ? [t("set.sig.idle"), t("set.sig.idleSub")]
    : verdict === "lost" ? [t("set.sig.lost"), t("set.sig.lostSub")]
    : [t("set.sig.modified"), t("set.sig.modifiedSub", { list: list(stages.map((s) => s.k)) })];
  const rows: [string, string][] = track
    ? [
        [t("set.sig.source"), track.format ?? "—"],
        [t("set.sig.mode"), t("set.sig.modeShared")],
        [t("set.sig.sent"), p.outRate ? formatKhz(p.outRate) : "—"],
      ]
    : [];
  return (
    <div className="sig" aria-label={t("set.sig.label")} role="group">
      {rows.length ? (
        <dl className="sig-rows">
          {rows.map(([k, v]) => (
            <div key={k} className="sig-row">
              <dt className="t-meta sig-k">{k}</dt>
              <dd className="t-meta sig-v" dir="ltr">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {stages.length ? (
        <ul className="sig-stages">
          {stages.map((s) => (
            <li key={s.k} className="sig-row sig-stage">
              <span className="t-meta sig-k">{s.k}</span>
              <span className="t-meta sig-v">{s.v}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="sig-verdict" data-verdict={verdict}>
        <span className="sig-dot" aria-hidden />
        <span className="t-body-strong">{label}</span>
        <span className="t-meta sig-sub">{sub}</span>
      </div>
    </div>
  );
}
