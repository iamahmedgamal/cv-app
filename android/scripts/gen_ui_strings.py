#!/usr/bin/env python3
"""NOT A CHECK, AND NOT THE SOURCE OF TRUTH.

app/src/main/assets/ui/{en,ar}.json are the source: they hold every key the app ships, including copy that was
corrected after this file was last touched. This is the one-shot bootstrap that wrote the first version of those
catalogs when the app joined the repo, and it has not been kept in step with them since - run it and it deletes
every key it does not know about.

So it writes nothing unless you pass --write, and without the flag it tells you exactly what --write would destroy.
If a key needs to exist in the catalogs, add it to the asset file. Do not regenerate from here.

Usage: scripts/gen_ui_strings.py            # report what would change; write nothing
       scripts/gen_ui_strings.py --write    # overwrite both catalogs (destructive)
"""
import json, os, sys
S = {}
def a(key, en, ar): S[key] = (en, ar)
a('ui.common.back','Back','رجوع'); a('ui.common.cancel','Cancel','إلغاء'); a('ui.common.create','Create','إنشاء')
a('ui.common.delete','Delete','حذف'); a('ui.common.none','None','بدون'); a('ui.common.more','More','المزيد')
a('ui.save.saving','Saving…','جارٍ الحفظ…'); a('ui.save.saved','Saved','تم الحفظ'); a('ui.save.failed','Could not save','تعذّر الحفظ')
a('ui.home.title','My CVs','سيرتي الذاتية'); a('ui.home.firstCvName','My CV','سيرتي الذاتية')
a('ui.home.profileCard','My profile','ملفي الشخصي'); a('ui.home.profileHint','Write your details once. Every CV uses them.','اكتب بياناتك مرة واحدة وتستخدمها كل سيرة ذاتية.')
a('ui.home.editProfile','Edit profile','تعديل الملف الشخصي'); a('ui.home.cvMeta','{0} · template {1}','{0} · القالب {1}')
a('ui.home.open','Open','فتح'); a('ui.home.duplicate','Duplicate','نسخ'); a('ui.home.copyName','{0} (copy)','{0} (نسخة)')
a('ui.home.delete','Delete CV','حذف السيرة'); a('ui.home.deleteTitle','Delete this CV?','حذف هذه السيرة؟')
a('ui.home.deleteBody','Your profile is kept. Only this CV view is removed.','يبقى ملفك الشخصي كما هو، وتُحذف هذه السيرة فقط.')
a('ui.home.newCv','New CV','سيرة جديدة'); a('ui.home.import','Import an existing CV','استيراد سيرة موجودة')
a('ui.home.coverLetters','Cover letters','خطابات التقديم'); a('ui.home.website','Use on the website','استخدمها على الموقع')
a('ui.home.cvName','CV name','اسم السيرة'); a('ui.home.cvLanguage','CV language','لغة السيرة')
a('ui.profile.title','My profile','ملفي الشخصي'); a('ui.profile.intro','These details are the source for all your CVs. Choose what each CV shows later.','هذه البيانات مصدر كل سيرك الذاتية. تختار ما تعرضه كل سيرة لاحقًا.')
a('ui.profile.personal','Personal details','البيانات الشخصية'); a('ui.profile.writingIn','Writing in','الكتابة بلغة')
a('ui.profile.sensitiveHint','Sensitive details (photo, birth date, marital and military status, nationality) stay hidden in a CV until you turn them on.','البيانات الحساسة (الصورة وتاريخ الميلاد والحالة الاجتماعية والعسكرية والجنسية) تبقى مخفية في السيرة حتى تُظهرها أنت.')
a('ui.profile.choosePhoto','Choose photo','اختيار صورة'); a('ui.profile.removePhoto','Remove photo','إزالة الصورة')
a('ui.profile.customSection','Custom section','قسم مخصص'); a('ui.profile.untitled','Untitled','بدون عنوان')
a('ui.profile.addItem','Add','إضافة'); a('ui.profile.addBullet','Add bullet','إضافة نقطة')
a('ui.profile.summaryHint','Write only your own words. Nothing is translated or filled in for you.','اكتب بكلماتك أنت. لا نترجم ولا نضيف أي نص نيابةً عنك.')
a('ui.import.replaceTitle','Replace your current profile?','استبدال ملفك الحالي؟'); a('ui.import.replaceBody','Your profile already has details. Importing replaces them with the imported ones. A version of each CV is saved first, and you can undo.','ملفك الشخصي فيه بيانات بالفعل. الاستيراد يستبدلها بالبيانات المستوردة. تُحفظ نسخة من كل سيرة أولًا ويمكنك التراجع.'); a('ui.import.replace','Replace','استبدال'); a('ui.import.keepCurrent','Keep current','إبقاء الحالي'); a('ui.suggest.label','Suggestions (tap to use)','اقتراحات (اضغط للاستخدام)'); a('ui.field.photo','Photo','الصورة'); a('ui.field.bullet','Bullet','نقطة')
a('ui.field.fullName','Full name','الاسم الكامل'); a('ui.field.headline','Headline','المسمى المهني'); a('ui.field.email','Email','البريد الإلكتروني')
a('ui.field.phone','Phone','الهاتف'); a('ui.field.city','City','المدينة'); a('ui.field.country','Country','الدولة'); a('ui.field.address','Address','العنوان')
a('ui.field.birthDate','Birth date (YYYY-MM-DD)','تاريخ الميلاد (YYYY-MM-DD)'); a('ui.field.nationality','Nationality','الجنسية')
a('ui.field.maritalStatus','Marital status','الحالة الاجتماعية'); a('ui.field.militaryStatus','Military status','الموقف من التجنيد')
a('ui.field.drivingLicense','Driving licence','رخصة القيادة')
a('ui.field.title','Job title','المسمى الوظيفي'); a('ui.field.company','Company','الشركة'); a('ui.field.location','Location','المكان')
a('ui.field.start','Start (YYYY-MM)','البداية (YYYY-MM)'); a('ui.field.end','End (YYYY-MM)','النهاية (YYYY-MM)')
a('ui.field.degree','Degree','الدرجة العلمية'); a('ui.field.field','Field of study','التخصص'); a('ui.field.school','School','الجامعة أو المعهد')
a('ui.field.grade','Grade','التقدير'); a('ui.field.details','Details','تفاصيل'); a('ui.field.name','Name','الاسم'); a('ui.field.level','Level','المستوى')
a('ui.field.cefr','CEFR level','مستوى CEFR'); a('ui.field.issuer','Issuer','الجهة المانحة'); a('ui.field.date','Date (YYYY-MM)','التاريخ (YYYY-MM)')
a('ui.field.url','Link','الرابط'); a('ui.field.description','Description','الوصف'); a('ui.field.provider','Provider','الجهة'); a('ui.field.role','Role','الدور')
a('ui.field.contact','Contact','وسيلة التواصل'); a('ui.field.heading','Heading','العنوان'); a('ui.field.body','Text','النص')
a('ui.field.monthHint','Year and month, like 2022-01','السنة والشهر مثل 2022-01'); a('ui.field.monthHintPresent','Leave empty if you still work here','اتركه فارغًا إن كنت مستمرًا حتى الآن')
a('ui.level.expert','Expert','خبير')
a('ui.cv.tabPreview','Preview','معاينة'); a('ui.cv.tabContent','Content','المحتوى'); a('ui.cv.tabDesign','Design','التصميم')
a('ui.cv.warnings','{n, plural, one {# note about missing text} other {# notes about missing text}}','{n, plural, one {ملاحظة عن نص ناقص} other {# ملاحظات عن نص ناقص}}')
a('ui.cv.shown','shown','ظاهر'); a('ui.cv.hidden','hidden','مخفي'); a('ui.cv.sensitive','sensitive','حساس')
a('ui.cv.eyeHint','The eye decides what this CV shows. Hidden details are removed from the PDF.','العين تحدد ما تعرضه هذه السيرة. التفاصيل المخفية تُحذف من ملف PDF.')
a('ui.cv.sectionsHint','Hold the handle and drag, or use the arrows, to reorder sections.','اضغط مطولًا على المقبض واسحب، أو استخدم الأسهم، لترتيب الأقسام.')
a('ui.cv.dragHandle','Drag to reorder','اسحب لإعادة الترتيب'); a('ui.cv.moveUp','Move {0} up','نقل {0} للأعلى'); a('ui.cv.moveDown','Move {0} down','نقل {0} للأسفل')
a('ui.cv.showItems','Choose items','اختيار العناصر'); a('ui.cv.hideItems','Close items','إغلاق العناصر'); a('ui.cv.sectionTitle','Section title in this CV','عنوان القسم في هذه السيرة')
a('ui.cv.display.date','Full date','التاريخ كاملًا'); a('ui.cv.display.year','Year only','السنة فقط'); a('ui.cv.display.age','Age','العمر')
a('ui.cv.display.label','Word','كلمة'); a('ui.cv.display.cefr','CEFR','CEFR'); a('ui.cv.display.hidden','Hidden','مخفي')
a('ui.cv.template','Template','القالب'); a('ui.template.clean-1','Clean','نظيف'); a('ui.template.classic-1','Classic','كلاسيكي'); a('ui.template.compact-1','Compact','مضغوط')
# Look names for families 2 and 3 (app-side until the architect blesses catalog keys). The picker shows them when the
# bundled template declares the look; the key falls back to <<ui.template.<id>>> if a look lands before its label does.
a('ui.template.band-1','Band','شريط'); a('ui.template.bandcolour-1','Band Colour','شريط ملوّن')
a('ui.template.twotone-1','Two-tone','بلونين'); a('ui.template.creative-1','Creative','إبداعي')
a('ui.template.organised-1','Organised','منظّم'); a('ui.template.sidebar-1','Sidebar','شريط جانبي')
a('ui.template.sidebarcolour-1','Sidebar Colour','جانبي ملوّن')
# Family-1 looks already declared by template 702fbc2c1abc (app-side until the architect blesses catalog keys).
a('ui.template.minimal-1','Minimal','بسيط'); a('ui.template.executive-1','Executive','تنفيذي')
a('ui.template.boldheaders-1','Bold Headers','عناوين عريضة'); a('ui.template.magazine-1','Magazine','مجلة')
a('ui.template.cards-1','Cards','بطاقات'); a('ui.template.marker-1','Marker','تحديد')
a('ui.template.framed-1','Framed','مؤطّر'); a('ui.template.timeline-1','Timeline','خط زمني'); a('ui.template.tabular-1','Tabular','جدولي')
# Family headings for the look picker (families come from tokens.templates.items.<id>.family) + the honesty note.
a('ui.template.family.single','Single column','عمود واحد'); a('ui.template.family.centred','Centred','متوسّط')
a('ui.template.family.organised','Organised','منظّم'); a('ui.template.family.panel','Panel','لوحة')
a('ui.template.family.band','Band','شريط'); a('ui.template.family.sidebar','Sidebar','شريط جانبي')
a('ui.template.family.timeline','Timeline','خط زمني'); a('ui.template.family.other','Other','أخرى')
a('ui.cv.templateSketch','A quick sketch of your CV in each look. The exported PDF comes from the print engine and can differ.','رسم تقريبي لسيرتك بكل قالب. ملف PDF النهائي يأتي من محرك الطباعة وقد يختلف.')
a('ui.cv.preset','Preset','الإعداد الجاهز'); a('ui.cv.presetHint','A preset sets which personal details show. You can change each one afterwards.','الإعداد الجاهز يحدد البيانات الشخصية الظاهرة، ويمكنك تغيير كل واحدة بعدها.')
a('ui.preset.fresh-graduate','Fresh graduate','حديث التخرج'); a('ui.preset.experienced','Experienced','ذو خبرة'); a('ui.preset.service-worker','Service worker','عمالة وخدمات')
a('ui.preset.international','International','دولي'); a('ui.preset.no-personal-data','No personal data','بدون بيانات شخصية'); a('ui.preset.custom','Custom','مخصص')
a('ui.cv.language','CV language','لغة السيرة'); a('ui.cv.languageHint','Your text is never translated for you. Missing text stays empty.','لا نترجم نصك تلقائيًا. النص الناقص يبقى فارغًا.')
a('ui.cv.page','Page size','حجم الصفحة'); a('ui.cv.margins','Margins','الهوامش'); a('ui.margins.compact','Compact','ضيقة'); a('ui.margins.normal','Normal','عادية'); a('ui.margins.relaxed','Relaxed','واسعة')
a('ui.cv.dateFormat','Date format','شكل التاريخ'); a('ui.cv.digits','Digits','الأرقام'); a('ui.cv.fontSize','Text size','حجم الخط')
a('ui.cv.photoShape','Photo shape','شكل الصورة'); a('ui.cv.round','Round','دائرية'); a('ui.cv.square','Square','مربعة'); a('ui.cv.accent','Accent colour','لون التمييز')
a('ui.export.title','Export','التصدير'); a('ui.export.savePdf','Save as PDF','حفظ كملف PDF'); a('ui.export.share','Share','مشاركة')
a('ui.export.saved','Saved.','تم الحفظ.'); a('ui.export.failed','Something went wrong. Nothing was changed.','حدث خطأ. لم يتغير شيء.')
a('ui.export.engineUnavailable','PDF export is unavailable because the PDF engine failed its integrity check. You can still write and save your CV. Reinstall the app to fix this.','تصدير PDF غير متاح لأن محرك PDF فشل في فحص السلامة. يمكنك متابعة كتابة سيرتك الذاتية وحفظها. أعد تثبيت التطبيق لحل المشكلة.')
a('ui.versions.title','Earlier versions','النسخ السابقة'); a('ui.versions.hint','The last 10 versions of this CV are kept on this phone.','نحتفظ بآخر 10 نسخ من هذه السيرة على هاتفك.')
a('ui.versions.empty','No earlier versions yet.','لا توجد نسخ سابقة بعد.'); a('ui.versions.restore','Restore this version','استعادة هذه النسخة')
a('ui.settings.title','Settings','الإعدادات'); a('ui.settings.language','App language','لغة التطبيق'); a('ui.settings.theme','Appearance','المظهر')
a('ui.theme.system','System','حسب النظام'); a('ui.theme.light','Light','فاتح'); a('ui.theme.dark','Dark','داكن')
a('ui.backup.title','Backup and restore','النسخ الاحتياطي والاستعادة'); a('ui.backup.hint','Save everything (profile, CVs, versions) in one file. Keep it anywhere you like. Nothing is uploaded.','احفظ كل شيء (الملف الشخصي والسير والنسخ) في ملف واحد وخزّنه أينما تشاء. لا يُرفع أي شيء.')
a('ui.backup.export','Save a backup file','حفظ ملف نسخة احتياطية'); a('ui.backup.restore','Restore from a backup file','استعادة من ملف نسخة احتياطية')
a('ui.backup.restoreWarning','Restoring replaces what is on this phone now.','الاستعادة تستبدل ما هو موجود على هذا الهاتف الآن.')
a('ui.backup.exported','Backup saved.','تم حفظ النسخة الاحتياطية.'); a('ui.backup.restored','Restored.','تمت الاستعادة.')
a('ui.backup.error.not_a_backup','This file is not a backup from this app.','هذا الملف ليس نسخة احتياطية من هذا التطبيق.')
a('ui.backup.error.newer_version','This backup was made by a newer version of the app.','هذه النسخة أُنشئت بإصدار أحدث من التطبيق.')
a('ui.backup.error.corrupt','This backup file is damaged. Nothing was changed.','ملف النسخة تالف. لم يتغير شيء.')
a('ui.privacy.title','Privacy','الخصوصية')
a('ui.privacy.p1','Your CV data stays on this phone. There is no account and no sign-up.','بيانات سيرتك تبقى على هذا الهاتف. لا يوجد حساب ولا تسجيل.')
a('ui.privacy.p2','This app has no internet permission, no ads and no analytics.','هذا التطبيق بلا إذن إنترنت ولا إعلانات ولا تحليلات.')
a('ui.privacy.p3','Details you hide in a CV are removed from the PDF completely, not just covered.','التفاصيل التي تخفيها في السيرة تُحذف من ملف PDF تمامًا وليست مغطاة فقط.')
a('ui.privacy.p4','You can delete everything by clearing the app data or uninstalling.','يمكنك حذف كل شيء بمسح بيانات التطبيق أو إلغاء تثبيته.')
a('ui.about.title','About','عن التطبيق'); a('ui.about.p1','A free CV maker for Arabic and English. No account, no payment.','صانع سيرة ذاتية مجاني بالعربية والإنجليزية. بلا حساب وبلا دفع.')
a('ui.about.p2','Local test build. Not a store release.','نسخة تجريبية محلية وليست إصدارًا للمتجر.')
a('ui.cover.title','Cover letters','خطابات التقديم'); a('ui.cover.hint','Write letters in any language and share the text. They stay on this phone.','اكتب خطاباتك بأي لغة وشارك النص. تبقى على هذا الهاتف.')
a('ui.cover.new','New letter','خطاب جديد'); a('ui.cover.defaultTitle','Cover letter','خطاب تقديم'); a('ui.cover.name','Title','العنوان'); a('ui.cover.body','Letter','الخطاب'); a('ui.cover.share','Share text','مشاركة النص')
a('ui.website.title','Use on the website','استخدمها على الموقع'); a('ui.website.body','Open the website on a computer to edit with a bigger screen. Your backup file moves your data across.','افتح الموقع على الكمبيوتر للتعديل على شاشة أكبر. ملف النسخة الاحتياطية ينقل بياناتك.')
a('ui.website.qrLabel','QR code for the website address','رمز QR لعنوان الموقع'); a('ui.website.placeholderNote','The address is a placeholder until the website is live.','العنوان مؤقت إلى أن يعمل الموقع.'); a('ui.website.share','Share the address','مشاركة العنوان')
a('ui.import.notReady','Importing an existing CV is not connected in this build yet.','استيراد سيرة موجودة غير مربوط في هذه النسخة بعد.'); a('ui.import.privacy','When it arrives, files are read on your phone only.','عند توفره تُقرأ الملفات على هاتفك فقط.')
write = '--write' in sys.argv[1:]
for lang, i in (('en',0),('ar',1)):
    d = {k: v[i] for k, v in S.items()}
    path = f'app/src/main/assets/ui/{lang}.json'
    if not write:
        have = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
        lost = [k for k in have if k not in d]
        added = [k for k in d if k not in have]
        print(f'{lang}: {len(d)} keys here, {len(have)} in the asset; --write would delete {len(lost)} and add {len(added)}')
        for k in lost[:10]: print('   would delete', k)
        if len(lost) > 10: print(f'   ... and {len(lost)-10} more')
        continue
    os.makedirs('app/src/main/assets/ui', exist_ok=True)
    json.dump(d, open(path,'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'{lang}: {len(d)} keys written')
if not write: print('nothing written: the assets are the source of truth; pass --write to overwrite them anyway')