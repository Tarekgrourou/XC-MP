// Home 1.1 (CR-07, G3 01–02, G2 01–05): four sections, each answering one question, from play history and the
// dates the library has: Resume (+ Also unfinished, approx.) → New in library → Rediscover → Recently played | Heavy
// rotation (1.3 E14: side by side, P3 and P5 rows on the shared list).
// No plays yet → the first-run library card replaces Resume (Shuffle library · Play newest album).
// A section with nothing to show is left out; Heavy rotation needs 20 plays in 30 days.
import { useEffect, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { albums, homeData, homeRediscoverRefresh, type AlbumRow, type HomeData, type HomeRotation, type Unfinished } from "../../library/albums";
import { actions } from "../../library/actions";
import { library } from "../../library/client";
import { player, usePlayer } from "../../library/player";
import { usePlayRecorded } from "../../library/lists";
import type { TrackRow } from "../../library/types";
import { SimpleTrackList } from "../../ui/tracklist/SimpleTrackList";
import { t, num } from "../../i18n";
import { formatTime } from "../../mock/library";
import { drawerKey } from "../../shell/drawer";
import { navigate, type NavEntry } from "../../shell/nav";
import { setPrefs } from "../../prefs/prefs";
import { Icon } from "../../ui/Icon";
import { Button, IconButton } from "../../ui/controls";
import { AlbumArtLive } from "../albums/AlbumArt";
import { AlbumGrid } from "../albums/AlbumGrid";
import { formatLength } from "../albums/AlbumTracklist";
import "./home.css";
import { relative } from "../../i18n/relative";

export { relative };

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

export function HomePage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const [h, setH] = useState<HomeData | null>(null);
  const [round, setRound] = useState(0);
  const plays = usePlayRecorded();
  useEffect(() => {
    let live = true;
    void client.ready.then(() => homeData(tzMin())).then((d) => live && setH(d));
    return () => {
      live = false;
    };
  }, [client, changed, round, plays]);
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
              <SeeAll onClick={() => navigate("recently-added")} />
            </>
          }
        >
          <AlbumGrid
            albums={h.added}
            label={t("home.added")}
            drawer={drawerKey(entry, "added")}
            oneRow
            subOf={addedSub}
            total={Math.max(h.added.length, h.addedTotal)}
            more={{
              unit: (n) => t("browse.more.albums", { n }),
              onOpen: () => navigate("recently-added"),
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
            drawer={drawerKey(entry, "rediscover")}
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

      {h.recent.length || h.rotation.length ? (
        <div className="ho-pair">
          {h.recent.length ? <RecentlyPlayed list={h.recent} now={h.now} scrollRef={scrollRef} /> : null}
          {h.rotation.length ? <Rotation list={h.rotation} plays30={h.plays30} scrollRef={scrollRef} /> : null}
        </div>
      ) : null}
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
    let live = true;
    if (here) void albums.detail(u.id).then((d) => live && setPos(d ? d.tracksList.findIndex((x) => x.id === here.id) + 1 || null : null));
    return () => {
      live = false;
    };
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
/** 1.3 CR-32 N8 Recently played: the last 8 different tracks, P3 rows with the time of the latest play. */
function RecentlyPlayed({ list, now, scrollRef }: { list: (TrackRow & { at: number })[]; now: number; scrollRef: RefObject<HTMLElement | null> }) {
  return (
    <Section id="recent" title={t("home.recent")}>
      <SimpleTrackList
        id="ho-recent"
        label={t("home.recent")}
        pattern="artwork"
        cols={["added", "fav", "time"]}
        tracks={list}
        context={t("home.recent")}
        scrollRef={scrollRef}
        addedOf={(r) => <>{ago((r as TrackRow & { at: number }).at, now)}</>}
        keep={["added"]}
        short
        dragOut
      />
    </Section>
  );
}

/** "now" · "12 min ago" · "3 h ago", then "yesterday" / "3 days ago" */
function ago(at: number, now: number) {
  const min = Math.floor(Math.max(0, now - at) / 60_000);
  if (min < 1) return t("home.ago.now");
  if (min < 60) return t("home.ago.min", { n: min });
  if (min < 24 * 60) return t("home.ago.h", { n: Math.floor(min / 60) });
  return relative(at, now);
}

/** Heavy rotation (1.3 E14: P5 ranked rows beside Recently played): plays in the last 30 days; "See all" opens Most
 *  played (CR-29, its only entry point). */
function Rotation({ list, plays30, scrollRef }: { list: HomeRotation[]; plays30: number; scrollRef: RefObject<HTMLElement | null> }) {
  const top = Math.max(1, list[0]?.plays30 ?? 1);
  return (
    <Section
      id="rot"
      title={t("home.rotation")}
      note={t("home.rotation.note", { n: num(plays30), days: 30 })}
      action={<SeeAll onClick={() => navigate("most-played", { tab: "days30" })} />}
    >
      <SimpleTrackList
        id="ho-rot"
        label={t("home.rotation")}
        pattern="ranked"
        cols={["bar", "plays"]}
        tracks={list}
        context={t("home.rotation")}
        scrollRef={scrollRef}
        barOf={(r) => (r as HomeRotation).plays30 / top}
        playsOf={(r, i) => (i === 0 ? t("home.rotation.plays", { n: (r as HomeRotation).plays30 }) : num((r as HomeRotation).plays30))}
        short
        dragOut
      />
    </Section>
  );
}
