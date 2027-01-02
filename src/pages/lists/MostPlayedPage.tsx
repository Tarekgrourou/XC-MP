// 1.3 CR-29 N4 · Most played (E17 `mp`): glyph band → Tracks (top 100, P5 ranked rows, Period on the heading) →
// Albums (top 50) → Artists (top 50). Plays are counted in the period as in Favorites › Habits; the list follows new
// plays (`play-recorded`) and library changes. Entry: Home › Heavy rotation "Show all".
import { useEffect, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { num, t, type MessageKey } from "../../i18n";
import { library } from "../../library/client";
import { lists, usePlayRecorded, type MostPlayed, type MostPlayedPeriod } from "../../library/lists";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { Ranked, type RankRow } from "../../ui/Ranked";
import { SimpleTrackList } from "../../ui/tracklist/SimpleTrackList";
import { AlbumArtLive, CoverPlaceholder } from "../albums/AlbumArt";
import { ArtistAvatar } from "../artists/ArtistAvatar";
import { DetailSection } from "../detail/DetailParts";
import { ToolButton } from "../TableControls";
import { ListBand } from "./ListBand";
import "../all-music.css";
import "../favorites/favorites.css";
import "../home/home.css";
import "./lists.css";

const PERIODS: { key: MostPlayedPeriod; label: MessageKey }[] = [
  { key: "all", label: "mp.period.all" },
  { key: "year", label: "mp.period.year" },
  { key: "days30", label: "mp.period.days30" },
];

type Props = { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> };

export const MostPlayedPage = (p: Props) => (
  <div className="page ls-page dh-page">
    <MostPlayedLists {...p} band={(ids) => <ListBand glyph="levels" title={t("mp.title")} meta={t("mp.meta")} ids={ids} />} />
  </div>
);

/** Tracks, Albums and Artists with the Period menu: the page, and the Most played tab in Favorites (1.4 CR-45), which has no band. */
export function MostPlayedLists({ entry, scrollRef, band }: Props & { band?: (ids: number[]) => ReactNode }) {
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const plays = usePlayRecorded();
  const [period, setPeriod] = useState<MostPlayedPeriod>(PERIODS.some((p) => p.key === entry.period) ? (entry.period as MostPlayedPeriod) : "all");
  const [data, setData] = useState<MostPlayed | null>(null);
  const menu = useMenu();
  useEffect(() => {
    let live = true;
    void client.ready.then(() => lists.mostPlayed(period)).then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, [client, period, changed, plays]);
  useEffect(() => saveEntry(entry, { period }), [entry, period]);

  const title = t("mp.title");
  const tracks = data?.tracks ?? [];
  const top = Math.max(1, tracks[0]?.playsIn ?? 1);
  const periodLabel = t(PERIODS.find((p) => p.key === period)!.label);
  const entries: MenuEntry[] = PERIODS.map((p) => ({ id: p.key, checked: p.key === period, label: t(p.label), onSelect: () => setPeriod(p.key) }));
  const albums: RankRow[] = (data?.albums ?? []).map((a) => ({
    key: a.id,
    name: a.title,
    sub: a.artist ?? "",
    n: a.playsIn,
    art: <span className="hb-rank-cover">{a.offline ? <CoverPlaceholder title={a.title} /> : <AlbumArtLive id={a.id} px={256} title={a.title} />}</span>,
    open: () => navigate("album", { albumId: a.id }),
  }));
  const artists: RankRow[] = (data?.artists ?? []).map((a) => ({
    key: a.id,
    name: a.name,
    sub: t("browse.more.albums", { n: a.albums }),
    n: a.playsIn,
    art: <ArtistAvatar name={a.name} size="md" />,
    open: () => navigate("artist", { artistId: a.id }),
  }));
  if (!data) return null;
  return (
    <>
      {band?.(tracks.map((r) => r.id))}
      <DetailSection
        id="mp-tracks-h"
        title={t("ls.sec.tracks")}
        meta={t("mp.top", { n: 100 })}
        controls={
          <>
            <ToolButton onOpen={(el) => menu.openFromButton(el, "end")} expanded={!!menu.state} label={t("mp.period", { key: periodLabel })}>
              <span className="tm-tbtn-val">{t("mp.period", { key: periodLabel })}</span>
            </ToolButton>
            {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={t("mp.periodMenu")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
          </>
        }
      >
        {tracks.length ? (
          <SimpleTrackList
            id="mp-tracks"
            label={t("mp.tracks.label")}
            pattern="ranked"
            cols={["bar", "plays"]}
            tracks={tracks}
            context={title}
            scrollRef={scrollRef}
            barOf={(r) => ((r as (typeof tracks)[number]).playsIn ?? 0) / top}
            playsOf={(r, i) => {
              const n = (r as (typeof tracks)[number]).playsIn ?? 0;
              return i === 0 ? t("home.rotation.plays", { n }) : num(n);
            }}
            dragOut
          />
        ) : (
          <p className="t-body ho-muted ls-none">{t("mp.none")}</p>
        )}
      </DetailSection>
      {albums.length ? (
        <DetailSection id="mp-albums-h" title={t("ls.sec.albums")} meta={t("mp.top", { n: 50 })}>
          <Ranked rows={albums} label={t("ls.sec.albums")} />
        </DetailSection>
      ) : null}
      {artists.length ? (
        <DetailSection id="mp-artists-h" title={t("ls.sec.artists")} meta={t("mp.top", { n: 50 })}>
          <Ranked rows={artists} label={t("ls.sec.artists")} />
        </DetailSection>
      ) : null}
    </>
  );
}
