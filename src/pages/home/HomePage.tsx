// Home (screen 01): directory header → Continue listening (+ also unfinished) → Heavy rotation → From your
// Favorites · Artists you came back to → New in your library · Rediscover → Your whole library.
// Every section comes from play history and dates the library has; a section with nothing to show is skipped.
// Customize Home (order / hide) arrives with Settings in 5E.
import { useFavVersion } from "../../library/collections";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { albums, homeData, type AlbumRow, type HomeData, type Unfinished } from "../../library/albums";
import { actions } from "../../library/actions";
import { library } from "../../library/client";
import { player } from "../../library/player";
import { t, num } from "../../i18n";
import { navigate, type NavEntry } from "../../shell/nav";
import { setPrefs } from "../../prefs/prefs";
import { Icon } from "../../ui/Icon";
import { Button, IconButton } from "../../ui/controls";
import { Menu, type MenuEntry } from "../../ui/Menu";
import { AlbumArtLive } from "../albums/AlbumArt";
import { AlbumGrid, albumMenu } from "../albums/AlbumGrid";
import { playAlbum } from "../albums/AlbumActions";
import { ArtistAvatar } from "../artists/ArtistAvatar";
import { CompactTracks } from "../CompactTracks";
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

/** Resume an album at its next track (album order), as Continue listening does. */
async function resume(u: Unfinished, from: number) {
  if (!player.available) return;
  const d = await albums.detail(u.id);
  if (!d) return;
  void player.playIds(
    d.tracksList.map((x) => x.id),
    Math.max(0, Math.min(d.tracksList.length - 1, from)),
    d.title,
  );
}

export function Section({ id, title, note, action, children, className }: { id: string; title: string; note?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`ho-section ${className ?? ""}`} aria-labelledby={`ho-${id}`}>
      <div className="section-head">
        <h2 id={`ho-${id}`} className="t-heading">{title}</h2>
        {note ? <span className="t-meta section-note">{note}</span> : null}
        {action}
      </div>
      {children}
    </section>
  );
}

export function HomePage({ entry }: { entry: NavEntry }) {
  void entry;
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const favs = useFavVersion(); // From your Favorites follows changes made elsewhere
  const [h, setH] = useState<HomeData | null>(null);
  const [ctx, setCtx] = useState<{ x: number; y: number; items: MenuEntry[]; label: string; opener: HTMLElement } | null>(null);
  useEffect(() => {
    let live = true;
    void client.ready.then(() => homeData()).then((d) => live && setH(d));
    return () => {
      live = false;
    };
  }, [client, changed, favs]);
  const albumCtx = (e: React.MouseEvent, a: AlbumRow) => {
    e.preventDefault();
    setCtx({ x: e.clientX, y: e.clientY, items: albumMenu(a), label: t("ctx.label", { name: a.title }), opener: e.currentTarget as HTMLElement });
  };

  const meta = h
    ? t("home.meta", { albums: t("albums.meta", { n: h.albums }), artists: t("artists.meta", { n: h.artists }), tracks: t("allMusic.meta.tracks", { n: h.tracks }) })
    : "";
  const nothing = h && !h.cont && !h.rotation.length && !h.artistsBack.length && !h.rediscover.length && !h.favorites.length;
  return (
    <div className="page ho-page">
      <header className="page-header">
        <h1 className="t-title-1">{t("home.title")}</h1>
        <span className="t-meta page-meta">{meta}</span>
        <div className="page-actions">
          <Button variant="secondary" icon="shuffle" size="md" disabled={!actions.available} onClick={() => void shuffleLibrary()}>
            {t("home.shuffleLibrary")}
          </Button>
          <Button variant="secondary" icon="note" size="md" onClick={() => navigate("all-music")}>
            {t("home.allMusic")}
          </Button>
        </div>
      </header>
      {!h ? null : (
        <>
          {h.cont ? <Continue u={h.cont} others={h.unfinished} now={h.now} onCtx={albumCtx} /> : null}

          {h.rotation.length ? (
            <Section id="rot" title={t("home.rotation")} note={t("home.rotation.note", { n: h.plays30 })}>
              <ol className="ho-rot">
                {h.rotation.map((a, i) => (
                  <li key={a.id}>
                    <AlbumLine
                      a={a}
                      lead={<span className="ho-rank t-heading">{num(i + 1)}</span>}
                      label={t("home.rotation.rank", { rank: i + 1, title: a.title })}
                      sub={t("home.rotation.sub", { artist: a.artist ?? "", n: a.plays })}
                      onCtx={albumCtx}
                    />
                  </li>
                ))}
              </ol>
            </Section>
          ) : null}

          {h.favorites.length || h.artistsBack.length ? (
            <div className="ho-group">
              {h.favorites.length ? (
                <Section
                  id="fav"
                  title={t("home.favorites")}
                  note={t("home.favorites.note", { n: h.favoritesTotal })}
                  // A7 / B6: the list shows the newest 5; See all opens every favorite track
                  action={
                    <Button variant="ghost" className="section-action" onClick={() => navigate("favorites", { tab: "tracks" })}>
                      {t("home.added.seeAll")}
                    </Button>
                  }
                >
                  <CompactTracks tracks={h.favorites} context={t("home.favorites")} label={t("home.favorites")} covers />
                  {/* B7: play / shuffle all favorite tracks, not only the 5 shown */}
                  <div className="section-actions">
                    <Button variant="secondary" icon="play" size="sm" disabled={!player.available} onClick={() => void actions.playGroup("favorites", 0, t("home.favorites"), "play")}>
                      {t("home.favorites.play")}
                    </Button>
                    <Button variant="secondary" icon="shuffle" size="sm" disabled={!player.available} onClick={() => void actions.playGroup("favorites", 0, t("home.favorites"), "shuffle")}>
                      {t("album.shuffle")}
                    </Button>
                  </div>
                </Section>
              ) : null}
              {h.artistsBack.length ? (
                <Section id="art" title={t("home.artists")}>
                  <ul className="ho-list">
                    {h.artistsBack.map((r) => {
                      const max = h.artistsBack[0].plays || 1;
                      return (
                        <li key={r.id}>
                          <button type="button" className="ho-line" onClick={() => navigate("artist", { artistId: r.id })}>
                            <ArtistAvatar name={r.name} size="sm" />
                            <span className="ho-line-text">
                              <span className="t-body-strong ho-ellipsis" dir="auto">{r.name}</span>
                              <span className="t-meta ho-muted">{t("home.artists.line", { n: r.plays, albums: t("artists.row.albums", { n: r.albums }) })}</span>
                            </span>
                            <span className="ho-bar" aria-hidden>
                              <span style={{ inlineSize: `${Math.round((r.plays / max) * 100)}%` }} />
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </Section>
              ) : null}
            </div>
          ) : null}

          {h.added.length || h.rediscover.length ? (
            <div className="ho-group">
              {h.added.length ? (
                <Section
                  id="new"
                  title={t("home.added")}
                  note={t("home.added.note", { n: h.addedTotal })}
                  // B6: See all opens Albums, newest first
                  action={
                    <Button
                      variant="ghost"
                      className="section-action"
                      onClick={() => {
                        setPrefs({ albumsSort: "added", albumsDir: -1 });
                        navigate("albums", {});
                      }}
                    >
                      {t("home.added.seeAll")}
                    </Button>
                  }
                >
                  <div className="ho-added">
                    <AlbumGrid albums={h.added} label={t("home.added")} minVar="--home-card-min" />
                  </div>
                </Section>
              ) : null}
              {h.rediscover.length ? (
                <Section id="red" title={t("home.rediscover")}>
                  <ul className="ho-list">
                    {h.rediscover.map((a) => (
                      <li key={a.id}>
                        <AlbumLine a={a} sub={[a.artist, a.year].filter(Boolean).join(" · ")} extra={t("home.rediscover.line", { when: relative(a.when, h.now) })} onCtx={albumCtx} />
                      </li>
                    ))}
                  </ul>
                </Section>
              ) : null}
            </div>
          ) : null}

          {nothing ? (
            <div className="ho-empty">
              <p className="t-heading">{t("home.empty.title")}</p>
              <p className="t-body ho-muted">{t("home.empty.body")}</p>
            </div>
          ) : null}

          <Section id="lib" title={t("home.browse")}>
            <div className="ho-browse">
              <BrowseTile icon="note" label={t("home.allMusic")} sub={t("allMusic.meta.tracks", { n: h.tracks })} onClick={() => navigate("all-music")} />
              <BrowseTile icon="disc" label={t("albums.title")} sub={t("albums.meta", { n: h.albums })} onClick={() => navigate("albums")} />
              <BrowseTile icon="user" label={t("artists.title")} sub={t("artists.meta", { n: h.artists })} onClick={() => navigate("artists")} />
            </div>
          </Section>
        </>
      )}
      {ctx ? <Menu entries={ctx.items} anchor={{ x: ctx.x, y: ctx.y }} label={ctx.label} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
    </div>
  );
}

async function shuffleLibrary() {
  const client = library();
  await client.ready;
  const v = await client.query({ sort: { key: "library", dir: 1 }, filter: "", hideUnavailable: true });
  if (v && v.count) await actions.shuffleView(v.viewId, t("home.libraryContext"));
}

/** Continue listening card (XC-Shelf · Continue listening: progress strip) + the other unfinished albums. */
function Continue({ u, others, now, onCtx }: { u: Unfinished; others: Unfinished[]; now: number; onCtx: (e: React.MouseEvent, a: AlbumRow) => void }) {
  const pct = Math.round(((u.at - 1) / u.tracks) * 100);
  return (
    <section className="ho-cont" aria-labelledby="ho-cont">
      <div className="ho-cont-main" onContextMenu={(e) => onCtx(e, u)}>
        <button type="button" className="ho-cont-art" aria-label={t("album.open")} onClick={() => navigate("album", { albumId: u.id })}>
          <AlbumArtLive id={u.id} px={600} title={u.title} />
        </button>
        <div className="ho-cont-text">
          <span id="ho-cont" className="t-caption ho-eyebrow">{t("home.cont.eyebrow")}</span>
          <button type="button" className="t-title-2 ho-cont-title ho-ellipsis" dir="auto" onClick={() => navigate("album", { albumId: u.id })}>
            {u.title}
          </button>
          <span className="t-body ho-muted ho-ellipsis" dir="auto">{[u.artist, u.year].filter(Boolean).join(" · ")}</span>
          <span className="t-meta ho-faint">{t("home.played", { when: relative(u.lastPlayed, now) })}</span>
          <span className="ho-grow" />
          <span className="t-meta ho-muted ho-ellipsis" dir="auto">{t("home.cont.track", { at: u.at, n: u.tracks, title: u.nextTitle })}</span>
          <span className="ho-progress" role="progressbar" aria-label={t("home.cont.progress")} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ inlineSize: `${pct}%` }} />
          </span>
          <div className="ho-cont-actions">
            <Button variant="primary" icon="play" size="md" disabled={!player.available} onClick={() => void resume(u, u.at - 1)}>
              {t("home.cont.resume")}
            </Button>
            <Button variant="secondary" size="md" disabled={!player.available} onClick={() => playAlbum(u, "play")}>
              {t("home.cont.startOver")}
            </Button>
          </div>
        </div>
      </div>
      {others.length ? (
        <div className="ho-cont-side">
          <span className="t-caption ho-eyebrow">{t("home.unfinished")}</span>
          <ul className="ho-list">
            {others.map((o) => {
              const p = Math.round(((o.at - 1) / o.tracks) * 100);
              return (
                <li key={o.id} className="ho-unf" onContextMenu={(e) => onCtx(e, o)}>
                  <button type="button" className="ho-line" onClick={() => navigate("album", { albumId: o.id })}>
                    <span className="ho-row-art">
                      <AlbumArtLive id={o.id} px={256} />
                    </span>
                    <span className="ho-line-text">
                      <span className="t-body-strong ho-ellipsis" dir="auto">{o.title}</span>
                      <span className="t-meta ho-muted ho-ellipsis" dir="auto">{t("home.unfinished.line", { artist: o.artist ?? "", at: o.at, n: o.tracks })}</span>
                    </span>
                    <span className="ho-progress ho-progress-sm" aria-hidden>
                      <span style={{ inlineSize: `${p}%` }} />
                    </span>
                  </button>
                  <IconButton icon="play" size="sm" look="solid-round" label={t("home.unfinished.resume", { title: o.title })} disabled={!player.available} onClick={() => void resume(o, o.at - 1)} />
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** A 52-high album line: optional lead (rank) · art 40 · title / sub · optional extra. Click opens the album. */
function AlbumLine({ a, sub, extra, lead, label, onCtx }: { a: AlbumRow; sub: string; extra?: string; lead?: ReactNode; label?: string; onCtx: (e: React.MouseEvent, a: AlbumRow) => void }) {
  return (
    <div className="ho-albumline" onContextMenu={(e) => onCtx(e, a)}>
      <button type="button" className="ho-line" aria-label={label} onClick={() => navigate("album", { albumId: a.id })}>
        {lead}
        <span className="ho-row-art">
          <AlbumArtLive id={a.id} px={256} />
        </span>
        <span className="ho-line-text">
          <span className="t-body-strong ho-ellipsis" dir="auto">{a.title}</span>
          <span className="t-meta ho-muted ho-ellipsis" dir="auto">{sub}</span>
        </span>
        {extra ? <span className="t-meta ho-faint ho-extra">{extra}</span> : null}
      </button>
      <IconButton icon="addq" size="sm" label={t("ctx.addToQueue")} className="ho-line-act" disabled={a.offline || !player.available} onClick={() => playAlbum(a, "queue")} />
    </div>
  );
}

function BrowseTile({ icon, label, sub, onClick }: { icon: "note" | "disc" | "user"; label: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" className="ho-tile" onClick={onClick}>
      <Icon name={icon} size="md" />
      <span className="ho-line-text">
        <span className="t-body-strong">{label}</span>
        <span className="t-meta ho-muted">{sub}</span>
      </span>
    </button>
  );
}
