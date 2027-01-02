# XC-MP 1.5 · Strings

Reuse a key when the app already has the same words in the same role. The Arabic is a draft: add it to `docs/i18n/ar-1.5-review.md` for the native check.

## App: new or changed
| Key | English | Arabic draft | Note |
|---|---|---|---|
| `lm.modes` | Listening modes | أوضاع الاستماع | button and menu heading |
| `lm.mini.sub` | Artwork card, stays on top | بطاقة الغلاف، تبقى في المقدمة |  |
| `lm.fs.sub` | Artwork, lyrics and signal path | الغلاف والكلمات ومسار الإشارة |  |
| `lm.amb` | Ambient | العرض الهادئ | name to check |
| `lm.amb.sub` | Large artwork and a clock | غلاف كبير وساعة |  |
| `lm.artLast` | Artwork opens the last mode used | النقر على الغلاف يفتح آخر وضع استُخدم | **changed** English, same Arabic |
| `amb.region` | Ambient: {title}, {artist} | العرض الهادئ: {title}، {artist} | screen reader |
| `pb.playOn` | Play on | التشغيل على | picker head |
| `pb.playingQ` | Playing {quality} | يُشغَّل {quality} |  |
| `pb.followsWindows` | Follows Windows | يتبع إعداد Windows |  |
| `pb.nowOn` | Now: {name} | الآن: {name} |  |
| `pb.disconnected` | Disconnected | غير متصل | row; `pb.outputDisconnected` stays for the tooltip |
| `pb.audioSettings` | Audio settings | إعدادات الصوت |  |
| `pin.showLess` | Show less | عرض أقل |  |
| `pic.title` | Picture for {artist} | صورة {artist} |  |
| `pic.change` | Change picture | تغيير الصورة | on hover |
| `pic.changeMenu` | Change picture… | تغيير الصورة… | menu |
| `pic.changeFor` | Change picture for {artist} | تغيير صورة {artist} | screen reader |
| `pic.useInitials` | Use initials | استخدام الأحرف الأولى |  |
| `pic.initials` | Initials | الأحرف الأولى |  |
| `pic.own` | Your own picture | صورتك الخاصة |  |
| `pic.yours` | Your picture | صورتك | under the preview |
| `pic.artwork` | Artwork | رسومات |  |
| `pic.artworkN` | Artwork {n} | رسم {n} |  |
| `pic.covers` | Album covers | أغلفة الألبومات |  |
| `pic.drop` | Drop a JPG, PNG or WebP here | أفلِت ملف JPG أو PNG أو WebP هنا |  |
| `pic.dropNow` | Drop to use this picture | أفلِت لاستخدام هذه الصورة |  |
| `pic.choose` | Choose file | اختيار ملف |  |
| `pic.another` | Choose another | اختيار ملف آخر |  |
| `pic.bad` | XC-MP can’t read this file. Use a JPG, PNG or WebP. | لا يستطيع XC-MP قراءة هذا الملف. استخدم JPG أو PNG أو WebP. |  |
| `pic.tooBig` | This picture is too large. Use one under 64 MB. | هذه الصورة كبيرة جدًا. استخدم صورة أصغر من 64 م.ب. |  |
| `set.grp.fs` | Full screen | ملء الشاشة | settings group |
| `set.ambIdle` | Start Ambient when nothing is touched | بدء العرض الهادئ عند عدم الاستخدام |  |
| `set.ambIdle.help` | Only in full screen, while music plays | في وضع ملء الشاشة فقط، أثناء تشغيل الموسيقى |  |
| `set.ambIdle.off` | Off | إيقاف |  |
| `set.ambIdle.min` | {n} min | {n} د |  |
| `set.ambAwake` | Keep the screen on in Ambient | إبقاء الشاشة قيد التشغيل في العرض الهادئ |  |
| `set.ambAwake.help` | Only while music plays | أثناء تشغيل الموسيقى فقط |  |

**Kept as they are:** `lm.mini`, `lm.fs`, `pb.output`, `pb.outputLabel`, `pb.outputLabelQ`, `pb.noOutput`, `pb.systemDefault`, `pb.lookingForDevices`, `pb.queue.*`, `pin.showMore`, `action.cancel`, and the app's existing Save and Remove.
**Delete if nothing uses them after stage M:** the strings only the two old mode buttons used. Search first.

Device names, qualities and file names are never translated. Inside Arabic they go in `<bdi>`.

## Setup: English only
They live in `setup/strings.ts`, not in the app's catalogue.

| Key | English |
|---|---|
| `close` | Close |
| `ready.title` | Install XC-MP |
| `ready.body` | Version {v} · Plays and organizes the music on this computer |
| `install` | Install |
| `folder` | Folder |
| `change` | Change |
| `desktop` | Desktop shortcut |
| `busy.title` | Installing XC-MP |
| `busy.body` | Copying files |
| `busy.long` | Still working |
| `done.title` | XC-MP is installed |
| `done.body` | Version {v} |
| `done.next` | Next, choose the folders that hold your music. |
| `done.kept` | Your library, ratings and playlists are as you left them. |
| `open` | Open XC-MP |
| `update.title` | Update XC-MP |
| `update.body` | From {old} to {v} |
| `update` | Update |
| `kept` | Your library, ratings and playlists stay as they are. |
| `same.title` | XC-MP {v} is already installed |
| `same.body` | If something isn’t working, install it again. |
| `again` | Install again |
| `newer.title` | You have a newer version |
| `newer.body` | {old} is installed. This setup is {v}. |
| `newer.note` | An older version may not be able to open your library. |
| `newer.keep` | Keep {old} |
| `newer.install` | Install {v} |
| `running.title` | XC-MP is open |
| `running.body` | Setup has to close it first. The music will stop. |
| `running.note` | Your library and queue stay as they are. |
| `running.go` | Close it and continue |
| `cancel` | Cancel |
| `folder.title` | XC-MP can’t be installed here |
| `folder.body` | Windows didn’t allow Setup to write to this folder. |
| `space.body` | There isn’t enough space on this drive. |
| `retry` | Try again |
| `fail.title` | XC-MP wasn’t installed |
| `fail.body` | Setup stopped before it finished. |
| `fail.note` | Your library and music files weren’t changed. |
| `fail.code` | Setup code {n} |
| `log` | Show log |

`fail.code` goes after `fail.body` only when the inner installer gave a code. Apostrophes are curly (’) everywhere.

## Windows, English only
| Where | Text |
|---|---|
| File type names (N25) | FLAC audio, WAV audio, AIFF audio, MP3 audio, M4A audio, AAC audio, OGG audio, M3U playlist, M3U8 playlist |
| Setup file | XC-MP Setup |
