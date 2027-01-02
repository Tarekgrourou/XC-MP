// 1.3 CR-27 (N1) smart playlist page (E17 `sm`): band (mosaic with the AUTO chip, "Smart playlist", name, "86 tracks ·
// 7 h 12 min", Play · Shuffle · Play next · Add to queue, pin, ⋯) → Rule (the conditions as chips, "match all", Sort,
// Edit rule) → Results ("86 · updates live", P3 artwork rows: added · ♥ · plays · time). Results are worked out in Rust
// on open and again when the library changes, the rules change, or (for play rules) a play is recorded.
import { exportM3uEntry } from "../../library/m3u";
import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { num, t } from "../../i18n";
import { formatDate } from "../../i18n/format";
import { relative } from "../../i18n/relative";
import { actions } from "../../library/actions";
import { library } from "../../library/client";
import { useSmartVersion } from "../../library/collections";
import { usePlayRecorded } from "../../library/lists";
import { player } from "../../library/player";
import { chip, deleteSmart, smart, SORTS, usesPlays, useRuleInputs, type SmartInfo } from "../../library/smart";
import type { TrackRow } from "../../library/types";
import type { NavEntry } from "../../shell/nav";
import { Button, IconButton } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { PinButton } from "../../ui/PinButton";
import { SimpleTrackList, useIdRows } from "../../ui/tracklist/SimpleTrackList";
import { AlbumArtLive, CoverPlaceholder, lengthParts } from "../albums/AlbumArt";
import { DetailHeader, DetailSection } from "../detail/DetailParts";
import { ToolButton } from "../TableControls";
import { SmartRuleEditor } from "./SmartRuleEditor";
import "../all-music.css";
import "../favorites/favorites.css";
import "../home/home.css";
import "./playlists.css";

const DAY = 86_400_000;
/** "today" · "2 days ago" within a week, then the date (the artwork row says "added" itself) */
const addedCell = (ms: number, now: number) => (now - ms < 7 * DAY ? relative(ms, now) : formatDate(ms));

export function SmartPlaylistPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const id = entry.smartId ?? 0;
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const version = useSmartVersion();
  const plays = usePlayRecorded();
  const [info, setInfo] = useState<SmartInfo | null | undefined>(undefined);
  const [ids, setIds] = useState<number[]>([]);
  const [editing, setEditing] = useState(false);
  const sortMenu = useMenu();
  // a play moves the results only when a rule counts plays
  const playKey = info && usesPlays(info.rules) ? plays : 0;
  // a love or a rating moves the results when a rule reads them
  const inputs = useRuleInputs(info?.rules ?? []);
  useEffect(() => {
    let live = true;
    void client.ready
      .then(() => Promise.all([smart.detail(id), smart.ids(id)]))
      .then(([d, x]) => {
        if (!live) return;
        setInfo(d);
        setIds(x);
      });
    return () => {
      live = false;
    };
  }, [client, id, changed, version, playKey, inputs]);
  const source = useIdRows(ids);

  if (info === null) {
    return (
      <div className="page">
        <div className="fv-empty">
          <p className="t-heading">{t("sm.notFound")}</p>
        </div>
      </div>
    );
  }
  if (!info) return <div className="page dh-page" aria-busy />;

  const sortAt = SORTS.find((s) => s.key === info.sort.key) ?? SORTS[0];
  const sortLabel = t(sortAt.label);
  const sortEntries: MenuEntry[] = SORTS.map((s) => ({
    id: s.key,
    checked: s.key === info.sort.key,
    label: t(s.label),
    onSelect: () => void smart.setSort(info.id, { key: s.key, dir: s.dir }),
  }));
  const now = Date.now();
  return (
    <div className="page dh-page sm-page">
      <SmartHeader info={info} onEdit={() => setEditing(true)} />
      <DetailSection
        id="sm-rule-h"
        title={t("sm.rule")}
        meta={t(info.matchAny ? "sm.match.any" : "sm.match.all")}
        controls={
          <>
            <ToolButton onOpen={(el) => sortMenu.openFromButton(el, "end")} expanded={!!sortMenu.state} label={t("artist.sortBy", { key: sortLabel })}>
              <span className="tm-tbtn-val">{t("artist.sortBy", { key: sortLabel })}</span>
            </ToolButton>
            {sortMenu.state ? <Menu entries={sortEntries} anchor={sortMenu.state.anchor} label={t("artist.sort")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
            <Button variant="secondary" icon="edit" size="md" disabled={!actions.available} onClick={() => setEditing(true)}>
              {t("sm.editRule")}
            </Button>
          </>
        }
      >
        <ul className="sm-chips">
          {info.rules.map((r, k) => {
            const c = chip(r, info.labels[k] ?? null);
            return (
              <li key={k} className="sm-chip t-body">
                <span className="sm-chip-lead">{c.lead}</span>
                <span className="sm-chip-value" dir="auto">
                  {c.value}
                </span>
              </li>
            );
          })}
        </ul>
      </DetailSection>
      <DetailSection
        id="sm-results-h"
        title={t("sm.results")}
        meta={
          <>
            {num(info.tracks)} · {t("sm.updatesLive")}
          </>
        }
      >
        {ids.length ? (
          <SimpleTrackList
            id="sm"
            label={t("sm.table")}
            pattern="artwork"
            cols={["added", "fav", "plays", "time"]}
            keep={["added"]}
            source={source}
            context={info.name}
            scrollRef={scrollRef}
            addedOf={(r: TrackRow) => (r.addedAt ? addedCell(r.addedAt, now) : "")}
            dragOut
          />
        ) : (
          <p className="t-body ho-muted sm-none">{t("sm.none")}</p>
        )}
      </DetailSection>
      {editing ? <SmartRuleEditor edit={info} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}

function SmartHeader({ info, onEdit }: { info: SmartInfo; onEdit: () => void }) {
  const menu = useMenu();
  const off = !player.available || info.tracks === 0;
  const play = (mode: "play" | "shuffle" | "next" | "queue") => void actions.playGroup("smart", info.id, info.name, mode);
  const { h, m } = lengthParts(info.durationSec);
  const facts = [t("pl.count", { n: info.tracks }), ...(info.tracks ? [h ? t("length.hmin", { h, m }) : t("length.min", { m })] : [])].join(" · ");
  const cells = [0, 1, 2, 3].map((i) => info.mosaic[i]);
  const more: MenuEntry[] = [
    { id: "edit", label: t("sm.editRule"), icon: "edit", disabled: !actions.available, onSelect: onEdit },
    { id: "rename", label: t("sm.rename"), icon: "edit", disabled: !actions.available, onSelect: onEdit },
    exportM3uEntry("smart", info, info.tracks === 0),
    { kind: "separator", id: "s" },
    { id: "delete", label: t("sm.delete"), icon: "close", destructive: true, disabled: !actions.available, onSelect: () => void deleteSmart(info) },
  ];
  return (
    <DetailHeader
      art={
        <div className="sm-art">
          {info.mosaic.length ? (
            <div className="fv-mosaic pl-mosaic" aria-hidden>
              {cells.map((a, i) => (a ? <AlbumArtLive key={`${i}-${a}`} id={a} px={256} /> : <CoverPlaceholder key={`p${i}`} />))}
            </div>
          ) : (
            <div className="pl-glyph-tile" aria-hidden>
              <Icon name="playlists" size="lg" />
            </div>
          )}
          <span className="sm-auto t-caption">
            <Icon name="filter" size="sm" />
            {t("sm.auto")}
          </span>
        </div>
      }
      eyebrow={t("sm.eyebrow")}
      title={info.name}
      meta={[<span>{facts}</span>]}
      below={<p className="t-meta dh-desc">{t("sm.rule.note")}</p>}
      actionsLabel={t("sm.actions")}
      actions={
        <>
          <Button variant="primary" icon="play" size="md" disabled={off} onClick={() => play("play")}>
            {t("album.play")}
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
      }
      icons={
        <>
          <PinButton kind="smart" id={info.id} size="md" />
          <IconButton icon="more" size="md" label={t("sm.more")} aria-haspopup="menu" onClick={(e) => menu.openFromButton(e.currentTarget)} />
          {menu.state ? <Menu entries={more} anchor={menu.state.anchor} label={t("sm.more")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </>
      }
    />
  );
}
