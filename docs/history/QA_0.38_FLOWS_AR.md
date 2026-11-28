# مسارات المتصفح الحقيقية لـ0.38

يجري كل مسار في Chromium (Playwright) على الواجهة نفسها، بقاعدة IndexedDB حقيقية، وبحساب أسرة جديد مشفّر أُنشئ من شاشة «مستخدم جديد» (`mkbase.py`)، وبميكروفون وهمي. طلبات الصوت إلى everyayah وmp3quran وhuggingface يخدمها ملف mp3 محلي قصير، لأن الشبكة محجوبة في بيئة الفحص. التشغيل: `python3 -m http.server 8820` داخل dist، ثم `python3 mkbase.py`، ثم `python3 flows.py <المسار>`.

## تلقين بصوت «دورك» مسجّل — 6 من 6

- ✓ recorded turn-repeat voice
- ✓ voice cue played during talqin
- ✓ talqin continued past the first repeat turn (queue alive)
- ✓ stopping in ayah 2 leaves a resume point at the start of ayah 2
- ✓ resume button offered
- ✓ resume restarts at ayah 2

## نسخ واستعادة مع أصوات البيت — 7 من 7

- ✓ recorded home voice
- ✓ full backup carries the voice
- ✓ voice deleted locally
- ✓ restore preview counts the voice
- ✓ voice is back after restore without reload
- ✓ voice persists across reload (encrypted store)
- ✓ restored voice decodes and is playable

## صف تالف من كل نوع — 9 من 9

- ✓ login still works with a damaged voice, event and (if any) draft row
- ✓ other voice survives a damaged voice row
- ✓ damaged voice row only silences itself
- ✓ the damaged recording fails alone with a message; the other one still opens
- ✓ ciphertext row still present in the events store
- ✓ damaged recording does not hide the others from the child history
- ✓ a full backup still builds, leaving out only the damaged recording
- ✓ the family is told one recording was left out and was not deleted
- ✓ damaged security-v1: startup ends with a readable message within 8 s (no endless spinner)

## تنزيل مع البسملة ثم تلقين دون اتصال — 4 من 4

- ✓ basmala clip stored for both talqin sheikhs
- ✓ basmala fetched from surah 1 url
- ✓ offline talqin of a downloaded portion plays (basmala included)
- ✓ offline talqin of a missing portion shows the «الشيخ لم يصل بعد» card with two choices

## يوم خفيف ينتهي بتسجيل محفوظ — 4 من 4

- ✓ light day active and plans one ayah/unit
- ✓ reached the record step
- ✓ light-day recording saved as a submission with quota ayah
- ✓ no «مرجع السطور غير صالح» error

ما لا تغطيه هذه المسارات: الهاتف الحقيقي، وصوت الشيخ الحقيقي ومدته، والأجهزة الضعيفة.
