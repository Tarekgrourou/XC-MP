// Album detail (screen 05): full header → tracklist. No toolbar, no library columns.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { albums, type AlbumDetail } from "../../library/albums";
import { library } from "../../library/client";
import { useSyncExternalStore } from "react";
import { t } from "../../i18n";
import { saveEntry, type NavEntry } from "../../shell/nav";
import { AlbumHeader } from "./AlbumHeader";
import { AlbumTracklist } from "./AlbumTracklist";
import "./albums.css";

export function AlbumPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const id = entry.albumId ?? 0;
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const [album, setAlbum] = useState<AlbumDetail | null | undefined>(undefined);
  const restored = useRef(!entry.scrollTop);
  useEffect(() => {
    let live = true;
    void client.ready.then(() => albums.detail(id)).then((a) => live && setAlbum(a));
    return () => {
      live = false;
    };
  }, [client, id, changed]);
  // history: back to the same scroll position
  useLayoutEffect(() => {
    if (restored.current || !album || !scrollRef.current) return;
    restored.current = true;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
  });
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => restored.current && saveEntry(entry, { scrollTop: el.scrollTop });
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [entry, scrollRef]);

  if (album === undefined) return <div className="page al-page" aria-busy />;
  if (album === null)
    return (
      <div className="page al-page">
        <p className="t-body al-gone">{t("album.notFound")}</p>
      </div>
    );
  return (
    <div className="page al-page">
      <AlbumHeader album={album} />
      <section>
        <AlbumTracklist album={album} />
      </section>
    </div>
  );
}
