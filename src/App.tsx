import { TokenGallery } from "./dev/TokenGallery";
import { Shell } from "./shell/Shell";

// The Token Gallery stays reachable in dev builds at ?gallery.
export function App() {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("gallery")) return <TokenGallery />;
  return <Shell />;
}
