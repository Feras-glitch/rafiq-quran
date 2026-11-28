# Android test edition 0.4

Local HTML/CSS/JS, Uthmani text and font are embedded in the APK. Text and student
records do not require first-run internet. Audio is streamed/downloaded on demand
from EveryAyah or imported as a .rqaudio package. No recordings are sent automatically.

Requires Android 8+ (API 26) with a current Android System WebView. Tested only by
compilation, packaging, signature and asset verification; no emulator/device run.

Permissions: INTERNET; RECORD_AUDIO only after runtime permission and a same-origin
WebView audio capture request. No camera, contacts, notifications or broad storage
permissions. File import/export uses Android's document picker, not filesystem access.

Local assets are served from a reserved HTTPS origin inside WebView; no remote HTML
is loaded into its native bridge. An explicit asset allowlist and CSP prevent frames,
remote scripts, file URL access, cleartext traffic and untrusted navigation. External
browser links are limited to known source sites. The bridge exposes bounded file
saving, printing and allowlisted link opening. This is not an audited security boundary.

Exports: use "حفظ في ملفات الهاتف" (up to 24 MiB for the test build), then attach the
saved file in email or WhatsApp yourself. The ordinary browser Blob download link may
not be handled by WebView. PDF certificates use the Android print dialog.

The signing certificate is a development identity, not a verified publisher or Play
release certificate. Keep its PKCS12 checkpoint outside Git to preserve update
compatibility. Android's standard public test-key password is used; production signing
must replace it after preparing a release and migration plan.

Build with `scripts/build_android.py` and explicitly supplied SDK, compiler and signing
paths. Platform 35 r02 and build-tools 35.0.0 downloaded from Google's SDK repository;
SHA-1 checksums were compared to its signed-transport repository metadata. ECJ 3.37.0
is the Eclipse Java compiler from Maven Central. Native wrapper requires no runtime
third-party libraries. The Android platform's lambda stubs are used only for compilation.

0.4: child preview/retry/approval and centralized microphone/playback ownership. Pending native microphone requests are denied after recording cancellation. Device QA remains pending.

Version 0.5-test (versionCode 5) includes the four-step child journey, two strengths and one next step, teacher audio attachment and same-task attempt comparison. Same application ID and development certificate allow an in-place test update. Device testing remains pending.

Version 0.6-test (versionCode 6) bundles the fixed 1421H line metadata, QPC Hafs word text and unmodified KFGQPC Hafs 0.18 font, with per-student quotas and range snapshots. Sources and limitations are documented in the app; not KFGQPC-endorsed.

Version 0.7-test (versionCode 7) adds guided teacher-scheduled revision with immutable passage references, draft recovery, pending-feedback cards and no change to the daily new-learning cursor. Built with the same application ID and development certificate. Physical-device QA remains pending.

Version 0.8-test (versionCode 8) adds the offline adaptive-v1 spaced retrieval scheduler, recall-before-correction review flow, optional child recall report, teacher overrides and per-student daily review limits. Same application ID and signing certificate; device validation remains pending.

Version 0.9-test (versionCode 9) adds cumulative age lanes, source-line workload budgets, seven-day tentative allocation and 7/30-day review-attempt coverage. Same application ID and signing certificate. Physical-device testing remains pending.
