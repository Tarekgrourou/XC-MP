// Letter rail groups (CR-11), the same rule as the backend's `classify::rail_label`: A–Z with accents folded,
// everything else (digits, symbols, other scripts) under "#" after Z, no name ("Unknown artist") under "?" last.
export const RAIL_LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#", "?"] as const;

export function railLetter(name: string | null | undefined): string {
  const c = (name ?? "").normalize("NFD").replace(/\p{M}/gu, "").trim().charAt(0).toLowerCase();
  if (!c) return "?";
  return /[a-z]/.test(c) ? c.toUpperCase() : "#";
}
