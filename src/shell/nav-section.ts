// Which sidebar item a page lights, for the sidebar and the narrow icon rail. Kept free of React so it can be tested.
import type { PageId } from "./nav";

export type NavSection = "home" | "browse" | "albums" | "favorites";

const SECTION: Partial<Record<PageId, NavSection>> = {
  home: "home",
  browse: "browse",
  albums: "albums",
  favorites: "favorites",
  // Home's own list pages (1.3 CR-29) keep Home lit, as drawn in E17
  "most-played": "home",
  "recently-added": "home",
  // the Removed page (1.3 CR-30) keeps Browse lit, as drawn in E17 `rb`
  removed: "browse",
  // T8a: wherever they were opened from
  artist: "browse",
  genre: "browse",
  decade: "browse",
};

/** The sidebar item to light for `page`; null: none. */
export const navSection = (page: PageId): NavSection | null => SECTION[page] ?? null;
