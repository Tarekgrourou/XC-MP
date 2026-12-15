// XC-ArtistCard avatar: a monogram in a circle (v1 never shows artist photos; "Don't: Inventing artist photos").
// The monogram is aria-hidden; the artist's name is always next to it.
import "./artists.css";

/** First letter or digit of the name (skips leading punctuation such as quotes or brackets). */
export function monogram(name: string) {
  const ch = [...name.trim()].find((c) => /[\p{L}\p{N}]/u.test(c));
  return ch ? ch.toLocaleUpperCase() : "·";
}

/** Up to two initials, from the first two words (artist page header, G4 04: "BI"). */
export function initials(name: string) {
  const words = name.trim().split(/\s+/).map((w) => [...w].find((c) => /[\p{L}\p{N}]/u.test(c))).filter((c): c is string => !!c);
  return words.length ? words.slice(0, 2).join("").toLocaleUpperCase() : "·";
}

export function ArtistAvatar({ name, size }: { name: string; size: "sm" | "md" | "lg" }) {
  return (
    <span className="ar-avatar" data-size={size} aria-hidden>
      {size === "md" ? initials(name) : monogram(name)}
    </span>
  );
}
