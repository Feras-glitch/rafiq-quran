# ابدأ هنا — رفيق القرآن 1.0

مدخل قصير. التفاصيل في الملفات المشار إليها.

- **الحالة:** الإصدار 1.0، البناء ٤١ (`native/android/BUILD`). المصدر في `dist/` بلا خطوة بناء. الصورة العامة في [README.md](README.md).
- **ما تغيّر ولماذا:** [CHANGELOG.md](CHANGELOG.md) سطرًا سطرًا، و[سجل 1.0](docs/RELEASE_1.0_AR.md) بالتفصيل، وأحدث قسم في أعلاه.
- **ما فُحص:** [الفحوص](docs/QA_1.0_AR.md) و[جدول القبول](docs/ACCEPTANCE_1.0_AR.md) و[اختبار الهاتف](docs/PHONE_TEST_1.0_AR.md).
- **آخر مراجعة مستقلة:** `tests/independent/1.0-cold-review-7b738c0/REVIEW_COMBINED_AR.md` (البناء 28)، وأصلحها البناء 29.
- **قرارات المالك الثابتة:** البوابة (`GATE_LIMIT = 2`) والمقادير اليومية كما هي؛ الجلسة أطول مقبولة؛ مصاحف الأطفال الورقية طبعة ١٤٢١هـ؛ لا حساب شيخ مستقل الآن (الشيخ يحكم من حساب المعلم).
- **قواعد لا تُخالف:**
  - المستودع عام منذ البناء ٣٠ (قرار المالك، 29 نوفمبر 2026): لا أسماء أطفال حقيقية فيه، ولا ملفات صوت من البيت. مفتاح التوقيع الدائم يُنشأ في GitHub ويُحفظ مشفّراً بسر المستودع `ANDROID_KEY_PASSPHRASE` في `native/android/keystore.p12.enc`، والسر لا يمر بأي محادثة.
  - بعد أي تغيير في `dist/`: `npx --yes prettier@3.8.1 --write "dist/*.js"` ثم `python3 scripts/pin_shell.py`.
  - كل بناء يخرج برقم جديد في `native/android/BUILD` و`AndroidManifest.xml` و`dist/sw.js` و`APP_BUILD` في `dist/app.js` وتذييل `dist/index.html` (يفحصها `tests/version.test.cjs`).
  - الاختبارات: `node --test tests/*.test.cjs` تحت UTC وتحت `TZ=Africa/Cairo` وتحت `TZ=Asia/Shanghai` (منطقة خطة اللوحة)، ثم `node tests/browser/sim-12w/run.cjs`، و`node tests/browser/companion/run.cjs` و`node tests/browser/basair/run.cjs` لما يمس الربط بالخادم.
  - نص بصائر (`dist/basair-data.js`) مشفّر ولا يُكتب يدوياً: يبنيه `tools/build_tafsir.mjs` في مستودع لوحة المعلمة من ملفات خاصة خارج المستودعين، ومفتاحه على خادم العائلة.
- **السجلات الأقدم** في `docs/history/`، تاريخ فقط.
