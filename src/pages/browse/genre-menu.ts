// Go to genre (CR-12): every track context menu lists the track's genres as tagged. One genre is a plain item, none
// hides it. Until the Stage E genre page it opens Browse › Songs narrowed to that genre.
import { browse, type GenreRef } from "../../library/browse";
import { t } from "../../i18n";
import { navigate } from "../../shell/nav";
import type { MenuEntry } from "../../ui/Menu";

export function genreEntries(genres: GenreRef[]): MenuEntry[] {
  const go = (g: GenreRef) => navigate("browse", { tab: "songs", genre: g.id, narrowName: g.name });
  if (!genres.length) return [];
  if (genres.length === 1) return [{ id: "genre", label: t("ctx.goToGenre"), icon: "tag", onSelect: () => go(genres[0]) }];
  return [
    {
      id: "genre",
      label: t("ctx.goToGenre"),
      icon: "tag",
      submenu: [...genres.map((g): MenuEntry => ({ id: `g${g.id}`, label: g.name, onSelect: () => go(g) })), { kind: "note", id: "n", label: t("ctx.goToGenre.note") }],
    },
  ];
}

/** The track's genres, looked up just before its menu opens. */
export const trackGenres = (trackId: number) => browse.trackGenres(trackId);
