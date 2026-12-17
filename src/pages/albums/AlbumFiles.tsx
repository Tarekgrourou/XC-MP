// Album page, 1.3-A (CR-24): Other versions (N2) and Files (N3).
// Other versions: compact cards (cover, label, "year · N tracks · length", format badge); hidden when there are none.
// Files: a read-only table (# · Title · Format · Bitrate · Size · File · Tags), virtualised on the page scroll, with a
// note row when files need attention. "Fix tags" is not built (README › Open decisions 2): the note offers
// Show in Explorer. Pure reads: nothing here changes a file.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { AlbumDetail, AlbumTrack } from "../../library/albums";
import { details, type AlbumFile, type AlbumVersion, type FileProblem } from "../../library/details";
import { actions } from "../../library/actions";
import { t } from "../../i18n";
import { formatKbps, formatSize } from "../../i18n/format";
import { navigate } from "../../shell/nav";
import { usePrefs } from "../../prefs/prefs";
import { Button } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { useQuietVirtualizer, useScrollMargin } from "../../ui/quiet-virtual";
import { DetailSection } from "../detail/DetailParts";
import { AlbumArtLive } from "./AlbumArt";
import { formatLength } from "./AlbumTracklist";

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
/** CR-22 W1 mid width (px of the table, not the window): below it, or below what the full columns need, Bitrate
    and Size step out */
const W1_MID = 760;
const FULL = ["--control-md", "--col-title-min", "--col-format-w", "--col-bitrate-w", "--col-size-w", "--col-path-min", "--col-added-w"];
/** the full table's minimum width: column minimums, six gaps, the row's inline padding */
const fullWidth = () => FULL.reduce((a, v) => a + cssPx(v), 0) + cssPx("--space-300") * (FULL.length - 1) + cssPx("--space-200") * 2;

export function AlbumVersions({ versions }: { versions: AlbumVersion[] }) {
  if (!versions.length) return null;
  return (
    <DetailSection id="al-versions" title={t("album.sec.versions")} meta={String(versions.length)}>
      <ul className="al-versions" aria-labelledby="al-versions">
        {versions.map((v) => {
          const label = v.label ?? (v.vinyl ? t("album.version.vinyl") : [v.format?.split(" ")[0], v.year].filter(Boolean).join(" · ") || v.title);
          const meta = [v.year ? String(v.year) : null, t("album.tracks", { n: v.tracks }), formatLength(v.durationSec)].filter(Boolean).join(" · ");
          return (
            <li key={v.id}>
              <button type="button" className="al-version" onClick={() => navigate("album", { albumId: v.id })}>
                <span className="al-version-art" aria-hidden>
                  <AlbumArtLive id={v.id} px={256} title={v.title} />
                </span>
                <span className="al-version-text">
                  <span className="t-body-strong al-version-label" dir="auto">
                    {label}
                  </span>
                  <span className="t-meta al-version-meta">{meta}</span>
                </span>
                {v.format ? (
                  <span className="tm-badge t-badge" dir="ltr">
                    {v.format}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </DetailSection>
  );
}

/** The path with the middle elided: the folder shrinks first, the file name stays whole. */
function MidPath({ path }: { path: string }) {
  const cut = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/")) + 1;
  return (
    <span className="af-path" dir="ltr" title={path}>
      <span className="af-path-dir">{path.slice(0, cut)}</span>
      <span className="af-path-file">{path.slice(cut)}</span>
    </span>
  );
}

function Tags({ problems }: { problems: FileProblem[] }) {
  if (!problems.length)
    return (
      <span className="t-meta af-ok">
        <Icon name="check" size="xs" />
        {t("album.files.ok")}
      </span>
    );
  const all = problems.map((p) => t(`problem.${p}`)).join(", ");
  return (
    <span className="af-tags" title={all}>
      <span className="tm-badge tm-badge-warn t-badge">
        <Icon name="warn" size="xs" />
        <span className="af-badge-text">{t(`problem.${problems[0]}`)}</span>
      </span>
      {problems.length > 1 ? <span className="t-meta af-more">+{problems.length - 1}</span> : null}
      <span className="tm-sr-only">{all}</span>
    </span>
  );
}

export function AlbumFiles({ album, scrollRef }: { album: AlbumDetail; scrollRef: RefObject<HTMLElement | null> }) {
  const prefs = usePrefs();
  const [files, setFiles] = useState<AlbumFile[] | null>(null);
  useEffect(() => {
    let live = true;
    details
      .albumFiles(album.id)
      .then((f) => live && setFiles(f))
      .catch(() => live && setFiles(null));
    return () => {
      live = false;
    };
  }, [album]);
  const tracks = useMemo(() => new Map<number, AlbumTrack>(album.tracksList.map((x) => [x.id, x])), [album]);
  const rowH = useMemo(() => cssPx("--row-track"), [prefs.density]); // eslint-disable-line react-hooks/exhaustive-deps
  const tableRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = tableRef.current;
    if (!el) return;
    const need = Math.max(W1_MID, fullWidth());
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < need));
    ro.observe(el);
    return () => ro.disconnect();
  }, [files !== null]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = files?.length ?? 0;
  const scrollMargin = useScrollMargin(bodyRef, scrollRef, [n > 0]);
  const [range, setRange] = useState<[number, number]>([0, -1]);
  const virtualizer = useQuietVirtualizer({ count: n, getScrollElement: () => scrollRef.current, estimateSize: () => rowH, overscan: 12, scrollMargin }, (v) => {
    const vi = v.getVirtualItems();
    const first = vi[0]?.index ?? 0;
    const last = vi[vi.length - 1]?.index ?? -1;
    setRange((r) => (r[0] === first && r[1] === last ? r : [first, last]));
  });
  useEffect(() => virtualizer.measure(), [rowH, virtualizer]);
  if (!files || !n) return null;

  const size = files.reduce((a, f) => a + f.size, 0);
  const problems = files.filter((f) => f.problems.length).length;
  const meta = (
    <>
      {n} · <span dir="ltr">{formatSize(size)}</span>
      {problems ? ` · ${t("album.files.attention", { n: problems })}` : null}
    </>
  );
  const firstBad = files.find((f) => f.problems.length);
  const rows: number[] = [];
  for (let i = range[0]; i <= range[1] && i < n; i++) rows.push(i);
  const head = (k: Parameters<typeof t>[0], cls = "") => (
    <span role="columnheader" className={`t-label af-h ${cls}`}>
      {t(k)}
    </span>
  );
  return (
    <DetailSection id="al-files" title={t("album.sec.files")} meta={meta}>
      <div ref={tableRef} className="af" role="table" aria-label={t("album.files.label", { album: album.title })} aria-rowcount={n + 1} data-narrow={narrow ? "" : undefined}>
        <div role="row" className="af-row af-head" aria-rowindex={1}>
          {head("col.index", "af-num")}
          {head("col.title")}
          {head("col.format")}
          {narrow ? null : head("col.bitrate", "af-end")}
          {narrow ? null : head("col.size", "af-end")}
          {head("col.file")}
          {head("col.tags")}
        </div>
        <div ref={bodyRef} role="rowgroup" className="af-body" style={{ blockSize: virtualizer.getTotalSize() }}>
          {rows.map((i) => {
            const f = files[i];
            const tr = tracks.get(f.trackId);
            const fmt = tr?.format;
            return (
              <div key={f.trackId} role="row" className="af-row" aria-rowindex={i + 2} data-bad={f.problems.length ? "" : undefined} style={{ blockSize: rowH, transform: `translateY(${i * rowH}px)` }}>
                <span role="cell" className="t-meta af-num">
                  {tr?.trackNo ?? ""}
                </span>
                <span role="cell" className="t-body af-title" dir="auto">
                  {tr?.title ?? ""}
                </span>
                <span role="cell">
                  {fmt ? (
                    <span className="tm-badge t-badge" dir="ltr">
                      {fmt}
                    </span>
                  ) : null}
                </span>
                {narrow ? null : (
                  <span role="cell" className="t-meta af-end" dir="ltr">
                    {f.bitrate ? formatKbps(f.bitrate) : ""}
                  </span>
                )}
                {narrow ? null : (
                  <span role="cell" className="t-meta af-end" dir="ltr">
                    {formatSize(f.size)}
                  </span>
                )}
                <span role="cell" className="t-meta af-file">
                  <MidPath path={f.path} />
                </span>
                <span role="cell" className="af-tag-cell">
                  <Tags problems={f.problems} />
                </span>
              </div>
            );
          })}
        </div>
      </div>
      {problems && firstBad ? (
        <div className="af-note" role="note">
          <Icon name="warn" size="sm" className="af-note-icon" />
          <span className="t-body-strong">{t("album.files.note", { n: problems })}</span>
          <span className="t-meta af-note-hint">{t("album.files.hint")}</span>
          <Button variant="secondary" icon="explorer" size="md" disabled={!actions.available} onClick={() => void actions.reveal(firstBad.trackId)}>
            {t("album.files.reveal")}
          </Button>
        </div>
      ) : null}
    </DetailSection>
  );
}
