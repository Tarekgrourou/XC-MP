import { TokenGallery } from "./dev/TokenGallery";
import { Shell } from "./shell/Shell";
import { MiniPlayer } from "./modes/MiniPlayer";

// The Token Gallery stays reachable in dev builds at ?gallery. The mini player window loads ?mini (modes/mini.ts).
export function App() {
  if (new URLSearchParams(location.search).has("mini")) return <MiniPlayer />;
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("gallery")) return <TokenGallery />;
  return <Shell />;
}
