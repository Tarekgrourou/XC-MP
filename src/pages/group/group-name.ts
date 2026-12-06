// Genre / decade page names (CR-10), shared with the sidebar's pins.
import { t } from "../../i18n";

export type GroupPageKind = "genre" | "decade";

/** The genre as tagged, "2010s", No genre tag or Unknown year. */
export function groupName(kind: GroupPageKind, key: number, name?: string): string {
  if (kind === "genre") return key === 0 ? t("browse.noGenre") : (name ?? "");
  return key < 0 ? t("browse.unknownYear") : `${key}s`;
}

/** Decade tile and pin mark: "10s"; "…" for Unknown year. */
export const decadeMark = (key: number) => (key < 0 ? "…" : `${String(key).slice(2)}s`);
