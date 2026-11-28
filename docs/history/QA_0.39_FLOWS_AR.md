# مسارات المتصفح الحقيقية لـ0.39

الطريقة هي نفسها في 0.38 (`QA_0.38_FLOWS_AR.md`): Chromium، وIndexedDB حقيقي، وحساب أسرة مشفّر جديد، وميكروفون وهمي، وصوت خارجي يخدمه ملف محلي. الأيام محاكاة بساعة Playwright (`page.clock`). سكربتات 0.39 في `tests/browser/flows-0.39/flows39.py`.
المجموع: 50 من 50.


## المراجعة الباردة في اليوم التالي (0.39) — 7 من 7

- ✓ day 1: new portion recorded through the lesson
- ✓ the new-material recording is corrected practice, not cold
- ✓ day 2: review board offers «أسمّع من حفظي» with the minutes plan
- ✓ the review opens on the cold recital: no mushaf text, no sheikh audio, record button
- ✓ the cold recording is saved as cold-recall evidence for the review
- ✓ after saving, «أتحقّق مع الشيخ» shows the mushaf and the sheikh
- ✓ the evening «تسميع» in the day rhythm is done by the cold recital

## حكم الأسرة ثم تسميع السورة كاملة ثم الشهادة (0.39) — 10 من 10

- ✓ day 1: Al-Ikhlas portion recorded
- ✓ family sees the three father-teacher buttons
- ✓ the unsigned family judgement counts in this account
- ✓ portions covered and approved make the surah «ready», not certified
- ✓ the child is invited to recite Al-Ikhlas whole
- ✓ the recital opens cold, as «السورة كاملة»
- ✓ the whole-surah recital is saved: purpose surah-recital, quota surah, cold
- ✓ home no longer hijacked by the recital after saving; it waits for the adult
- ✓ the approved whole recital certifies the surah, by the family
- ✓ the certificate says it was recited whole and heard at home

## المراجعة بالدقائق (0.39) — 3 من 3

- ✓ adult panel sets review in minutes (default 10 for an 8-year-old)
- ✓ changing it to 20 minutes changes the plan
- ✓ no old «الحد اليومي لمقاطع المراجعة» control remains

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

ما لا تغطيه هذه المسارات: الهاتف، وطفل حقيقي، ومرور أيام فعلي، وحساب معلم يستقبل تسميعًا باردًا عبر حزمة تبادل.
