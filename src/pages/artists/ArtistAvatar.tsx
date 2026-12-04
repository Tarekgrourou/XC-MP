// XC-ArtistCard avatar: a monogram in a circle (v1 never shows artist photos; "Don't: Inventing artist photos").
// The monogram is aria-hidden; the artist's name is always next to it.
import "./artists.css";

/** First letter or digit of the name (skips leading punctuation such as quotes or brackets). */
export function monogram(name: string) {
  const ch = [...name.trim()].find((c) => /[\p{L}\p{N}]/u.test(c));
  return ch ? ch.toLocaleUpperCase() : "·";
}

export function ArtistAvatar({ name, size }: { name: string; size: "sm" | "lg" }) {
  return (
    <span className="ar-avatar" data-size={size} aria-hidden>
      {monogram(name)}
    </span>
  );
}
