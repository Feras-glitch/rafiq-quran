## الحالة الحالية: 1.0

أول إصدار رسمي. نسخة احتياطية كاملة جديدة (`.rqbackup`): مشفرة دائمًا، وتُكتب وتُقرأ سجلًا سجلًا دون حد ٩٦ ميغابايت، وتُستعاد بحفظ ذري واحد يحمي بيانات الجهاز (A13). ما قبل 1.0 نسخ تطوير غير منشورة؛ لا تُقرأ نسخها الاحتياطية، ويبدأ التزام التوافق من هذا الإصدار. [سجل 1.0](../RELEASE_1.0_AR.md) · [الفحوص](../QA_1.0_AR.md) · [جدول القبول](../ACCEPTANCE_1.0_AR.md) · [اختبار الهاتف](../PHONE_TEST_1.0_AR.md).

## السجل

| الإصدار | الخلاصة | السجل |
|---|---|---|
| 0.46-test | تعافي البيانات التي أفسدتها 0.44: عزل السجل المفهرس لطفل ليس على الجهاز | [سجل](RELEASE_0.46_AR.md) · [فحوص](QA_0.46_AR.md) · [قبول](ACCEPTANCE_0.46_AR.md) |
| 0.45-test | استعادة نسخة طفل محذوف مع سجلاته، وقاعدة معرّف واحدة لعلامات الحذف، وقبول السجل الجديد بشرط وجود طفله | [سجل](RELEASE_0.45_AR.md) · [فحوص](QA_0.45_AR.md) · [قبول](ACCEPTANCE_0.45_AR.md) |
| 0.44-test | حذف حساب قابل للاستئناف، وملكية بيانات الطفل، ورفض الكتابة المتأخرة، وقاعدة دليل واحدة لمصحفي بصوتي | [سجل](RELEASE_0.44_AR.md) · [فحوص](QA_0.44_AR.md) · [قبول](ACCEPTANCE_0.44_AR.md) |
| 0.43-test | إصلاح الفحص الخصمي الخارجي لـ0.42 (A01–A07)، والحذف، وتوحيد الإصدار، وتدوير الأنشطة | [سجل](RELEASE_0.43_AR.md) · [فحوص](QA_0.43_AR.md) · [قبول](ACCEPTANCE_0.43_AR.md) |
| 0.42-test | بقاء الصفحة عند إعادة بناء أندرويد للشاشة، وقفل التوقيع عند تبديل الطفل | [سجل](RELEASE_0.42_AR.md) · [فحوص](QA_0.42_AR.md) |
| 0.41-test | إصلاحات ثلاث مراجعات خصمية للـAPK | [سجل](RELEASE_0.41_AR.md) · [مسارات](QA_0.41_FLOWS_AR.md) |
| 0.40-test | تسجيل أصوات البيت بمسجّل الهاتف | [سجل](RELEASE_0.40_AR.md) |

## 0.39-test

تنفيذ قرارات المالك بعد المراجعة الخصمية: وحدات متصلة مؤقتة من المراجعة العلمية (146)، والتسميع البارد دليلًا، ومسار الأب المعلّم بلا توقيع، والمراجعة بالدقائق مع دورة السور، والشهادة بتسميع السورة كاملة. [سجل 0.39](RELEASE_0.39_AR.md).

## 0.38-test

إصلاحات المراجعة الخصمية لـ0.37 (المرحلة أ): العيوب الحرجة الاثنا عشر وإذن الكاميرا، ومعها خمسة مسارات متصفح حقيقية. [سجل 0.38](RELEASE_0.38_AR.md) · [المسارات](QA_0.38_FLOWS_AR.md).

## 0.37-test

دفعة تطوير بعد قرارات المالك: وضع التلقين (الحصري المعلم وأيمن سويد)، أصوات البيت بصوت الكبار، قطع الآيات الطويلة على الوقف، وحدات متصلة في الأنشطة، التشفير افتراضيًا مع رمز استعادة يفك المفتاح. [سجل 0.37](RELEASE_0.37_AR.md).

الدفعة السابقة 0.36: البسملة نصًا وصوتًا، إيقاف تلاوة القيامة المبتورة، تقريب الحصص إلى نهاية الآية، حجر السجلات التالفة، رمز استعادة، حذف زر إعادة التوقيع. [سجل 0.36](RELEASE_0.36_AR.md). ما يلي سجلات تاريخية.

## 0.35-test

أضيفت مكتبة مصحفي بصوتي؛ [سجل 0.35](RELEASE_0.35_AR.md).

دفعة 0.34: أضيفت ثلاثة أنشطة وورشة توقيت العوسي وتطبيقات سطح المكتب. [سجل 0.34 وحدوده](RELEASE_0.34_AR.md).

الإصدار السابق 0.33 — إصلاحات المراجعة الصارمة: الثقة بالتقييم واتساق الإتقان ودليل الاسترجاع وعرض المصحف والحمل والنسخ وتحديث الويب. [تفاصيل الإصدار وحدوده](RELEASE_0.33_AR.md). تشغيل scripts/pin_shell.py مطلوب بعد تغيير أصول التطبيق. ما يلي سجلات تاريخية.

## 0.32-test

إلغاء فعلي للاستيراد والاستعادة قبل اكتمال معاملتهما، ومنع ظهور نتيجة ملف ألغي أو استبدل، ومقارنة النسخ والسجلات مباشرة دون إنشاء نص كامل للصوت عند فحص التعارض. [الإصدار وحدوده](RELEASE_0.32_AR.md).

## تحديث 0.27 التجريبي

ستارة كلمات تدريجية، و«أنا المعلم الصغير»، وحديقة أيام الجهد، ويوم خفيف يحافظ على المراجعات. الأنشطة لا تمنح إتقانًا أو تغيّر المواعيد. [تفاصيل الإصدار والتحقق](RELEASE_0.27_AR.md) و[مرجع البداية](../../START_HERE_AR.md).

## تحديث 0.26 التجريبي

حسابات مستقلة للأسرة والمعلم على الجهاز نفسه، وصفحة دخول بالاسم والصورة الاختيارية أو رمز ملوّن، وكلمة حماية، وخيار ربط البيانات السابقة بحساب واحد دون حذفها. القرار المحلي حُسم؛ لا حاجة إلى خادم. التفاصيل والحدود في [سجل الإصدار](RELEASE_0.26_AR.md) و[ابدأ هنا](../../START_HERE_AR.md).

## تحديث 0.25 التجريبي

ابدأ من [المرجع المحدث](../../START_HERE_AR.md). هذه الشفرة أحدث من حزمة 0.9 المرفقة؛ لا تستبدلها بتلك اللقطة. تحسنت قراءة الإعدادات، وحفظ الصوت المتزامن، ومسودات نماذج المعلم ومرفقاتها. التفاصيل في [سجل الإصدار](RELEASE_0.25_AR.md).

## تحديث 0.24 التجريبي

نسخ تعلم مجزأة للسجلات الكبيرة، مع فهرس كامل، تحقق من جميع الأجزاء قبل المعاينة، واستعادة ذرية. حد الجزء 56 ميغابايت قبل التشفير والسعة الإجمالية 160 ميغابايت؛ فحص الأجهزة باقٍ. انظر [تفاصيل الإصدار](RELEASE_0.24_AR.md).

## تحديث 0.23 التجريبي

قفل اختياري لمساحة الكبار بكلمة حماية، مع العودة إلى واجهة الطفل عند مغادرة التطبيق أو بعد خمس دقائق. لا يشفر التسجيلات ولا يستبدل الحسابات. انظر [تفاصيل الإصدار](RELEASE_0.23_AR.md).

## تحديث 0.22 التجريبي

فصل السجلات الصوتية الثابتة عن إعدادات الطلاب في IndexedDB v2، مع ترحيل ذري للسجل القديم. تغيير الإعدادات لا يعيد كتابة التسجيلات السابقة. انظر [تفاصيل الإصدار](RELEASE_0.22_AR.md).

# دفعة 0.21-test: موثوقية حفظ الملفات

حفظ أندرويد متدرج حتى 96 ميغابايت، تحقق SHA-256 للأجزاء، إلغاء وتنظيف مؤقتات، تأكيد نهائي وتاريخ آخر نسخة محفوظة. التفاصيل في [RELEASE_0.21_AR.md](RELEASE_0.21_AR.md)، وأولويات الإكمال في [PRERELEASE_SCOPE_AR.md](PRERELEASE_SCOPE_AR.md).

# تحديث 0.20-test

اختيار القارئ مبسط للطفل، مع نسخ الصوت في خيارات منفصلة. تشغيل آية أيمن المستثناة من التوقيت من نسخته العادية، ودعم تنزيل ونقل ملفي المقطع. التفاصيل في [RELEASE_0.20_AR.md](RELEASE_0.20_AR.md).

# تحديث 0.19-test

نشاط «ما الآية التالية؟» من المقطع الحالي مع تلميح وثلاث جولات كحد أقصى دون درجات أو تعديل سجل التعلم. التفاصيل في [RELEASE_0.19_AR.md](RELEASE_0.19_AR.md).

# تحديث 0.18-test

نسخة تعلم موسعة للسجلات والمسودات وتوقيت الكلمات، مع معاينة واستعادة ذرية دون استبدال العناصر المختلفة. التفاصيل في [RELEASE_0.18_AR.md](RELEASE_0.18_AR.md).

# تحديث 0.17-test

تشغيل مقاطع العوسي وتكرار آياته، وخيار مستقل لتظليل كلمات أيمن سويد تجريبيًا في 829 آية. التفاصيل والقيود في [RELEASE_0.17_AR.md](RELEASE_0.17_AR.md).

# مستجدات 0.16-test

محرر محلي اختياري لضبط توقيت كلمات تسجيلات الطالب ونماذج المعلم، مع نقل توقيت مستقل وعدم تغيير الصوت والتقييم. [التفاصيل وحدود الفحص](RELEASE_0.16_AR.md).

# مستجدات 0.15-test

متابعة كلمات تجريبية مع نسخة الحصري ٦٤ كيلوبت، وتحقق من ملف الصوت دون تغيير بيانات القرآن. [التفاصيل والحدود](RELEASE_0.15_AR.md).

# مستجدات 0.14-test

تبسيط رحلة الطفل، ونشاط اختياري لترتيب آيات المقطع، وربط معاينة التسجيل بالتكليف الحالي. [التفاصيل والفحص](RELEASE_0.14_AR.md).

# مستجدات 0.13-test

اختيار الحصري وأيمن سويد لتكرار الآيات، والعوسي للاستماع للسورة كاملة. [التفاصيل والحدود](RELEASE_0.13_AR.md).

# مستجدات 0.12-test

[توثيق تقييمات المعلم وحدوده وخطوات التشغيل](RELEASE_0.12_AR.md). يتطلب تفعيل الربط لكل طالب على جهاز المتلقي؛ تبقى الأدوار والتسجيلات المحلية بحاجة إلى حماية إضافية.

# مستجدات 0.11-test

إصلاح مسار ميكروفون Android: [التفاصيل وحدود التحقق](RELEASE_0.11_AR.md). يتطلب تحديث APK؛ لا يكفي تحديث الموقع لإضافة المسجل الأصلي إلى غلاف قديم.

# مستجدات 0.10-test

راجع [مرجع الدفعة الجديدة](RELEASE_0.10_AR.md) قبل وصف الحالة. الوثائق التاريخية أدناه تخص 0.9 وما قبلها؛ سجل الكلمات وتحديث الإعدادات تغيرا في 0.10.

# رفيق القرآن — Prototype 0.9

Arabic RTL local-first Quran learning prototype for ages 6–12, teachers and families.
New releases retain the same owner-private Site identity and audience. Role switching
is a simulation, not protected authentication. Use aliases and test recordings.

## Editions
- Hosted responsive web application (`dist/`) with service-worker offline fallback.
- Android 8+ test APK (`native/android/`): app, Uthmani text and font embedded from first
  launch; microphone permission, document-picker import/export and PDF printing.
  Development signed; compile/package/signature checked, not run on a device/emulator.
- Single-file HTML (`scripts/build_standalone.py`) for Windows/Linux browsers. Embeds
  scripts, text, font and license notices. Portable browser edition, not EXE/AppImage.
  Direct `file://` storage/crypto/microphone behavior still needs device/browser QA.

The editions have separate local storage origins. Pair students by exporting/importing
profile cards, then transfer learning-record packages. Files are never sent automatically.

## Learning workflows
- Separate student profiles with stable identifiers, age, level and reading bookmarks.
- Migration preserves 0.1/0.2 records. Atomic IndexedDB read/modify/write transactions
  and a per-tab queue avoid overwriting the event log from outdated tab snapshots.
- Reader for surahs 67–114 (48 surahs / 995 verses); range controls, size and hide/reveal.
- Assignments with validated ayah ranges and optional teacher-provided audio (12 MiB).
- MediaRecorder/file upload. Student and assignment are captured when recording starts;
  global stop remains accessible on other screens. Recitation pauses before recording.
- Separate reading vs memorization/revision totals, task rubric, review date presets,
  latest reviewed passage replacing old overdue dates, printable test certificates.

## Audio
EveryAyah `Husary_128kbps` is linked directly, never rehosted in release artifacts.
Per-ayah URL mapping follows the source index (`https://everyayah.com/data/recitations.js`).
Select a range, repeat each ayah 1–10 times, repeat the range 1–5 cycles and set a gap.
The current ayah is highlighted. No AI-generated recitation or speech correction.
Specialist source/text/audio matching review remains pending.

Downloads store audio Blobs separately in IndexedDB, skip completed clips on retry,
retain completed clips after cancellation, and use cached Blob URLs for local playback.
`.rqaudio` packages carry selected cached ayahs independently of student backups.
Import validates schema/ranges, previews counts, compares existing bytes, and commits
insert-only without replacing an existing clip. Package metadata does not authenticate
speaker/content; the recipient must trust the sender. Maximum 100 clips per import,
8 MiB per clip and 96 MiB per file. Android native file saving is bounded to 24 MiB.

## Learning file exchange
v2 `.rqpack`: profile cards, selected immutable assignment/submission/review/practice
events or all-student backups. Preview/confirmation, ID deduplication, conflict
rejection and cross-student reference checking. v1 imports remain supported.
Reviews can arrive before their recording and wait for the corresponding submission.
Existing profile names are not overwritten by imports; IDs determine identity.

Optional encryption: AES-256-GCM; PBKDF2-SHA256 with 210,000 iterations, random 128-bit
salt and 96-bit IV; fixed authenticated context and strict envelope metadata. Export
passphrase minimum 12 characters. No passphrase persistence or recovery. Encryption
protects exchanged content, not sender identity or the unencrypted local database.
Source audio is not included in these backups; transfer its separate audio package.

## Text and font provenance
Tanzil Project (`https://tanzil.net`), Uthmani 1.1, Hafs. Official download URL, retrieval
date and original-source SHA256 are included in `dist/data/quran.json`. The original
notice is included in every substantial derivative; original full source is retained
in `scripts/quran-source.txt`. No normalization, respelling or AI-generated Quran text.
Basmala is shown separately where the source prefixes it to the first verse; stored
source strings are unchanged. This view does not mimic the printed page layout.

Scheherazade New Regular: SIL font from Google Fonts' `ofl/scheherazadenew` directory;
OFL notice included. Font cmap covers all included Quran characters; actual mark
positioning still needs specialist/device review.

## Build and validation
Serve `dist/` using HTTPS/localhost. No web build dependencies.

```
node --check dist/app.js
node --check dist/audio.js
node --check dist/core.js
node --check dist/crypto.js
node --check dist/audio-core.js
node --check dist/sw.js
node --test tests/*.test.cjs
python3 scripts/build_standalone.py /absolute/output.html
python3 scripts/build_android.py --sdk-root /absolute/sdk-root --ecj /absolute/ecj.jar --keystore /outside/repo/test-signing.p12 --output /absolute/output.apk
```

44 tests: original text/counts, state migration, duplicate/conflicting packages, student
isolation, partial exports, malformed metadata, encryption roundtrip/wrong password/
tampering, review rescheduling, worker offline behavior, source URL mapping and audio
queue order/schema. Android SDK 35 artifacts verified against official repository
checksums. APK signatures and alignment verified; packaged assets compared to `dist`.

Browser QA: reader range/hide; separate profile creation; student import preview and
routing; real network audio playback; downloading four Ikhlas ayahs (~406 KiB); cached
Blob playback decoded (readyState 4, duration 5.83325 s); audio package preparation and
identical clip import; standalone HTML reader bootstrap served through preview.

Limits: browser download events timed out in this QA environment despite valid download
links. Actual disk export, Android document-picker saving, microphone on devices,
direct-file standalone execution, device-specific mobile rendering and deployed offline reload need QA.

## Remaining work before use with children
Protected accounts and roles; local data protection; authenticated teacher signatures
and certificate verification; licensed/specialist-approved complete curriculum/audio;
independent reading assessments; field trial; native desktop installers. Certificates
are encouragement for one specified task, not a whole-surah claim or Quran ijazah.
Clearing browser/app data removes local records unless exported. Device timestamps
order assessments; this is not a complete distributed synchronization protocol.

## 0.4 recording and playback coordination
- One recorder controller owns every microphone stream, including a pending permission
  request. Stop releases tracks immediately; late permission streams are closed without
  starting a recorder. Duplicate start/stop, codec errors and oversize clips are handled.
- Every audio player is coordinated at the play event; other players and recitation
  queues stop, microphone capture is closed before resuming playback. New recording
  cancels all playback. Navigation, hidden pages and native background events stop media.
- Stop produces a local per-student draft, not a submission. Child can listen, stop,
  retry and approve. The existing draft remains until a new attempt saves successfully.
  Drafts persist across reload and retain student, task, range and kind captured at start.
- Approval atomically adds one submission and removes that draft. Unapproved drafts are
  deliberately excluded from all exchange and event-backup packages and stay on device.
  Previously approved submissions and teacher assessments are retained as history.
- Native bridge can deny a pending WebView microphone request after cancellation.
- Seven recorder tests and three media coordination tests added (30 tests total).
  Browser QA with synthetic WAV: draft persisted after reload, play then pause worked,
  a second attempt replaced the draft, export excluded the draft, approval created the
  submission. Actual microphone/permission behavior still requires device testing.

## 0.5 child journey and encouraging review
- Student view opens with one primary lesson button and three navigation items. File
  exchange, role switching, profile selection and settings are in the adult workspace.
  This is presentation simplification, not access control. Returning to the student
  role restores the child layout; no artificial PIN or authentication is claimed.
- Four steps: listen, practise/read (optionally hide/reveal), record, listen and approve.
  Assignment kind is selected by the teacher. Reading tasks keep the verses visible
  during recording. A saved draft resumes at the listening step after reload.
- Teacher reviews include two concrete strengths, one next step, descriptive progress,
  independent rubric scores and optional uploaded voice feedback. All new fields are
  validated and travel in ordinary review packages, including encrypted packages.
  Legacy reviews still display their original notes without fabricated strengths.
- Compare a draft/latest submission with the previous approved-for-sending attempt for
  the same student, surah, ayah range and task kind. This is self-reflection, with no
  automated recitation analysis or claims of measured improvement. Only one player
  runs at a time. Reading, memorization and revision are not mixed in comparisons.
- Five learning-rule tests cover task boundaries, older range metadata, child wording,
  review exchange roundtrip and malformed feedback/voice data (35 tests overall).
- Browser QA with synthetic WAV files: full four-step journey, hide/reveal, persisted
  draft, approval, two-attempt comparison and playback exclusivity, teacher review with
  uploaded voice and child rendering. Responsive home/lesson checked at 390px iframe
  width (375px content); no horizontal overflow. Real microphone/Android hardware and
  a field trial with children remain untested. No test student data ships in the app.

## 0.6 fixed lines and daily quotas
- Fixed KFGQPC V2 / 1421H line structure for pages 562–604: 645 physical line
  positions, 5,964 unchanged word/ayah-number tokens and 995 ayahs. Unicode text is
  sourced from QUL QPC Hafs word data; unmodified KFGQPC HAFS Uthmanic Script 0.18
  includes its embedded distribution license. This is not the latest font release.
- Source sites could not be downloaded directly in this run (KFGQPC unavailable;
  QUL export requires sign-in). Files came from published mirrors / a versioned
  package. Exact original SQLite files, hashes, origins and the font member/archive
  hash are retained. See `dist/data/MUSHAF-SOURCES.txt` and `scripts/sources/`.
  No claim of KFGQPC endorsement, current official-package verification or completed
  specialist approval. Page structure is fixed; Unicode rendering is not a
  pixel-identical reproduction of the per-page QPC glyph fonts.
- 3/6/10 ayah-line quotas or physical-page boundary options. Headings/basmala do not
  count as ayah lines. A page target runs to the end of the current physical page;
  two pages run through the next physical page. Targets stop at the teacher's
  single-surah assignment boundary and show the actual available line count.
- Preferences/cursor persist per student. Changing quota affects a new attempt;
  saved drafts lock their captured context. Child approval keeps an immutable
  study reference (edition/quota/first/last word) with the submission. Explicit
  next-portion action advances the cursor without skipping or repeating words.
  This is personal training progress, not teacher mastery approval or a daily
  attendance gate. Cross-surah multi-page day grouping remains future work.
- Context is shown dimly when a selected line starts/ends inside an ayah. Audio
  still plays complete enclosing ayahs, never guessed word-time clips. Tap a line
  to read an enlarged view; source line identity/quota stays fixed. Reading and
  memorization/revision are kept separate. Comparisons and review due dates
  distinguish different word ranges within the same ayah.
- New scripts/data/font are bundled in SW, APK and standalone HTML. Previous
  Tanzil/Scheherazade assets remain intact for fallback/audit and old records.
- 44 tests, plus `scripts/verify_mushaf_sources.py`: every word/line matches the
  retained SQLite sources byte-for-byte at string level, font hash matches and
  fontTools coverage check finds no missing source character. Browser QA covers
  quota persistence, captured draft reload/approval and explicit next portion.
  Physical-device and specialist visual review remain pending.

## Official package review — 2026-10-20

Publisher-indexed pages announce developer package update 15.0 (2026-09-30)
and Hafs font 3.0. The pinned SHA-256, evidence limits and release gate are in
`dist/data/official-hafs-audit.json`. Direct publisher pages and download host
returned HTTP 503/timeouts. No latest official archive was acquired, verified,
or installed. The quran-ws font-only candidate explicitly lacks a recorded
publisher URL; it was not substituted for the developer package.

Run `python3 scripts/verify_official_hafs.py /path/to/package.zip --output audit.json`
once the archive is accessible. The tool pins the publisher checksum, checks
ZIP integrity and records member hashes without extracting or installing.
Success is archive verification only; font/text/layout and specialist review
remain separate release requirements. No automatic change to Quran words,
source line IDs, quotas, or old recordings is performed.

Validation: `python3 -m unittest discover -s tests -p 'test_official_hafs.py'`
and the existing source/font verification and Node test suite.

## 0.7 guided revision

Child home and feedback show one oldest teacher-scheduled passage at a time.
A review opens the exact original ayah/word bounds and learning track, uses
one teacher next step, and hides daily-quota controls. It never advances the
new-learning cursor. Existing drafts take priority, and review selection
survives a lesson reload in the current tab.

Approved local submissions carry `reviewOf: {submissionId, reviewId}` through
file exchange. Their matching review card becomes pending teacher feedback,
without marking mastery or automatically scheduling another date. A newer
teacher review is a distinct request. Other students, tracks and slices do
not satisfy the request. Legacy submissions without explicit ayah bounds
require teacher help rather than silently opening the whole surah.

Validation: 50 Node tests + 4 Python archive tests, source/font audit; browser
QA with synthetic audio, including draft reload, approval, pending card and
return to the untouched daily passage. Physical microphone/device QA remains
pending. The official package update remains pending as documented.

## 0.8 spaced retrieval policy

Research basis: retrieval practice in elementary-school children (Karpicke et
al., 2016, https://pmc.ncbi.nlm.nih.gov/articles/PMC4786565/) and spacing/retention
(Cepeda et al., 2008, https://www.yorku.ca/ncepeda/publications/CVRWP2008.html).
These support principles, not this application's exact day intervals, daily
limits, or a validated Quran-specific algorithm for ages 6–12. No guarantee
of zero forgetting, fitted forgetting probabilities or automatic recitation
assessment is provided. Field evaluation with teachers is still required.

The transparent adaptive-v1 policy uses 1,3,7,14,30,60,90-day stages. New
memorization becomes due tomorrow even offline. First recall precedes text
or audio; correction then uses unchanged original text and available audio.
Child self-report is explicitly provisional and optional, stored as a
practice.retrieval observation referencing the immutable submission. Teacher
recall evidence replaces self-report for the same attempt. Latest manual
teacher dates (including legacy dates) override automatic dates. Reading
remains separately scheduled by its teacher.

At most one stage advance occurs per local study day. Early easy repetitions
do not defer a due date. Help resets to next day; effort reduces a stage with
a maximum three-day interval. Unknown observations cannot advance a stage.
Same-day mixed outcomes use the more cautious observation. Delayed teacher
feedback is anchored to the attempt day, so it cannot hide overdue work.
The newest teacher review per attempt is used. Local `studyDay` is retained
in submissions; old events lacking it fall back to the UTC createdAt date.
Daily budget is 1–3 distinct review passages, configured by family/teacher.
Backlog is retained and not converted into failure. No new-learning cursor
or teacher mastery result is changed by self-report.

Plans are derived deterministically from source events, not saved mutable
calendar rows. Synthetic auto_* review references do not represent teacher
reviews and are never exported as assessments. Packs include the source
submissions/practice/reviews. Restore and import order reproduce the plan.
Manual requests retain their pending-teacher behavior; adaptive requests can
continue without waiting for an online teacher.

Self-report alone can advance only through the seven-day stage; longer
interval advances require teacher recall evidence. A self-report may maintain
a previously teacher-established longer stage but cannot increase it. This
is a conservative product policy, not an empirically calibrated threshold.
Study day is captured at recording start (or audio attachment), so approving
a draft after midnight does not manufacture a new spaced retrieval day.

## 0.9 cumulative workload organization

Separate age lanes: first 7 calendar days, days 7–29, and age 30+ days,
measured from the first submitted attempt at the same original boundaries.
These are planning labels, not proof of mastery or research-calibrated bins.
The due-date scheduler remains authoritative. A rotating lane order supports
small daily budgets; manual teacher requests come first, then up to one
help-needed target before distributing other available lanes.

Daily line budget is 6/10/15/30 source lines, independent of new learning,
with the existing 1–3 passage cap. Partial lines are conservatively counted
as a line; shared physical lines are counted once. Already-reviewed words
and overlapping targets cannot be selected again the same day. Source
recording ranges are never merged, split or rewritten. An oversized target
is held for family/teacher action rather than silently overrunning capacity.

Adult panel shows union coverage of registered memorization words by review
attempts during the last 7 and 30 days (not retention/mastery percentages),
a seven-day tentative allocation, and backlog beyond capacity. Reading
remains a separate track; it may consume daily time when teacher-scheduled
but is excluded from the memorization coverage denominator. No due dates
are silently moved and no backlog is deleted. Forecast allocates each
current target once; it does not predict future recall results or all repeat
reviews that those results may generate. Field validation remains pending.
