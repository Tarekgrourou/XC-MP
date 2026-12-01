// Sidebar (XC-NavItem groups + library pane with Artists / Playlists / Sources) and the 56 px icon rail.
import { useMemo, useState, useSyncExternalStore } from "react";
import { pickAndAddFolder, regrantSource, removeSource, sourceName, useLibraryStatus, type SourceInfo } from "../library/status";
import { usingRealLibrary } from "../library/client";
import { Button } from "../ui/controls";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/icon-names";
import { IconButton, Tabs } from "../ui/controls";
import { ARTISTS, PINNED, PLAYLISTS, type PinnedKind } from "../mock/library";
import { navigate, PAGE_TITLES, useNav, type PageId } from "./nav";

// "Manage · Duplicates" is V2 (CLAUDE.md § v1 scope) and is left out.
const BROWSE: { page: PageId; icon: IconName }[] = [
  { page: "home", icon: "home" },
  { page: "favorites", icon: "heart" },
  { page: "all-music", icon: "note" },
  { page: "albums", icon: "disc" },
  { page: "artists", icon: "user" },
  { page: "genres", icon: "tag" },
  { page: "history", icon: "history" },
];

function NavItem({ page, icon }: { page: PageId; icon: IconName }) {
  const { current } = useNav();
  const active = current.page === page;
  return (
    <button
      type="button"
      className="nav-item"
      aria-current={active ? "page" : undefined}
      onClick={() => navigate(page)}
    >
      <Icon name={icon} size="md" />
      <span className="nav-label t-body">{PAGE_TITLES[page]}</span>
    </button>
  );
}

const PIN_ICON: Record<Exclude<PinnedKind, "artist" | "album">, IconName> = { playlist: "playlists", folder: "folder" };
const PIN_KIND: Record<PinnedKind, string> = { artist: "Artist", album: "Album", playlist: "Playlist", folder: "Playlist folder" };

function PinnedLead({ kind, name }: { kind: PinnedKind; name: string }) {
  if (kind === "artist") {
    const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
    return <span className="pin-monogram t-badge" aria-hidden>{initials}</span>;
  }
  if (kind === "album") return <span className="pin-art" aria-hidden />;
  return <Icon name={PIN_ICON[kind]} size="md" />;
}

function Pinned() {
  const [open, setOpen] = useState(true);
  return (
    <div className="nav-group">
      <div className="nav-group-head">
        <h2 className="nav-caption t-caption">Pinned</h2>
        <span className="nav-group-count t-tech">{PINNED.length}</span>
        <IconButton
          icon={open ? "down" : "chev"}
          mirror={!open}
          label={open ? "Collapse Pinned" : "Expand Pinned"}
          size="xs"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        />
      </div>
      {open
        ? PINNED.map((p) => (
            <button key={p.id} type="button" className="nav-item" aria-label={`${p.name} · ${PIN_KIND[p.kind]}`}>
              <PinnedLead kind={p.kind} name={p.name} />
              <span className="nav-label t-body meta" dir="auto">{p.name}</span>
            </button>
          ))
        : null}
    </div>
  );
}

function ArtistTree() {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([ARTISTS[3].id]));
  const groups = useMemo(() => {
    const sorted = [...ARTISTS].sort((a, b) => a.name.localeCompare(b.name));
    const map = new Map<string, typeof ARTISTS>();
    for (const a of sorted) {
      const letter = a.name.replace(/^The\s+/i, "")[0].toUpperCase();
      map.set(letter, [...(map.get(letter) ?? []), a]);
    }
    return [...map.entries()];
  }, []);
  const toggle = (id: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <div className="lib-tree-wrap">
      <div className="lib-tree" role="tree" aria-label="Library tree">
        <p className="lib-note t-meta">Albums per artist</p>
        {groups.map(([letter, artists]) => (
          <div key={letter} role="group" aria-label={letter} id={`lib-letter-${letter}`}>
            <div className="lib-letter t-caption" aria-hidden>{letter}</div>
            {artists.map((a) => {
              const isOpen = expanded.has(a.id);
              return (
                <div key={a.id}>
                  <button
                    type="button"
                    role="treeitem"
                    aria-expanded={isOpen}
                    className="tree-row"
                    onClick={() => toggle(a.id)}
                  >
                    <Icon name={isOpen ? "down" : "chev"} size="xs" className={isOpen ? "tree-chev" : "tree-chev mirror"} />
                    <span className="tree-label t-body meta" dir="auto">{a.name}</span>
                    <span className="tree-count t-tech">{a.albums.length}</span>
                  </button>
                  {isOpen
                    ? a.albums.map((al) => (
                        <button key={al.id} type="button" role="treeitem" className="tree-row tree-child">
                          <span className="tree-label t-body meta" dir="auto">{al.title}</span>
                          {al.year ? <span className="tree-count t-tech">{al.year}</span> : null}
                        </button>
                      ))
                    : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <nav className="az-rail" aria-label="Jump to letter">
        {groups.map(([letter, artists]) => (
          <button
            key={letter}
            type="button"
            className="az-letter t-badge"
            aria-label={`${letter}, ${artists.length} artist${artists.length > 1 ? "s" : ""}`}
            onClick={() => document.getElementById(`lib-letter-${letter}`)?.scrollIntoView({ block: "start" })}
          >
            {letter}
          </button>
        ))}
      </nav>
    </div>
  );
}

type LibTab = "artists" | "playlists" | "sources";

// The library pane tab can be opened from elsewhere (S-03 "Open Sources").
let libTab: LibTab = "artists";
const libTabListeners = new Set<() => void>();
const setLibTab = (t: LibTab) => {
  libTab = t;
  libTabListeners.forEach((l) => l());
};
export const showSourcesTab = () => setLibTab("sources");

const STATUS_TEXT: Record<SourceInfo["status"], string> = { scanning: "Scanning", ok: "Up to date", cant_read: "Can’t read", offline: "Offline" };

function SourceRow({ s }: { s: SourceInfo }) {
  const problem = s.status === "cant_read" || s.status === "offline";
  return (
    <div className="source-row" data-problem={problem || undefined}>
      <Icon name={s.status === "offline" ? "drive" : "folder"} size="md" />
      <div className="source-text">
        <span className="t-body source-name" dir="auto">{sourceName(s.path)}</span>
        <span className="t-meta source-path" dir="ltr">{s.path}</span>
        <span className="t-meta source-status">
          <Icon name={problem || s.issue ? "warn" : s.status === "scanning" ? "refresh" : "check"} size="xs" />
          {STATUS_TEXT[s.status]}
          {s.status !== "cant_read" ? ` · ${s.tracks.toLocaleString("en")} tracks` : ""}
          {s.unsupported ? ` · ${s.unsupported.toLocaleString("en")} skipped` : ""}
        </span>
        {s.status === "cant_read" ? <span className="t-meta source-issue">Permission denied. XC-MP needs access to read this folder.</span> : null}
        {s.status !== "cant_read" && s.issue ? <span className="t-meta source-issue">{s.issue}</span> : null}
        {problem ? (
          <span className="source-actions">
            <Button variant="secondary" onClick={() => void regrantSource(s)}>{s.status === "offline" ? "Locate…" : "Grant access…"}</Button>
            <Button variant="ghost" onClick={() => void removeSource(s)}>Remove</Button>
          </span>
        ) : null}
      </div>
    </div>
  );
}

function SourcesList() {
  const { sources } = useLibraryStatus();
  return (
    <div className="lib-list">
      {sources.map((s) => (
        <SourceRow key={s.id} s={s} />
      ))}
      {usingRealLibrary ? (
        <span className="source-add">
          <Button variant="secondary" icon="plus" onClick={() => void pickAndAddFolder()}>Add folder…</Button>
        </span>
      ) : null}
    </div>
  );
}

function LibraryPane() {
  const tab = useSyncExternalStore(
    (l) => (libTabListeners.add(l), () => libTabListeners.delete(l)),
    () => libTab,
  );
  const setTab = setLibTab;
  return (
    <div className="lib-pane">
      <div className="lib-tabs">
        <Tabs<LibTab>
          label="Library"
          idPrefix="lib"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "artists", label: "Artists", icon: "user" },
            { value: "playlists", label: "Playlists", icon: "playlists" },
            { value: "sources", label: "Sources", icon: "drive" },
          ]}
        />
      </div>
      <div className="lib-body" role="tabpanel" id="lib-panel" aria-labelledby={`lib-tab-${tab}`}>
        {tab === "artists" ? <ArtistTree /> : null}
        {tab === "playlists" ? (
          <div className="lib-list">
            {PLAYLISTS.map((p) => (
              <button key={p.id} type="button" className="nav-item">
                <Icon name="playlists" size="md" />
                <span className="nav-label t-body meta" dir="auto">{p.name}</span>
                <span className="tree-count t-tech">{p.count}</span>
              </button>
            ))}
          </div>
        ) : null}
        {tab === "sources" ? <SourcesList /> : null}
      </div>
    </div>
  );
}

export function Sidebar() {
  return (
    <>
      <nav className="sb-nav" aria-label="Browse">
        <div className="nav-group">
          <h2 className="nav-caption t-caption">Browse</h2>
          {BROWSE.map((b) => (
            <NavItem key={b.page} {...b} />
          ))}
        </div>
        <Pinned />
      </nav>
      <LibraryPane />
    </>
  );
}

/** < 1100: 56 px icon rail; the full sidebar opens as an overlay. */
export function Rail({ onOpenSidebar }: { onOpenSidebar: () => void }) {
  const { current } = useNav();
  return (
    <nav className="rail" aria-label="Browse">
      <IconButton icon="pin" label="Show sidebar" size="md" onClick={onOpenSidebar} />
      {BROWSE.map((b) => (
        <IconButton
          key={b.page}
          icon={b.icon}
          label={PAGE_TITLES[b.page]}
          size="md"
          className={current.page === b.page ? "rail-active" : undefined}
          aria-current={current.page === b.page ? "page" : undefined}
          onClick={() => navigate(b.page)}
        />
      ))}
      <div className="rail-spacer" />
      <IconButton icon="settings" label="Settings" size="md" />
    </nav>
  );
}
