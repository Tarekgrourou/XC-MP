// Favorites › Habits (1.1 CR-17, G6 05–06; 1.3 CR-28): all listening, not only favorites. Period 7 days · 30 days
// (default) · 12 months · All time with the date range, in the command bar's end slot. Totals: Listening time (change vs the period before),
// Plays, Different tracks (n new), From favorites (hidden when narrow). When you listen: 7 × 24 square cells in 5
// grey steps with a less / more key, one sentence. Top artists and Top genres as P5 ranked rows, Top albums 6 covers; Loved, not played in 90 days (Play all / Add to
// queue). Totals only (History is 1.2). Everything is computed on this PC.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { favorites, useFavVersion, type Habits, type HabitsPeriod } from "../../library/collections";
import { library } from "../../library/client";
import { player, usePlayingAlbum } from "../../library/player";
import { actions } from "../../library/actions";
import type { AlbumRow } from "../../library/albums";
import { locale, num, t, type MessageKey } from "../../i18n";
import { formatDate } from "../../i18n/format";
import { navigate } from "../../shell/nav";
import { Button, Segmented } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { BoxArt, BoxText, EqBars, enterIsPrimary } from "../../ui/box";
import { Menu } from "../../ui/Menu";
import { CommandBar } from "../../ui/CommandBar";
import { SimpleTrackList } from "../../ui/tracklist/SimpleTrackList";
import { AlbumArtLive, lengthParts } from "../albums/AlbumArt";
import { albumMenu } from "../albums/AlbumGrid";
import { ArtistAvatar } from "../artists/ArtistAvatar";

const PERIODS: HabitsPeriod[] = ["days7", "days30", "months12", "all"];
const PERIOD_N: Record<HabitsPeriod, number> = { days7: 7, days30: 30, months12: 12, all: 0 };
/** CR-28: five ranked artists and genres, six album covers (Rust returns six of each) */
const TOP_N = 5;
const ALBUMS_N = 6;
const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;

/** whole numbers from 10 a day, one decimal below (0.4 a day reads better than 0) */
const perDay = (x: number) => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10);

const length = (ms: number) => {
  const l = lengthParts(ms / 1000);
  return t(l.h ? "length.hmin" : "length.min", l);
};

/** Weekday names Mon … Sun in the interface language. */
function weekdays(): string[] {
  const f = new Intl.DateTimeFormat(locale().lang, { weekday: "short" });
  // 2024-01-01 was a Monday
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(2024, 0, 1 + i)));
}

const PARTS = ["night", "morning", "afternoon", "evening"] as const;
/** clock hours stay Western digits, like every time in the app */
const hh = (h: number) => String(h).padStart(2, "0");

/** "Most: weekday evenings, 20:00–23:00. Quietest: weekday mornings." from the 7 × 24 grid. */
function whenSentence(grid: number[][]): string | null {
  const total = grid.reduce((s, d) => s + d.reduce((a, b) => a + b, 0), 0);
  if (!total) return null;
  const groups = [
    { k: "wd", days: [0, 1, 2, 3, 4] },
    { k: "we", days: [5, 6] },
  ];
  // the busiest 3-hour window, per day in its group
  let best = { score: -1, k: "wd", h: 0 };
  for (const g of groups)
    for (let h = 0; h < 24; h++) {
      const score = g.days.reduce((s, d) => s + grid[d][h] + grid[d][(h + 1) % 24] + grid[d][(h + 2) % 24], 0) / g.days.length;
      if (score > best.score) best = { score, k: g.k, h };
    }
  // the quietest part of the day (6 hours), per day in its group
  let quiet = { score: Infinity, k: "wd", p: 0 };
  for (const g of groups)
    for (let p = 0; p < 4; p++) {
      const score = g.days.reduce((s, d) => s + grid[d].slice(p * 6, p * 6 + 6).reduce((a, b) => a + b, 0), 0) / g.days.length;
      if (score < quiet.score) quiet = { score, k: g.k, p };
    }
  return t("hb.when.most", {
    part: t(`hb.part.${best.k}.${PARTS[Math.floor(best.h / 6)]}` as MessageKey),
    from: `${hh(best.h)}:${hh(0)}`,
    to: `${hh((best.h + 3) % 24)}:${hh(0)}`,
    quiet: t(`hb.part.${quiet.k}.${PARTS[quiet.p]}` as MessageKey),
  });
}

/** 1.3 CR-28: like Loved & rated, Habits draws the page header and its own command bar, so the period switch and the
 *  date range sit in the bar's end slot (no loose row under it). */
export function HabitsTab({ scrollRef, header, tabs, fitKey }: { scrollRef: RefObject<HTMLElement | null>; header: () => ReactNode; tabs: ReactNode; fitKey: string }) {
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const favVersion = useFavVersion();
  const [period, setPeriod] = useState<HabitsPeriod>("days30");
  const [h, setH] = useState<Habits | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    let live = true;
    void client.ready.then(() => favorites.habits(period)).then((x) => live && setH(x));
    return () => {
      live = false;
    };
  }, [client, changed, favVersion, period]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // G6 06: at 1100 From favorites drops and the sections stack
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < cssPx("--home-group-min") * 2 + cssPx("--space-1000") * 6));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const days = useMemo(weekdays, []);
  /** Forgotten rows carry their own last play: the list's Last played column reads lastPlayed */
  const forgotten = useMemo(() => (h?.forgotten ?? []).map((r) => ({ ...r, lastPlayed: r.last ?? r.lastPlayed })), [h]);
  const periodLabel = t(`hb.p.${period}` as MessageKey, { n: PERIOD_N[period] });
  const delta = () => {
    if (!h || !h.prev) return h?.from ? t("hb.since", { date: formatDate(h.from) }) : "";
    if (!h.prev.listenMs) return t("hb.noPrev", { period: periodLabel });
    const pct = Math.round(((h.now.listenMs - h.prev.listenMs) / h.prev.listenMs) * 100);
    return pct === 0 ? t("hb.same", { period: periodLabel }) : t(pct > 0 ? "hb.up" : "hb.down", { n: num(Math.abs(pct)), period: periodLabel });
  };
  const max = h ? Math.max(1, ...h.grid.flat()) : 1;
  /** 5 greyscale steps: 0 no plays, then quarters of the busiest hour */
  const step = (n: number) => (n ? Math.min(4, Math.ceil((n / max) * 4)) : 0);
  const sentence = h ? whenSentence(h.grid) : null;
  const playForgotten = (queue: boolean) =>
    void favorites.forgottenIds().then((ids) => {
      if (!ids.length) return;
      if (queue) void player.add(ids, false);
      else void player.playIds(ids, 0, t("hb.forgotten", { d: 90 }));
    });
  const artists: RankRow[] = (h?.topArtists ?? []).slice(0, TOP_N).map((a) => ({
    key: a.id,
    name: a.name,
    sub: t("hb.albums", { n: a.albums }),
    n: a.playsIn,
    art: <ArtistAvatar name={a.name} size="md" />,
    open: () => navigate("artist", { artistId: a.id }),
  }));
  const genres: RankRow[] = (h?.topGenres ?? []).slice(0, TOP_N).map((g) => ({
    key: g.id,
    name: g.name,
    sub: t("hb.albums", { n: g.albums }),
    n: g.playsIn,
    art: (
      <span className="hb-glyph">
        <Icon name="tag" size="sm" />
      </span>
    ),
    open: () => navigate("genre", { genre: g.id }),
  }));

  return (
    <>
      {header()}
      <CommandBar
        label={t("fv.tabs")}
        fitKey={fitKey}
        tabs={tabs}
        view={
          <span className="hb-period">
            <span id="hb-period" className="tm-sr-only">
              {t("hb.period")}
            </span>
            <Segmented<HabitsPeriod> labelledBy="hb-period" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p, label: t(`hb.p.${p}` as MessageKey, { n: PERIOD_N[p] }) }))} />
            {h?.from ? (
              <span className="t-meta ho-muted hb-range" dir="auto">
                {t("hb.range", { from: formatDate(h.from), to: formatDate(h.to) })}
              </span>
            ) : null}
          </span>
        }
      />
      <div id="fv-panel" role="tabpanel" aria-labelledby="fv-tab-habits" className="fv-panel">
        <div ref={ref} className="hb-page" data-narrow={narrow || undefined}>
          <div className="hb-stats">
            <Stat label={t("hb.listen")} value={h ? length(h.now.listenMs) : ""} note={delta()} />
            <Stat label={t("hb.plays")} value={h ? num(h.now.plays) : ""} note={h ? t("hb.perDay", { n: num(perDay(h.now.plays / h.days)) }) : ""} />
            <Stat label={t("hb.tracks")} value={h ? num(h.now.tracks) : ""} note={h ? t("hb.newTracks", { n: num(h.newTracks) }) : ""} />
            {narrow ? null : <Stat label={t("hb.fromFav")} value={h ? `${num(h.now.plays ? Math.round((h.lovedPlays / h.now.plays) * 100) : 0)} %` : ""} note={t("hb.fromFav.note")} />}
          </div>
          <div className="hb-grid2">
            <Sec id="hb-when" title={t("hb.when")} note={t("hb.when.note")} className="hb-when">
              <div className="hb-heat" dir="ltr" role="img" aria-label={sentence ?? t("hb.when.none")}>
                {days.map((d, di) => (
                  <div key={d} className="hb-heat-row">
                    <span className="t-caption ho-muted hb-day">{d}</span>
                    {Array.from({ length: 24 }, (_, hr) => {
                      const n = h?.grid[di]?.[hr] ?? 0;
                      return <span key={hr} className="hb-cell" data-step={step(n)} title={`${d} ${hh(hr)}:${hh(0)} · ${t("home.rotation.plays", { n })}`} />;
                    })}
                  </div>
                ))}
                <div className="hb-heat-row hb-hours" aria-hidden>
                  <span className="hb-day" />
                  {Array.from({ length: 24 }, (_, hr) => (
                    <span key={hr} className="t-caption ho-muted hb-hour">
                      {hr % 6 === 0 ? `${hh(hr)}:${hh(0)}` : ""}
                    </span>
                  ))}
                </div>
              </div>
              <div className="hb-when-foot">
                <p className="t-meta hb-note">{sentence ?? t("hb.when.none")}</p>
                <span className="hb-key" aria-hidden>
                  <span className="t-meta ho-muted">{t("hb.less")}</span>
                  {[0, 1, 2, 3, 4].map((k) => (
                    <span key={k} className="hb-key-cell" data-step={k} />
                  ))}
                  <span className="t-meta ho-muted">{t("hb.more")}</span>
                </span>
              </div>
            </Sec>
            <Sec id="hb-artists" title={t("hb.topArtists")} className="hb-artists-sec">
              {artists.length ? <Ranked rows={artists} label={t("hb.topArtists")} /> : <p className="t-meta ho-muted">{t("hb.none")}</p>}
            </Sec>
            <Sec id="hb-albums" title={t("hb.topAlbums")} className="hb-albums-sec">
              {h?.topAlbums.length ? <TopAlbums albums={h.topAlbums.slice(0, ALBUMS_N)} /> : <p className="t-meta ho-muted">{t("hb.none")}</p>}
            </Sec>
            <Sec id="hb-genres" title={t("hb.topGenres")} className="hb-genres-sec">
              {genres.length ? <Ranked rows={genres} label={t("hb.topGenres")} /> : <p className="t-meta ho-muted">{t("hb.none")}</p>}
            </Sec>
          </div>
          {h?.forgottenTotal ? (
            <Sec
              id="hb-forgotten"
              title={t("hb.forgotten", { d: 90 })}
              note={num(h.forgottenTotal)}
              action={
                <span className="hb-actions">
                  <Button variant="secondary" size="sm" icon="play" disabled={!player.available} onClick={() => playForgotten(false)}>
                    {t("hb.playAll", { n: num(h.forgottenTotal) })}
                  </Button>
                  <Button variant="secondary" size="sm" disabled={!player.available} onClick={() => playForgotten(true)}>
                    {t("album.addToQueue")}
                  </Button>
                </span>
              }
            >
              {/* 1.3 CR-22 P3: the shared artwork list; Last played self-labelled from 1,100 px */}
              <SimpleTrackList
                id="hb-forgotten"
                label={t("hb.forgotten", { d: 90 })}
                pattern="artwork"
                cols={["last", "fav", "plays", "time"]}
                tracks={forgotten}
                context={t("hb.forgotten", { d: 90 })}
                scrollRef={scrollRef}
                dragOut
                short
              />
            </Sec>
          ) : null}
          <p className="t-meta ho-muted hb-foot">{t("hb.foot", { p: 50, m: 4 })}</p>
        </div>
      </div>
    </>
  );
}

interface RankRow {
  key: number;
  name: string;
  sub: string;
  n: number;
  art: ReactNode;
  open: () => void;
}

/** P5 ranked rows (--tl-h-p5): rank · art · name / "n albums" · bar · plays. The leader's bar is ink, the rest grey;
 *  only the leader says "76 plays", the others give the number (CR-28, greyscale only). */
function Ranked({ rows, label }: { rows: RankRow[]; label: string }) {
  const top = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ol className="hb-ranked" aria-label={label}>
      {rows.map((r, i) => (
        <li key={r.key}>
          <button type="button" className="hb-rank-row" onClick={r.open} aria-label={`${r.name} · ${t("home.rotation.plays", { n: r.n })}`}>
            <span className="t-tech ho-muted hb-rank">{num(i + 1)}</span>
            {r.art}
            <span className="hb-rank-text">
              <span className="t-body fv-ellipsis" dir="auto">
                {r.name}
              </span>
              <span className="t-meta fv-ellipsis hb-rank-sub">{r.sub}</span>
            </span>
            <span className="hb-track" data-lead={i === 0 || undefined} aria-hidden>
              <span style={{ inlineSize: `${(r.n / top) * 100}%` }} />
            </span>
            <span className="t-tech hb-n">{i === 0 ? t("home.rotation.plays", { n: r.n }) : num(r.n)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
/** rc2-2: Top albums as the Favorites album tile (Recently loved): the cover plays the album (▶ on hover or keyboard
    focus), the title opens it, double-click and Enter open it, right-click is the album menu. Caption: plays in the period. */
function TopAlbums({ albums }: { albums: (AlbumRow & { playsIn: number })[] }) {
  const [hot, setHot] = useState(0);
  const [ctx, setCtx] = useState<{ x: number; y: number; album: AlbumRow; opener: HTMLElement } | null>(null);
  const playingAlbum = usePlayingAlbum();
  return (
    <ul className="hb-albums">
      {albums.map((a) => {
        const open = () => navigate("album", { albumId: a.id });
        const now = playingAlbum === a.id;
        return (
          <li key={a.id}>
            <div
              className="fv-tile"
              role="group"
              tabIndex={0}
              aria-label={a.title}
              data-box="album"
              data-playing={now || undefined}
              onPointerEnter={() => setHot(a.id)}
              onPointerLeave={() => setHot(0)}
              onFocus={() => setHot(a.id)}
              onBlur={() => setHot(0)}
              onKeyDown={(e) => enterIsPrimary(e, open)}
              onDoubleClick={(e) => {
                if ((e.target as HTMLElement).closest(".box-play")) return;
                open();
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setCtx({ x: e.clientX, y: e.clientY, album: a, opener: e.currentTarget as HTMLElement });
              }}
            >
              <BoxArt shape="tile" className="fv-tile-art" active={hot === a.id} playable={!a.offline} play={() => void actions.playGroup("album", a.id, a.title, "play")} label={t("row.play", { title: a.title })}>
                <AlbumArtLive id={a.id} px={256} />
              </BoxArt>
              <BoxText onClick={(e) => (!e.ctrlKey && !e.metaKey && !e.shiftKey ? open() : undefined)}>
                <span className="fv-line">
                  <span className="t-label fv-ellipsis box-title" dir="auto">
                    {a.title}
                  </span>
                  {now ? <EqBars /> : null}
                </span>
                <span className="t-meta ho-muted fv-ellipsis">{t("home.rotation.plays", { n: a.playsIn })}</span>
              </BoxText>
            </div>
          </li>
        );
      })}
      {ctx ? <Menu entries={albumMenu(ctx.album)} anchor={{ x: ctx.x, y: ctx.y }} label={t("ctx.label", { name: ctx.album.title })} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
    </ul>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="hb-stat">
      <span className="t-meta hb-stat-label">{label}</span>
      <span className="t-title-1 hb-value" dir="auto">
        {value}
      </span>
      <span className="t-meta ho-muted">{note}</span>
    </div>
  );
}

/** A Habits section: 15/600 sentence-case heading, an optional meta note, actions on the end side. No card. */
function Sec({ id, title, note, action, children, className }: { id: string; title: string; note?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`hb-sec ${className ?? ""}`} aria-labelledby={`${id}-h`}>
      <div className="hb-sec-head">
        <h2 id={`${id}-h`} className="t-heading">
          {title}
        </h2>
        {note ? <span className="t-meta ho-muted">{note}</span> : null}
        {action}
      </div>
      {children}
    </section>
  );
}