// CVLineo Zero-Cost AI Studio UI Card
// Supports: Improve Bullet, Generate Summary, Tailor to Job (ATS), Translate AR<->EN, Live Voice Mic
// Always shows Before/After Diff + Fact-Guard badge. Never auto-applies.

import {
  buildCvFactDigest,
  createLiveMicDictation,
  getAiConfig,
  runAiAssist,
  saveAiConfig,
} from './ai-studio.js';

const ACTIONS = [
  { id: 'improve_bullet', ar: 'تحسين نقطة خبرة', en: 'Improve bullet' },
  { id: 'generate_summary', ar: 'توليد الملخص المهني', en: 'Generate summary' },
  { id: 'tailor_job', ar: 'مطابقة إعلان وظيفة', en: 'Tailor to job' },
  { id: 'translate', ar: 'ترجمة AR ↔ EN', en: 'Translate AR ↔ EN' },
  { id: 'voice', ar: 'إملاء صوتي حي', en: 'Live voice mic' },
];

export function createAiStudioCard({ h, doc, cv, uiLang, onApplySummary, onApplyBullet }) {
  const ar = uiLang === 'ar';
  const say = (a, e) => (ar ? a : e);
  const locale = cv.locale === 'ar' ? 'ar' : 'en';

  const card = h('section', { class: 'card ai-studio-card', id: 'section-ai' });
  let activeAction = 'improve_bullet';
  let busy = false;
  let lastResult = null;
  let lastError = '';
  let inputText = '';
  let jobText = '';
  let targetLocale = locale === 'ar' ? 'en' : 'ar';
  let selectedBulletRef = null;
  let micState = 'idle';
  let micCtrl = null;
  let settingsOpen = false;

  const bulletsList = [];
  for (const [ei, exp] of (doc.profile?.experience || []).entries()) {
    for (const [bi, b] of (exp.bullets || []).entries()) {
      const txt = String(b.text?.[locale] || b.text?.en || b.text?.ar || '').trim();
      if (txt) {
        bulletsList.push({
          key: `${ei}:${bi}`,
          expIdx: ei,
          bulletIdx: bi,
          bulletObj: b,
          label: `${say('خبرة', 'Exp')} ${ei + 1}.${bi + 1}: ${txt.slice(0, 48)}${txt.length > 48 ? '…' : ''}`,
          text: txt,
        });
      }
    }
  }
  if (bulletsList.length && !inputText) {
    selectedBulletRef = bulletsList[0];
    inputText = bulletsList[0].text;
  }

  function renderBody() {
    const cfg = getAiConfig();
    const tierLabel = cfg.geminiKey
      ? say('Gemini مجاني (مفتاحك الخاص · $0)', 'Free Gemini BYOK · $0')
      : cfg.workerUrl
        ? say('سحابة مجانية + محلي ($0)', 'Free Cloud + Local · $0')
        : say('محرك ذكي محلي غير محدود ($0)', 'Unlimited Local Engine · $0');

    const tabs = h(
      'div',
      { class: 'ai-tabs', role: 'tablist' },
      ...ACTIONS.map((a) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            class: `ai-tab${activeAction === a.id ? ' on' : ''}`,
            'aria-selected': String(activeAction === a.id),
            onclick: () => {
              micCtrl?.stop();
              micState = 'idle';
              activeAction = a.id;
              lastResult = null;
              lastError = '';
              if (a.id === 'generate_summary') {
                inputText = buildCvFactDigest(doc, cv);
              } else if (a.id === 'improve_bullet' && selectedBulletRef) {
                inputText = selectedBulletRef.text;
              } else if (a.id === 'translate') {
                inputText = String(doc.profile?.summary?.[locale] || '').trim() || buildCvFactDigest(doc, cv);
              }
              renderBody();
            },
          },
          say(a.ar, a.en)
        )
      )
    );

    const children = [
      h(
        'div',
        { class: 'ai-head' },
        h('div', {}, h('h2', {}, say('مساعد CVLineo الذكي (مجاني 100%)', 'CVLineo AI Studio (100% Free)')), h('span', { class: 'ai-tier-pill' }, tierLabel)),
        h(
          'button',
          {
            type: 'button',
            class: 'ghost small',
            onclick: () => {
              settingsOpen = !settingsOpen;
              renderBody();
            },
          },
          say('⚙ إعدادات AI المجاني', '⚙ Free AI Setup')
        )
      ),
      tabs,
    ];

    if (settingsOpen) {
      const keyInput = h('input', {
        type: 'password',
        class: 'field-input',
        placeholder: 'AIza... (Google AI Studio Free Key)',
        value: cfg.geminiKey,
        dir: 'ltr',
      });
      const workerInput = h('input', {
        type: 'url',
        class: 'field-input',
        placeholder: 'https://cvlineo-ai-free.<account>.workers.dev',
        value: cfg.workerUrl,
        dir: 'ltr',
      });
      children.push(
        h(
          'div',
          { class: 'ai-settings-box' },
          h(
            'p',
            { class: 'import-hint' },
            say(
              'المساعد المحلي يعمل بلا حدود ومجاناً تماماً ($0). لتفعيل ذكاء Gemini السحابي مجاناً، الصق مفتاحك المجاني من Google AI Studio (يُحفظ في متصفحك فقط ولا يُرسل لأي سيرفر وسيط).',
              'The local smart engine works offline with unlimited free usage ($0). For cloud Gemini AI at $0, paste your free Google AI Studio key (stored locally in your browser only).'
            )
          ),
          h('label', { class: 'field-label' }, say('مفتاح Gemini المجاني (اختياري)', 'Free Gemini API Key (optional)')),
          keyInput,
          h('label', { class: 'field-label' }, say('رابط Cloudflare Worker المجاني (اختياري)', 'Free Cloudflare Worker URL (optional)')),
          workerInput,
          h(
            'div',
            { class: 'version-actions' },
            h(
              'button',
              {
                type: 'button',
                class: 'primary small',
                onclick: () => {
                  saveAiConfig({ geminiKey: keyInput.value, workerUrl: workerInput.value });
                  settingsOpen = false;
                  renderBody();
                },
              },
              say('حفظ الإعدادات محلياً', 'Save locally')
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'ghost small',
                onclick: () => {
                  saveAiConfig({ geminiKey: '', workerUrl: '' });
                  settingsOpen = false;
                  renderBody();
                },
              },
              say('مسح المفاتيح', 'Clear keys')
            )
          )
        )
      );
    }

    if (activeAction === 'voice') {
      const voiceBox = h('textarea', {
        class: 'field-input',
        rows: 4,
        dir: locale === 'ar' ? 'rtl' : 'ltr',
        placeholder: say('اضغط "بدء التسجيل" وتحدث لتسجيل ملخصك أو خبراتك بالصوت…', 'Click "Start mic" and speak your summary or experience…'),
      });
      voiceBox.value = inputText;
      voiceBox.addEventListener('input', () => { inputText = voiceBox.value; });

      const statusLine = h(
        'p',
        { class: 'import-hint', role: 'status' },
        micState === 'listening'
          ? say('🎙️ جاري الاستماع الآن… تحدث بوضوح.', '🎙️ Listening now… speak clearly.')
          : micState === 'unsupported'
            ? say('المتصفح الحالي لا يدعم Web Speech API — يمكنك الكتابة هنا مباشرة.', 'This browser does not support Web Speech API — you can type here directly.')
            : micState === 'denied'
              ? say('تم رفض إذن الميكروفون. اسمح بالمايك من إعدادات المتصفح.', 'Microphone permission denied. Allow mic access in browser settings.')
              : say('يعمل مجاناً عبر ميكروفون المتصفح بدون أي تكلفة أو رفع لخوادم خارجية.', 'Free browser microphone dictation — review every word before applying.')
      );

      children.push(
        h(
          'div',
          { class: 'ai-work-area' },
          voiceBox,
          statusLine,
          h(
            'div',
            { class: 'version-actions' },
            h(
              'button',
              {
                type: 'button',
                class: micState === 'listening' ? 'secondary' : 'primary',
                onclick: () => {
                  if (micState === 'listening') {
                    micCtrl?.stop();
                    micState = 'idle';
                    renderBody();
                    return;
                  }
                  micCtrl = createLiveMicDictation({
                    locale,
                    onFinal: (t) => {
                      inputText = (inputText ? inputText + ' ' : '') + t;
                      voiceBox.value = inputText;
                    },
                    onState: (st) => {
                      micState = st === 'listening' ? 'listening' : st === 'ended' ? 'idle' : st;
                      renderBody();
                    },
                  });
                  micCtrl.start();
                },
              },
              micState === 'listening' ? say('⏹ إيقاف التسجيل', '⏹ Stop mic') : say('🎙️ بدء التسجيل الصوتي', '🎙️ Start live mic')
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'secondary',
                disabled: !inputText.trim(),
                onclick: () => {
                  if (!inputText.trim()) return;
                  const prev = String(doc.profile?.summary?.[locale] || '').trim();
                  onApplySummary?.(locale, prev ? `${prev}\n${inputText.trim()}` : inputText.trim());
                },
              },
              say('إضافة للملخص المهني', 'Append to Summary')
            )
          )
        )
      );
    } else {
      // Bullet selector for improve_bullet
      if (activeAction === 'improve_bullet' && bulletsList.length) {
        const sel = h(
          'select',
          { class: 'field-input' },
          ...bulletsList.map((b) =>
            h('option', { value: b.key, selected: selectedBulletRef?.key === b.key }, b.label)
          )
        );
        sel.addEventListener('change', () => {
          selectedBulletRef = bulletsList.find((b) => b.key === sel.value) || null;
          if (selectedBulletRef) inputText = selectedBulletRef.text;
          renderBody();
        });
        children.push(h('label', { class: 'field-label' }, say('اختر نقطة من خبراتك:', 'Pick an experience bullet:')), sel);
      }

      if (activeAction === 'translate') {
        const dirBtn = h(
          'button',
          {
            type: 'button',
            class: 'ghost small',
            onclick: () => {
              targetLocale = targetLocale === 'ar' ? 'en' : 'ar';
              renderBody();
            },
          },
          targetLocale === 'ar'
            ? say('الهدف: ترجمة إلى العربية ⇄', 'Target: Translate to Arabic ⇄')
            : say('الهدف: ترجمة إلى الإنجليزية ⇄', 'Target: Translate to English ⇄')
        );
        children.push(dirBtn);
      }

      const txtArea = h('textarea', {
        class: 'field-input',
        rows: 3,
        dir: 'auto',
        placeholder:
          activeAction === 'generate_summary'
            ? say('حقائق سيرتك الذاتية (يتم تجميعها تلقائياً)…', 'Your CV facts (auto-collected)…')
            : say('اكتب أو عدّل النص هنا…', 'Enter or edit text here…'),
      });
      txtArea.value = inputText;
      txtArea.addEventListener('input', () => { inputText = txtArea.value; });

      children.push(txtArea);

      if (activeAction === 'tailor_job') {
        const jobArea = h('textarea', {
          class: 'field-input',
          rows: 3,
          dir: 'auto',
          placeholder: say('الصق وصف الوظيفة (Job Description) هنا…', 'Paste the Job Description here…'),
        });
        jobArea.value = jobText;
        jobArea.addEventListener('input', () => { jobText = jobArea.value; });
        children.push(h('label', { class: 'field-label' }, say('وصف الوظيفة:', 'Job Description:')), jobArea);
      }

      const runBtn = h(
        'button',
        {
          type: 'button',
          class: 'primary',
          disabled: busy,
          onclick: async () => {
            if (busy) return;
            busy = true;
            lastError = '';
            renderBody();
            try {
              const res = await runAiAssist({
                action: activeAction,
                locale,
                targetLocale,
                text: inputText || buildCvFactDigest(doc, cv),
                jobText,
                role: String(doc.profile?.personal?.headline?.[locale] || '').trim(),
                privateIdentifiers: [
                  doc.profile?.personal?.fullName?.en,
                  doc.profile?.personal?.fullName?.ar,
                  doc.profile?.personal?.email,
                  doc.profile?.personal?.phone,
                ].filter(Boolean),
              });
              if (!res.ok) lastError = res.error || 'FAILED';
              else lastResult = res;
            } catch (e) {
              lastError = String(e?.message || e);
            } finally {
              busy = false;
              renderBody();
            }
          },
        },
        busy ? say('جاري التحليل…', 'Analyzing…') : say('✨ تشغيل المساعد الذكي', '✨ Run Free AI Assist')
      );

      children.push(h('div', { class: 'version-actions' }, runBtn));

      if (lastError) {
        children.push(
          h(
            'p',
            { class: 'import-hint warn-text', role: 'alert' },
            say(`تعذّر التنفيذ (${lastError}). تأكد من وجود نص واضح بدون أوامر غير مصرح بها.`, `Could not run (${lastError}). Make sure input text is non-empty and valid.`)
          )
        );
      }

      if (lastResult) {
        const fgOk = lastResult.factGuard?.passed !== false;
        children.push(
          h(
            'div',
            { class: 'ai-diff-box' },
            h(
              'div',
              { class: 'ai-diff-head' },
              h('span', { class: `ai-badge ${fgOk ? 'ok' : 'warn'}` }, fgOk ? say('✓ Fact-Guard: حقائق موثقة بدون تلفيق', '✓ Fact-Guard: Verified truthful') : say('! تنبيه Fact-Guard', '! Fact-Guard Notice')),
              h('span', { class: 'ai-badge muted' }, lastResult.provider === 'gemini_free' ? 'Gemini Free' : lastResult.provider === 'workers_ai' ? 'Workers AI Free' : say('محلي مجاني', 'Local Free'))
            ),
            h('div', { class: 'ai-diff-grid' },
              h('div', { class: 'ai-diff-col before' }, h('strong', {}, say('قبل', 'Before')), h('p', { dir: 'auto' }, lastResult.original)),
              h('div', { class: 'ai-diff-col after' }, h('strong', {}, say('الاقتراح (بعد)', 'Suggestion (After)')), h('p', { dir: 'auto' }, lastResult.suggestion))
            ),
            h(
              'div',
              { class: 'version-actions' },
              activeAction === 'improve_bullet' && selectedBulletRef
                ? h(
                    'button',
                    {
                      type: 'button',
                      class: 'primary small',
                      onclick: () => {
                        onApplyBullet?.(selectedBulletRef.expIdx, selectedBulletRef.bulletIdx, locale, lastResult.suggestion);
                        lastResult = null;
                      },
                    },
                    say('تطبيق على نقطة الخبرة', 'Apply to Bullet')
                  )
                : null,
              ['generate_summary', 'tailor_job', 'translate'].includes(activeAction)
                ? h(
                    'button',
                    {
                      type: 'button',
                      class: 'primary small',
                      onclick: () => {
                        const destLoc = activeAction === 'translate' ? targetLocale : locale;
                        onApplySummary?.(destLoc, lastResult.suggestion);
                        lastResult = null;
                      },
                    },
                    activeAction === 'translate'
                      ? say(`تطبيق في ملخص (${targetLocale.toUpperCase()})`, `Apply to ${targetLocale.toUpperCase()} Summary`)
                      : say('تطبيق على الملخص المهني', 'Apply to Summary')
                  )
                : null,
              h(
                'button',
                {
                  type: 'button',
                  class: 'secondary small',
                  onclick: async () => {
                    try { await navigator.clipboard.writeText(lastResult.suggestion); } catch {}
                  },
                },
                say('نسخ النص', 'Copy')
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'ghost small',
                  onclick: () => { lastResult = null; renderBody(); },
                },
                say('تجاهل', 'Dismiss')
              )
            )
          )
        );
      }
    }

    card.replaceChildren(...children);
  }

  renderBody();
  return card;
}
