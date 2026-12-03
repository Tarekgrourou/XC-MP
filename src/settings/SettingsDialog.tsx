// Settings (README review screen 12): dialog shell with a category list and grouped rows (XC-SettingsGroup).
// v1 groups (decided 2026-12-03): General · Appearance · Language & region · Playback · Audio · Library · About.
import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/icon-names";
import { Menu, useMenu, type MenuEntry } from "../ui/Menu";
import { Segmented } from "../ui/controls";
import { ToolButton } from "../pages/TableControls";
import { t, type MessageKey } from "../i18n";
import { PREF_DEFAULTS, setPrefs, usePrefs, type Prefs } from "../prefs/prefs";
import { TOKENS } from "../styles/token-names";
import { player, type OutputDevice } from "../library/player";
import { setHideUnavailable } from "../library/status";
import { SourcesList } from "../shell/Sidebar";
import { SignalPath } from "./SignalPath";
import { LanguageGroup } from "./LanguageGroup";
import { ArtworkCacheRow } from "./ArtworkCacheRow";
import "./settings.css";

export type SettingsCat = "general" | "appearance" | "language" | "playback" | "audio" | "library" | "about";
const CATS: { id: SettingsCat; icon: IconName }[] = [
  { id: "general", icon: "settings" },
  { id: "appearance", icon: "theme" },
  { id: "language", icon: "access" },
  { id: "playback", icon: "play" },
  { id: "audio", icon: "speaker" },
  { id: "library", icon: "drive" },
  { id: "about", icon: "note" },
];

// ---------- open / close (title bar and icon rail buttons) ----------
let openCat: SettingsCat | null = null;
const listeners = new Set<() => void>();
export function openSettings(cat: SettingsCat = "general") {
  openCat = cat;
  listeners.forEach((l) => l());
}
const closeSettings = () => {
  openCat = null;
  listeners.forEach((l) => l());
};

export function SettingsHost() {
  const cat = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => openCat,
  );
  return cat ? <SettingsDialog initial={cat} onClose={closeSettings} /> : null;
}

// ---------- rows ----------
/** XC-SettingsGroup row: label + help on the start side, control on the end side, accent dot when changed. */
/** `status`: the help line announces changes (an action's result shown in place). */
export function Row({ label, help, modified, status, children }: { label: string; help?: string; modified?: boolean; status?: boolean; children: (ids: { labelId: string; helpId?: string }) => ReactNode }) {
  const id = useId();
  const labelId = `${id}-l`;
  const helpId = help ? `${id}-h` : undefined;
  return (
    <div className="set-row">
      <div className="set-row-text">
        <span id={labelId} className="t-body set-row-label">
          {label}
          {modified ? <span className="set-dot" role="img" aria-label={t("set.modified")} /> : null}
        </span>
        {help ? <span id={helpId} className="t-meta set-row-help" role={status ? "status" : undefined}>{help}</span> : null}
      </div>
      <div className="set-row-control">{children({ labelId, helpId })}</div>
    </div>
  );
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="set-group" aria-labelledby={id}>
      <h3 id={id} className="t-heading set-group-title">{title}</h3>
      <div className="set-group-rows">{children}</div>
    </section>
  );
}

/** A segmented row bound to one pref. */
export function SegRow<K extends keyof Prefs>({ k, label, help, options }: { k: K; label: MessageKey; help?: MessageKey; options: { value: Prefs[K] & string; label: string }[] }) {
  const prefs = usePrefs();
  return (
    <Row label={t(label)} help={help ? t(help) : undefined} modified={prefs[k] !== PREF_DEFAULTS[k]}>
      {({ labelId, helpId }) => (
        <Segmented<Prefs[K] & string> value={prefs[k] as Prefs[K] & string} onChange={(v) => setPrefs({ [k]: v } as Partial<Prefs>)} options={options} labelledBy={labelId} describedBy={helpId} />
      )}
    </Row>
  );
}

const opts = <T extends string>(values: readonly T[], key: (v: T) => MessageKey) => values.map((value) => ({ value, label: t(key(value)) }));

// ---------- groups ----------
function General() {
  return (
    <Group title={t("set.grp.startup")}>
      <SegRow k="openOn" label="set.openOn" help="set.openOn.help" options={[
        { value: "home", label: t("set.openOn.home") },
        { value: "last", label: t("set.openOn.last") },
        { value: "all-music", label: t("set.openOn.allMusic") },
      ]} />
    </Group>
  );
}

function AccentSwatches({ labelId, helpId }: { labelId: string; helpId?: string }) {
  const prefs = usePrefs();
  return (
    <div className="set-swatches" role="radiogroup" aria-labelledby={labelId} aria-describedby={helpId}>
      {TOKENS.accents.map((a) => (
        <button
          key={a}
          type="button"
          role="radio"
          aria-checked={prefs.accent === a}
          aria-label={t(`set.accent.${a}` as MessageKey)}
          title={t(`set.accent.${a}` as MessageKey)}
          className="set-swatch"
          data-theme={prefs.theme}
          data-accent={a}
          onClick={() => setPrefs({ accent: a })}
        >
          {prefs.accent === a ? <Icon name="check" size="sm" /> : null}
        </button>
      ))}
    </div>
  );
}

function Appearance() {
  const prefs = usePrefs();
  return (
    <>
      <Group title={t("set.grp.theme")}>
        <SegRow k="theme" label="set.theme" options={opts(["light", "dark"] as const, (v) => `set.theme.${v}`)} />
      </Group>
      <Group title={t("set.grp.accent")}>
        <Row label={t("set.accent")} help={t("set.accent.help")} modified={prefs.accent !== PREF_DEFAULTS.accent}>
          {(ids) => <AccentSwatches {...ids} />}
        </Row>
      </Group>
      <Group title={t("set.grp.density")}>
        <SegRow k="density" label="set.density" help="set.density.help" options={opts(TOKENS.densities, (v) => `set.density.${v}`)} />
      </Group>
      <Group title={t("set.grp.style")}>
        <SegRow k="artRadius" label="set.artCorners" options={TOKENS.artRadius.map((v) => ({ value: v, label: v === "0" ? t("set.artCorners.square") : t("set.artCorners.px", { n: v }) }))} />
      </Group>
    </>
  );
}

function Playback() {
  return (
    <>
      <Group title={t("set.grp.playback")}>
        <SegRow k="replayGain" label="set.rg" help="set.rg.help" options={opts(["off", "track", "album"] as const, (v) => `set.rg.${v}`)} />
      </Group>
      <Group title={t("set.grp.queue")}>
        <SegRow k="queueEnd" label="set.queueEnd" options={opts(["stop", "repeat"] as const, (v) => `set.queueEnd.${v}`)} />
      </Group>
    </>
  );
}

function OutputRow() {
  const prefs = usePrefs();
  const menu = useMenu();
  const [devices, setDevices] = useState<OutputDevice[]>([]);
  useEffect(() => {
    if (player.available) void player.outputs().then(setDevices);
  }, []);
  const choose = (id: string | null) => {
    setPrefs({ outputId: id });
    if (player.available) void player.setOutput(id);
  };
  const current = devices.find((d) => d.id === prefs.outputId)?.name ?? t("pb.systemDefault");
  const entries: MenuEntry[] = [
    { id: "default", label: t("pb.systemDefault"), checked: prefs.outputId === null, onSelect: () => choose(null) },
    ...devices.map((d): MenuEntry => ({ id: d.id, label: d.name, checked: prefs.outputId === d.id, onSelect: () => choose(d.id) })),
  ];
  return (
    <Row label={t("set.output")} help={t("set.output.help")} modified={prefs.outputId !== null}>
      {({ labelId }) => (
        <>
          <ToolButton onOpen={(el) => menu.openFromButton(el, "end")} expanded={!!menu.state} labelledBy={labelId}>
            <span className="tm-tbtn-val" dir="auto">{current}</span>
          </ToolButton>
          {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={t("set.output")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </>
      )}
    </Row>
  );
}

function Audio() {
  return (
    <>
      <Group title={t("set.grp.output")}>
        <OutputRow />
      </Group>
      <Group title={t("set.grp.signal")}>
        <SignalPath />
      </Group>
    </>
  );
}

function Library() {
  const prefs = usePrefs();
  return (
    <>
      <Group title={t("set.grp.sources")}>
        <div className="set-sources">
          <SourcesList />
        </div>
      </Group>
      <Group title={t("set.grp.display")}>
        <Row label={t("set.unavail")} help={t("set.unavail.help")} modified={prefs.hideUnavailable !== PREF_DEFAULTS.hideUnavailable}>
          {({ labelId, helpId }) => (
            <Segmented<"dim" | "hide">
              value={prefs.hideUnavailable ? "hide" : "dim"}
              onChange={(v) => {
                setPrefs({ hideUnavailable: v === "hide" });
                setHideUnavailable(v === "hide");
              }}
              options={[{ value: "dim", label: t("set.unavail.dim") }, { value: "hide", label: t("set.unavail.hide") }]}
              labelledBy={labelId}
              describedBy={helpId}
            />
          )}
        </Row>
        <ArtworkCacheRow />
      </Group>
    </>
  );
}

function About() {
  const [version, setVersion] = useState<string | null>(null);
  const [dirs, setDirs] = useState<{ data: string; logs: string } | null>(null);
  useEffect(() => {
    if (!player.available) return;
    void import("@tauri-apps/api/app").then((m) => m.getVersion()).then(setVersion);
    void import("@tauri-apps/api/path").then(async (p) => setDirs({ data: await p.appDataDir(), logs: await p.appLogDir() }));
  }, []);
  return (
    <section className="set-about">
      <Icon name="note" size="lg" />
      <h3 className="t-title-2">XC-MP</h3> {/* strings-ok: product name */}
      {version ? <span className="t-meta" dir="ltr">{t("set.about.version", { v: version })}</span> : null}
      <p className="t-body set-row-help">{t("set.about.body")}</p>
      {dirs ? (
        <dl className="set-about-dirs">
          <dt className="t-meta">{t("set.about.data")}</dt>
          <dd className="t-meta set-path" dir="ltr">{dirs.data}</dd>
          <dt className="t-meta">{t("set.about.logs")}</dt>
          <dd className="t-meta set-path" dir="ltr">{dirs.logs}</dd>
          <dd className="t-meta set-row-help">{t("set.about.logsHelp")}</dd>
        </dl>
      ) : null}
    </section>
  );
}

const BODY: Record<SettingsCat, () => ReactNode> = {
  general: General,
  appearance: Appearance,
  language: LanguageGroup,
  playback: Playback,
  audio: Audio,
  library: Library,
  about: About,
};

export function SettingsDialog({ initial, onClose }: { initial: SettingsCat; onClose: () => void }) {
  const [cat, setCat] = useState<SettingsCat>(initial);
  const Body = BODY[cat];
  return (
    <Dialog title={t("set.title")} onClose={onClose} size="settings">
      <div className="set-shell">
        <nav className="set-nav" aria-label={t("set.categories")}>
          {CATS.map((c) => (
            <button key={c.id} type="button" className="nav-item set-cat" aria-current={c.id === cat ? "page" : undefined} onClick={() => { openCat = c.id; /* survives the remount on a language change */ setCat(c.id); }}>
              <Icon name={c.icon} size="md" />
              <span className="nav-label t-body">{t(`set.cat.${c.id}` as MessageKey)}</span>
            </button>
          ))}
        </nav>
        <div className="set-body" key={cat}>
          <h2 className="t-title-2 set-body-title">{t(`set.cat.${cat}` as MessageKey)}</h2>
          <Body />
        </div>
      </div>
    </Dialog>
  );
}
