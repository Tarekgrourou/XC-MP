// Output picker (1.5 CR-57): where the music plays. System default, the devices by the name that tells them apart,
// and the way to Settings › Audio. The list follows Windows while it is open. ↑ ↓ Home End Enter Esc; focus goes back
// to the button.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { t } from "../i18n";
import { isolate } from "../i18n/format";
import { deviceRow, deviceRows } from "../library/devices";
import { player, usePlayer, type OutputDevice } from "../library/player";
import { setPrefs, usePrefs } from "../prefs/prefs";
import { openSettings } from "../settings/SettingsDialog";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/icon-names";

/** how often the open list asks Windows what is connected */
const LOOK_MS = 1000;

export function OutputPicker({ opener, onClose }: { opener: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const live = usePlayer();
  const { outputId } = usePrefs();
  const [devices, setDevices] = useState<OutputDevice[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer = 0;
    let gone = false;
    const look = () =>
      void player
        .outputs(outputId)
        .then((next) => !gone && setDevices((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next)))
        .catch(() => undefined)
        .finally(() => {
          if (!gone) timer = window.setTimeout(look, LOOK_MS);
        });
    look();
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [outputId]);

  const close = useCallback(
    (focus: boolean) => {
      if (focus) opener.current?.focus();
      onClose();
    },
    [onClose, opener],
  );
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const at = e.target as Node;
      // the button closes it by itself
      if (!ref.current?.contains(at) && !opener.current?.contains(at)) close(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [close, opener]);

  const rows = () => [...(ref.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
  // focus starts on the chosen row; when a row that had it is unplugged, on System default
  const placed = useRef(false);
  useLayoutEffect(() => {
    const all = rows();
    if (!placed.current) {
      (ref.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? all[0])?.focus();
      if (devices) placed.current = true;
    } else if (!ref.current?.contains(document.activeElement) && document.activeElement === document.body) all[0]?.focus();
  }, [devices]);

  const choose = (id: string | null) => {
    setPrefs({ outputId: id });
    void player.setOutput(id);
    close(true);
  };
  const onKey = (e: KeyboardEvent) => {
    const all = rows();
    const i = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") all[(i + 1) % all.length]?.focus();
    else if (e.key === "ArrowUp") all[(i <= 0 ? all.length : i) - 1]?.focus();
    else if (e.key === "Home") all[0]?.focus();
    else if (e.key === "End") all[all.length - 1]?.focus();
    else if (e.key === "Enter" || e.key === " ") all[i]?.click();
    else if (e.key === "Escape" || e.key === "Tab") close(true);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const list = devices && deviceRows(devices);
  const none = devices?.every((d) => d.missing);
  const quality = live.track?.format;
  const now = outputId === null && !live.outputLost && live.output ? deviceRow(live.output).title : null;
  return (
    <div ref={ref} className="op" role="menu" aria-label={t("pb.output")} onKeyDown={onKey}>
      <div className="op-head">
        <span className="t-body-strong">{t("pb.playOn")}</span>
        <span className="t-meta op-sub">{none ? t("pb.noOutput") : quality ? t("pb.playingQ", { quality: isolate(quality) }) : ""}</span>
      </div>
      <Row icon="follow-system" title={t("pb.systemDefault")} sub={now ? t("pb.nowOn", { name: isolate(now) }) : t("pb.followsWindows")} full={now ?? undefined} chosen={outputId === null} onPick={() => choose(null)} />
      {list?.length === 0 ? null : (
        <>
          <div className="op-line" role="separator" />
          {list === null ? <p className="op-note t-body">{t("pb.lookingForDevices")}</p> : null}
          {list ? (
            <div className="op-list" role="group">
              {list.map((r) => (
                <Row
                  key={r.id}
                  icon={r.missing ? "warn" : r.icon}
                  title={<bdi>{r.title}</bdi>}
                  sub={r.missing ? t("pb.disconnected") : r.sub ? <bdi>{r.sub}</bdi> : null}
                  full={r.full}
                  missing={r.missing}
                  chosen={!r.missing && r.id === outputId}
                  onPick={() => !r.missing && choose(r.id)}
                />
              ))}
            </div>
          ) : null}
        </>
      )}
      <div className="op-line" role="separator" />
      <button
        type="button"
        role="menuitem"
        data-row
        tabIndex={-1}
        className="op-row op-settings t-body"
        onClick={() => {
          close(true);
          openSettings("audio");
        }}
      >
        <span className="op-icon">
          <Icon name="settings" size="md" />
        </span>
        {t("pb.audioSettings")}
      </button>
    </div>
  );
}

function Row({ icon, title, sub, full, chosen, missing, onPick }: { icon: IconName; title: ReactNode; sub: ReactNode; full?: string; chosen: boolean; missing?: boolean; onPick: () => void }) {
  return (
    <button type="button" role="menuitemradio" data-row tabIndex={-1} aria-checked={chosen} aria-disabled={missing || undefined} data-missing={missing || undefined} className="op-row" title={full} onClick={onPick}>
      <span className="op-icon">
        <Icon name={icon} size="lg" />
      </span>
      <span className="op-text">
        <span className="t-body-strong">{title}</span>
        {sub ? <span className="t-meta op-sub">{sub}</span> : null}
      </span>
      {chosen ? <Icon name="check" size="md" className="op-check" /> : null}
    </button>
  );
}
