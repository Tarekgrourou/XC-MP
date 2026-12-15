# Arabic strings new or changed in 1.1: drafts for native review

Status: **draft** (CR-16). All of these are in `src/i18n/ar.ts`. This file is what the native reviewer reads.

- Terms follow `ar-glossary.md`.
- Placeholders such as `{n}`, `{days}` and `{title}` stay as they are. Numbers in them follow the Digits setting.
- Technical values (bit, kHz, key names) stay Western.
- Plural keys show their call: `p(tracks, …)` wraps the counted-noun forms at the top of `ar.ts`.

Generated 2026-12-07 from branch `1.1` against `main`: 350 new keys and 11 keys whose English changed.

## New in 1.1

| Key | English | Arabic (draft) |
|---|---|---|
| `col.rating` | "Rating" | "التقييم" |
| `ctx.goToGenre` | "Go to genre" | "الانتقال إلى النوع" |
| `ctx.goToGenre.note` | "From the track’s genre tag" | "من وسم النوع في الأغنية" |
| `ctx.rate` | "Rate" | "قيّم" |
| `albums.format.lossless` | "Lossless" | "بلا فقد" |
| `albums.rail.unknown` | "Unknown artist" | "فنان غير معروف" |
| `album.eyebrow.ep` | "EP" | "EP" |
| `album.eyebrow.single` | "Single" | "أغنية منفردة" |
| `album.released` | "Released {year}" | "صدر عام {year}" |
| `album.moreBy` | "More by {artist}" | "المزيد من {artist}" |
| `album.appearsOn` | "{artist} · appears on" | "{artist} · مشاركة" |
| `detail.openArtist` | "Open artist" | "فتح صفحة الفنان" |
| `detail.col.plays` | "Plays" | "تشغيل" |
| `detail.details` | "Details" | "التفاصيل" |
| `detail.format` | "Format" | "الصيغة" |
| `detail.bitDepth` | "Bit depth" | "عمق البت" |
| `detail.sampleRate` | "Sample rate" | "معدل العينة" |
| `detail.size` | "Size" | "الحجم" |
| `detail.folder` | "Folder" | "المجلد" |
| `detail.added` | "Added" | "تاريخ الإضافة" |
| `detail.openFolder` | "Open folder" | "فتح المجلد" |
| `detail.listening` | "Your listening" | "استماعك" |
| `detail.plays` | "Plays" | "مرات التشغيل" |
| `detail.playsRank` | "{plays} · {rank} in library" | "{plays} · المرتبة {rank} في مكتبتك" |
| `detail.lastPlayed` | "Last played" | "آخر تشغيل" |
| `detail.progress` | "Progress" | "التقدم" |
| `detail.progress.some` | "{played} of {total} played, unfinished" | "شُغّل {played} من {total}، لم يكتمل" |
| `detail.progress.all` | "All {total} played" | "شُغّلت كلها ({total})" |
| `detail.rating` | "Your rating" | "تقييمك" |
| `detail.rating.avg` | "avg of {n} rated" | "متوسط {n} مقيّمة" |
| `detail.rating.label` | "Average {avg} of {max}, {n} rated" | "المتوسط {avg} من {max}، {n} مقيّمة" |
| `detail.inPlaylists` | "In your playlists" | "في قوائم التشغيل" |
| `detail.todayAt` | "Today, {time}" | "اليوم، {time}" |
| `detail.yesterdayAt` | "Yesterday, {time}" | "أمس، {time}" |
| `ord.one` | "{n}st" | "{n}" |
| `ord.two` | "{n}nd" | "{n}" |
| `ord.few` | "{n}rd" | "{n}" |
| `ord.other` | "{n}th" | "{n}" |
| `artist.sec.albums` | "Albums · {n}" | "ألبومات · {n}" |
| `artist.sec.eps` | "EPs & Singles · {n}" | "EP وأغانٍ منفردة · {n}" |
| `artist.sec.appears` | "Appears on · {n}" | "مشاركات · {n}" |
| `artist.newestFirst` | "Newest first" | "الأحدث أولًا" |
| `artist.byPlays` | "By your plays" | "حسب مرات تشغيلك" |
| `artist.allTracks` | "All tracks · {n}" | "كل الأغاني · {n}" |
| `artist.sort` | "Sort" | "الترتيب" |
| `artist.sortBy` | "Sort: {key}" | "الترتيب: {key}" |
| `artist.sort.album` | "Album" | "الألبوم" |
| `artist.sort.title` | "Title" | "العنوان" |
| `artist.sort.plays` | "Plays" | "مرات التشغيل" |
| `artist.sort.added` | "Date added" | "تاريخ الإضافة" |
| `artist.sort.time` | "Time" | "المدة" |
| `artist.meta.eps` | { one: "{n} EP", other: "{n} EPs" } | { zero: "لا EP", one: "EP واحد", two: "اثنان EP", few: "{n} EP", many: "{n} EP", other: "{n} EP" } |
| `artist.meta.plays` | { one: "{n} play", other: "{n} plays" } | plays |
| `artist.song.plays` | { one: "{n} play", other: "{n} plays" } | plays |
| `artist.inLibrary` | "In your library" | "في مكتبتك" |
| `artist.years` | "Years" | "السنوات" |
| `artist.genres` | "Genres" | "الأنواع" |
| `artist.firstAdded` | "First added" | "أول إضافة" |
| `artist.mostPlayed` | "Most played" | "الأكثر تشغيلًا" |
| `artist.favorites` | "Favorites" | "المفضلة" |
| `artist.playsRank` | "{plays} · {rank} artist" | "{plays} · المرتبة {rank} بين الفنانين" |
| `home.meta.first` | "{tracks} · nothing played yet" | "{tracks} · لم يُشغَّل شيء بعد" |
| `home.resume.eyebrow` | "Resume · Album" | "استئناف · ألبوم" |
| `home.resume.stopped` | "stopped in track {n} at {time}" | "توقّف عند المقطوعة {n} في {time}" |
| `home.resume.next` | "next: track {n} · {title}" | "التالية: المقطوعة {n} · {title}" |
| `home.resume.progress` | "{heard} of {n} played · {left} left" | "شُغّلت {heard} من {n} · بقي {left}" |
| `home.unfinished.title` | "Also unfinished · approx." | "لم تكتمل أيضًا · تقريبي" |
| `home.unfinished.approxTip` | "Counted from plays in the last {days} days, so these are estimates." | "محسوبة من مرات التشغيل في آخر {days} يومًا، لذا هي تقديرية." |
| `home.unfinished.approx` | "~{heard} of {n}" | "~{heard} من {n}" |
| `home.added.recent` | "Albums added in the last {days} days · {n}" | "ألبومات أُضيفت في آخر {days} يومًا · {n}" |
| `home.added.newest` | "The newest albums in your library" | "أحدث الألبومات في مكتبتك" |
| `home.added.fileDate` | "By file date · everything arrived in your first scan, so the newest files come first" | "حسب تاريخ الملف · وصل كل شيء في الفحص الأول، لذا تأتي أحدث الملفات أولًا" |
| `home.rediscover.never` | "Albums you’ve never played · a new order each day" | "ألبومات لم تشغّلها قط · ترتيب جديد كل يوم" |
| `home.rediscover.stale` | "Albums you haven’t played in {months} months · a new order each day" | "ألبومات لم تشغّلها منذ {months} أشهر · ترتيب جديد كل يوم" |
| `home.rediscover.refresh` | "New order for today" | "ترتيب جديد لليوم" |
| `home.rotation.plays` | { one: "{n} play", other: "{n} plays" } | { zero: "بلا تشغيل", one: "تشغيل واحد", two: "تشغيلان", few: "{n} تشغيلات", many: "{n} تشغيلًا", other: "{n} تشغيل" } |
| `home.first.eyebrow` | "Your library" | "مكتبتك" |
| `home.first.title` | "{tracks}, ready to play" | "{tracks}، جاهزة للتشغيل" |
| `home.first.body` | "Nothing played yet, so Home starts from the library." | "لم يُشغَّل شيء بعد، لذا تبدأ الصفحة الرئيسية من المكتبة." |
| `home.first.bodyScan` | "First scan finished {when}. Nothing played yet, so Home starts from the library." | "انتهى الفحص الأول {when}. لم يُشغَّل شيء بعد، لذا تبدأ الصفحة الرئيسية من المكتبة." |
| `home.first.newest` | "Play newest album" | "شغّل أحدث ألبوم" |
| `browse.hours` | "{n} h" | "{n} س" |
| `browse.tab.songs` | "Songs" | "الأغاني" |
| `browse.tab.artists` | "Artists" | "الفنانون" |
| `browse.tab.genres` | "Genres" | "الأنواع" |
| `browse.tab.decades` | "Decades" | "العقود" |
| `browse.quality` | "Quality" | "الجودة" |
| `browse.chip.all` | "All" | "الكل" |
| `browse.chip.lossless` | "Lossless" | "بلا فقد" |
| `browse.chip.hires` | "Hi-Res" | "عالية الدقة" |
| `browse.chip.lossy` | "Lossy" | "مضغوطة" |
| `browse.view.label` | "View" | "العرض" |
| `browse.view.grouped` | "Grouped" | "مجمّع" |
| `browse.view.flat` | "Flat" | "قائمة" |
| `browse.view.table` | "Table" | "جدول" |
| `browse.sort.albumsBy` | "Sort albums by" | "ترتيب الألبومات حسب" |
| `browse.sort.flatNote` | "Sort by Title, Time or Date added from the column headers to see a flat list." | "رتّب حسب العنوان أو المدة أو تاريخ الإضافة من رؤوس الأعمدة لعرض قائمة غير مجمّعة." |
| `browse.sort.heading` | "Sort by" | "الترتيب حسب" |
| `browse.sort.name` | "A–Z" | "أ–ي" |
| `browse.sort.tracks` | "Tracks" | "الأغاني" |
| `browse.sort.albums` | "Albums" | "الألبومات" |
| `browse.sort.artists` | "Artists" | "الفنانون" |
| `browse.sort.length` | "Length" | "المدة" |
| `browse.sort.plays` | "Plays" | "مرات التشغيل" |
| `browse.sort.lastPlayed` | "Last played" | "آخر تشغيل" |
| `browse.decades.newest` | "Newest first" | "الأحدث أولًا" |
| `browse.decades.oldest` | "Oldest first" | "الأقدم أولًا" |
| `browse.playAlbum` | "Play album {title}" | "تشغيل ألبوم {title}" |
| `browse.playAll` | "Play all" | "تشغيل الكل" |
| `browse.more.n` | "+{n}" | "+{n}" |
| `browse.more.albums` | { one: "more album", other: "more albums" } | { zero: "ألبومات أخرى", one: "ألبوم آخر", two: "ألبومان آخران", few: "ألبومات أخرى", many: "ألبومًا آخر", other: "ألبوم آخر" } |
| `browse.noGenre` | "No genre tag" | "بلا وسم نوع" |
| `browse.unknownYear` | "Unknown year" | "سنة غير معروفة" |
| `group.genre` | "Genre" | "النوع" |
| `group.decade` | "Decade" | "العقد" |
| `group.view` | "View" | "العرض" |
| `group.actions` | "{name} actions" | "إجراءات {name}" |
| `group.years` | "Jump to year" | "الانتقال إلى سنة" |
| `group.year` | "Jump to {year}" | "الانتقال إلى {year}" |
| `group.gone` | "This genre or decade is no longer in your library." | "لم يعد هذا النوع أو العقد في مكتبتك." |
| `browse.share` | "{n} %" | "{n} ٪" |
| `browse.count.artists` | { one: "{n} artist", other: "{n} artists" } | artists |
| `browse.count.genres` | { one: "{n} genre", other: "{n} genres" } | { zero: "لا أنواع", one: "نوع واحد", two: "نوعان", few: "{n} أنواع", many: "{n} نوعًا", other: "{n} نوع" } |
| `browse.count.decades` | { one: "{n} decade", other: "{n} decades" } | { zero: "لا عقود", one: "عقد واحد", two: "عقدان", few: "{n} عقود", many: "{n} عقدًا", other: "{n} عقد" } |
| `browse.filter.artists` | "Filter artists" | "تصفية الفنانين" |
| `browse.filter.genres` | "Filter genres" | "تصفية الأنواع" |
| `browse.genres.note` | "{pct} of tracks have a genre tag." | "{pct} من الأغاني تحمل وسم نوع." |
| `browse.decades.note` | "{pct} of tracks have a valid year." | "{pct} من الأغاني تحمل سنة صالحة." |
| `browse.beforePlays` | "Sorted by artist until {n} plays are counted. Then this table sorts by Plays." | "مرتّب حسب الفنان حتى يُحتسب {n} تشغيلًا، ثم يُرتَّب الجدول حسب مرات التشغيل." |
| `browse.plays.none` | "–" | "–" |
| `browse.col.artist` | "Artist" | "الفنان" |
| `browse.col.genre` | "Genre" | "النوع" |
| `browse.col.albums` | "Albums" | "الألبومات" |
| `browse.col.tracks` | "Tracks" | "الأغاني" |
| `browse.col.length` | "Length" | "المدة" |
| `browse.col.share` | "Share" | "النسبة" |
| `browse.col.artists` | "Artists" | "الفنانون" |
| `browse.col.plays` | "Plays" | "مرات التشغيل" |
| `browse.col.lastPlayed` | "Last played" | "آخر تشغيل" |
| `browse.scan` | "Scanning your library · {n} of about {total} files" | "جارٍ فحص مكتبتك · {n} من نحو {total} ملف" |
| `browse.empty.lossless.title` | "No lossless tracks" | "لا أغاني بلا فقد" |
| `browse.empty.lossless.rule` | "Lossless means FLAC, ALAC, WAV or AIFF at up to 16 bit and 48 kHz." | "بلا فقد تعني FLAC أو ALAC أو WAV أو AIFF حتى 16 بت و48 كيلوهرتز." |
| `browse.empty.hires.title` | "No Hi-Res tracks" | "لا أغاني عالية الدقة" |
| `browse.empty.hires.rule` | "Hi-Res means FLAC, ALAC, WAV or AIFF above 16 bit or above 48 kHz." | "عالية الدقة تعني FLAC أو ALAC أو WAV أو AIFF فوق 16 بت أو فوق 48 كيلوهرتز." |
| `browse.empty.lossy.title` | "No lossy tracks" | "لا أغاني مضغوطة" |
| `browse.empty.lossy.rule` | "Lossy means MP3, AAC, Ogg Vorbis or Opus." | "مضغوطة تعني MP3 أو AAC أو Ogg Vorbis أو Opus." |
| `browse.empty.showAll` | "Show all" | "عرض الكل" |
| `info.grp.library` | "Your library" | "مكتبتك" |
| `info.favorite` | "Favorite" | "مفضلة" |
| `info.yes` | "Yes" | "نعم" |
| `info.no` | "No" | "لا" |
| `info.plays` | "Plays" | "مرات التشغيل" |
| `info.playsLast` | "{n} · last {when}" | "{n} · آخرها {when}" |
| `info.added` | "Added" | "أُضيفت" |
| `rating.label` | "Rating" | "التقييم" |
| `rating.value` | { one: "1 star", other: "{n} stars" } | { zero: "بلا نجوم", one: "نجمة واحدة", two: "نجمتان", few: "{n} نجوم", many: "{n} نجمة", other: "{n} نجمة" } |
| `rating.none` | "Not rated" | "غير مقيّمة" |
| `rating.mixed` | "Mixed" | "مختلط" |
| `rating.rate` | "Rate {n}" | "قيّم بـ {n}" |
| `rating.tip` | "Rate {n} · key {n}" | "قيّم بـ {n} · المفتاح {n}" |
| `rating.clear` | "Clear" | "مسح" |
| `rating.unavailable` | "File unavailable" | "الملف غير متاح" |
| `rating.avg` | "Average rating {avg}" | "متوسط التقييم {avg}" |
| `rating.ratedOf` | "{n} of {of} rated" | "{n} من {of} مقيّمة" |
| `rating.toast.one` | "Rated {n}" | "قُيّمت بـ {n}" |
| `rating.toast.many` | { one: "Rated 1 track", other: "Rated {n} tracks" } | { zero: "لم تُقيَّم أي أغنية", one: "قُيّمت أغنية واحدة", two: "قُيّمت أغنيتان", few: "قُيّمت {n} أغانٍ", many: "قُيّمت {n} أغنية", other: "قُيّمت {n} أغنية" } |
| `rating.toast.cleared` | { one: "Rating cleared", other: "Cleared the rating of {n} tracks" } | { zero: "لم يُمسح أي تقييم", one: "مُسح التقييم", two: "مُسح تقييم أغنيتين", few: "مُسح تقييم {n} أغانٍ", many: "مُسح تقييم {n} أغنية", other: "مُسح تقييم {n} أغنية" } |
| `rating.toast.showColumn` | "Show Rating column" | "إظهار عمود التقييم" |
| `fv.meta` | "{loved} loved · {rated} rated" | "{loved} محبوبة · {rated} مقيّمة" |
| `fv.tab.loved` | "Loved & rated" | "المحبوبة والمقيّمة" |
| `fv.tab.habits` | "Habits" | "العادات" |
| `hb.period` | "Period" | "المدة" |
| `hb.p.days7` | "{n} days" | "{n} أيام" |
| `hb.p.days30` | "{n} days" | "{n} يومًا" |
| `hb.p.months12` | "{n} months" | "{n} شهرًا" |
| `hb.p.all` | "All time" | "كل الوقت" |
| `hb.range` | "{from} – {to}" | "{from} – {to}" |
| `hb.listen` | "Listening time" | "وقت الاستماع" |
| `hb.up` | "↑ {n} % on the {period} before" | "↑ {n} % مقارنة بالـ{period} السابقة" |
| `hb.down` | "↓ {n} % on the {period} before" | "↓ {n} % مقارنة بالـ{period} السابقة" |
| `hb.same` | "Same as the {period} before" | "مثل الـ{period} السابقة" |
| `hb.noPrev` | "Nothing played the {period} before" | "لا تشغيل في الـ{period} السابقة" |
| `hb.since` | "since {date}" | "منذ {date}" |
| `hb.plays` | "Plays" | "مرات التشغيل" |
| `hb.perDay` | "{n} a day on average" | "{n} يوميًا في المتوسط" |
| `hb.tracks` | "Different tracks" | "أغانٍ مختلفة" |
| `hb.newTracks` | "{n} played for the first time" | "{n} تُشغَّل لأول مرة" |
| `hb.fromFav` | "From favorites" | "من المفضلة" |
| `hb.fromFav.note` | "of plays were loved tracks" | "من مرات التشغيل كانت لأغانٍ محبوبة" |
| `hb.when` | "When you listen" | "متى تستمع" |
| `hb.when.most` | "Most: {part}, {from}–{to}. Quietest: {quiet}." | "الأكثر: {part}، {from}–{to}. الأهدأ: {quiet}." |
| `hb.when.none` | "No plays in this period yet." | "لا تشغيل في هذه المدة بعد." |
| `hb.part.wd.night` | "weekday nights" | "ليالي أيام الأسبوع" |
| `hb.part.wd.morning` | "weekday mornings" | "صباحات أيام الأسبوع" |
| `hb.part.wd.afternoon` | "weekday afternoons" | "ظهيرات أيام الأسبوع" |
| `hb.part.wd.evening` | "weekday evenings" | "أمسيات أيام الأسبوع" |
| `hb.part.we.night` | "weekend nights" | "ليالي العطلة" |
| `hb.part.we.morning` | "weekend mornings" | "صباحات العطلة" |
| `hb.part.we.afternoon` | "weekend afternoons" | "ظهيرات العطلة" |
| `hb.part.we.evening` | "weekend evenings" | "أمسيات العطلة" |
| `hb.topArtists` | "Top artists" | "أبرز الفنانين" |
| `hb.topAlbums` | "Top albums" | "أبرز الألبومات" |
| `hb.topGenres` | "Top genres" | "أبرز الأنواع" |
| `hb.forgotten` | "Loved, not played in {d} days" | "محبوبة، لم تُشغَّل منذ {d} يومًا" |
| `hb.last` | "Last {date}" | "آخر مرة {date}" |
| `hb.never` | "Never played" | "لم تُشغَّل قط" |
| `hb.playAll` | "Play all {n}" | "تشغيل الكل {n}" |
| `hb.none` | "Nothing here for this period." | "لا شيء هنا في هذه المدة." |
| `hb.foot` | "A play counts after {p} % or {m} min, the same rule as Home. Habits shows totals only. Nothing leaves this PC." | "يُحتسب التشغيل بعد {p} ٪ أو {m} دقائق، القاعدة نفسها في الرئيسية. تعرض العادات المجاميع فقط. لا شيء يغادر هذا الحاسوب." |
| `fv.tab.hint` | "{label} · Ctrl {n}" | "{label} · Ctrl {n}" |
| `fv.hero` | "Play favorites" | "تشغيل المفضلة" |
| `fv.hero.eyebrow` | "Your favorites" | "مفضلتك" |
| `fv.hero.loved` | { one: "{n} loved track", other: "{n} loved tracks" } | { zero: "لا أغاني محبوبة", one: "أغنية محبوبة واحدة", two: "أغنيتان محبوبتان", few: "{n} أغانٍ محبوبة", many: "{n} أغنية محبوبة", other: "{n} أغنية محبوبة" } |
| `fv.hero.rated` | "{n} rated" | "{n} مقيّمة" |
| `fv.lastLoved.today` | "last loved today" | "آخر إعجاب اليوم" |
| `fv.lastLoved.yesterday` | "last loved yesterday" | "آخر إعجاب أمس" |
| `fv.lastLoved.date` | "last loved {date}" | "آخر إعجاب {date}" |
| `fv.play` | "Play favorites" | "تشغيل المفضلة" |
| `fv.from` | "From" | "من" |
| `fv.from.loved` | "All loved" | "كل المحبوبة" |
| `fv.from.lovedFourUp` | "Loved + {n}★ and up" | "المحبوبة + {n}★ فأعلى" |
| `fv.from.five` | "{n}★ only" | "{n}★ فقط" |
| `fv.from.label` | "Play favorites from: {from}" | "تشغيل المفضلة من: {from}" |
| `fv.top` | "Top rated" | "الأعلى تقييمًا" |
| `fv.top.all` | "All {s}★ · {n}" | "كل {s}★ · {n}" |
| `fv.top.none` | "No 5★ tracks yet. Press 5 on any track to rate it." | "لا أغاني بخمس نجوم بعد. اضغط 5 على أي أغنية لتقييمها." |
| `fv.recent.all` | "Loved & rated" | "المحبوبة والمقيّمة" |
| `fv.lovedOn.today` | "Loved today" | "أُعجبت بها اليوم" |
| `fv.lovedOn.yesterday` | "Loved yesterday" | "أُعجبت بها أمس" |
| `fv.lovedOn.date` | "Loved {date}" | "أُعجبت بها {date}" |
| `fv.artists.note` | "By loved tracks" | "حسب المقاطع المحبوبة" |
| `fv.artists.loved` | "{n} loved" | "{n} محبوبة" |
| `fv.empty.action` | "Go to Browse" | "انتقل إلى التصفح" |
| `fv.filter` | "Filter favorites" | "تصفية المفضلة" |
| `fv.chips` | "Show" | "عرض" |
| `fv.chip.all` | "All" | "الكل" |
| `fv.chip.loved` | "Loved" | "المحبوبة" |
| `fv.chip.five` | "{n}★" | "{n}★" |
| `fv.chip.fourUp` | "{n}★ and up" | "{n}★ فأعلى" |
| `fv.chip.rated` | "Rated" | "المقيّمة" |
| `fv.chip.notRated` | "Not rated" | "غير المقيّمة" |
| `fv.sort` | "Sort" | "ترتيب" |
| `fv.sort.lovedRated` | "Loved or rated" | "الإعجاب أو التقييم" |
| `fv.playN` | "Play {n}" | "تشغيل {n}" |
| `fv.filtered` | "Filtered · {n} of {total} · {chip}" | "مُصفّاة · {n} من {total} · {chip}" |
| `fv.table` | "Loved and rated tracks" | "الأغاني المحبوبة والمقيّمة" |
| `fv.col.lovedRated` | "Loved/rated" | "الإعجاب/التقييم" |
| `fv.count` | { one: "{n} track", other: "{n} tracks" } | tracks |
| `fv.removed` | "Removed from Loved & rated" | "أُزيلت من المحبوبة والمقيّمة" |
| `fv.noMatch` | "No favorites match this filter." | "لا توجد مفضلة تطابق هذه التصفية." |
| `pl.sort` | "Sort" | "الترتيب" |
| `pl.sort.custom` | "Custom order" | "ترتيب مخصص" |
| `pl.sort.title` | "Title" | "العنوان" |
| `pl.sort.artist` | "Artist" | "الفنان" |
| `pl.sort.album` | "Album" | "الألبوم" |
| `pl.sort.added` | "Date added" | "تاريخ الإضافة" |
| `pl.sort.plays` | "Plays" | "مرات التشغيل" |
| `pl.sort.time` | "Time" | "المدة" |
| `pl.col.added` | "Added" | "أضيفت" |
| `pl.createdUpdated` | "Created {created} · Updated {updated}" | "أُنشئت {created} · حُدّثت {updated}" |
| `pl.createdLabel` | "Created" | "أُنشئت" |
| `pl.updated` | "Updated" | "حُدّثت" |
| `pl.topArtists` | "Top artists" | "أبرز الفنانين" |
| `pl.qualityMix` | "Quality mix" | "مزيج الجودة" |
| `pl.quality.other` | "Other" | "أخرى" |
| `pin.kind.genre` | "Genre" | "نوع" |
| `pin.kind.decade` | "Decade" | "عقد" |
| `set.grp.window` | "Window" | "النافذة" |
| `tray.show` | "Show XC-MP" | "إظهار XC-MP" |
| `tray.quit` | "Quit XC-MP" | "إنهاء XC-MP" |
| `tray.playing` | "Playing" | "قيد التشغيل" |
| `tray.paused` | "Paused" | "متوقف مؤقتًا" |
| `tray.sleepOff` | "Off" | "إيقاف" |
| `tray.sleepDefault` | "Default" | "الافتراضي" |
| `tray.sleepLeft` | "{n} min left" | "متبقٍ {n} دقيقة" |
| `set.closeBtn` | "Close button" | "زر الإغلاق" |
| `set.closeBtn.help` | "What happens when you close the window." | "ما يحدث عند إغلاق النافذة." |
| `set.closeBtn.tray` | "Minimize to tray" | "التصغير إلى علبة النظام" |
| `set.closeBtn.quit` | "Quit" | "الخروج" |
| `set.tray` | "Show tray icon" | "إظهار الأيقونة في علبة النظام" |
| `set.tray.help` | "Keeps XC-MP in the notification area with playback controls." | "يُبقي XC-MP في منطقة الإشعارات مع أزرار التشغيل." |
| `set.thumb` | "Taskbar thumbnail controls" | "أزرار معاينة شريط المهام" |
| `set.thumb.help` | "Previous, Play/Pause and Next under the taskbar preview." | "السابق والتشغيل/الإيقاف المؤقت والتالي أسفل معاينة شريط المهام." |
| `set.signIn` | "Launch at sign-in" | "التشغيل عند تسجيل الدخول" |
| `set.signIn.help` | "Start XC-MP when you sign in to Windows." | "يبدأ XC-MP عند تسجيل دخولك إلى Windows." |
| `set.startMin` | "Start minimized" | "البدء مصغّرًا" |
| `set.startMin.help` | "Open to the tray instead of a window." | "يفتح في علبة النظام بدلًا من نافذة." |
| `set.grp.sleep` | "Sleep timer" | "مؤقت النوم" |
| `set.sleepLen` | "Default length" | "المدة الافتراضية" |
| `set.sleepLen.help` | "Used when you start the timer from the tray." | "تُستخدم عند تشغيل المؤقت من علبة النظام." |
| `set.sleep.min` | "{n} min" | "{n} دقيقة" |
| `set.sleepEnd` | "At the end" | "عند الانتهاء" |
| `set.sleepEnd.help` | "Fade out over the last {n} seconds, then pause." | "يخفت الصوت خلال آخر {n} ثوانٍ، ثم يتوقف مؤقتًا." |
| `albums.metaFilteredQ` | "Filtered · {shown} of {total} albums · {quality}" | "مصفّاة · {shown} من {total} ألبوم · {quality}" |
| `albums.view.grid` | "Grid" | "شبكة" |
| `albums.view.list` | "List" | "قائمة" |
| `albums.view.split` | "Split" | "مقسوم" |
| `albums.across` | "{n} across" | "{n} في الصف" |
| `albums.coverSize` | "Cover size" | "حجم الغلاف" |
| `albums.bigger` | "Bigger" | "أكبر" |
| `albums.smaller` | "Smaller" | "أصغر" |
| `albums.biggerKey` | "Ctrl + scroll ↑" | "Ctrl + تمرير ↑" |
| `albums.smallerKey` | "Ctrl + scroll ↓" | "Ctrl + تمرير ↓" |
| `albums.sortBy` | "Sort by" | "الترتيب حسب" |
| `albums.viewMenu` | "View" | "العرض" |
| `albums.selectAll` | "Select all" | "تحديد الكل" |
| `albums.refreshArt` | "Refresh artwork" | "تحديث الأغلفة" |
| `albums.tip` | "Tip: Ctrl + scroll, or pinch, to resize covers" | "تلميح: Ctrl + التمرير، أو القرص، لتغيير حجم الأغلفة" |
| `albums.tip.ok` | "Got it" | "حسنًا" |
| `albums.empty.quality` | "No {quality} albums" | "لا ألبومات {quality}" |
| `albums.rule.lossless` | "Lossless is FLAC, ALAC, WAV or AIFF at up to 16 bit and 48 kHz." | "بلا فقد: FLAC أو ALAC أو WAV أو AIFF حتى 16 بت و48 كيلوهرتز." |
| `albums.rule.hiRes` | "Hi-Res is lossless above 16 bit or above 48 kHz." | "عالية الدقة: بلا فقد فوق 16 بت أو فوق 48 كيلوهرتز." |
| `albums.rule.lossy` | "Lossy is MP3, AAC, Ogg Vorbis or Opus." | "مضغوطة: MP3 أو AAC أو Ogg Vorbis أو Opus." |
| `albums.empty.showAll` | "Show all albums" | "عرض كل الألبومات" |
| `albums.selected` | { one: "{n} album selected", other: "{n} albums selected" } | { zero: "لا ألبومات محددة", one: "ألبوم واحد محدد", two: "ألبومان محددان", few: "{n} ألبومات محددة", many: "{n} ألبومًا محددًا", other: "{n} ألبوم محدد" } |
| `albums.selection.name` | { one: "{n} album", other: "{n} albums" } | { zero: "لا ألبومات", one: "ألبوم واحد", two: "ألبومان", few: "{n} ألبومات", many: "{n} ألبومًا", other: "{n} ألبوم" } |
| `albums.mark.playing` | "Playing" | "قيد التشغيل" |
| `albums.mark.inQueue` | "In queue" | "في قائمة الانتظار" |
| `albums.col.album` | "Album" | "الألبوم" |
| `albums.col.artist` | "Album artist" | "فنان الألبوم" |
| `albums.col.year` | "Year" | "السنة" |
| `albums.col.format` | "Format" | "الصيغة" |
| `albums.col.tracks` | "Tracks" | "الأغاني" |
| `albums.col.time` | "Time" | "المدة" |
| `albums.col.plays` | "Plays" | "مرات التشغيل" |
| `albums.col.added` | "Added" | "أضيف" |
| `albums.col.genre` | "Genre" | "النوع" |
| `albums.col.source` | "Source" | "المصدر" |
| `albums.columns` | "Columns" | "الأعمدة" |
| `albums.split.label` | "Album details" | "تفاصيل الألبوم" |
| `album.openPage` | "Open album page" | "فتح صفحة الألبوم" |
| `tree.allPlaylists` | "All playlists" | "كل قوائم التشغيل" |
| `tree.playlistsCount` | { one: "{n} playlist", other: "{n} playlists" } | { zero: "لا قوائم تشغيل", one: "قائمة تشغيل واحدة", two: "قائمتا تشغيل", few: "{n} قوائم تشغيل", many: "{n} قائمة تشغيل", other: "{n} قائمة تشغيل" } |
| `playlists.title` | "Playlists" | "قوائم التشغيل" |
| `playlists.meta` | { one: "{n} playlist", other: "{n} playlists" } | { zero: "لا قوائم", one: "قائمة واحدة", two: "قائمتان", few: "{n} قوائم", many: "{n} قائمة", other: "{n} قائمة" } |
| `playlists.filter` | "Filter playlists" | "تصفية قوائم التشغيل" |
| `playlists.sort.lastPlayed` | "Last played" | "آخر تشغيل" |
| `playlists.sort.name` | "Name" | "الاسم" |
| `playlists.sort.created` | "Date created" | "تاريخ الإنشاء" |
| `playlists.sort.heading` | "Sort playlists by" | "ترتيب قوائم التشغيل حسب" |
| `playlists.new` | "New playlist" | "قائمة تشغيل جديدة" |
| `playlists.played` | "Played {when}" | "شُغّلت {when}" |
| `playlists.never` | "Never played" | "لم تُشغَّل بعد" |
| `playlists.emptyList` | "Empty" | "فارغة" |
| `playlists.created` | "Created {when}" | "أُنشئت {when}" |
| `playlists.pinned` | "Pinned" | "مثبّتة" |
| `playlists.grid.label` | "Playlists" | "قوائم التشغيل" |
| `playlists.none.title` | "No playlists yet" | "لا قوائم تشغيل بعد" |
| `playlists.none.body` | "Make one here, or add songs to a new playlist from any song's menu." | "أنشئ واحدة هنا، أو أضف أغاني إلى قائمة جديدة من قائمة أي أغنية." |
| `playlists.noMatch` | "No playlists match “{q}”." | "لا قوائم تطابق «{q}»." |

## English changed in 1.1 (check the Arabic still matches)

| Key | English 1.1 | Arabic (draft) |
|---|---|---|
| `albums.format.button` | "Quality" | "الجودة" |
| `albums.format.all` | "All qualities" | "كل مستويات الجودة" |
| `albums.rail.other` | "Numbers, symbols and other scripts" | "أرقام ورموز وأبجديات أخرى" |
| `albums.card.hint` | "Enter opens · Ctrl or Shift click selects" | "Enter للفتح · Ctrl أو Shift مع النقر للتحديد" |
| `home.rotation.note` | "Most played in the last {days} days · from {n} plays" | "الأكثر تشغيلًا في آخر {days} يومًا · من {n} تشغيل" |
| `home.added` | "New in library" | "جديد في مكتبتك" |
| `fv.recent` | "Recently loved" | "أُعجبت بها مؤخرًا" |
| `fv.recent.album` | "Album" | "ألبوم" |
| `fv.artists` | "Loved artists" | "فنانون محبوبون" |
| `fv.empty.title` | "Nothing loved or rated yet" | "لا شيء محبوب أو مقيّم بعد" |
| `fv.empty.body` | "Use the heart or the stars on any track to keep it here." | "استخدم القلب أو النجوم على أي أغنية لتحفظها هنا." |

## Remove from library (Stage R)

`p(tracks, …)` and `p(files, …)` put each plural form of "track" / "file" in place of {x}.

| Key | English | Arabic (draft) |
|---|---|---|
| `rm.menu` | "Remove from library…" | "إزالة من المكتبة…" |
| `rm.menuAlbum` | "Remove album from library…" | "إزالة الألبوم من المكتبة…" |
| `rm.title` | "Remove from library" | "إزالة من المكتبة" |
| `rm.body.one` | "Remove “{name}” from the library?" | "هل تريد إزالة «{name}» من المكتبة؟" |
| `rm.body.many` | { one: "Remove {n} track from the library?", other: "Remove {n} tracks from the library?" } | p(tracks, "هل تريد إزالة {x} من المكتبة؟") |
| `rm.body.album` | { one: "Remove “{name}” ({n} track) from the library?", other: "Remove “{name}” ({n} tracks) from the library?" } | p(tracks, "هل تريد إزالة «{name}» ({x}) من المكتبة؟") |
| `rm.body.files` | "Files on disk are not touched. You can restore them in Settings › Library sources." | "لا تُمسّ الملفات على القرص. يمكنك استعادتها من الإعدادات › مصادر المكتبة." |
| `rm.done` | { one: "Removed {n} track from the library", other: "Removed {n} tracks from the library" } | p(tracks, "أُزيلت من المكتبة: {x}") |
| `rm.failed` | "Couldn’t remove from the library. Nothing was changed." | "تعذّرت الإزالة من المكتبة. لم يتغيّر شيء." |
| `rm.excluded` | { one: "Excluded files ({n})", other: "Excluded files ({n})" } | "الملفات المستبعدة ({n})" |
| `rm.excluded.help` | "Files you removed from the library. Scans leave them out." | "ملفات أزلتها من المكتبة. يتجاوزها الفحص." |
| `rm.excluded.show` | "Show…" | "عرض…" |
| `rm.excluded.body` | "Restored tracks come back with their ratings, favorites, playlist places and plays." | "تعود الأغاني المستعادة بتقييماتها ومفضّلاتها وأماكنها في قوائم التشغيل ومرات تشغيلها." |
| `rm.excluded.empty` | "No excluded files." | "لا ملفات مستبعدة." |
| `rm.restore` | "Restore" | "استعادة" |
| `rm.restoreOne` | "Restore {name}" | "استعادة {name}" |
| `rm.restoreAll` | "Restore all" | "استعادة الكل" |
| `rm.restoreAll.body` | { one: "Put {n} file back in the library?", other: "Put {n} files back in the library?" } | p(files, "هل تريد إعادة {x} إلى المكتبة؟") |
| `rm.restoring` | "Restoring…" | "جارٍ الاستعادة…" |
| `rm.restored` | { one: "{n} track restored.", other: "{n} tracks restored." } | p(tracks, "تمت استعادة {x}.") |
| `rm.notFound` | { one: "{n} file was not found and stays here.", other: "{n} files were not found and stay here." } | p(files, "لم يُعثر على {x}، وتبقى هنا.") |
| `rm.restoreFailed` | "Couldn’t restore. Nothing was changed." | "تعذّرت الاستعادة. لم يتغيّر شيء." |

## Delete file (Stage R, Part 2)

| Key | English | Arabic (draft) |
|---|---|---|
| `del.menu` | "Delete file…" | "حذف الملف…" |
| `del.menuMany` | "Delete files…" | "حذف الملفات…" |
| `del.menuAlbum` | "Delete album files…" | "حذف ملفات الألبوم…" |
| `del.hint` | "File not found. Use Remove from library" | "الملف غير موجود. استخدم «إزالة من المكتبة»" |
| `del.title` | "Delete files" | "حذف الملفات" |
| `del.body` | { one: "Move {n} file ({size}) to the Recycle Bin? It also leaves the library.", other: "Move {n} files ({size}) to the Recycle Bin? They also leave the library." } | p(files, "هل تريد نقل {x} ({size}) إلى سلة المحذوفات؟ سيغادر المكتبة أيضًا كل ما يُنقل.") |
| `del.body.album` | { one: "Move the {n} file of “{name}” ({size}) to the Recycle Bin? It also leaves the library.", other: "Move the {n} files of “{name}” ({size}) to the Recycle Bin? They also leave the library." } | p(files, "هل تريد نقل ملفات «{name}» ({x}، {size}) إلى سلة المحذوفات؟ ستغادر المكتبة أيضًا.") |
| `del.leftOut` | { one: "{n} missing or offline track is left out.", other: "{n} missing or offline tracks are left out." } | p(tracks, "تُستثنى الأغاني المفقودة أو غير المتصلة: {x}.") |
| `del.confirm` | "Move to Recycle Bin" | "نقل إلى سلة المحذوفات" |
| `del.progress` | "Moving to the Recycle Bin: {done} of {n}" | "جارٍ النقل إلى سلة المحذوفات: {done} من {n}" |
| `del.done` | { one: "Moved {n} file to the Recycle Bin", other: "Moved {n} files to the Recycle Bin" } | p(files, "نُقل إلى سلة المحذوفات: {x}") |
| `del.none` | "No files were moved" | "لم يُنقل أي ملف" |
| `del.skipped` | { one: "{n} skipped", other: "{n} skipped" } | p(files, "تم تخطي {x}") |
| `del.undo` | "Restore from the Recycle Bin" | "يمكن الاستعادة من سلة المحذوفات" |
| `del.details` | "Details" | "التفاصيل" |
| `del.failed` | "Deleting stopped because of an error. Files already moved are in the Recycle Bin." | "توقّف الحذف بسبب خطأ. الملفات التي نُقلت موجودة في سلة المحذوفات." |
| `del.details.title` | { one: "{n} file was not moved", other: "{n} files were not moved" } | p(files, "لم يُنقل: {x}") |
| `del.why.playing` | "Playing, or loaded to play next" | "قيد التشغيل أو جاهز للتشغيل التالي" |
| `del.why.inUse` | "In use by another app" | "يستخدمه تطبيق آخر" |
| `del.why.denied` | "Access denied or read-only" | "تم رفض الوصول أو الملف للقراءة فقط" |
| `del.why.notLocal` | "Not on a local drive, can’t go to the Recycle Bin" | "ليس على قرص محلي، ولا يمكن نقله إلى سلة المحذوفات" |
| `del.why.noBin` | "Can’t go to the Recycle Bin: it is off for this drive, or too small for the file" | "لا يمكن نقله إلى سلة المحذوفات: السلة معطّلة لهذا القرص أو أصغر من الملف" |
| `del.why.notFound` | "File not found" | "الملف غير موجود" |
| `del.why.failed` | "Windows couldn’t move it" | "تعذّر على Windows نقله" |

## Drop adds to library (Stage D)

| Key | English | Arabic (draft) |
|---|---|---|
| `drop.hint` | "Add to library and play" | "إضافة إلى المكتبة وتشغيل" |
| `drop.hintQueue` | "Add to library and queue" | "إضافة إلى المكتبة وقائمة الانتظار" |
| `drop.hintFirst` | "Add to library" | "إضافة إلى المكتبة" |
| `drop.progress` | "Adding to the library: {done} of {n}" | "جارٍ الإضافة إلى المكتبة: {done} من {n}" |
| `drop.added` | { one: "Added {n} track to library", other: "Added {n} tracks to library" } | p(tracks, "أُضيفت إلى المكتبة: {x}") |
| `drop.exists` | { one: "{n} already in library", other: "{n} already in library" } | p(tracks, "موجود في المكتبة: {x}") |
| `drop.none` | "No music files found" | "لم يُعثر على ملفات موسيقى" |
| `drop.failed` | "Couldn’t add the dropped files" | "تعذّرت إضافة الملفات" |

## rc.2 fixes (1.1.0-rc.2)
Two new keys, for the Dropped files row in Sources (rc2-3). The other two rc.2 fixes (rc2-1 selected row, rc2-2 Habits) reuse existing strings: `col.lastPlayed` and `hb.never` in the Habits list.

| Key | English | Arabic (draft) |
|---|---|---|
| `src.dropped` | "Dropped files" | "الملفات المُفلَتة" |
| `src.dropped.note` | "Added by drag and drop, outside your library folders" | "أُضيفت بالسحب والإفلات، خارج مجلدات مكتبتك" |
