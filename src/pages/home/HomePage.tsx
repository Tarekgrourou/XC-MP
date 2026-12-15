// Home 1.1 (CR-07, G3 01–02, G2 01–05): four sections, each answering one question, from play history and the
// dates the library has: Resume (+ Also unfinished, approx.) → New in library → Rediscover → Heavy rotation.
// No plays yet → the first-run library card replaces Resume (Shuffle library · Play newest album).
// A section with nothing to show is left out; Heavy rotation needs 20 plays in 30 days.
import { useEffect, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { albums, homeData, homeRediscoverRefresh, type AlbumRow, type HomeData, type HomeRotation, type Unfinished } from "../../library/albums";
import { actions } from "../../library/actions";
import { library } from "../../library/client";
import { player, usePlayer, usePlaying } from "../../library/player";
import { BoxArt, EqBars } from "../../ui/box";
import { rateFromKey } from "../../library/rating";
import { t, num } from "../../i18n";
import { formatTime } from "../../mock/library";
import { navigate, type NavEntry } from "../../shell/nav";
import { setPrefs } from "../../prefs/prefs";
import { Icon } from "../../ui/Icon";
import { Button, IconButton } from "../../ui/controls";
import { Menu, type MenuAnchor } from "../../ui/Menu";
import { AlbumArtLive } from "../albums/AlbumArt";
import { AlbumGrid } from "../albums/AlbumGrid";
import { formatLength } from "../albums/AlbumTracklist";
import { trackMenu } from "../../ui/tracklist/track-menu";
import { PropertiesDialog } from "../PropertiesDialog";
import "./home.css";

/** "today" · "3 days ago" · "2 months ago" */
export function relative(ms: number, now: number) {
  const d = Math.max(0, Math.floor((now - ms) / 86_400_000));
  if (d === 0) return t("rel.today");
  if (d === 1) return t("rel.yesterday");
  if (d < 14) return t("rel.days", { n: d });
  if (d < 60) return t("rel.weeks", { n: Math.round(d / 7) });
  if (d < 365) return t("rel.months", { n: Math.round(d / 30) });
  return t("rel.years", { n: Math.round(d / 365) });
}

/** The browser's UTC offset (minutes west), for the local day of Rediscover's daily order. */
const tzMin = () => new Date().getTimezoneOffset();

/** Resume an album at its next track (album order). */
async function resume(u: Unfinished) {
  if (!player.available) return;
  const d = await albums.detail(u.id);
  if (!d) return;
  void player.playIds(
    d.tracksList.map((x) => x.id),
    Math.max(0, Math.min(d.tracksList.length - 1, u.at - 1)),
    d.title,
  );
}

/** Plays every album of a section in its order. */
async function playAlbums(list: AlbumRow[], context: string) {
  if (!player.available || !list.length) return;
  const ids = (await Promise.all(list.filter((a) => !a.offline).map((a) => actions.groupIds("album", a.id)))).flat();
  if (ids.length) void player.playIds(ids, 0, context);
}

async function shuffleLibrary() {
  const client = library();
  await client.ready;
  const v = await client.query({ sort: { key: "library", dir: 1 }, filter: "", hideUnavailable: true });
  if (v && v.count) await actions.shuffleView(v.viewId, t("home.libraryContext"));
}

export function Section({ id, title, note, action, children, className }: { id: string; title: string; note?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`ho-section ${className ?? ""}`} aria-labelledby={`ho-${id}`}>
      <div className="section-head ho-head">
        <span className="ho-head-text">
          <h2 id={`ho-${id}`} className="t-heading">
            {title}
          </h2>
          {note ? <span className="t-meta ho-muted">{note}</span> : null}
        </span>
        {action ? <span className="ho-head-actions">{action}</span> : null}
      </div>
      {children}
    </section>
  );
}

const PlayButton = ({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) => (
  <Button variant="secondary" icon="play" size="sm" disabled={disabled || !player.available} onClick={onClick}>
    {t("album.play")}
  </Button>
);
const SeeAll = ({ onClick }: { onClick: () => void }) => (
  <Button variant="ghost" size="sm" className="section-action" onClick={onClick}>
    {t("home.added.seeAll")}
  </Button>
);

export function HomePage({ entry }: { entry: NavEntry }) {
  void entry;
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const [h, setH] = useState<HomeData | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    void client.ready.then(() => homeData(tzMin())).then((d) => live && setH(d));
    return () => {
      live = false;
    };
  }, [client, changed, round]);
  const refresh = () => void homeRediscoverRefresh(tzMin()).then(() => setRound((r) => r + 1));

  if (!h) return <div className="page ho-page" />;
  const first = h.playsTotal === 0;
  const tracks = t("allMusic.meta.tracks", { n: h.tracks });
  const addedNote = h.addedFileDate ? t("home.added.fileDate") : h.addedNewest ? t("home.added.newest") : t("home.added.recent", { n: num(h.addedTotal), days: 30 });
  const addedSub = (a: AlbumRow) => {
    const when = (a as AlbumRow & { when?: number }).when;
    return [a.artist, !h.addedFileDate && when ? relative(when, h.now) : null].filter(Boolean).join(" · ");
  };
  return (
    <div className="page ho-page">
      <header className="page-header">
        <h1 className="t-title-1">{t("home.title")}</h1>
        <span className="t-meta page-meta">{first ? t("home.meta.first", { tracks }) : tracks}</span>
      </header>

      {first ? <FirstRun h={h} tracks={tracks} /> : h.resume ? <Resume u={h.resume} others={h.unfinished} tracks={tracks} /> : null}

      {h.added.length ? (
        <Section
          id="new"
          title={t("home.added")}
          note={addedNote}
          action={
            <>
              <PlayButton onClick={() => void playAlbums(h.added, t("home.added"))} />
              <SeeAll
                onClick={() => {
                  setPrefs({ albumsSort: "added", albumsDir: -1 });
                  navigate("albums", {});
                }}
              />
            </>
          }
        >
          <AlbumGrid
            albums={h.added}
            label={t("home.added")}
            oneRow
            subOf={addedSub}
            total={Math.max(h.added.length, h.addedTotal)}
            more={{
              unit: (n) => t("browse.more.albums", { n }),
              onOpen: () => {
                setPrefs({ albumsSort: "added", albumsDir: -1 });
                navigate("albums", {});
              },
            }}
          />
        </Section>
      ) : null}

      {h.rediscover.length ? (
        <Section
          id="red"
          title={t("home.rediscover")}
          note={h.rediscoverNever ? t("home.rediscover.never") : t("home.rediscover.stale", { months: 6 })}
          action={
            <>
              <IconButton icon="rescan" size="sm" label={t("home.rediscover.refresh")} onClick={refresh} />
              <PlayButton onClick={() => void playAlbums(h.rediscover, t("home.rediscover"))} />
              <SeeAll
                onClick={() => {
                  setPrefs(h.rediscoverNever ? { albumsSort: "plays", albumsDir: 1 } : { albumsSort: "lastPlayed", albumsDir: 1 });
                  navigate("albums", {});
                }}
              />
            </>
          }
        >
          <AlbumGrid
            albums={h.rediscover}
            label={t("home.rediscover")}
            oneRow
            more={{
              unit: (n) => t("browse.more.albums", { n }),
              onOpen: () => {
                setPrefs(h.rediscoverNever ? { albumsSort: "plays", albumsDir: 1 } : { albumsSort: "lastPlayed", albumsDir: 1 });
                navigate("albums", {});
              },
            }}
          />
        </Section>
      ) : null}

      {h.rotation.length ? <Rotation list={h.rotation} plays30={h.plays30} /> : null}
    </div>
  );
}

/** First run (G2 04–05): the library card, a 2 × 2 mosaic of the newest albums. */
function FirstRun({ h, tracks }: { h: HomeData; tracks: string }) {
  const mosaic = h.added.slice(0, 4);
  const newest = h.newestAlbum;
  return (
    <section className="ho-hero ho-first" aria-labelledby="ho-first">
      <span className="ho-mosaic" aria-hidden>
        {Array.from({ length: 4 }, (_, i) => (
          <span key={i} className="ho-mosaic-cell">
            {mosaic[i] ? <AlbumArtLive id={mosaic[i].id} px={256} /> : null}
          </span>
        ))}
      </span>
      <div className="ho-hero-text">
        <span className="t-caption ho-eyebrow">{t("home.first.eyebrow")}</span>
        <h2 id="ho-first" className="t-title-2">
          {t("home.first.title", { tracks })}
        </h2>
        <p className="t-body ho-muted">{h.scannedAt ? t("home.first.bodyScan", { when: relative(h.scannedAt, h.now) }) : t("home.first.body")}</p>
        <div className="ho-hero-actions">
          <Button variant="primary" icon="shuffle" size="md" disabled={!actions.available} onClick={() => void shuffleLibrary()}>
            {t("home.shuffleLibrary")}
          </Button>
          <Button variant="secondary" icon="play" size="md" disabled={!player.available || newest === undefined} onClick={() => newest !== undefined && void playAlbums([{ id: newest } as AlbumRow], t("home.added"))}>
            {t("home.first.newest")}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** Resume hero (G3 01): the latest unfinished album; Also unfinished beside it (approx.), or the hero goes full width. */
function Resume({ u, others, tracks }: { u: Unfinished; others: Unfinished[]; tracks: string }) {
  const p = usePlayer();
  // the saved session is in this album: say where it stopped and continue from there
  const here = p.track?.albumId === u.id ? p.track : null;
  const [pos, setPos] = useState<number | null>(null);
  useEffect(() => {
    setPos(null);
    if (here) void albums.detail(u.id).then((d) => setPos(d ? d.tracksList.findIndex((x) => x.id === here.id) + 1 || null : null));
  }, [u.id, here?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const line = here && pos ? t("home.resume.stopped", { n: pos, time: formatTime(p.positionMs / 1000) }) : t("home.resume.next", { n: u.at, title: u.nextTitle });
  const go = () => (here ? void player.resume() : void resume(u));
  const segs = Math.min(u.tracks, 24);
  const filled = Math.round((u.heard / u.tracks) * segs);
  return (
    <section className="ho-hero" data-side={others.length > 0 || undefined} aria-labelledby="ho-resume">
      <div className="ho-hero-main">
        <button type="button" className="ho-hero-art" aria-label={t("album.open")} onClick={() => navigate("album", { albumId: u.id })}>
          <AlbumArtLive id={u.id} px={512} title={u.title} />
        </button>
        <div className="ho-hero-text">
          <span className="t-caption ho-eyebrow">{t("home.resume.eyebrow")}</span>
          <button id="ho-resume" type="button" className="t-title-2 ho-hero-title ho-ellipsis" dir="auto" onClick={() => navigate("album", { albumId: u.id })}>
            {u.title}
          </button>
          <span className="t-body ho-muted ho-ellipsis" dir="auto">
            {[u.artist, line].filter(Boolean).join(" · ")}
          </span>
          <span className="ho-progress-row">
            <span className="ho-segs" role="progressbar" aria-label={t("home.cont.progress")} aria-valuenow={u.heard} aria-valuemin={0} aria-valuemax={u.tracks} dir="ltr">
              {Array.from({ length: segs }, (_, i) => (
                <span key={i} data-on={i < filled || undefined} />
              ))}
            </span>
            <span className="t-meta ho-muted">{t("home.resume.progress", { heard: num(u.heard), n: num(u.tracks), left: formatLength(u.leftSec) })}</span>
          </span>
          <div className="ho-hero-actions">
            <Button variant="primary" icon="play" size="md" disabled={!player.available} onClick={go}>
              {t("home.cont.resume")}
            </Button>
            <Button variant="secondary" icon="shuffle" size="md" disabled={!actions.available} onClick={() => void shuffleLibrary()}>
              {t("home.shuffleLibrary")}
            </Button>
            <span className="t-meta ho-muted">{tracks}</span>
          </div>
        </div>
      </div>
      {others.length ? (
        <div className="ho-hero-side">
          <span className="t-caption ho-eyebrow ho-approx">
            {t("home.unfinished.title")}
            <span title={t("home.unfinished.approxTip", { days: 30 })} aria-label={t("home.unfinished.approxTip", { days: 30 })} role="img">
              <Icon name="info" size="xs" />
            </span>
          </span>
          <ul className="ho-list">
            {others.map((o) => (
              <li key={o.id} className="ho-unf">
                <button type="button" className="ho-line" onClick={() => navigate("album", { albumId: o.id })}>
                  <span className="ho-row-art">
                    <AlbumArtLive id={o.id} px={256} />
                  </span>
                  <span className="ho-line-text">
                    <span className="t-body-strong ho-ellipsis" dir="auto">
                      {o.title}
                    </span>
                    <span className="t-meta ho-muted ho-ellipsis" dir="auto">
                      {[o.artist, t("home.unfinished.approx", { heard: num(o.heard), n: num(o.tracks) })].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </button>
                <IconButton icon="play" size="sm" label={t("home.unfinished.resume", { title: o.title })} disabled={!player.available} onClick={() => void resume(o)} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** Heavy rotation (G3 01): tracks by plays in the last 30 days, two columns, rank · cover · title / artist · plays. */
function Rotation({ list, plays30 }: { list: HomeRotation[]; plays30: number }) {
  const [sel, setSel] = useState(-1);
  const [hot, setHot] = useState(-1);
  const playing = usePlaying();
  const [ctx, setCtx] = useState<{ at: MenuAnchor; i: number; opener: HTMLElement | null } | null>(null);
  const [props, setProps] = useState<number | null>(null);
  const ids = list.map((r) => r.id);
  const playAt = (i: number) => {
    const r = list[i];
    if (!player.available || !r || r.missing || r.unsupported || r.offline) return;
    void player.playIds(ids, i, t("home.rotation"));
  };
  const onKey = (e: KeyboardEvent<HTMLOListElement>) => {
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-rot]")];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const r = list[at];
    if (e.key === "ArrowDown") rows[Math.min(rows.length - 1, at + 1)]?.focus();
    else if (e.key === "ArrowUp") rows[Math.max(0, at - 1)]?.focus();
    else if (e.key === "Enter") playAt(at);
    else if (actions.available && rateFromKey(e, [r].filter((x) => !x.missing && !x.offline))) {
      /* 1–5 / 0 */
    } else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) setCtx({ at: { rect: rows[at].getBoundingClientRect(), align: "end" }, i: at, opener: rows[at] });
    else return;
    e.preventDefault();
  };
  return (
    <Section id="rot" title={t("home.rotation")} note={t("home.rotation.note", { n: num(plays30), days: 30 })} action={<PlayButton onClick={() => playAt(0)} />}>
      <ol className="ho-rot" onKeyDown={onKey} aria-label={t("home.rotation")}>
        {list.map((r, i) => (
          <li
            key={r.id}
            data-rot={i}
            tabIndex={i === 0 ? 0 : -1}
            className="ho-rot-row"
            aria-label={t("home.rotation.rank", { rank: i + 1, title: r.title })}
            data-box="track"
            data-selected={sel === i || undefined}
            data-playing={playing.id === r.id && playing.state !== "stopped" ? playing.state : undefined}
            onPointerEnter={() => setHot(i)}
            onPointerLeave={() => setHot(-1)}
            onClick={() => setSel(i)}
            onDoubleClick={() => playAt(i)}
            onContextMenu={(e) => {
              e.preventDefault();
              setCtx({ at: { x: e.clientX, y: e.clientY }, i, opener: e.currentTarget });
            }}
          >
            <span className="t-tech ho-rank">{num(i + 1)}</span>
            <BoxArt shape="cover" className="ho-row-art" active={hot === i} playable={!r.missing && !r.offline && !r.unsupported} play={() => playAt(i)} label={t("row.play", { title: r.title })}>
              {r.albumId ? <AlbumArtLive id={r.albumId} px={256} /> : null}
            </BoxArt>
            <span className="ho-line-text box-text">
              <span className="ho-title-line">
                <span className="t-body-strong ho-ellipsis box-title" dir="auto">
                  {r.title}
                </span>
                {playing.id === r.id && playing.state !== "stopped" ? <EqBars paused={playing.state === "paused"} /> : null}
              </span>
              {r.artist ? (
                <span className="t-meta ho-muted ho-ellipsis" dir="auto">
                  {r.artist}
                </span>
              ) : null}
            </span>
            <span className="t-meta ho-muted ho-rot-plays">{t("home.rotation.plays", { n: r.plays30 })}</span>
          </li>
        ))}
      </ol>
      {ctx ? <Menu entries={trackMenu([list[ctx.i]], { onProps: setProps })} anchor={ctx.at} label={t("ctx.label", { name: list[ctx.i].title })} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
      {props !== null ? <PropertiesDialog id={props} onClose={() => setProps(null)} /> : null}
    </Section>
  );
}
