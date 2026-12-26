# Arabic strings new or changed in 1.3.0: drafts for native review

Status: **draft**. All of these are in `src/i18n/ar.ts`. Same rules as `ar-1.1-review.md`: terms follow `ar-glossary.md`, placeholders such as `{n}` stay as they are.

Generated 2026-12-26 from `cleanup/5-release` against 1.2.0-rc.1: 262 new keys and 12 whose English or Arabic changed. Plurals list their forms.

## Changed

| Key | English | Arabic (draft) |
|---|---|---|
| `search.tracks` | Songs | الأغاني |
| `lyrics.none.body` | Add lyrics to the file's tags, or put an .lrc file with the same name next to it. | أضف الكلمات إلى وسوم الملف، أو ضع بجانبه ملف ‎.lrc بالاسم نفسه. |
| `rm.body.files` | Files on disk are not touched. You can restore them from Removed from library. | لا تُمسّ الملفات على القرص. يمكنك استعادتها من «أُزيلت من المكتبة». |
| `rm.excluded.show` | Show | عرض |
| `q.historyEmpty` | Nothing played yet. | لم يُشغَّل شيء بعد. |
| `fv.top.all` | All {s}★ | كل {s}★ |
| `pl.sort.custom` | Playlist order | ترتيب القائمة |
| `pl.empty.title` | No tracks yet | لا أغاني بعد |
| `pl.empty.body` | Drag songs here, or use Add to playlist from any track menu. | اسحب الأغاني إلى هنا، أو استخدم «إضافة إلى قائمة تشغيل» من قائمة أي أغنية. |
| `pl.empty.action` | Browse songs | تصفّح الأغاني |
| `albums.col.artist` | Artist | الفنان |
| `albums.col.time` | Length | المدة |

## New: `search`

| Key | English | Arabic (draft) |
|---|---|---|
| `search.foot` | ↑↓ move · Enter open · Ctrl Enter play | ↑↓ للتنقل · Enter فتح · Ctrl Enter تشغيل |
| `search.key.enter` | Enter | Enter |
| `search.playlists` | Playlists | قوائم التشغيل |
| `search.kind.playlist` | Playlist | قائمة تشغيل |

## New: `album`

| Key | English | Arabic (draft) |
|---|---|---|
| `album.sec.tracks` | Tracks | المقاطع |
| `album.sec.versions` | Other versions | إصدارات أخرى |
| `album.version.vinyl` | Vinyl rip | نسخة من أسطوانة فينيل |
| `album.sec.files` | Files | الملفات |
| `album.files.attention` | {n} need attention | {n} بحاجة إلى مراجعة |
| `album.files.note` | one: {n} file needs attention<br>other: {n} files need attention | zero: لا ملفات بحاجة إلى مراجعة<br>one: ملف واحد بحاجة إلى مراجعة<br>two: ملفان بحاجة إلى مراجعة<br>few: {n} ملفات بحاجة إلى مراجعة<br>many: {n} ملفًا بحاجة إلى مراجعة<br>other: {n} ملف بحاجة إلى مراجعة |
| `album.files.hint` | Show in Explorer opens the first one in its folder. | يفتح «إظهار في المستكشف» أول ملف منها في مجلده. |
| `album.files.reveal` | Show in Explorer | إظهار في المستكشف |
| `album.files.ok` | OK | سليم |
| `album.files.label` | Files of {album} | ملفات {album} |
| `album.sort.track` | Track order | ترتيب المقاطع |
| `album.sort.rating` | Rating | التقييم |
| `album.sort.last` | Last played | آخر تشغيل |

## New: `col`

| Key | English | Arabic (draft) |
|---|---|---|
| `col.file` | File | الملف |
| `col.tags` | Tags | الوسوم |

## New: `problem`

| Key | English | Arabic (draft) |
|---|---|---|
| `problem.noGenre` | No genre | بلا نوع |
| `problem.noTrackNo` | Track no. missing | رقم المقطع مفقود |
| `problem.noYear` | No year | بلا سنة |
| `problem.noAlbumArtist` | No album artist | بلا فنان للألبوم |
| `problem.missingArtwork` | Missing artwork | الغلاف مفقود |
| `problem.unsupported` | Can't play | لا يمكن تشغيله |
| `problem.missing` | File missing | الملف مفقود |

## New: `artist`

| Key | English | Arabic (draft) |
|---|---|---|
| `artist.disc.newest` | Newest first | الأحدث أولًا |
| `artist.disc.oldest` | Oldest first | الأقدم أولًا |
| `artist.filter` | Filter | تصفية |
| `artist.filter.label` | Filter {name}'s songs | تصفية أغاني {name} |
| `artist.filter.none` | No songs match the filter. | لا أغاني تطابق التصفية. |
| `artist.sec.albumsTitle` | Albums | الألبومات |
| `artist.sec.songs` | All songs | كل الأغاني |
| `artist.top.less` | Show 5 | عرض 5 |
| `artist.top.more` | Show {n} | عرض {n} |
| `artist.activeYears` | Active years | سنوات النشاط |
| `artist.totalTime` | Total time | المدة الكلية |

## New: `detail`

| Key | English | Arabic (draft) |
|---|---|---|
| `detail.label` | Label | شركة الإنتاج |
| `detail.playsLast` | {plays} · last {when} | {plays} · آخرها {when} |
| `detail.released` | Released | تاريخ الإصدار |

## New: `ls`

| Key | English | Arabic (draft) |
|---|---|---|
| `ls.eyebrow` | Your music | موسيقاك |
| `ls.actions` | {name} actions | إجراءات {name} |
| `ls.sec.tracks` | Tracks | الأغاني |
| `ls.sec.albums` | Albums | الألبومات |
| `ls.sec.artists` | Artists | الفنانون |

## New: `mp`

| Key | English | Arabic (draft) |
|---|---|---|
| `mp.title` | Most played | الأكثر تشغيلًا |
| `mp.meta` | Counted from your plays | محسوبة من مرات تشغيلك |
| `mp.top` | top {n} | أعلى {n} |
| `mp.period` | Period: {key} | الفترة: {key} |
| `mp.periodMenu` | Period | الفترة |
| `mp.period.all` | All time | كل الأوقات |
| `mp.period.year` | This year | هذا العام |
| `mp.period.days30` | 30 days | 30 يومًا |
| `mp.tracks.label` | Most played tracks | الأغاني الأكثر تشغيلًا |
| `mp.none` | No plays in this period yet. | لا مرات تشغيل في هذه الفترة بعد. |

## New: `ra`

| Key | English | Arabic (draft) |
|---|---|---|
| `ra.title` | Recently added | أضيفت مؤخرًا |
| `ra.meta` | one: {n} track in the last 30 days · {albums} albums<br>other: {n} tracks in the last 30 days · {albums} albums | zero: لا أغاني في آخر 30 يومًا · {albums} ألبومات<br>one: أغنية واحدة في آخر 30 يومًا · {albums} ألبومات<br>two: أغنيتان في آخر 30 يومًا · {albums} ألبومات<br>few: {n} أغانٍ في آخر 30 يومًا · {albums} ألبومات<br>many: {n} أغنية في آخر 30 يومًا · {albums} ألبومات<br>other: {n} أغنية في آخر 30 يومًا · {albums} ألبومات |
| `ra.today` | Today | اليوم |
| `ra.week` | This week | هذا الأسبوع |
| `ra.earlier` | Earlier this month | في وقت سابق من هذا الشهر |
| `ra.sort.newest` | Date added | تاريخ الإضافة |
| `ra.sort.oldest` | Oldest first | الأقدم أولًا |
| `ra.none` | Nothing added in the last 30 days. | لم يُضف شيء في آخر 30 يومًا. |

## New: `home`

| Key | English | Arabic (draft) |
|---|---|---|
| `home.recent` | Recently played | شُغّلت مؤخرًا |
| `home.ago.now` | now | الآن |
| `home.ago.min` | {n} min ago | قبل {n} د |
| `home.ago.h` | {n} h ago | قبل {n} س |

## New: `cell`

| Key | English | Arabic (draft) |
|---|---|---|
| `cell.added` | added {when} | أُضيف {when} |
| `cell.played` | played {when} | شُغّل {when} |
| `cell.plays` | one: {n} play<br>other: {n} plays | zero: لم تُشغَّل<br>one: مرة واحدة<br>two: مرتان<br>few: {n} مرات<br>many: {n} مرة<br>other: {n} مرة |

## New: `action`

| Key | English | Arabic (draft) |
|---|---|---|
| `action.failed` | That didn’t work. Nothing was changed. | تعذّر تنفيذ ذلك. لم يتغيّر شيء. |

## New: `rm`

| Key | English | Arabic (draft) |
|---|---|---|
| `rm.view` | View | عرض |

## New: `rb`

| Key | English | Arabic (draft) |
|---|---|---|
| `rb.title` | Removed from library | أُزيلت من المكتبة |
| `rb.eyebrow` | Library | المكتبة |
| `rb.meta` | one: {n} track · the file stays on disk<br>other: {n} tracks · the files stay on disk | zero: لا أغاني · تبقى الملفات على القرص<br>one: أغنية واحدة · تبقى الملفات على القرص<br>two: أغنيتان · تبقى الملفات على القرص<br>few: {n} أغانٍ · تبقى الملفات على القرص<br>many: {n} أغنية · تبقى الملفات على القرص<br>other: {n} أغنية · تبقى الملفات على القرص |
| `rb.meta.none` | Nothing removed | لم يُزل شيء |
| `rb.empty` | Tracks you remove from the library show up here, and you can put them back. | تظهر هنا الأغاني التي تزيلها من المكتبة، ويمكنك إعادتها. |
| `rb.sort.recent` | Recently removed | أُزيلت مؤخرًا |
| `rb.sort.title` | Title | العنوان |
| `rb.col.removed` | Removed | أُزيلت |
| `rb.album.tracks` | one: {n} track<br>other: {n} tracks | zero: لا أغاني<br>one: أغنية واحدة<br>two: أغنيتان<br>few: {n} أغانٍ<br>many: {n} أغنية<br>other: {n} أغنية |

## New: `q`

| Key | English | Arabic (draft) |
|---|---|---|
| `q.nowPlaying` | Now playing | يُشغَّل الآن |

## New: `hb`

| Key | English | Arabic (draft) |
|---|---|---|
| `hb.when.note` | plays by hour | مرات التشغيل حسب الساعة |
| `hb.less` | less | أقل |
| `hb.more` | more | أكثر |
| `hb.albums` | one: {n} album<br>other: {n} albums | zero: لا ألبومات<br>one: ألبوم واحد<br>two: ألبومان<br>few: {n} ألبومات<br>many: {n} ألبومًا<br>other: {n} ألبوم |

## New: `fv`

| Key | English | Arabic (draft) |
|---|---|---|
| `fv.top.note` | one: {n} track at {s}★<br>other: {n} tracks at {s}★ | zero: لا أغاني بـ{s}★<br>one: أغنية واحدة بـ{s}★<br>two: أغنيتان بـ{s}★<br>few: {n} أغانٍ بـ{s}★<br>many: {n} أغنية بـ{s}★<br>other: {n} أغنية بـ{s}★ |
| `fv.recent.week` | {n} this week | {n} هذا الأسبوع |
| `fv.cell.loved` | loved {when} | أُحبّت {when} |
| `fv.cell.rated` | rated {when} | قُيّمت {when} |
| `fv.empty.tracks` | No loved or rated tracks yet | لا أغاني مفضلة أو مقيّمة بعد |

## New: `m3u`

| Key | English | Arabic (draft) |
|---|---|---|
| `m3u.export` | Export as M3U… | تصدير بصيغة M3U… |
| `m3u.import` | Import playlist… | استيراد قائمة تشغيل… |
| `m3u.fileType` | M3U playlist | قائمة تشغيل M3U |
| `m3u.exported` | Saved as {name} | حُفظت باسم {name} |
| `m3u.imported` | Imported {name} | استُوردت {name} |
| `m3u.importedSome` | Imported {name} · {m} of {n} tracks found | استُوردت {name} · عُثر على {m} من {n} من الأغاني |
| `m3u.none` | None of the tracks in {name} are in your library | لا توجد أي أغنية من {name} في مكتبتك |
| `m3u.empty` | No tracks in {name} | لا توجد أغانٍ في {name} |

## New: `pl`

| Key | English | Arabic (draft) |
|---|---|---|
| `pl.sec.tracks` | Tracks | الأغاني |
| `pl.sec.stats` | Stats | إحصاءات |
| `pl.filter` | Filter this playlist | تصفية قائمة التشغيل هذه |
| `pl.noMatch` | No tracks in this playlist match the filter. | لا توجد أغانٍ في قائمة التشغيل هذه تطابق التصفية. |
| `pl.madeByYou` | Made by you | من إنشائك |
| `pl.noTracks` | no tracks | لا أغاني |
| `pl.editedWhen` | edited {when} | عُدّلت {when} |
| `pl.createdWhen` | created {when} | أُنشئت {when} |
| `pl.q.lossless` | {n} lossless | {n} بلا فقد |
| `pl.q.hires` | {n} Hi-Res | {n} عالية الدقة |
| `pl.q.lossy` | {n} lossy | {n} مضغوطة |
| `pl.q.other` | {n} other | {n} أخرى |
| `pl.stat.mostPlayed` | Most played here | الأكثر تشغيلًا هنا |
| `pl.stat.topArtist` | Top artist | أبرز فنان |
| `pl.stat.quality` | Quality | الجودة |

## New: `pin`

| Key | English | Arabic (draft) |
|---|---|---|
| `pin.kind.smart` | Smart playlist | قائمة ذكية |

## New: `set`

| Key | English | Arabic (draft) |
|---|---|---|
| `set.grp.data` | Your data | بياناتك |
| `set.data.export` | Export favorites, ratings, playlists and history | تصدير المفضلة والتقييمات وقوائم التشغيل والسجل |
| `set.data.export.help` | Saves them to a file you can restore here or on another computer. Your music files are not in it. | يحفظها في ملف يمكنك استعادته هنا أو على حاسوب آخر. ملفات موسيقاك ليست فيه. |
| `set.data.export.btn` | Export… | تصدير… |
| `set.data.exporting` | Exporting… | جارٍ التصدير… |
| `set.data.exported` | Saved to {name} | حُفظ في {name} |
| `set.data.export.fail` | Couldn't save the file | تعذّر حفظ الملف |
| `set.data.restore` | Restore from an export file | الاستعادة من ملف تصدير |
| `set.data.restore.help` | Adds what the file holds. Nothing you have here is removed or replaced. | يضيف ما في الملف. لا يُحذف أو يُستبدل شيء مما لديك هنا. |
| `set.data.restore.btn` | Restore… | استعادة… |
| `set.data.restoring` | Restoring… | جارٍ الاستعادة… |
| `set.data.restore.title` | Restore from {name}? | الاستعادة من {name}؟ |
| `set.data.restore.matched` | one: {m} of {n} track in the file is in this library<br>other: {m} of {n} tracks in the file are in this library | zero: لا أغاني في الملف<br>one: {m} من أغنية واحدة في الملف موجودة في هذه المكتبة<br>two: {m} من أغنيتين في الملف موجودة في هذه المكتبة<br>few: {m} من {n} أغانٍ في الملف موجودة في هذه المكتبة<br>many: {m} من {n} أغنية في الملف موجودة في هذه المكتبة<br>other: {m} من {n} أغنية في الملف موجودة في هذه المكتبة |
| `set.data.restore.adds` | Adds {list} | يضيف {list} |
| `set.data.restore.safe` | Nothing is removed or replaced. | لا يُحذف أو يُستبدل شيء. |
| `set.data.restore.go` | Restore | استعادة |
| `set.data.restored` | Restored from {name} · {list} | اكتملت الاستعادة من {name} · {list} |
| `set.data.nothing` | Nothing new to add from {name} | لا جديد لإضافته من {name} |
| `set.data.notExport` | This file is not an XC-MP export | هذا الملف ليس ملف تصدير من XC-MP |
| `set.data.newer` | This file is from a newer XC-MP. Update the app to restore it. | هذا الملف من إصدار أحدث من XC-MP. حدّث التطبيق لاستعادته. |
| `set.data.readFail` | Couldn't read the file | تعذّرت قراءة الملف |
| `set.data.n.favorites` | one: {n} favorite<br>other: {n} favorites | zero: لا مفضلات<br>one: مفضلة واحدة<br>two: مفضلتان<br>few: {n} مفضلات<br>many: {n} مفضلة<br>other: {n} مفضلة |
| `set.data.n.ratings` | one: {n} rating<br>other: {n} ratings | zero: لا تقييمات<br>one: تقييم واحد<br>two: تقييمان<br>few: {n} تقييمات<br>many: {n} تقييمًا<br>other: {n} تقييم |
| `set.data.n.playlists` | one: {n} playlist<br>other: {n} playlists | zero: لا قوائم تشغيل<br>one: قائمة تشغيل واحدة<br>two: قائمتا تشغيل<br>few: {n} قوائم تشغيل<br>many: {n} قائمة تشغيل<br>other: {n} قائمة تشغيل |
| `set.data.n.pins` | one: {n} pin<br>other: {n} pins | zero: لا تثبيتات<br>one: تثبيت واحد<br>two: تثبيتان<br>few: {n} تثبيتات<br>many: {n} تثبيتًا<br>other: {n} تثبيت |
| `set.data.n.plays` | one: {n} play<br>other: {n} plays | zero: لا مرات تشغيل<br>one: مرة تشغيل واحدة<br>two: مرتا تشغيل<br>few: {n} مرات تشغيل<br>many: {n} مرة تشغيل<br>other: {n} مرة تشغيل |
| `set.data.n.rulesLost` | one: {n} smart playlist rule needs its genre or artist picked again<br>other: {n} smart playlist rules need their genre or artist picked again | zero: لا قواعد تحتاج إلى اختيار جديد<br>one: قاعدة واحدة في قائمة ذكية تحتاج إلى اختيار النوع أو الفنان من جديد<br>two: قاعدتان في القوائم الذكية تحتاجان إلى اختيار النوع أو الفنان من جديد<br>few: {n} قواعد في القوائم الذكية تحتاج إلى اختيار النوع أو الفنان من جديد<br>many: {n} قاعدة في القوائم الذكية تحتاج إلى اختيار النوع أو الفنان من جديد<br>other: {n} قاعدة في القوائم الذكية تحتاج إلى اختيار النوع أو الفنان من جديد |
| `set.data.n.kept` | one: {n} playlist of the same name kept as it is<br>other: {n} playlists of the same name kept as they are | zero: لا قوائم بالاسم نفسه<br>one: قائمة واحدة بالاسم نفسه بقيت كما هي<br>two: قائمتان بالاسم نفسه بقيتا كما هما<br>few: {n} قوائم بالاسم نفسه بقيت كما هي<br>many: {n} قائمة بالاسم نفسه بقيت كما هي<br>other: {n} قائمة بالاسم نفسه بقيت كما هي |
| `set.data.fileType` | XC-MP export | ملف تصدير XC-MP |
| `set.data.fileName` | XC-MP data {date}.json | بيانات XC-MP {date}.json |

## New: `playlists`

| Key | English | Arabic (draft) |
|---|---|---|
| `playlists.sort.updated` | Last updated | آخر تحديث |
| `playlists.col.playlist` | Playlist | قائمة التشغيل |
| `playlists.col.tracks` | Tracks | الأغاني |
| `playlists.col.length` | Length | المدة |
| `playlists.col.updated` | Updated | التحديث |
| `playlists.updated` | updated {when} | حُدِّثت {when} |
| `playlists.more` | More for {name} | المزيد لـ {name} |

## New: `sm`

| Key | English | Arabic (draft) |
|---|---|---|
| `sm.eyebrow` | Smart playlist | قائمة ذكية |
| `sm.auto` | Auto | تلقائية |
| `sm.rule` | Rule | القاعدة |
| `sm.match.all` | match all | تطابق الكل |
| `sm.match.any` | match any | تطابق أيًّا منها |
| `sm.editRule` | Edit rule | تعديل القاعدة |
| `sm.results` | Results | النتائج |
| `sm.updatesLive` | updates live | تتحدّث مباشرة |
| `sm.none` | No tracks match these rules right now. | لا أغاني تطابق هذه القواعد الآن. |
| `sm.notFound` | This smart playlist no longer exists. | لم تعد هذه القائمة الذكية موجودة. |
| `sm.rename` | Rename | إعادة تسمية |
| `sm.delete` | Delete smart playlist | حذف القائمة الذكية |
| `sm.more` | More for this smart playlist | المزيد لهذه القائمة الذكية |
| `sm.actions` | Smart playlist actions | إجراءات القائمة الذكية |
| `sm.table` | Smart playlist results | نتائج القائمة الذكية |
| `sm.deleted` | Deleted smart playlist {name} | حُذفت القائمة الذكية {name} |
| `sm.new` | New smart playlist… | قائمة ذكية جديدة… |
| `sm.days` | one: {n} day<br>other: {n} days | zero: لا أيام<br>one: يوم واحد<br>two: يومين<br>few: {n} أيام<br>many: {n} يومًا<br>other: {n} يوم |
| `sm.f.genre` | Genre | النوع |
| `sm.f.artist` | Artist | الفنان |
| `sm.f.format` | Format | الصيغة |
| `sm.f.added` | Added | الإضافة |
| `sm.f.year` | Year | السنة |
| `sm.f.rating` | Rating | التقييم |
| `sm.f.loved` | Loved | المفضّلة |
| `sm.f.plays` | Plays | مرات التشغيل |
| `sm.f.lastPlayed` | Last played | آخر تشغيل |
| `sm.f.length` | Length | المدة |
| `sm.q.hiRes` | Hi-Res | Hi-Res |
| `sm.q.lossless` | Lossless, Hi-Res included | بلا فقد، ومنها Hi-Res |
| `sm.q.lossy` | Lossy | مضغوطة |
| `sm.op.genre.is` | is | هو |
| `sm.op.genre.isNot` | is not | ليس |
| `sm.op.artist.is` | is | هو |
| `sm.op.added.within` | in the last | خلال آخر |
| `sm.op.added.thisYear` | this year | هذا العام |
| `sm.op.year.is` | is | هي |
| `sm.op.year.between` | between | بين |
| `sm.op.year.decade` | in the decade | في عقد |
| `sm.op.rating.atLeast` | at least | على الأقل |
| `sm.op.rating.unrated` | unrated | بلا تقييم |
| `sm.op.loved.yes` | yes | نعم |
| `sm.op.loved.no` | no | لا |
| `sm.op.plays.never` | never played | لم تُشغَّل قط |
| `sm.op.plays.atLeast` | at least | على الأقل |
| `sm.op.plays.atMost` | at most | على الأكثر |
| `sm.op.lastPlayed.within` | in the last | خلال آخر |
| `sm.op.lastPlayed.notWithin` | not in the last | ليس خلال آخر |
| `sm.op.length.longer` | longer than | أطول من |
| `sm.op.length.shorter` | shorter than | أقصر من |
| `sm.c.genre` | Genre is | النوع |
| `sm.c.genreNot` | Genre is not | النوع ليس |
| `sm.c.gone` | (removed) | (أُزيل) |
| `sm.c.artist` | Artist is | الفنان |
| `sm.c.format` | Format is | الصيغة |
| `sm.c.added` | Added | أُضيفت |
| `sm.c.yearBetween` | Year | السنة |
| `sm.c.decade` | Decade | العقد |
| `sm.c.year` | Year is | السنة |
| `sm.c.rating` | Rating | التقييم |
| `sm.c.loved` | Loved | المفضّلة |
| `sm.c.plays` | Plays | مرات التشغيل |
| `sm.c.notPlayed` | Not played | لم تُشغَّل |
| `sm.c.lastPlayed` | Played | شُغّلت |
| `sm.c.length` | Length | المدة |
| `sm.v.thisYear` | this year | هذا العام |
| `sm.v.within` | in the last {days} | خلال آخر {days} |
| `sm.v.decade` | {y}s | {y}s |
| `sm.v.unrated` | unrated | بلا تقييم |
| `sm.v.stars` | {n}★ or more | {n}★ أو أكثر |
| `sm.v.yes` | yes | نعم |
| `sm.v.no` | no | لا |
| `sm.v.never` | never | قط |
| `sm.v.atLeast` | {n} or more | {n} أو أكثر |
| `sm.v.atMost` | {n} or fewer | {n} أو أقل |
| `sm.v.longer` | over {m} min | أكثر من {m} د |
| `sm.v.shorter` | under {m} min | أقل من {m} د |
| `sm.sort.added` | Recently added | المضافة حديثًا |
| `sm.sort.year` | Year | السنة |
| `sm.sort.plays` | Most played | الأكثر تشغيلًا |
| `sm.sort.lastPlayed` | Last played | آخر تشغيل |
| `sm.sort.rating` | Rating | التقييم |
| `sm.sort.length` | Length | المدة |
| `sm.ed.newTitle` | New smart playlist | قائمة ذكية جديدة |
| `sm.ed.editTitle` | Edit rule | تعديل القاعدة |
| `sm.ed.name` | Name | الاسم |
| `sm.ed.defaultName` | Smart playlist | قائمة ذكية |
| `sm.ed.match` | Match | المطابقة |
| `sm.ed.all` | All conditions | كل الشروط |
| `sm.ed.any` | Any condition | أي شرط |
| `sm.ed.add` | Add condition | إضافة شرط |
| `sm.ed.remove` | Remove condition {n} | إزالة الشرط {n} |
| `sm.ed.row` | Condition {n} | الشرط {n} |
| `sm.ed.field` | Field | الحقل |
| `sm.ed.op` | Condition | الشرط |
| `sm.ed.value` | Value | القيمة |
| `sm.ed.to` | to | إلى |
| `sm.ed.count` | one: {n} track matches<br>other: {n} tracks match | zero: لا أغاني مطابقة<br>one: أغنية واحدة مطابقة<br>two: أغنيتان مطابقة<br>few: {n} أغانٍ مطابقة<br>many: {n} أغنية مطابقة<br>other: {n} أغنية مطابقة |
| `sm.ed.counting` | Counting… | جارٍ العدّ… |
| `sm.ed.create` | Create | إنشاء |
| `sm.ed.save` | Save | حفظ |
| `sm.ed.pick` | Choose… | اختر… |
| `sm.ed.searchGenre` | Search genres | ابحث في الأنواع |
| `sm.ed.searchArtist` | Search artists | ابحث في الفنانين |
| `sm.ed.noMatch` | No matches | لا نتائج |
| `sm.ed.unit.days` | days | أيام |
| `sm.ed.unit.min` | min | د |
| `sm.ed.unit.stars` | ★ | ★ |
| `sm.ed.unit.plays` | plays | مرات |
| `sm.ed.needValue` | Choose a value for every condition. | اختر قيمة لكل شرط. |
