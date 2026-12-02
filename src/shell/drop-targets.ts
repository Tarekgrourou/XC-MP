// Whole drop targets (ui/drag.ts): a playlist in the sidebar or Pinned → added at its end; the queue panel → Add to
// queue. Ordered lists (a playlist page, Up next) register their own handlers while they are shown.
import { onDrop } from "../ui/drag";
import { addToPlaylist, playlistName } from "../library/playlist-menu";
import { player, pushInfoToast } from "../library/player";
import { t } from "../i18n";

export function installDropTargets() {
  const a = onDrop("playlist", (p, hit) => {
    const id = Number(hit.target.split(":")[1]);
    void Promise.resolve(p.ids?.() ?? []).then((ids) => addToPlaylist({ id, name: playlistName(id) }, ids));
  });
  const b = onDrop("queue", (p) => {
    void Promise.resolve(p.ids?.() ?? []).then((ids) => {
      if (!ids.length || !player.available) return;
      void player.add(ids, false);
      pushInfoToast({ text: t("queue.added", { n: ids.length }) });
    });
  });
  return () => {
    a();
    b();
  };
}
