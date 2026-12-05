// Browse hub (CR-03): Songs · Artists · Genres · Decades (Ctrl 1–4), quality chips that stay on across tabs,
// the first-scan banner under the tabs (CR-13), and each tab's remembered view, sort, filter and scroll.
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { browse, type BrowseSummary, type Quality } from "../../library/browse";
import { library } from "../../library/client";
import { useLibraryStatus } from "../../library/status";
import { num, t, type MessageKey } from "../../i18n";
import { OfflineBanner } from "../../shell/LibraryStates";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { Button, Tabs } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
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
    saveEntry(entry, { tab: next, filter: s.filter, scrollTop: s.scrollTop, genre: undefined, decade: undefined, narrowName: undefined });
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
  const top = (
    <>
      <OfflineBanner />
      <header className="page-header bz-header">
        <h1 className="t-title-1">{t("nav.browse")}</h1>
        {all ? <span className="t-meta page-meta">{`${t("allMusic.meta.tracks", { n: all.chips[0] })} · ${t("browse.hours", { n: num(hours) })}`}</span> : null}
      </header>
      <div className="bz-tabs">
        <Tabs<BrowseTab>
          label={t("nav.browse")}
          idPrefix="bz"
          look="underline"
          value={tab}
          onChange={switchTab}
          tabs={[
            { value: "songs", label: t("browse.tab.songs"), count: summary?.tracks },
            { value: "artists", label: t("browse.tab.artists"), count: summary?.artists },
            { value: "genres", label: t("browse.tab.genres"), count: summary?.genres },
            { value: "decades", label: t("browse.tab.decades"), count: summary?.decades },
          ]}
        />
      </div>
      <ScanBanner />
    </>
  );
  const chips = <QualityChips summary={summary} quality={quality} />;
  const chipEmpty = quality && summary && summary.chips[quality] === 0 ? <ChipEmpty quality={quality} /> : undefined;

  return (
    <div className="bz-panel" role="tabpanel" id="bz-panel" aria-labelledby={`bz-tab-${tab}`}>
      {tab === "songs" ? (
        <AllMusic
          key={`songs-${entry.genre ?? ""}-${entry.decade ?? ""}`}
          entry={entry}
          scrollRef={scrollRef}
          songs={{
            top,
            chips,
            narrow: { quality, genre: entry.genre, decade: entry.decade },
            grouped: memory.songsGrouped,
            groupSort: memory.songsSort,
            onGrouped: (on) => updateBrowse({ songsGrouped: on }),
            onGroupSort: (s) => updateBrowse({ songsSort: s }),
            onFilter: (f) => (tabSession("songs").filter = f),
            narrowLabel: entry.narrowName,
            onClearNarrow: entry.narrowName ? () => navigate("browse", { tab: "songs" }) : undefined,
            chipEmpty,
            label: entry.narrowName ?? t("browse.tab.songs"),
          }}
        />
      ) : (
        <GroupsTab key={tab} kind={tab} entry={entry} scrollRef={scrollRef} quality={quality} totalPlays={summary?.totalPlays ?? 0} top={top} chips={chips} chipEmpty={chipEmpty} />
      )}
    </div>
  );
}

/** All · Lossless · Hi-Res · Lossy with track counts; the active chip carries a check mark (non-color cue). */
function QualityChips({ summary, quality }: { summary: BrowseSummary | null; quality: Quality }) {
  return (
    <div className="bz-chips" role="radiogroup" aria-label={t("browse.quality")}>
      <span className="t-caption bz-chips-label" aria-hidden>{t("browse.quality")}</span>
      {CHIPS.map((c) => {
        const on = c.q === quality;
        return (
          <button key={c.q} type="button" role="radio" aria-checked={on} className="bz-chip t-meta" onClick={() => setQuality(c.q)}>
            {on ? <Icon name="check" size="xs" /> : null}
            <span>{t(c.label)}</span>
            <span className="t-tech bz-chip-count">{summary ? num(summary.chips[c.q]) : ""}</span>
          </button>
        );
      })}
    </div>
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
