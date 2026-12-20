// 1.3 CR-29 N5 · Recently added (E17 `ra`): glyph band (+) → Today · This week · Earlier this month, P3 artwork rows
// with "added …" cells, Sort (newest / oldest first) on the first heading. The last 30 days of tracks; rows load in
// blocks as they scroll in (a big import can put thousands of tracks here). Entry: Home › New in library "See all".
import { useEffect, useMemo, useState, useSyncExternalStore, type RefObject } from "react";
import { num, t, type MessageKey } from "../../i18n";
import { formatDate } from "../../i18n/format";
import { relative } from "../../i18n/relative";
import { library } from "../../library/client";
import { lists, type RecentlyAdded } from "../../library/lists";
import type { TrackRow } from "../../library/types";
import { saveEntry, type NavEntry } from "../../shell/nav";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { SimpleTrackList, useIdRows } from "../../ui/tracklist/SimpleTrackList";
import { DetailSection } from "../detail/DetailParts";
import { ToolButton } from "../TableControls";
import { ListBand } from "./ListBand";
import "../all-music.css";
import "../favorites/favorites.css";
import "../home/home.css";
import "./lists.css";

type Order = "newest" | "oldest";
const ORDERS: { key: Order; label: MessageKey }[] = [
  { key: "newest", label: "ra.sort.newest" },
  { key: "oldest", label: "ra.sort.oldest" },
];
const GROUPS = [
  { key: "today", title: "ra.today" },
  { key: "week", title: "ra.week" },
  { key: "earlier", title: "ra.earlier" },
] as const;

/** "today" · "yesterday" · "3 days ago" within a week, then the date */
const addedWhen = (ms: number, now: number) => (now - ms < 7 * 86_400_000 ? relative(ms, now) : formatDate(ms));

export function RecentlyAddedPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const [data, setData] = useState<RecentlyAdded | null>(null);
  const [order, setOrder] = useState<Order>(entry.tab === "oldest" ? "oldest" : "newest");
  const menu = useMenu();
  useEffect(() => {
    let live = true;
    void client.ready.then(() => lists.recentlyAdded()).then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, [client, changed]);
  useEffect(() => saveEntry(entry, { tab: order }), [entry, order]);

  const groups = useMemo(
    () =>
      GROUPS.map((g) => {
        const v = data ? data[g.key] : [];
        const list = order === "oldest" ? [...v].reverse() : v;
        return { ...g, ids: list.map((x) => x[0]) };
      }).filter((g) => g.ids.length),
    [data, order],
  );
  const dates = useMemo(() => new Map([...(data?.today ?? []), ...(data?.week ?? []), ...(data?.earlier ?? [])]), [data]);
  if (!data) return <div className="page ls-page dh-page" aria-busy />;
  const total = data.today.length + data.week.length + data.earlier.length;
  const title = t("ra.title");
  const meta = [t("ra.meta", { n: num(total), albums: num(data.albums) }), data.fileDate ? t("home.added.fileDate") : ""].filter(Boolean).join(" · ");
  const allIds = groups.flatMap((g) => g.ids);
  const orderLabel = t(ORDERS.find((o) => o.key === order)!.label);
  const entries: MenuEntry[] = ORDERS.map((o) => ({ id: o.key, checked: o.key === order, label: t(o.label), onSelect: () => setOrder(o.key) }));
  const now = Date.now();
  return (
    <div className="page ls-page dh-page">
      <ListBand glyph="plus" title={title} meta={meta} ids={allIds} />
      {groups.length ? (
        groups.map((g, k) => (
          <Group
            key={g.key}
            id={`ra-${g.key}`}
            title={t(g.title)}
            ids={g.ids}
            context={title}
            scrollRef={scrollRef}
            addedOf={(r) => {
              const at = dates.get(r.id) ?? r.addedAt;
              return at ? addedWhen(at, now) : "";
            }}
            controls={
              k === 0 ? (
                <>
                  <ToolButton onOpen={(el) => menu.openFromButton(el, "end")} expanded={!!menu.state} label={t("artist.sortBy", { key: orderLabel })}>
                    <span className="tm-tbtn-val">{t("artist.sortBy", { key: orderLabel })}</span>
                  </ToolButton>
                  {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={t("artist.sort")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
                </>
              ) : null
            }
          />
        ))
      ) : (
        <p className="t-body ho-muted ls-none">{t("ra.none")}</p>
      )}
    </div>
  );
}

function Group(p: { id: string; title: string; ids: number[]; context: string; scrollRef: RefObject<HTMLElement | null>; addedOf: (r: TrackRow) => string; controls: React.ReactNode }) {
  const source = useIdRows(p.ids);
  return (
    <DetailSection id={`${p.id}-h`} title={p.title} meta={num(p.ids.length)} controls={p.controls}>
      <SimpleTrackList id={p.id} label={p.title} pattern="artwork" cols={["added", "fav", "plays", "time"]} source={source} context={p.context} scrollRef={p.scrollRef} addedOf={p.addedOf} dragOut />
    </DetailSection>
  );
}
