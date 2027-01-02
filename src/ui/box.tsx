// R7 (LAYOUT-RULES, decision C4 · Two zones): every box (album card and tile, artist card, playlist tile, track row,
// queue row, search result) has two hit zones.
//   Art / number zone (BoxArt): hover dims the art and shows a centred ▶ (on rows the ▶ replaces the number).
//     Click = play.
//   Text zone (BoxText, or the rest of a table row): hover underlines the title. Click on an album, artist or
//     playlist = open it; on a track = select it (Ctrl / Shift add). The text zone carries the selected tint.
//   Double-click plays track rows only. Enter = primary action (track: play, others: open), handled by each list's
//   own keyboard code, which also owns focus. Playing = accent title + white bars on the picture (CR-60), or accent
//   bars where there is no picture.
// No box may both select and play on one click, and none needs two clicks to play.
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { t } from "../i18n";
import { usePlaying } from "../library/player";
import { Icon } from "./Icon";
import "./box.css";

type BoxKind = "track" | "album" | "artist" | "playlist";
type Mods = { ctrl: boolean; shift: boolean };

interface BoxActions {
  play?: () => void;
  open?: () => void;
  select?: (mods: Mods) => void;
}

/** The box's handlers: spread `root` on the box, `art` on the art zone (BoxArt does that), `text` on the text zone. */
export function useBox(kind: BoxKind, a: BoxActions) {
  const mods = (e: MouseEvent): Mods => ({ ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });
  return {
    root: {
      "data-box": kind,
      onDoubleClick: kind === "track" && a.play ? a.play : undefined,
    },
    text: {
      onClick: (e: MouseEvent) => {
        const m = mods(e);
        if (kind === "track" || m.ctrl || m.shift) a.select?.(m);
        else a.open?.();
      },
    },
    /** what Enter does on this box */
    primary: kind === "track" ? a.play : a.open,
  };
}

/** Enter on a focused box: its primary action (lists call this from their own key handler). */
export function enterIsPrimary(e: KeyboardEvent, primary: (() => void) | undefined): boolean {
  if (e.key !== "Enter" || e.ctrlKey || e.metaKey || e.altKey || !primary) return false;
  e.preventDefault();
  primary();
  return true;
}

/** Art / number zone. `shape` sets the ▶ size (card 32, tile and circle 28, 32 px row cover and number 24). The ▶ is only mounted while
    the box is `active` (hovered or focused), so long lists stay cheap; CSS shows it on hover of this zone or on
    keyboard focus of the box. */
export function BoxArt({
  shape,
  active,
  playable = true,
  play,
  label,
  className,
  onArt,
  now,
  children,
}: {
  shape: "card" | "tile" | "circle" | "cover" | "row";
  active: boolean;
  playable?: boolean;
  play?: () => void;
  /** accessible name of the play action, e.g. "Play Blue Train" */
  label: string;
  className?: string;
  /** R7 exception 3 (album cards): a click on the art calls this; only the centred ▶ circle plays */
  onArt?: () => void;
  /** this picture's music is the player's: a veil with white bars, until the ▶ takes its place */
  now?: boolean;
  children: ReactNode;
}) {
  const can = playable && !!play;
  return (
    <span
      className={"box-art" + (className ? " " + className : "")}
      data-shape={shape}
      data-playable={can || undefined}
      data-art-action={onArt ? "toggle" : undefined}
      title={can && !onArt ? label : undefined}
      onClick={(e) => {
        const onCircle = !!(e.target as HTMLElement).closest(".box-play");
        if (onArt && !onCircle) {
          e.stopPropagation();
          if (e.detail === 1) onArt();
          return;
        }
        if (!can) return;
        e.stopPropagation();
        if (e.detail > 1) return; // a double-click on the art plays once
        play!();
      }}
      onDoubleClick={(e) => can && !onArt && e.stopPropagation()}
      // playing from the art leaves focus and selection where they were
      onMouseDown={(e) => can && !onArt && e.preventDefault()}
    >
      {children}
      {now ? <ArtBars spread={shape === "card" || shape === "tile"} /> : null}
      {can && active ? (
        <span className="box-play" aria-hidden title={onArt ? label : undefined}>
          <Icon name="play" size={shape === "card" ? "md" : shape === "row" || shape === "cover" ? "xs" : "sm"} />
        </span>
      ) : null}
    </span>
  );
}

/** Text zone: title (underlined on hover, accent + eq bars while playing) and sub-line; at least 32 tall. */
export function BoxText({
  onClick,
  className,
  children,
}: {
  onClick: (e: MouseEvent) => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={"box-text" + (className ? " " + className : "")} onClick={onClick}>
      {children}
    </span>
  );
}

/** CR-60: the playing marker on a picture. Small and round pictures: bars in the middle of a full veil. `spread`
    (cover tiles, pins): bars at the bottom start corner over a gradient. Still while paused. */
export function ArtBars({ spread }: { spread?: boolean }) {
  const paused = usePlaying().state !== "playing";
  return (
    <span className="art-now" data-spread={spread || undefined}>
      <EqBars paused={paused} />
    </span>
  );
}

/** Accent bars in rows without a picture (frozen while paused). */
export function EqBars({ paused }: { paused?: boolean }) {
  return (
    <span className="eq-bars box-eq" data-paused={paused || undefined} role="img" aria-label={t(paused ? "row.paused" : "row.playing")}>
      <span />
      <span />
      <span />
    </span>
  );
}
