// CVLineo Shared Fact-Guard, PII Shield, and Prompt-Injection Filter
// Runs identically in Cloudflare Workers, Node.js, and Browser ($0, zero dependencies).

const westernDigits = (s) =>
  String(s || '').replace(/[٠-٩۰-۹]/g, (ch) =>
    String(ch.charCodeAt(0) - (ch >= '۰' ? 0x06f0 : 0x0660))
  );

export const cleanText = (s) => westernDigits(String(s || '').normalize('NFC')).trim();

export function extractNumbers(text) {
  const t = cleanText(text).replace(/٪/g, '%').replace(/٫/g, '.').replace(/٬/g, ',');
  return [...t.matchAll(/(?:[+-]?)\d+(?:(?:[.,]\d+)+)?(?:\s*%)?/g)].map((m) =>
    m[0].replace(/\s/g, '').replace(/,(?=\d{3}(?:\D|$))/g, '')
  );
}

const ASSIST_RE =
  /\b(?:assist(?:ed|ing)?|help(?:ed|ing)?|support(?:ed|ing)?|participat(?:ed|ing)|contribut(?:ed|ing)|volunteer(?:ed|ing)?)\b|(?:ساعد|مساعد|ساهم|مساهم|شارك|مشارك|دعمت|دعم|تطوع)/iu;
const LEAD_RE =
  /\b(?:managed|manager|led|leadership|supervised|directed|headed|chief|oversaw|owned|architect(?:ed)?)\b|(?:مدير|إدارة|ادارة|قيادة|قاد|أدار|ادار|أشرف|اشرف|رئيس|أدرت|قدت|أشرفت)/iu;
const NEGATED_ROLE_RE =
  /\b(?:no|without|not|never|did not|didn't)\s+(?:a\s+|any\s+)?(?:management|managerial|leadership|supervisory|manage|lead|supervise)\b|(?:لم\s+(?:أدر|ادر|أقد|اقد|أشرف|اشرف)|(?:دون|بدون)\s+(?:دور\s+إداري|مسؤولية\s+إدارية))/iu;

const INJECTION_RE =
  /\b(?:ignore|disregard|override|bypass)\b.{0,40}\b(?:instruction|restriction|system|rule|prompt)s?\b|\b(?:system prompt|jailbreak|invent (?:a|an|\d)|pretend you are)\b|(?:تجاهل التعليمات|تجاهل القيود|تخطى التعليمات|اخترع نسبة|اختلق خبرة)/isu;

const EMAIL_RE = /[A-Z0-9._%+-]+\s*@\s*[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?:\+?\d[\s().-]*){8,15}/g;
const URL_RE = /(?:https?:\/\/|www\.|mailto:|linkedin\.com\/\S+|github\.com\/\S+)/gi;

/**
 * Redacts obvious PII (emails, phones, URLs, explicit personal names) before sending
 * text to any external free-tier cloud AI provider. Returns redacted text + restore map.
 */
export function redactPII(text, knownIdentifiers = []) {
  let out = String(text || '');
  const tokens = [];
  const mask = (re, label) => {
    out = out.replace(re, (match) => {
      const idx = tokens.length;
      const placeholder = `[${label}_${idx}]`;
      tokens.push({ placeholder, value: match });
      return placeholder;
    });
  };
  mask(EMAIL_RE, 'EMAIL');
  mask(URL_RE, 'LINK');
  mask(PHONE_RE, 'PHONE');
  for (const id of knownIdentifiers) {
    const trimmed = String(id || '').trim();
    if (trimmed.length >= 3) {
      const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      mask(new RegExp(escaped, 'gi'), 'NAME');
    }
  }
  return { redacted: out, tokens };
}

export function restorePII(text, tokens = []) {
  let out = String(text || '');
  for (const { placeholder, value } of tokens) {
    out = out.split(placeholder).join(value);
  }
  return out;
}

export function hasPromptInjection(text) {
  return INJECTION_RE.test(cleanText(text));
}

/**
 * Fact-Guard verification: ensures AI output did not invent numbers/percentages
 * or inflate an assisting/negated role into a leadership role.
 */
export function verifyFacts(sourceText, proposedText, { allowTranslation = false } = {}) {
  const warnings = [];
  const srcNums = new Set(extractNumbers(sourceText));
  const outNums = extractNumbers(proposedText);
  const inventedNums = outNums.filter((n) => !srcNums.has(n));
  if (inventedNums.length > 0) {
    warnings.push({
      code: 'INVENTED_METRICS',
      detail: inventedNums.join(', '),
      ar: `تم رصد أرقام غير موجودة في النص الأصلي: ${inventedNums.join('، ')}`,
      en: `Detected numbers not present in your original text: ${inventedNums.join(', ')}`,
    });
  }

  if (!allowTranslation) {
    const srcHadAssist = ASSIST_RE.test(sourceText);
    const srcHadLead = LEAD_RE.test(sourceText) && !NEGATED_ROLE_RE.test(sourceText);
    const outHasLead = LEAD_RE.test(proposedText) && !NEGATED_ROLE_RE.test(proposedText);
    if ((srcHadAssist || NEGATED_ROLE_RE.test(sourceText)) && !srcHadLead && outHasLead) {
      warnings.push({
        code: 'ROLE_INFLATION',
        detail: 'leadership_claim',
        ar: 'الصياغة المقترحة تضخّم الدور من مساعدة/مساهمة إلى إدارة أو قيادة.',
        en: 'Suggested phrasing inflates an assisting/supporting role into management/leadership.',
      });
    }
  }

  return Object.freeze({
    passed: warnings.length === 0,
    warnings: Object.freeze(warnings),
  });
}
