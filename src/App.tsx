import { TokenGallery } from "./dev/TokenGallery";
import { Shell } from "./shell/Shell";
import { MiniPlayer } from "./modes/MiniPlayer";
import { TrayMenu } from "./modes/TrayMenu";
import { ThumbPreview } from "./modes/ThumbPreview";

// The Token Gallery stays reachable in dev builds at ?gallery. The mini player window loads ?mini (modes/mini.ts);
// the tray Controls menu window (1.2 CR-20, made by Rust) loads ?tray. Dev: ?thumb shows the T2 taskbar card.
export function App() {
  if (new URLSearchParams(location.search).has("mini")) return <MiniPlayer />;
  if (new URLSearchParams(location.search).has("tray")) return <TrayMenu />;
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("gallery")) return <TokenGallery />;
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("thumb")) return <ThumbPreview />;
  return <Shell />;
}
