// S-06 · title-bar health chip: the missing-file list with Locate… per file.
// Popover in the XC-Menu shell (XC-Health family); Esc or a click outside closes it, focus returns to the chip.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { latest } from "../library/latest";
import { actions, locateTrack, type MissingTrack } from "../library/actions";
import { t } from "../i18n";

const LIMIT = 8;

export function MissingPopover({ anchor, total, onClose }: { anchor: HTMLElement; total: number; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<MissingTrack[] | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const newest = useRef(latest()).current;
  const load = () => void newest(actions.missing(LIMIT), setList, () => setList([]));
  useEffect(load, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const a = anchor.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const gap = 4;
    const x = Math.min(Math.max(gap, a.left + a.width / 2 - r.width / 2), window.innerWidth - r.width - gap);
    el.style.left = `${x}px`;
    el.style.top = `${a.bottom + gap}px`;
    el.focus();
  });

  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, [anchor, onClose]);

  const locate = async (m: MissingTrack) => {
    const r = await locateTrack(m.id, t("missing.locateTitle", { title: m.title }), t("audio.files"), m.path);
    if (r === "outside") setNote(t("missing.outsideSources"));
    else if (r === "ok") {
      setNote(null);
      load();
    }
  };

  return createPortal(
    <div
      ref={ref}
      className="xc-menu tb-missing"
      role="dialog"
      aria-label={t("missing.list.title", { n: total })}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
          anchor.focus();
        }
      }}
    >
      <div className="tb-missing-head">
        <p className="t-heading">{t("missing.list.title", { n: total })}</p>
        <p className="t-meta tb-missing-body">{t("missing.list.body")}</p>
      </div>
      <ul className="tb-missing-list">
        {(list ?? []).map((m) => (
          <li key={m.id} className="tb-missing-row">
            <div className="tb-missing-text">
              <span className="t-body tb-missing-title" dir="auto">{m.title}</span>
              <span className="t-meta tb-missing-path" dir="ltr" title={m.path}>{m.path}</span>
            </div>
            <button type="button" className="tm-locate t-meta" onClick={() => void locate(m)}>
              {t("missing.locate")}
            </button>
          </li>
        ))}
      </ul>
      {total > LIMIT ? <p className="t-meta tb-missing-more">{t("missing.list.more", { n: total - LIMIT })}</p> : null}
      {note ? <p className="t-meta tb-missing-note" role="status">{note}</p> : null}
    </div>,
    document.body,
  );
}
