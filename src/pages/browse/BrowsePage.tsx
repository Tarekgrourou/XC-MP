// Browse hub (CR-03): Songs · Artists · Genres · Decades (Ctrl 1–4) as command bar tabs (R1), the Quality dropdown
// that stays on across tabs, the first-scan banner under the bar (CR-13), and each tab's remembered view, sort, filter and scroll.
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { browse, type BrowseSummary, type Quality } from "../../library/browse";
import { library } from "../../library/client";
import { useLibraryStatus } from "../../library/status";
import { num, t, type MessageKey } from "../../i18n";
import { OfflineBanner } from "../../shell/LibraryStates";
import { saveEntry, type NavEntry } from "../../shell/nav";
import { Button, Tabs } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import { PageHeader, QualityMenu } from "../../ui/CommandBar";
import { AllMusic } from "../AllMusic";
import { GroupsTab } from "./GroupsTab";
import { TABS, setQuality, tabSession, updateBrowse, useBrowse, type BrowseTab } from "./browse-state";
import "./browse.css";

const CHIPS: { q: Quality; label: MessageKey }[] = [
  { q: 0, label: "browse.chip.all" },
  { q: 1, label: "browse.chip.lossless" },
  { q: 2, label: "browse.chip.hires" },
  { q: 3, label: "browse.chip.lossy" },
];
const CHIP_KEY = ["", "lossless", "hires", "lossy"] as const;

export function BrowsePage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const { memory, quality } = useBrowse();
  const tab: BrowseTab = TABS.includes(entry.tab as BrowseTab) ? (entry.tab as BrowseTab) : memory.tab;
  const [summary, setSummary] = useState<BrowseSummary | null>(null);
  const [all, setAll] = useState<BrowseSummary | null>(null);
  // the history entry is per visit; the tab's filter and scroll also live in the session memory
  const first = useRef(true);
  if (first.current) {
    first.current = false;
    if (entry.filter !== undefined && entry.tab) tabSession(tab).filter = entry.filter;
    else entry.filter = tabSession(tab).filter;
  }

  useEffect(() => {
    let live = true;
    void client.ready.then(() => Promise.all([browse.summary(quality), quality ? browse.summary(0) : null])).then(([s, a]) => {
      if (!live) return;
      setSummary(s);
      setAll(a ?? s);
    });
    return () => {
      live = false;
    };
  }, [client, quality, changed]);

  const switchTab = (next: BrowseTab) => {
    if (next === tab) return;
    tabSession(tab).scrollTop = scrollRef.current?.scrollTop ?? 0;
    // the next tab restores its own position from the entry; start from the top
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    const s = tabSession(next);
    // leaving a genre / decade narrowing behind: it belongs to the Songs visit that asked for it
    saveEntry(entry, { tab: next, filter: s.filter, scrollTop: s.scrollTop, });
    updateBrowse({ tab: next });
  };
  // a new visit with an explicit tab (Go to genre, "+N more", old routes) becomes the remembered tab
  useEffect(() => {
    if (entry.tab && entry.tab !== memory.tab && TABS.includes(entry.tab as BrowseTab)) updateBrowse({ tab: entry.tab as BrowseTab });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Ctrl 1–4 switch tabs
  const switchRef = useRef(switchTab);
  switchRef.current = switchTab;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const i = ["1", "2", "3", "4"].indexOf(e.key);
      if (i < 0) return;
      e.preventDefault();
      switchRef.current(TABS[i]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const hours = all ? Math.round(all.durationMs / 3_600_000) : 0;
  const header = (
    <>
      <OfflineBanner />
      <PageHeader title={t("nav.browse")} meta={all ? `${t("allMusic.meta.tracks", { n: all.chips[0] })} · ${t("browse.hours", { n: num(hours) })}` : null} />
    </>
  );
  const tabs = (
    <Tabs<BrowseTab>
      label={t("nav.browse")}
      idPrefix="bz"
      look="command"
      value={tab}
      onChange={switchTab}
      tabs={[
        { value: "songs", icon: "note", label: t("browse.tab.songs"), count: summary?.tracks },
        { value: "artists", icon: "user", label: t("browse.tab.artists"), count: summary?.artists },
        { value: "genres", icon: "tag", label: t("browse.tab.genres"), count: summary?.genres },
        { value: "decades", icon: "decade", label: t("browse.tab.decades"), count: summary?.decades },
      ]}
    />
  );
  const qualityMenu = (note?: string) => <BrowseQuality summary={summary} quality={quality} note={note} />;
  const chipEmpty = quality && summary && summary.chips[quality] === 0 ? <ChipEmpty quality={quality} /> : undefined;
  const fitKey = `${tab}${document.documentElement.lang}`;
  // the four Browse bars hide their tab labels together (R1), measured against the widest (Songs)
  const labelGroup = "browse|" + document.documentElement.lang;

  return (
    <div className="bz-panel" role="tabpanel" id="bz-panel" aria-labelledby={`bz-tab-${tab}`}>
      {tab === "songs" ? (
        <AllMusic
          entry={entry}
          scrollRef={scrollRef}
          songs={{
            header,
            tabs,
            quality: qualityMenu(),
            after: <ScanBanner />,
            fitKey,
            labelGroup,
            sticky: true,
            narrow: { quality },
            grouped: memory.songsGrouped,
            groupSort: memory.songsSort,
            onGrouped: (on) => updateBrowse({ songsGrouped: on }),
            onGroupSort: (s) => updateBrowse({ songsSort: s }),
            onFilter: (f) => (tabSession("songs").filter = f),
            chipEmpty,
            label: t("browse.tab.songs"),
          }}
        />
      ) : (
        <GroupsTab key={tab} kind={tab} entry={entry} scrollRef={scrollRef} quality={quality} totalPlays={summary?.totalPlays ?? 0} header={header} tabs={tabs} qualityMenu={qualityMenu} after={<ScanBanner />} fitKey={fitKey} labelGroup={labelGroup} chipEmpty={chipEmpty} />
      )}
    </div>
  );
}

/** R1 Quality dropdown for Browse: All · Lossless · Hi-Res · Lossy with track counts; stays on across tabs. */
function BrowseQuality({ summary, quality, note }: { summary: BrowseSummary | null; quality: Quality; note?: string }) {
  return (
    <QualityMenu<Quality>
      value={quality}
      all={0}
      options={CHIPS.map((c) => ({ value: c.q, label: t(c.label), count: summary?.chips[c.q] }))}
      note={note}
      onChange={setQuality}
    />
  );
}

/** CR-13: a quality chip with nothing in it. One heading, the rule in one line, one action. */
function ChipEmpty({ quality }: { quality: Quality }) {
  const k = CHIP_KEY[quality];
  return (
    <div className="bz-empty">
      <p className="t-heading">{t(`browse.empty.${k}.title` as MessageKey)}</p>
      <p className="t-body tm-empty-note">{t(`browse.empty.${k}.rule` as MessageKey)}</p>
      <Button variant="secondary" onClick={() => setQuality(0)}>{t("browse.empty.showAll")}</Button>
    </div>
  );
}

/** CR-13: Browse during a scan: status banner under the tabs; counts grow while it runs. */
function ScanBanner() {
  const { scanning } = useLibraryStatus();
  if (!scanning) return null;
  const total = scanning.toRead || scanning.found;
  const pct = scanning.phase === "walking" || !total ? 0 : Math.min(100, (scanning.read / total) * 100);
  return (
    <div className="bz-scan" role="status">
      <Icon name="rescan" size="sm" />
      <span className="t-body">
        {scanning.phase === "walking" ? t("s02.found", { n: scanning.found }) : t("browse.scan", { n: num(scanning.read), total: num(total) })}
      </span>
      <span className="bz-scan-bar" aria-hidden>
        <span style={{ inlineSize: `${pct}%` }} />
      </span>
    </div>
  );
}
