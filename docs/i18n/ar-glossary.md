# Arabic glossary (reviewed by Tarek, 2026-12-03)

Modern Standard Arabic. **Reviewed:** Tarek decided D1–D8 and the plural table on 2026-12-03. The catalogue (`src/i18n/ar.ts`) follows this file.
Source: "Board" = term already on the frozen RTL / States boards. "New" = not on any board. "Changed" = changed in this review (reason in the Note column).

Rules the catalogue follows: titles, names and other metadata are never translated; captions have no uppercase
and no letter-spacing; digits are Western unless the Digits setting says Arabic-Indic; times, sizes and technical
values stay Western; plurals use all six Arabic categories (zero, one, two, few, many, other).
English spelling in the app is US English (color, not colour).

## Decisions (8 rows, decided by Tarek)

| ID | Row | Draft was | Now | Why |
|---|---|---|---|---|
| D1 | 4, 8 | All Music = الأغاني, Track = مقطوعة | **Track = أغنية (pl. أغانٍ)**, All Music = الأغاني | The two terms disagreed (songs vs pieces). Mainstream Arabic music apps use الأغاني for the track list. If you prefer مقطوعة, then change row 4 to كل الموسيقى instead. Keep one concept |
| D2 | 14 | عشوائي | Action button **تشغيل عشوائي**, toggle state **عشوائي** | Next to "تشغيل" the action reads more clearly in full |
| D3 | 27 | المثبّتة | **المثبّتات** | المثبّتة is an adjective that needs a noun; a section heading is a noun |
| D4 | 34 | النوع | **النوع** in columns, **النوع الموسيقي** where there is room | النوع alone can also mean "type" or "gender" |
| D5 | 43 | تحديد الموقع… | **تحديد موقع الملف…** | "تحديد الموقع" reads as "find my location" (GPS) |
| D6 | 44 | المخرج | **مخرج الصوت** | المخرج also means "the film director" and "the exit" |
| D7 | 50 | مسح ذاكرة صور الألبومات المؤقتة | **مسح ذاكرة الأغلفة المؤقتة** | Shorter, and الأغلفة is the usual word for album covers |
| D8 | 29 | كلمات الأغنية | Tab: **الكلمات**; full title: **كلمات الأغنية** | The right-panel tab needs a short label |

Word to keep apart: **فحص** = scan (row 39) and **مسح** = clear/delete (row 50). Never use مسح for scanning, so the two never collide.

## Plural forms (the six countable nouns)

Rule: 1 and 2 use special forms; 3–10 use the plural; 11–99 use the singular with tanween (accusative); 100+ use the singular.
Forms below are the nominative, which is what a count line shows. Zero is usually a full sentence in an empty state ("لا توجد أغانٍ"), not a count.

| Noun | zero | one | two | few (3–10) | many (11–99) | other (100+) |
|---|---|---|---|---|---|---|
| track | لا أغاني | أغنية واحدة | أغنيتان | {n} أغانٍ | {n} أغنية | {n} أغنية |
| album | لا ألبومات | ألبوم واحد | ألبومان | {n} ألبومات | {n} ألبومًا | {n} ألبوم |
| artist | لا فنانين | فنان واحد | فنانان | {n} فنانين | {n} فنانًا | {n} فنان |
| playlist | لا قوائم تشغيل | قائمة تشغيل واحدة | قائمتا تشغيل | {n} قوائم تشغيل | {n} قائمة تشغيل | {n} قائمة تشغيل |
| folder | لا مجلدات | مجلد واحد | مجلدان | {n} مجلدات | {n} مجلدًا | {n} مجلد |
| source | لا مصادر | مصدر واحد | مصدران | {n} مصادر | {n} مصدرًا | {n} مصدر |

Notes:
- "Favorites" needs no plural of its own: the app counts tracks, albums and artists inside it.
- "{n}" is written with Western digits unless the Digits setting says Arabic-Indic.
- After 3–10 the counted noun is plural; after 11+ it is singular. A translator who writes one plural for every number gets the 11–99 and 100+ cases wrong.

## Terms

| # | English | Arabic | Source | Note |
|---|---|---|---|---|
| 1 | Library | المكتبة | Board | |
| 2 | Home | الرئيسية | Board | |
| 3 | Favorites | المفضلة | Board | |
| 4 | All Music | الأغاني | Board | See D1 |
| 5 | Albums / album | الألبومات / ألبوم | Board / New | |
| 6 | Artists / artist | الفنانون / فنان | Board / New | |
| 7 | Playlists / playlist | قوائم التشغيل / قائمة تشغيل | Board | |
| 8 | Track | أغنية (pl. أغانٍ) | Changed | See D1 (was مقطوعة) |
| 9 | Queue | قائمة الانتظار | Board | |
| 10 | Up next | التالي | Board | |
| 11 | Now playing | قيد التشغيل | Board | |
| 12 | Play | تشغيل | Board | |
| 13 | Pause | إيقاف مؤقت | Board | |
| 14 | Shuffle | تشغيل عشوائي (action) / عشوائي (toggle) | Changed | See D2 |
| 15 | Repeat | تكرار | New | |
| 16 | Play next | تشغيل التالي | Board | |
| 17 | Add to queue | إضافة إلى قائمة الانتظار | Board | |
| 18 | Add to playlist | إضافة إلى قائمة تشغيل | Board | |
| 19 | New playlist | قائمة تشغيل جديدة | New | |
| 20 | Go to album | الانتقال إلى الألبوم | Board | |
| 21 | Go to artist | الانتقال إلى الفنان | Board | |
| 22 | Show in folder | إظهار في المجلد | Board | |
| 23 | Properties | الخصائص | Board | |
| 24 | Remove | إزالة | Board | |
| 25 | Undo | تراجع | New | toast action |
| 26 | Add to Favorites / Remove from Favorites | إضافة إلى المفضلة / إزالة من المفضلة | New | |
| 27 | Pinned | المثبّتات | Changed | See D3 |
| 28 | Pin to sidebar / Unpin | تثبيت في الشريط الجانبي / إلغاء التثبيت | New | |
| 29 | Lyrics | الكلمات (tab) / كلمات الأغنية (title) | Changed | See D8 |
| 30 | Search library | ابحث في المكتبة | Board | |
| 31 | Filter | تصفية | Board | as in "تصفية الألبومات" |
| 32 | Title | العنوان | Board | column |
| 33 | Time (duration column) | المدة | Board | |
| 34 | Genre | النوع (column) / النوع الموسيقي | Changed | See D4 |
| 35 | Year | السنة | New | |
| 36 | Recently added | المضافة مؤخرًا | Board | feminine singular agrees with non-human plurals (ألبومات, أغانٍ) |
| 37 | Sources | المصادر | Board | |
| 38 | Add folder… | إضافة مجلد… | Board | |
| 39 | Scanning… | جارٍ الفحص… | Board | scan = فحص, never مسح |
| 40 | Offline | غير متصل | Board | |
| 41 | Unavailable | غير متاح | Board | |
| 42 | File not found | الملف غير موجود | Board | |
| 43 | Locate… | تحديد موقع الملف… | Changed | See D5 |
| 44 | Output (device) | مخرج الصوت | Changed | See D6 |
| 45 | Settings | الإعدادات | Board | |
| 46 | Language & region | اللغة والمنطقة | Board | |
| 47 | Theme · Light · Dark | السمة · فاتح · داكن | New | |
| 48 | Accent color | لون التمييز | New | English spelling is US |
| 49 | Density · Compact · Balanced · Comfortable | الكثافة · مضغوطة · متوازنة · مريحة | New | |
| 50 | Clear artwork cache | مسح ذاكرة الأغلفة المؤقتة | Changed | See D7 |
| 51 | Artwork (album cover) | الغلاف / أغلفة الألبومات | New | used in the Settings and cache strings |
