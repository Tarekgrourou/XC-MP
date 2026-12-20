// 1.3 list pages (CR-29): the D1 band with a glyph tile (no artwork of their own): eyebrow "Your music", title,
// one meta line, Play · Shuffle · Play next · Add to queue over the page's tracks in their order.
import type { RefObject } from "react";
import { t } from "../../i18n";
import { player } from "../../library/player";
import { Button } from "../../ui/controls";
import { Icon } from "../../ui/Icon";
import type { IconName } from "../../ui/icon-names";
import { DetailHeader } from "../detail/DetailParts";

export function ListBand({ glyph, title, meta, ids, bandRef }: { glyph: IconName; title: string; meta: string; ids: number[]; bandRef?: RefObject<HTMLElement | null> }) {
  const off = !ids.length || !player.available;
  return (
    <DetailHeader
      bandRef={bandRef}
      art={
        <div className="ls-glyph-tile" aria-hidden>
          <Icon name={glyph} size="lg" />
        </div>
      }
      eyebrow={t("ls.eyebrow")}
      title={title}
      meta={[<span key="m">{meta}</span>]}
      actionsLabel={t("ls.actions", { name: title })}
      actions={
        <>
          <Button variant="primary" icon="play" size="md" disabled={off} onClick={() => void player.playIds(ids, 0, title)}>
            {t("album.play")}
          </Button>
          <Button variant="secondary" icon="shuffle" size="md" disabled={off} onClick={() => void player.shuffleIds(ids, title)}>
            {t("album.shuffle")}
          </Button>
          <Button variant="secondary" size="md" disabled={off} onClick={() => void player.add(ids, true)}>
            {t("album.playNext")}
          </Button>
          <Button variant="secondary" size="md" disabled={off} onClick={() => void player.add(ids, false)}>
            {t("album.addToQueue")}
          </Button>
        </>
      }
    />
  );
}
