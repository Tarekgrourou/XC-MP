# Arabic strings new or changed in 1.2: drafts for native review

Status: **draft**. All of these are in `src/i18n/ar.ts`. Same rules as `ar-1.1-review.md`: terms follow `ar-glossary.md`, placeholders such as `{n}`, `{title}` and `{time}` stay as they are, numbers in them follow the Digits setting.

Generated 2026-12-16 from branch `1.2/final` against `v1.1.0`: 28 new keys and 1 key whose English changed.

- Fixed while writing this list: three drafts used مقطع for "track"; the glossary (D1) says أغنية, as the rest of `ar.ts` does.
- `tb.loading` ("Loading next") is not shown in 1.2: the player has no loading state yet. Review it anyway.
- `tray.fades` and `tray.addMin` abbreviate seconds and minutes (ث, د). Check that these read naturally in a menu.

## Sidebar pinned grid (CR-19, P2)

| Key | English | Arabic (draft) |
|---|---|---|
| `pin.toTop` | Move to top | نقل إلى الأعلى |
| `pin.unpin` | Unpin | إلغاء التثبيت |
| `pin.more` | Pinned options | خيارات المثبّتات |
| `pin.showAll` | Show all | عرض الكل |
| `pin.showTwoRows` | Show two rows | عرض صفّين |
| `pin.showMore` | Show {n} more | عرض {n} أخرى |
| `pin.emptyHint` | Right-click an album, playlist or artist › Pin | انقر بزر الماوس الأيمن على ألبوم أو قائمة تشغيل أو فنان › تثبيت |

## Tray menu (CR-20, M3)

| Key | English | Arabic (draft) |
|---|---|---|
| `tray.region` | Controls | عناصر التحكم |
| `tray.openNow` | Show now playing in XC-MP | عرض ما يُشغَّل الآن في XC-MP |
| `tray.upNext` | Up next | التالي |
| `tray.resumeQueue` | Resume queue | استئناف قائمة الانتظار |
| `tray.playResumes` | Play resumes {title} | التشغيل يستأنف {title} |
| `tray.muted` | Muted | مكتوم |
| `tray.stopsAt` | Stops at {time} | يتوقف عند {time} |
| `tray.fades` | fades out {n} s | يخفت خلال {n} ث |
| `tray.addMin` | Add {n} min | إضافة {n} د |
| `tray.cancel` | Cancel timer | إلغاء المؤقت |
| `tray.hour` | 1 hour | ساعة واحدة |
| `tray.endTrack` | End of track | نهاية الأغنية |
| `tray.endAlbum` | End of album | نهاية الألبوم |
| `tray.endQueue` | End of queue | نهاية قائمة الانتظار |

## Taskbar card and buttons (CR-21, T2)

| Key | English | Arabic (draft) |
|---|---|---|
| `tb.loading` | Loading next | جارٍ تحميل التالي |
| `tb.cantPlay` | Can’t play | تعذّر التشغيل |
| `tb.love` | Love | إعجاب |
| `tb.unlove` | Remove from loved | إزالة من المفضلة |
| `tb.last` | Last: {title} | الأخير: {title} |

## Settings › General (T2)

| Key | English | Arabic (draft) |
|---|---|---|
| `set.trackTitle` | Show track in window title | عرض الأغنية في عنوان النافذة |
| `set.trackTitle.help` | The taskbar and Alt+Tab show the title and artist of the current track. | يعرض شريط المهام وAlt+Tab عنوان الأغنية الحالية وفنانها. |

## English changed

| Key | English (1.1 → 1.2) | Arabic (draft) |
|---|---|---|
| `set.thumb.help` | Previous, Play/Pause and Next under the taskbar preview. → Previous, Play/Pause, Next and Love under the taskbar preview. | السابق والتشغيل/الإيقاف المؤقت والتالي والإعجاب أسفل معاينة شريط المهام. |

