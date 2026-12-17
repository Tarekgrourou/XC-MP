// Favorites (1.1 CR-17, G6 01–04): the R2 header band on every tab (mosaic, "n loved tracks · n rated", meta, Play ·
// Shuffle · Play next · Add to queue, From menu; on Loved & rated the actions are that tab's Play n · Add to queue)
// → command bar tabs Overview · Loved & rated · Habits (R1; Ctrl 1–3 while the page has focus). Overview: Top rated
// full width, then Recently loved and Loved artists. Loved & rated: the loved ∪ rated table (LovedTab). Nothing loved
// or rated: the plain page header and one empty state.
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { favorites, useFavVersion, type FavSummary, type LovedChip, type LovedItem, type PlayFrom } from "../../library/collections";
import { library } from "../../library/client";
import { actions } from "../../library/actions";
import { player, usePlaying, usePlayingAlbum } from "../../library/player";
import { BoxArt, BoxText, EqBars, enterIsPrimary, useBox } from "../../ui/box";
import { num, t, type MessageKey } from "../../i18n";
import { formatDate } from "../../i18n/format";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { setPrefs, usePrefs } from "../../prefs/prefs";
import { Button, Tabs } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import type { IconName } from "../../ui/icon-names";
import { CommandBar, PageHeader } from "../../ui/CommandBar";
import { Menu, useMenu } from "../../ui/Menu";
import { useRatingVersion } from "../../library/rating";
import { AlbumArtLive, CoverPlaceholder, lengthParts } from "../albums/AlbumArt";
import { ArtistAvatar } from "../artists/ArtistAvatar";
import { Section } from "../home/HomePage";
import { DetailHeader } from "../detail/DetailParts";
import { LovedTab } from "./LovedTab";
import { HabitsTab } from "./HabitsTab";
import "../home/home.css";
import "./favorites.css";
import { SimpleTrackList } from "../../ui/tracklist/SimpleTrackList";
import { ShelfMore, shelfShown, useShelfGeometry } from "../../ui/Shelf";
import { trackMenu } from "../../ui/tracklist/track-menu";
import { albumMenu } from "../albums/AlbumGrid";
import { PropertiesDialog } from "../PropertiesDialog";

type Tab = "overview" | "loved" | "habits";
const TABS: Tab[] = ["overview", "loved", "habits"];
const TAB_ICONS: IconName[] = ["grid", "heart", "clock"];
const FROM: PlayFrom[] = ["loved", "lovedFourUp", "five"];

/** "today" · "yesterday" · a date, by the local day. */
export function dayKind(ms: number): "today" | "yesterday" | "date" {
  const day = (x: number) => Math.floor((x - new Date(x).getTimezoneOffset() * 60_000) / 86_400_000);
  const d = day(Date.now()) - day(ms);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : "date";
}
const lovedOn = (ms: number) => t(`fv.lovedOn.${dayKind(ms)}` as MessageKey, { date: formatDate(ms) });

export function FavoritesPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const favVersion = useFavVersion();
  const ratingVersion = useRatingVersion();
  const [tab, setTab] = useState<Tab>(TABS.includes(entry.tab as Tab) ? (entry.tab as Tab) : "overview");
  const [sum, setSum] = useState<FavSummary | null>(null);

  useEffect(() => {
    let live = true;
    // ratings change often (keys 1–5): a short delay keeps a run of key presses to one summary
    const h = setTimeout(() => void client.ready.then(() => favorites.summary()).then((s) => live && setSum(s)), sum ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [client, changed, favVersion, ratingVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (next: Tab, chip?: LovedChip) => {
    if (next === tab && !chip) return;
    // each tab starts at the top with its own filter and focus
    saveEntry(entry, { tab: next, scrollTop: 0, filter: undefined, focus: undefined, chip });
    scrollRef.current?.scrollTo({ top: 0 });
    setTab(next);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
    const i = ["1", "2", "3"].indexOf(e.key);
    if (i < 0) return;
    e.preventDefault();
    choose(TABS[i]);
    document.getElementById(`fv-tab-${TABS[i]}`)?.focus();
  };

  const nothing = sum !== null && sum.all === 0;
  const header = (actions?: ReactNode) =>
    sum && sum.all > 0 ? <Band sum={sum} actions={actions} /> : <PageHeader title={t("fv.title")} meta={sum ? t("fv.meta", { loved: num(sum.loved), rated: num(sum.rated) }) : null} actions={actions} />;
  // R1: Overview and Habits show tabs only; Loved & rated adds filter, Show and Sort (Quality waits for Rust, see STATUS)
  const tabs = (
    <Tabs<Tab>
      look="command"
      idPrefix="fv"
      label={t("fv.tabs")}
      value={tab}
      onChange={(v) => choose(v)}
      tabs={TABS.map((k, i) => {
        const label = t(`fv.tab.${k}` as MessageKey);
        return { value: k, icon: TAB_ICONS[i], label, count: k === "loved" ? sum?.all : undefined, hint: t("fv.tab.hint", { label, n: i + 1 }), keys: `Control+${i + 1}` };
      })}
    />
  );
  const fitKey = `${tab}${document.documentElement.lang}`;
  return (
    <div className="page fv-page" onKeyDown={onKey}>
      {tab === "loved" && sum !== null && !nothing ? (
        <LovedTab entry={entry} scrollRef={scrollRef} header={header} tabs={tabs} fitKey={fitKey} />
      ) : (
        <>
          {header()}
          <CommandBar label={t("fv.tabs")} fitKey={fitKey} tabs={tabs} />
          <div id="fv-panel" role="tabpanel" aria-labelledby={`fv-tab-${tab}`} className="fv-panel">
            {sum === null ? null : tab === "habits" ? <HabitsTab scrollRef={scrollRef} /> : nothing ? <Empty /> : <Overview scrollRef={scrollRef} sum={sum} onAll5={() => choose("loved", "five")} onLoved={() => choose("loved", "all")} />}
          </div>
        </>
      )}
    </div>
  );
}

function Overview({ sum, onAll5, onLoved, scrollRef }: { scrollRef: RefObject<HTMLElement | null>; sum: FavSummary; onAll5: () => void; onLoved: () => void }) {
  return (
    <div className="fv-overview">
      <TopRated sum={sum} onAll5={onAll5} scrollRef={scrollRef} />
      {sum.recentlyLoved.length ? (
        <Section
          id="fv-recent"
          title={t("fv.recent")}
          action={
            <Button variant="ghost" size="sm" className="section-action" onClick={onLoved}>
              {t("fv.recent.all")}
              <Icon name="chev" size="xs" className="fv-chev mirror" />
            </Button>
          }
        >
          <RecentTiles items={sum.recentlyLoved} loved={sum.loved} onMore={onLoved} />
        </Section>
      ) : null}
      {sum.lovedArtists.length ? (
        <Section id="fv-artists" title={t("fv.artists")} action={<span className="t-meta ho-muted">{t("fv.artists.note")}</span>}>
          <ul className="fv-artists">
            {sum.lovedArtists.map((a) => (
              <li key={a.id}>
                <LovedArtist id={a.id} name={a.name} loved={a.loved} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}

/** Header band: mosaic · "Your favorites" · "n loved tracks · n rated" · meta · actions · From menu (R2). `actions`
 *  replaces the play buttons and the From menu (Loved & rated: Play n · Add to queue on the current filter). */
function Band({ sum, actions: own }: { sum: FavSummary; actions?: ReactNode }) {
  const { favFrom } = usePrefs();
  const fromMenu = useMenu();
  const fi = FROM.indexOf(favFrom);
  const total = sum.from[fi];
  const off = !total.tracks || !player.available;
  const play = (mode: "play" | "shuffle" | "next" | "queue") => void actions.playGroup("favorites", fi, t("fv.title"), mode);
  const len = lengthParts(sum.from[0].durationSec);
  const meta = [
    t(len.h ? "length.hmin" : "length.min", len),
    t("artists.meta", { n: sum.lovedArtistsTotal }),
    ...(sum.lastLovedAt ? [t(`fv.lastLoved.${dayKind(sum.lastLovedAt)}` as MessageKey, { date: formatDate(sum.lastLovedAt) })] : []),
  ].join(" · ");
  const cells = [0, 1, 2, 3].map((i) => sum.mosaic[i]);
  const fromLabel = t(`fv.from.${favFrom}` as MessageKey, { n: favFrom === "five" ? 5 : 4 });
  return (
    <DetailHeader
      art={
        <div className="fv-mosaic" aria-hidden>
          {cells.map((id, i) => (id ? <AlbumArtLive key={`${i}-${id}`} id={id} px={256} /> : <CoverPlaceholder key={`p${i}`} />))}
        </div>
      }
      eyebrow={t("fv.hero.eyebrow")}
      title={`${t("fv.hero.loved", { n: sum.loved })} · ${t("fv.hero.rated", { n: num(sum.rated) })}`}
      meta={[<span>{meta}</span>]}
      actionsLabel={t("fv.hero")}
      actions={
        own ?? (
          <>
            <Button variant="primary" icon="play" size="md" disabled={off} onClick={() => play("play")}>
              {t("fv.play")}
            </Button>
            <Button variant="secondary" icon="shuffle" size="md" disabled={off} onClick={() => play("shuffle")}>
              {t("album.shuffle")}
            </Button>
            <Button variant="secondary" size="md" disabled={off} onClick={() => play("next")}>
              {t("album.playNext")}
            </Button>
            <Button variant="secondary" size="md" disabled={off} onClick={() => play("queue")}>
              {t("album.addToQueue")}
            </Button>
          </>
        )
      }
      extra={
        own ? null : (
          <>
            <Button variant="secondary" size="sm" className="fv-from" aria-haspopup="menu" aria-label={t("fv.from.label", { from: fromLabel })} onClick={(e) => fromMenu.openFromButton(e.currentTarget)}>
              <span className="fv-from-k">{t("fv.from")}</span>
              <span className="fv-from-v">{fromLabel}</span>
              <Icon name="down" size="xs" />
            </Button>
            {fromMenu.state ? (
              <Menu
                entries={FROM.map((f) => ({ id: f, checked: f === favFrom, label: t(`fv.from.${f}` as MessageKey, { n: f === "five" ? 5 : 4 }), onSelect: () => setPrefs({ favFrom: f }) }))}
                anchor={fromMenu.state.anchor}
                label={t("fv.from")}
                onClose={fromMenu.close}
                returnFocus={fromMenu.state.opener}
              />
            ) : null}
          </>
        )
      }
    />
  );
}

/** Top rated: 5 rows (48 px) with cover, title / artist, stars, plays, time. Enter / double-click plays the list. */
function TopRated({ sum, onAll5, scrollRef }: { sum: FavSummary; onAll5: () => void; scrollRef: RefObject<HTMLElement | null> }) {
  const list = sum.topRated;
  const five = sum.from[2].tracks;
  return (
    <Section
      id="fv-top"
      title={t("fv.top")}
      className="fv-toprated"
      action={
        five ? (
          <Button variant="ghost" size="sm" className="section-action" onClick={onAll5}>
            {t("fv.top.all", { s: 5, n: num(five) })}
            <Icon name="chev" size="xs" className="fv-chev mirror" />
          </Button>
        ) : undefined
      }
    >
      {list.length ? (
        <SimpleTrackList id="fv-top" label={t("fv.top")} pattern="artwork" cols={["rating", "fav", "plays", "time"]} tracks={list} context={t("fv.top")} scrollRef={scrollRef} dragOut short />
      ) : (
        <p className="t-meta ho-muted">{t("fv.top.none")}</p>
      )}
    </Section>
  );
}

/** Loved artist (Favorites Overview): the avatar plays the artist, the name opens the page (R7). */
function LovedArtist({ id, name, loved }: { id: number; name: string; loved: number }) {
  const [hot, setHot] = useState(false);
  const open = () => navigate("artist", { artistId: id });
  const box = useBox("artist", { open });
  return (
    <div className="fv-artist" role="group" tabIndex={0} aria-label={name} {...box.root} onPointerEnter={() => setHot(true)} onPointerLeave={() => setHot(false)} onKeyDown={(e) => enterIsPrimary(e, open)}>
      <BoxArt shape="circle" active={hot} playable={actions.available} play={() => void actions.playGroup("artist", id, name, "play")} label={t("row.play", { title: name })}>
        <ArtistAvatar name={name} size="md" />
      </BoxArt>
      <BoxText className="fv-artist-text" onClick={box.text.onClick}>
        <span className="t-label fv-ellipsis box-title" dir="auto">
          {name}
        </span>
        <span className="t-meta ho-muted">{t("fv.artists.loved", { n: num(loved) })}</span>
      </BoxText>
    </div>
  );
}

/** Recently loved: cover tiles, newest first. R7: the cover plays (track or album); the text opens an album or
    selects a track. Albums carry the Album word. */
/** R4 shelf, one row; more than fit: "+N more" (loved tracks not shown) opens Loved & rated, newest first. */
function RecentTiles({ items: all, loved, onMore }: { items: LovedItem[]; loved: number; onMore: () => void }) {
  const ref = useRef<HTMLUListElement>(null);
  const { cols } = useShelfGeometry(ref);
  const items = all.slice(0, shelfShown(all.length, cols, true));
  const rest = items.length < all.length ? Math.max(all.length - items.length, loved - items.filter((x) => x.kind === "track").length) : 0;
  const [sel, setSel] = useState("");
  const [hot, setHot] = useState("");
  const [ctx, setCtx] = useState<{ x: number; y: number; item: LovedItem; opener: HTMLElement } | null>(null);
  const [props, setProps] = useState<number | null>(null);
  const playing = usePlaying();
  const playingAlbum = usePlayingAlbum();
  const tracks = items.filter((x) => x.kind === "track");
  const play = (id: number) => {
    const i = tracks.findIndex((x) => x.id === id);
    const r = tracks[i];
    if (!player.available || !r || r.missing || r.unsupported || r.offline) return;
    void player.playIds(
      tracks.map((x) => x.id),
      i,
      t("fv.recent"),
    );
  };
  return (
    <ul ref={ref} className="fv-tiles shelf-row" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {items.map((x) => {
        const album = x.kind === "album";
        const art = album ? x.id : x.albumId;
        const title = album ? x.title : x.title;
        const key = `${x.kind}-${x.id}`;
        const open = () => navigate("album", { albumId: x.id });
        const now = album ? playingAlbum === x.id : playing.id === x.id && playing.state !== "stopped";
        return (
          <li key={key}>
            <div
              className="fv-tile"
              role="group"
              tabIndex={0}
              aria-label={title}
              data-box={album ? "album" : "track"}
              data-selected={sel === key || undefined}
              data-playing={now || undefined}
              onPointerEnter={() => setHot(key)}
              onPointerLeave={() => setHot("")}
              onKeyDown={(e) => enterIsPrimary(e, album ? open : () => play(x.id))}
              onDoubleClick={(e) => {
                if ((e.target as HTMLElement).closest(".box-play")) return;
                if (album) open();
                else play(x.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setSel(key);
                setCtx({ x: e.clientX, y: e.clientY, item: x, opener: e.currentTarget as HTMLElement });
              }}
            >
              <BoxArt shape="tile" className="fv-tile-art" active={hot === key} play={() => (album ? void actions.playGroup("album", x.id, title, "play") : play(x.id))} label={t("row.play", { title })}>
                {art ? <AlbumArtLive id={art} px={256} /> : <CoverPlaceholder />}
              </BoxArt>
              <BoxText onClick={(e) => (album && !e.ctrlKey && !e.metaKey && !e.shiftKey ? open() : setSel(key))}>
                <span className="fv-line">
                  <span className="t-label fv-ellipsis box-title" dir="auto">
                    {title}
                  </span>
                  {now ? <EqBars /> : null}
                </span>
                {x.artist ? (
                  <span className="t-meta ho-muted fv-ellipsis" dir="auto">
                    {x.artist}
                  </span>
                ) : null}
                <span className="t-meta ho-muted fv-ellipsis">{album ? `${t("fv.recent.album")} · ${lovedOn(x.at)}` : lovedOn(x.at)}</span>
              </BoxText>
            </div>
          </li>
        );
      })}
      {rest ? (
        <li>
          <ShelfMore n={rest} unit={t("fv.more.loved", { n: rest })} onOpen={onMore} />
        </li>
      ) : null}
      {ctx ? (
        <Menu
          entries={ctx.item.kind === "album" ? albumMenu(ctx.item) : trackMenu([ctx.item], { onProps: setProps })}
          anchor={{ x: ctx.x, y: ctx.y }}
          label={t("ctx.label", { name: ctx.item.title })}
          onClose={() => setCtx(null)}
          returnFocus={ctx.opener}
        />
      ) : null}
      {props !== null ? <PropertiesDialog id={props} onClose={() => setProps(null)} /> : null}
    </ul>
  );
}

/** Nothing loved or rated: heart glyph, heading, one sentence, Go to Browse. */
function Empty() {
  return (
    <div className="fv-empty">
      <Icon name="heart" size="lg" className="fv-empty-glyph" />
      <p className="t-heading">{t("fv.empty.title")}</p>
      <p className="t-body ho-muted">{t("fv.empty.body")}</p>
      <Button variant="secondary" onClick={() => navigate("browse")}>
        {t("fv.empty.action")}
      </Button>
    </div>
  );
}
