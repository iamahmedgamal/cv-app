CVLineo — أحدث تجربة ويب محلية خاصة — 28 ديسمبر 2026
=================================================
المصدر: cd9f71242f81d71904cd97f49393217f025eac2b
https://github.com/iamahmedgamal/cv-app/commit/cd9f71242f81d71904cd97f49393217f025eac2b

1) فك ضغط الملف بالكامل في فولدر جديد (لا تستبدل أي نسخة قديمة).
2) افتح START-CVLINEO-OFFLINE.cmd. يحتاج Node.js 20 أو أحدث موجود بالفعل.
3) سيفتح CVLineo نسخة عربية تجريبية على 127.0.0.1:4179 فقط.
   يمكنك أيضًا فتح http://127.0.0.1:4179/app.html?lang=en في نافذة خاصة جديدة لنسخة إنجليزية.
4) لا تسجّل الدخول إلى Google. حساب المثال محلي وهمي، لا توجد خدمة Google أو مزامنة حقيقية.
5) لإغلاق السيرفر اضغط Ctrl+C في نافذة الأمر. لا توجد خدمات عامة أو عمليات نشر.

التجربة تحتوي على:
- محرر وعرض CV وقوالب، ومعاينة PDF محلية، وتعديلات الواجهة الحديثة.
- نص تجريبي ثنائي اللغة ومثال خبرة، وتصحيح تذييل الصفحات، ومسودة خطاب التقديم المحلية.
- مراجعة وإضافة النص المكتوب إلى النبذة بعد التأكيد؛ الميكروفون معطّل.
- تجربة مراجعة خطاب التقديم عبر إعادة تشغيل نتيجتين وهميتين محفوظتين محليًا؛ ليست AI حقيقية.
  لا خصم ولا اشتراك أو دفع. حصة المثال مؤقتة وتبدأ من جديد عند إعادة التحميل.
- في Cover Letter: اضغط تحقق من إتاحة المثال، واختر النبذة ومثال الخبرة. اكتب كل متطلب في سطر:
  إدخال طلبات الشراء
  اعتماد المدفوعات
  ثم راجع الموافقة، اطلب المعاينة، أكد ظهورها، وبعدها اعتمدها إذا أردت.
  English sample: purchase order entry / payment approval (separate lines).
  لا تغيّر الحقائق قبل تجربة إعادة التشغيل؛ الأمثلة الأخرى ستُرفض لأن الخدمة محلية محدودة.
- نسخة الاختبار لا ترسل أي شيء لخادم خارجي، ولا تُستخدم للإنتاج أو سير ذاتية حقيقية.
- حفظ التغييرات على نفس المتصفح فقط. لا تحذف بيانات موقع محلي قديم ولا تستورد نسخة شخصية.

ENGLISH
Extract into a new folder and run START-CVLINEO-OFFLINE.cmd (existing Node.js >=20 needed).
If the browser does not open, use http://127.0.0.1:4179/app.html?lang=ar or ?lang=en.
Use a fresh private Chromium/Edge window for the other language's untouched preset.
This is a private fictional fixture review, not real OAuth, sync, production AI, billing, or a deployable release.
The downloadable site uses a local fake account, no remote account/billing/provider configuration, and a two-fixture replay executed in memory by the browser. It never accepts arbitrary data as AI evidence.
The local-only HTTP server binds 127.0.0.1:4179 and sets restrictive CSP (self-only connections) and microphone/camera disabled. The local Typst renderer requires eval in the offline fixture CSP; do NOT host this fixture publicly.
 
Build and verification: exact reviewed source Web npm test and explicitly disabled target npm build passed, followed by a fixture-only Vite transform (BUILD/build-fictional-review.mjs, copy into exact source web/scripts to reproduce after npm ci and disabled-target build). The fixture-only test runner is in BUILD/test-offline-review.mjs (same source web/scripts directory; adjust local Chromium path if needed). QA/results.json records real Chromium Arabic 390px and English 1440px cases: preview canvas rendered, explicit cover preview/ACK/apply, manual transcript append confirmed, 0 external requests and 0 page errors. No provider requests, Google credentials or account profile were used.
