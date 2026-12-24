// The Windows open and save dialogs, loaded on first use.
// Bench builds only: a gate answers them (the native ones can't be driven). Tree-shaken from normal builds.
const gatePick = (): string | null | undefined => (import.meta.env.VITE_BENCH ? (window as unknown as { __xcmpGatePick?: string | null }).__xcmpGatePick : undefined);

export const fileDialog = async () => {
  const pick = gatePick();
  if (pick !== undefined) return { save: async (_o: unknown) => pick, open: async (_o: unknown) => pick };
  return import("@tauri-apps/plugin-dialog");
};
