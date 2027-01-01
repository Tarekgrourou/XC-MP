# XC-MP 1.4 · Strings

New or changed text. The Arabic is a draft, written to match the words already in `src/i18n/ar.ts` (أغنية for track, قائمة الانتظار for queue). It joins the pending native review. Keys are suggestions; follow the catalogue's habits. Use its plural forms where {n} counts something, and reuse a key that already says the same thing.

## Shell and player bar
| Key | English | Arabic draft |
|---|---|---|
| `tb.search` | Search the whole library | البحث في المكتبة كلها |
| `home.viewAll` | View all {n} | عرض الكل ({n}) |
| `pb.shuffle.on` / `.off` | Shuffle on / Shuffle off | العشوائي مفعّل / العشوائي متوقف |
| `pb.repeat.one` (changed) | Repeat one | تكرار الأغنية |
| `pb.repeat.all` (changed) | Repeat all | تكرار الكل |
| `pb.repeat.off` (changed) | Repeat off | التكرار متوقف |
| `pb.word.on` / `.all` / `.one` | On / All / One | مفعّل / الكل / واحدة |
| `pb.queue.show` / `.hide` | Show the queue panel / Hide the queue panel | إظهار قائمة الانتظار / إخفاء قائمة الانتظار |

## Queue, info, full screen
| Key | English | Arabic draft |
|---|---|---|
| `q.addedByYou` (exists) | Added by you | أضفتَها أنت |
| `q.addedNote` | Plays first, in this order | تُشغَّل أولًا بهذا الترتيب |
| `q.restAlbum` | Rest of the album: {name} | بقية الألبوم: {name} |
| `q.from` | From: {name} | من: {name} |
| `q.shuffled` | shuffled | بترتيب عشوائي |
| `q.one.title` | Repeat one | تكرار الأغنية |
| `q.one.body` | {title} will play again. | ستُشغَّل {title} مرة أخرى. |
| `q.one.off` | Turn off | إيقاف |
| `q.one.waiting` | Waiting until Repeat one is off | في الانتظار حتى يتوقف التكرار |
| `fs.queue.end` | Nothing after this track. | لا شيء بعد هذه الأغنية. |
| `info.grp.album` / `.audio` / `.file` / `.stats` | Album / Audio / File / Listening stats | الألبوم / الصوت / الملف / إحصاءات الاستماع |
| `info.position` | Position | الموضع |
| `info.pos.disc` / `.track` | Disc {d}, track {n} / Track {n} | القرص {d}، الأغنية {n} / الأغنية {n} |
| `info.contents` | Contents | المحتوى |
| `info.discs` | {n} discs | {n} أقراص (plural forms) |
| `info.plays.through` | Plays through | يُشغَّل عبر |
| `info.name` / `.folder` / `.size` | Name / Folder / Size | الاسم / المجلد / الحجم |
| `info.loved` / `.lastPlayed` | Loved / Last played | محبوبة / آخر تشغيل |
| `info.copy` / `.copyFailed` | Copy {what} / Copy was blocked | نسخ {what} / تعذّر النسخ |

## Lyrics
| Key | English | Arabic draft |
|---|---|---|
| `lyrics.loading` | Reading lyrics from the file | قراءة الكلمات من الملف |
| `lyrics.synced.note` | Synced with the song. Select a line to go there. | متزامنة مع الأغنية. اختر سطرًا للانتقال إليه. |
| `lyrics.plain.note` | Plain text, not synced | نص عادي غير متزامن |
| `lyrics.back` | Back to current line | العودة إلى السطر الحالي |
| `lyrics.instr.title` / `.body` | Instrumental / The file is tagged as having no words. | موسيقى دون غناء / الملف موسوم بأنه دون كلمات. |
| `lyrics.error.title` | The lyrics could not be read | تعذّرت قراءة الكلمات |
| `lyrics.error.body` | The file may be open in another program. Playback is not affected. | قد يكون الملف مفتوحًا في برنامج آخر. لا يتأثر التشغيل. |
| `lyrics.retry` | Try again | إعادة المحاولة |

## Lists and pages
| Key | English | Arabic draft |
|---|---|---|
| `columns.inHeading` | In the album heading | في عنوان الألبوم |
| `album.resume` | Resume {title} | استئناف {title} |
| `album.resumeAt` | Resume at track {n} | استئناف من الأغنية {n} |
| `album.resumeFrom` | From {time} | من {time} |
| `album.fromStart` | Play from beginning | تشغيل من البداية |
| `album.playNext.hint` | Plays right after the current track | تُشغَّل بعد الأغنية الحالية مباشرة |
| `album.addToQueue.hint` | Goes after everything you already added | تُضاف بعد كل ما أضفتَه |
| `genre.rule` | From the genre tag in each file. A track with several genres appears in each of them. | من وسم النوع في كل ملف. تظهر الأغنية متعددة الأنواع في كل منها. |
| `genre.rule.none` | These tracks have no genre in their tags. | لا تحمل هذه الأغاني نوعًا في وسومها. |
| `decade.rule` | Albums released {a} to {b}, by the year in their tags. A remaster tagged with its reissue year lands in that later decade. | ألبومات صدرت بين {a} و{b} حسب السنة في وسومها. الإصدار المُعاد الموسوم بسنة إعادة إصداره يظهر في عقد تلك السنة. |
| `decade.rule.none` | These albums have no release year in their tags. | لا تحمل هذه الألبومات سنة إصدار في وسومها. |
| `fv.tab.most` | Most played | الأكثر تشغيلًا |
| `fv.most.note` | Counted from plays, whether or not you loved or rated the track. | محسوبة من مرات التشغيل، سواء أحببتَ الأغنية أو قيّمتها أم لا. |
| `pls.kind` | Kind | النوع |
| `pls.all` / `.plain` / `.smart` | All / Made by hand / Smart | الكل / يدوية / ذكية |
| `sm.rule.note` | Fills itself from the rules below. You can't add or reorder tracks by hand. | تمتلئ تلقائيًا من القواعد أدناه. لا يمكنك إضافة الأغاني أو ترتيبها يدويًا. |

## Search
| Key | English | Arabic draft |
|---|---|---|
| `search.scope` (changed) | Searching the whole library | البحث في المكتبة كلها |
| `search.hint.filterList` (changed) | To filter only the page you are on, press Ctrl F | لتصفية الصفحة الحالية فقط اضغط Ctrl F |
| `search.genres` / `search.kind.genre` | Genres / Genre | الأنواع / نوع |
| `search.clear` / `search.clearSearch` | Clear / Clear search | مسح / مسح البحث |
| `search.play` / `.open` / `.move` | Play / Open / Move | تشغيل / فتح / تنقّل |
| `search.allSongs` | View all {n} songs | عرض كل الأغاني ({n}) |
| `search.allArtists` | View all matching artists | عرض كل الفنانين المطابقين |
| `search.empty` (changed) | Songs, artists, albums, playlists and genres | أغانٍ وفنانون وألبومات وقوائم تشغيل وأنواع |
| `search.noResults.body` (changed) | Nothing in the library matches “{query}”. Check the spelling, or try one word. | لا شيء في المكتبة يطابق «{query}». راجع الإملاء أو جرّب كلمة واحدة. |
| `search.recent` / `.recentClear` | Recent searches / Clear all | عمليات البحث الأخيرة / مسح الكل |
| `search.recentRemove` | Remove {q} | إزالة {q} |
