# Arabic strings new or changed in 1.4.0: drafts for native review

Status: **draft**. All of these are in `src/i18n/ar.ts`. Same rules as `ar-1.1-review.md`: terms follow `ar-glossary.md`, placeholders such as `{n}` stay as they are.

Made 2027-01-02 from `release/1.4.0` against 1.3.1: 75 new keys and 8 whose Arabic changed. Plurals list their forms (zero, one, two, few 3–10, many 11–99, other).

## Changed (8)

| Key | English | Arabic (draft) |
|---|---|---|
| `search.scope` | Searching the whole library | البحث في المكتبة كلها |
| `search.hint.filterList` | To filter only the page you are on, press Ctrl F | لتصفية الصفحة الحالية فقط اضغط Ctrl F |
| `search.empty` | Songs, artists, albums, playlists and genres | أغانٍ وفنانون وألبومات وقوائم تشغيل وأنواع |
| `search.noResults.body` | Nothing in the library matches “{query}”. Check the spelling, or try one word. | لا شيء في المكتبة يطابق «{query}». راجع الإملاء أو جرّب كلمة واحدة. |
| `pb.repeat.off` | Repeat off | التكرار متوقف |
| `pb.repeat.all` | Repeat all | تكرار الكل |
| `pb.repeat.one` | Repeat one | تكرار الأغنية |
| `q.posUpNext` | {title}, added by you, position {i} of {n} | {title}، أضفتَها أنت، الموضع {i} من {n} |

## New (75)

| Key | English | Arabic (draft) |
|---|---|---|
| `columns.inHeading` | In the album heading | في عنوان الألبوم |
| `search.genres` | Genres | الأنواع |
| `search.kind.genre` | Genre | نوع |
| `search.clear` | Clear | مسح |
| `search.clearSearch` | Clear search | مسح البحث |
| `search.play` | Play | تشغيل |
| `search.open` | Open | فتح |
| `search.move` | Move | تنقّل |
| `search.allSongs` | View all {n} songs | عرض كل الأغاني ({n}) |
| `search.allArtists` | View all matching artists | عرض كل الفنانين المطابقين |
| `search.recent` | Recent searches | عمليات البحث الأخيرة |
| `search.recentClear` | Clear all | مسح الكل |
| `search.recentRemove` | Remove {q} | إزالة {q} |
| `album.resume` | Resume {title} | استئناف {title} |
| `album.resumeAt` | Resume at track {n} | استئناف من الأغنية {n} |
| `album.resumeFrom` | From {time} | من {time} |
| `album.fromStart` | Play from beginning | تشغيل من البداية |
| `album.playNext.hint` | Plays right after the current track | تُشغَّل بعد الأغنية الحالية مباشرة |
| `album.addToQueue.hint` | Goes after everything you already added | تُضاف بعد كل ما أضفتَه |
| `lyrics.loading` | Reading lyrics from the file | قراءة الكلمات من الملف |
| `lyrics.synced.note` | Synced with the song. Select a line to go there. | متزامنة مع الأغنية. اختر سطرًا للانتقال إليه. |
| `lyrics.plain.note` | Plain text, not synced | نص عادي غير متزامن |
| `lyrics.back` | Back to current line | العودة إلى السطر الحالي |
| `lyrics.instr.title` | Instrumental | موسيقى دون غناء |
| `lyrics.instr.body` | The file is tagged as having no words. | الملف موسوم بأنه دون كلمات. |
| `lyrics.error.title` | The lyrics could not be read | تعذّرت قراءة الكلمات |
| `lyrics.error.body` | The file may be open in another program. Playback is not affected. | قد يكون الملف مفتوحًا في برنامج آخر. لا يتأثر التشغيل. |
| `lyrics.retry` | Try again | إعادة المحاولة |
| `home.viewAll` | View all {n} | عرض الكل ({n}) |
| `tb.search` | Search the whole library | البحث في المكتبة كلها |
| `pb.shuffle.on` | Shuffle on | العشوائي مفعّل |
| `pb.shuffle.off` | Shuffle off | العشوائي متوقف |
| `pb.word.on` | On | مفعّل |
| `pb.word.all` | All | الكل |
| `pb.word.one` | One | واحدة |
| `pb.queue.show` | Show the queue panel | إظهار قائمة الانتظار |
| `pb.queue.hide` | Hide the queue panel | إخفاء قائمة الانتظار |
| `q.addedNote` | Plays first, in this order | تُشغَّل أولًا بهذا الترتيب |
| `q.restAlbum` | Rest of the album: {name} | بقية الألبوم: {name} |
| `q.from` | From: {name} | من: {name} |
| `q.shuffled` | shuffled | بترتيب عشوائي |
| `q.one.title` | Repeat one | تكرار الأغنية |
| `q.one.body` | {title} will play again. | ستُشغَّل {title} مرة أخرى. |
| `q.one.off` | Turn off | إيقاف |
| `q.one.waiting` | Waiting until Repeat one is off | في الانتظار حتى يتوقف التكرار |
| `fs.queue.end` | Nothing after this track. | لا شيء بعد هذه الأغنية. |
| `info.grp.album` | Album | الألبوم |
| `info.grp.audio` | Audio | الصوت |
| `info.grp.file` | File | الملف |
| `info.grp.stats` | Listening stats | إحصاءات الاستماع |
| `info.position` | Position | الموضع |
| `info.pos.disc` | Disc {d}, track {n} | القرص {d}، الأغنية {n} |
| `info.pos.track` | Track {n} | الأغنية {n} |
| `info.contents` | Contents | المحتوى |
| `info.discs` | { one: "{n} disc", other: "{n} discs" } | { zero: "لا أقراص", one: "قرص واحد", two: "قرصان", few: "{n} أقراص", many: "{n} قرصًا", other: "{n} قرص" } |
| `info.plays.through` | Plays through | يُشغَّل عبر |
| `info.name` | Name | الاسم |
| `info.folder` | Folder | المجلد |
| `info.size` | Size | الحجم |
| `info.copy` | Copy {what} | نسخ {what} |
| `info.copyFailed` | Copy was blocked | تعذّر النسخ |
| `info.loved` | Loved | محبوبة |
| `info.lastPlayed` | Last played | آخر تشغيل |
| `genre.rule` | From the genre tag in each file. A track with several genres appears in each of them. | من وسم النوع في كل ملف. تظهر الأغنية متعددة الأنواع في كل منها. |
| `genre.rule.none` | These tracks have no genre in their tags. | لا تحمل هذه الأغاني نوعًا في وسومها. |
| `decade.rule` | Albums released {a} to {b}, by the year in their tags. A remaster tagged with its reissue year lands in that later decade. | ألبومات صدرت بين {a} و{b} حسب السنة في وسومها. الإصدار المُعاد الموسوم بسنة إعادة إصداره يظهر في عقد تلك السنة. |
| `decade.rule.none` | These albums have no release year in their tags. | لا تحمل هذه الألبومات سنة إصدار في وسومها. |
| `fv.tab.most` | Most played | الأكثر تشغيلًا |
| `fv.most.note` | Counted from plays, whether or not you loved or rated the track. | محسوبة من مرات التشغيل، سواء أحببتَ الأغنية أو قيّمتها أم لا. |
| `pls.kind` | Kind | النوع |
| `pls.all` | All | الكل |
| `pls.plain` | Made by hand | يدوية |
| `pls.smart` | Smart | ذكية |
| `pls.none.smart` | No smart playlists yet | لا قوائم ذكية بعد |
| `sm.rule.note` | Fills itself from the rules below. You can't add or reorder tracks by hand. | تمتلئ تلقائيًا من القواعد أدناه. لا يمكنك إضافة الأغاني أو ترتيبها يدويًا. |
