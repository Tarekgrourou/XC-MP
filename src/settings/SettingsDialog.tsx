// Settings (README review screen 12): dialog shell with a category list and grouped rows (XC-SettingsGroup).
// v1 groups (decided 2026-12-03): General · Appearance · Language & region · Playback · Audio · Library · About.
import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/icon-names";
import { Menu, useMenu, type MenuEntry } from "../ui/Menu";
import { Segmented, Toggle } from "../ui/controls";
import { PathWithCopy } from "../ui/CopyPath";
import { ToolButton } from "../pages/TableControls";
import { t, type MessageKey } from "../i18n";
import { PREF_DEFAULTS, SLEEP_LENGTHS, setPrefs, usePrefs, type Prefs } from "../prefs/prefs";
import { TOKENS } from "../styles/token-names";
import { player, type OutputDevice } from "../library/player";
import { setHideUnavailable } from "../library/status";
import { SourcesList } from "../shell/Sidebar";
import { SignalPath } from "./SignalPath";
import { LanguageGroup } from "./LanguageGroup";
import { ArtworkCacheRow } from "./ArtworkCacheRow";
import { ExcludedRow } from "./ExcludedRow";
import { ExportRow, RestoreRow } from "./DataRows";
import tile128 from "../assets/brand/app-light-128.png";
import tile256 from "../assets/brand/app-light-256.png";
import "./settings.css";

type SettingsCat = "general" | "appearance" | "language" | "playback" | "audio" | "library" | "about";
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
export const closeSettings = () => {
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
export function Row({ label, help, modified, status, sub, children }: { label: string; help?: string; modified?: boolean; status?: boolean; sub?: boolean; children: (ids: { labelId: string; helpId?: string }) => ReactNode }) {
  const id = useId();
  const labelId = `${id}-l`;
  const helpId = help ? `${id}-h` : undefined;
  return (
    <div className="set-row" data-sub={sub || undefined}>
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
/** A switch row bound to one boolean pref. */
function ToggleRow({ k, label, help, helpN, disabled, sub }: { k: "ambAwake" | "trayIcon" | "thumbButtons" | "trackInTitle" | "signIn" | "startMinimized" | "sleepFade"; label: MessageKey; help?: MessageKey; helpN?: number; disabled?: boolean; sub?: boolean }) {
  const prefs = usePrefs();
  return (
    <Row label={t(label)} help={help ? t(help, { n: helpN ?? 0 }) : undefined} modified={prefs[k] !== PREF_DEFAULTS[k]} sub={sub}>
      {({ labelId, helpId }) => <Toggle checked={prefs[k]} onChange={(v) => setPrefs({ [k]: v })} labelledBy={labelId} describedBy={helpId} disabled={disabled} />}
    </Row>
  );
}

function SleepLengthRow() {
  const prefs = usePrefs();
  const menu = useMenu();
  const entries: MenuEntry[] = SLEEP_LENGTHS.map((m) => ({ id: String(m), label: t("set.sleep.min", { n: m }), checked: prefs.sleepMin === m, onSelect: () => setPrefs({ sleepMin: m }) }));
  return (
    <Row label={t("set.sleepLen")} help={t("set.sleepLen.help")} modified={prefs.sleepMin !== PREF_DEFAULTS.sleepMin}>
      {({ labelId }) => (
        <>
          <ToolButton onOpen={(el) => menu.openFromButton(el, "end")} expanded={!!menu.state} labelledBy={labelId}>
            <span className="tm-tbtn-val">{t("set.sleep.min", { n: prefs.sleepMin })}</span>
          </ToolButton>
          {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={t("set.sleepLen")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </>
      )}
    </Row>
  );
}

// 1.1 (CR-14, G5 07): Window, Start-up and Sleep timer. "Open on start" (1.0) stays first in Start-up.
function General() {
  const prefs = usePrefs();
  return (
    <>
      <Group title={t("set.grp.fs")}>
        <SegRow k="ambIdle" label="set.ambIdle" help="set.ambIdle.help" options={(["off", "1", "3", "10"] as const).map((v) => ({ value: v, label: v === "off" ? t("set.ambIdle.off") : t("set.ambIdle.min", { n: v }) }))} />
        <ToggleRow k="ambAwake" label="set.ambAwake" help="set.ambAwake.help" />
      </Group>
      <Group title={t("set.grp.window")}>
        <SegRow k="closeButton" label="set.closeBtn" help="set.closeBtn.help" options={opts(["tray", "quit"] as const, (v) => `set.closeBtn.${v}`)} />
        <ToggleRow k="trayIcon" label="set.tray" help="set.tray.help" />
        <ToggleRow k="thumbButtons" label="set.thumb" help="set.thumb.help" />
        <ToggleRow k="trackInTitle" label="set.trackTitle" help="set.trackTitle.help" />
      </Group>
      <Group title={t("set.grp.startup")}>
        <SegRow k="openOn" label="set.openOn" help="set.openOn.help" options={[
          { value: "home", label: t("set.openOn.home") },
          { value: "last", label: t("set.openOn.last") },
          { value: "browse", label: t("nav.browse") },
        ]} />
        <ToggleRow k="signIn" label="set.signIn" help="set.signIn.help" />
        <ToggleRow k="startMinimized" label="set.startMin" help="set.startMin.help" disabled={!prefs.signIn || !prefs.trayIcon} sub />
      </Group>
      <Group title={t("set.grp.sleep")}>
        <SleepLengthRow />
        <ToggleRow k="sleepFade" label="set.sleepEnd" help="set.sleepEnd.help" helpN={10} />
      </Group>
    </>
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
        <ExcludedRow />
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
      <Group title={t("set.grp.data")}>
        <ExportRow />
        <RestoreRow />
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
      <div className="set-about-head">
        {/* CR-51: the 256 px file only above 200 % scaling */}
        <picture>
          <source media="(min-resolution: 2.01dppx)" srcSet={tile256} />
          <img className="set-about-tile" src={tile128} alt="" draggable={false} />
        </picture>
        <div className="set-about-name">
          <h3 className="t-title-2">XC-MP</h3> {/* strings-ok: product name */}
          {/* isolated: "1.5.0-beta.0" keeps its order inside Arabic */}
          {version ? <span className="t-meta">{t("set.about.version", { v: `\u2066${version}\u2069` })}</span> : null}
        </div>
      </div>
      <p className="t-body set-row-help">{t("set.about.body")}</p>
      {dirs ? (
        <dl className="set-about-dirs">
          <dt className="t-meta">{t("set.about.data")}</dt>
          <dd className="t-meta"><PathWithCopy path={dirs.data} /></dd>
          <dt className="t-meta">{t("set.about.logs")}</dt>
          <dd className="t-meta"><PathWithCopy path={dirs.logs} /></dd>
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
