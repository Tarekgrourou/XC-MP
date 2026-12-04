// Pin to sidebar (XC-ActionGroup: Favorite · Pin · More). Pressed while the item is in the Pinned section.
import { pins, type PinInfo } from "../library/collections";
import { isPinned, usePins } from "../library/pins";
import { usingRealLibrary } from "../library/client";
import { t } from "../i18n";
import { IconButton } from "./controls";

export function PinButton({ kind, id, size = "md" }: { kind: PinInfo["kind"]; id: number; size?: "sm" | "md" }) {
  const list = usePins();
  const on = isPinned(list, kind, id);
  return (
    <IconButton
      icon="pin"
      size={size}
      label={t("pin.on")}
      pressed={on}
      disabled={!usingRealLibrary}
      onClick={() => void pins.set(kind, id, !on)}
    />
  );
}
