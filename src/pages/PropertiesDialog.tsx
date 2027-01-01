// Properties (row context menu): what the library knows about one file. Read-only in v1 (no tag editor).
// Only fields the library has are shown (CLAUDE.md: drop missing fields).
import { useEffect, useState } from "react";
import { actions, type Properties } from "../library/actions";
import { Dialog } from "../ui/Dialog";
import { Button } from "../ui/controls";
import { PathWithCopy } from "../ui/CopyPath";
import { t, num, type MessageKey } from "../i18n";
import { formatBits, formatDateTime, formatKbps, formatKhz, formatSize, formatTime } from "../i18n/format";
import "./properties.css";

type Field = [MessageKey, string | number | null | undefined, ("ltr" | "auto")?];

export function PropertiesDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const [p, setP] = useState<Properties | null>(null);
  useEffect(() => {
    let live = true;
    void actions.properties(id).then((r) => live && setP(r));
    return () => {
      live = false;
    };
  }, [id]);

  const sections: [MessageKey, Field[]][] = p
    ? [
        [
          "props.tags",
          [
            ["props.title.field", p.title, "auto"],
            ["props.artist", p.artist, "auto"],
            ["props.album", p.album, "auto"],
            ["props.albumArtist", p.albumArtist, "auto"],
            ["props.year", p.year],
            ["props.genre", p.genre, "auto"],
            ["props.disc", p.disc],
            ["props.track", p.trackNo],
          ],
        ],
        [
          "props.audio",
          [
            ["props.format", p.codec, "ltr"],
            ["props.duration", p.durationMs ? formatTime(p.durationMs / 1000) : null, "ltr"],
            ["props.sampleRate", p.sampleRate ? formatKhz(p.sampleRate) : null, "ltr"],
            ["props.bitDepth", p.bitDepth ? formatBits(p.bitDepth) : null, "ltr"],
            ["props.bitrate", p.bitrate ? formatKbps(p.bitrate) : null, "ltr"],
          ],
        ],
        [
          "props.file",
          [
            ["props.path", p.path, "ltr"],
            ["props.size", p.size ? formatSize(p.size) : null, "ltr"],
            ["props.modified", p.modified ? formatDateTime(p.modified) : null],
            ["props.status", p.missing ? t("props.status.missing") : p.unsupported ? t("props.status.unsupported") : null],
          ],
        ],
        [
          "props.library",
          [
            ["props.added", formatDateTime(p.addedAt)],
            ["props.plays", num(p.plays)],
            ["props.lastPlayed", p.lastPlayed ? formatDateTime(p.lastPlayed) : null],
          ],
        ],
      ]
    : [];

  return (
    <Dialog title={p?.title ? `${t("props.title")} · ${p.title}` : t("props.title")} onClose={onClose} size="lg" actions={<Button variant="primary" onClick={onClose} data-autofocus>{t("props.close")}</Button>}>
      {/* one grid for all sections, so values line up */}
      <dl className="xc-props">
        {sections.map(([head, fields]) => {
          const shown = fields.filter(([, v]) => v !== null && v !== undefined && v !== "");
          if (!shown.length) return null;
          return (
            <div key={head} className="xc-props-section" role="group" aria-label={t(head)}>
              <div className="t-caption xc-props-head" aria-hidden>{t(head)}</div>
              {shown.map(([k, v, dir]) => (
                <div key={k} className="xc-props-row">
                  <dt className="t-meta">{t(k)}</dt>
                  {k === "props.path" ? (
                    <dd className="t-body"><PathWithCopy path={String(v)} /></dd>
                  ) : (
                    <dd className="t-body" dir={dir}>{v}</dd>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </dl>
    </Dialog>
  );
}
