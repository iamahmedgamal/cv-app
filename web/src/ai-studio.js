// CVLineo Zero-Cost 3-Tier AI Studio Client
// Tier 0: Unlimited Local Smart Engine ($0, offline, zero quota)
// Tier 1: Shared Free Cloudflare Worker (/v1/ai/assist, hard-capped inside 10k free neurons/day)
// Tier 2: Optional User BYOK Free Gemini API Key (stored locally in browser only, direct HTTPS to Google)

import {
  cleanText,
  hasPromptInjection,
  redactPII,
  restorePII,
  verifyFacts,
} from '../../services/cvlineo-ai-worker/fact-guard.mjs';
import { runLocalSmartFallback } from '../../services/cvlineo-ai-worker/providers.mjs';

const STORAGE_KEY_GEMINI = 'cvlineo_byok_gemini_key';
const STORAGE_KEY_WORKER = 'cvlineo_ai_worker_url';
const STORAGE_KEY_CLIENT = 'cvlineo_ai_client_id';
const GEMINI_MODEL = 'gemini-2.5-flash';
export const DEFAULT_WORKER_URL = 'https://cvlineo-ai-free.ahmedgamalhq.workers.dev';

export function getAiConfig() {
  try {
    return {
      geminiKey: (localStorage.getItem(STORAGE_KEY_GEMINI) || '').trim(),
      workerUrl: (localStorage.getItem(STORAGE_KEY_WORKER) || DEFAULT_WORKER_URL).trim().replace(/\/+$/, ''),
    };
  } catch {
    return { geminiKey: '', workerUrl: DEFAULT_WORKER_URL };
  }
}

export function saveAiConfig({ geminiKey, workerUrl } = {}) {
  try {
    if (typeof geminiKey === 'string') {
      const k = geminiKey.trim();
      if (k) localStorage.setItem(STORAGE_KEY_GEMINI, k);
      else localStorage.removeItem(STORAGE_KEY_GEMINI);
    }
    if (typeof workerUrl === 'string') {
      const u = workerUrl.trim().replace(/\/+$/, '');
      if (u && /^https?:\/\//i.test(u)) localStorage.setItem(STORAGE_KEY_WORKER, u);
      else localStorage.removeItem(STORAGE_KEY_WORKER);
    }
  } catch { /* ignore storage errors */ }
}

function getClientId() {
  try {
    let id = localStorage.getItem(STORAGE_KEY_CLIENT);
    if (!id) {
      id = 'web_' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
      localStorage.setItem(STORAGE_KEY_CLIENT, id);
    }
    return id;
  } catch {
    return 'web_anon';
  }
}

function buildDirectSystemPrompt(action, locale, targetLocale, tone) {
  const langName = locale === 'ar' ? 'Modern Standard Arabic (العربية الفصحى المهنية)' : 'concise professional English';
  const guard =
    'You are CVLineo, a strict factual resume editor. NEVER invent numbers, percentages, employers, degrees, dates, tools, or leadership roles. Keep every fact truthful. Return ONLY the rewritten text without markdown fences or commentary.';
  if (action === 'improve_bullet') {
    return `${guard} Rewrite this CV bullet in ${langName} with a strong action verb and crisp ATS clarity (1-2 lines).`;
  }
  if (action === 'generate_summary') {
    return `${guard} Write a crisp 2-3 sentence professional CV summary in ${langName} strictly from these CV facts.`;
  }
  if (action === 'tailor_job') {
    return `${guard} Align this CV text in ${langName} with relevant keywords from the job description ONLY where supported by the user's actual facts.`;
  }
  if (action === 'translate') {
    const dest = targetLocale === 'ar' ? 'Modern Standard Arabic (العربية الفصحى المهنية)' : 'natural professional English';
    return `${guard} Translate this CV text into ${dest} preserving all metrics, technical terms, and resume tone.`;
  }
  return `${guard} Write a concise 3-paragraph ${tone || 'formal'} cover letter in ${langName} citing ONLY the user's real facts.`;
}

async function callDirectGemini(apiKey, req, fetchImpl = fetch) {
  const sys = buildDirectSystemPrompt(req.action, req.locale, req.targetLocale, req.tone);
  const parts = [`Action: ${req.action}`];
  if (req.role) parts.push(`Role: ${req.role}`);
  if (req.company) parts.push(`Company: ${req.company}`);
  parts.push(`CV Facts:\n${req.redactedText}`);
  if (req.redactedJob) parts.push(`Job Description:\n${req.redactedJob}`);

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 14000);
  try {
    const r = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sys }] },
        contents: [{ role: 'user', parts: [{ text: parts.join('\n\n') }] }],
        generationConfig: { temperature: 0.25, maxOutputTokens: 420 },
      }),
    });
    if (!r.ok) throw new Error(r.status === 429 ? 'GEMINI_RATE_LIMIT' : `GEMINI_HTTP_${r.status}`);
    const json = await r.json();
    const out = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    return cleanText(out);
  } finally {
    clearTimeout(timer);
  }
}

async function callSharedWorker(workerUrl, req, fetchImpl = fetch) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 14000);
  try {
    const r = await fetchImpl(`${workerUrl}/v1/ai/assist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Id': getClientId(),
      },
      signal: ctrl.signal,
      body: JSON.stringify({
        action: req.action,
        locale: req.locale,
        targetLocale: req.targetLocale,
        tone: req.tone,
        text: req.redactedText,
        jobText: req.redactedJob,
        role: req.role,
        company: req.company,
      }),
    });
    if (!r.ok) throw new Error(`WORKER_HTTP_${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Unified AI Assist entry point for Web UI.
 * Tries: BYOK Gemini Free -> Shared Free Cloudflare Worker -> Unlimited Local Engine ($0).
 * Always runs Fact-Guard and NEVER auto-applies.
 */
export async function runAiAssist(req, { fetchImpl = globalThis.fetch, config = null } = {}) {
  const locale = req?.locale === 'ar' ? 'ar' : 'en';
  const targetLocale = req?.targetLocale === 'ar' ? 'ar' : 'en';
  const text = cleanText(req?.text || '');
  const jobText = cleanText(req?.jobText || '');
  if (!text) return { ok: false, error: 'EMPTY_INPUT' };
  if (hasPromptInjection(text) || hasPromptInjection(jobText)) {
    return { ok: false, error: 'UNTRUSTED_INSTRUCTIONS' };
  }

  const privateIds = Array.isArray(req?.privateIdentifiers) ? req.privateIdentifiers : [];
  const { redacted: redactedText, tokens } = redactPII(text, privateIds);
  const { redacted: redactedJob } = redactPII(jobText, privateIds);
  const cfg = config || getAiConfig();

  let fallbackReason = null;

  // 1) Tier 2: User's own free Gemini API Key (direct, unlimited for owner at $0)
  if (cfg.geminiKey && typeof fetchImpl === 'function') {
    try {
      const out = await callDirectGemini(
        cfg.geminiKey,
        { ...req, locale, targetLocale, redactedText, redactedJob },
        fetchImpl
      );
      if (out) {
        const restored = restorePII(out, tokens);
        const fg = verifyFacts(text, restored, { allowTranslation: req.action === 'translate' });
        if (fg.passed) {
          return {
            ok: true,
            action: req.action,
            locale,
            tier: 'byok_gemini',
            provider: 'gemini_free',
            original: text,
            suggestion: restored,
            factGuard: fg,
            autoApply: false,
          };
        }
        fallbackReason = fg.warnings[0]?.code || 'FACT_CHECK_FAILED';
      }
    } catch (e) {
      fallbackReason = e?.message || 'GEMINI_UNAVAILABLE';
    }
  }

  // 2) Tier 1: Shared Free Cloudflare Worker
  if (cfg.workerUrl && typeof fetchImpl === 'function') {
    try {
      const data = await callSharedWorker(
        cfg.workerUrl,
        { ...req, locale, targetLocale, redactedText, redactedJob },
        fetchImpl
      );
      if (data?.ok && data.suggestion) {
        const restored = restorePII(data.suggestion, tokens);
        const fg = verifyFacts(text, restored, { allowTranslation: req.action === 'translate' });
        if (fg.passed) {
          return {
            ...data,
            original: text,
            suggestion: restored,
            factGuard: fg,
            autoApply: false,
          };
        }
        fallbackReason = fg.warnings[0]?.code || 'FACT_CHECK_FAILED';
      }
    } catch (e) {
      fallbackReason = e?.message || 'WORKER_UNAVAILABLE';
    }
  }

  // 3) Tier 0: Unlimited $0 Local Smart Engine
  const suggestion = runLocalSmartFallback({
    action: req.action,
    locale,
    targetLocale,
    tone: req.tone || 'formal',
    text,
    jobText,
    role: req.role || '',
    company: req.company || '',
  });
  return {
    ok: true,
    action: req.action,
    locale,
    tier: 'local_free',
    provider: 'local',
    original: text,
    suggestion,
    factGuard: verifyFacts(text, suggestion, { allowTranslation: req.action === 'translate' }),
    autoApply: false,
    ...(fallbackReason ? { fallbackReason } : {}),
  };
}

/**
 * Builds a clean factual text digest from the current CV for Summary / Cover Letter / ATS AI.
 */
export function buildCvFactDigest(doc, cv) {
  const loc = cv?.locale === 'ar' ? 'ar' : 'en';
  const pick = (v) => (v && typeof v === 'object' ? (v[loc] || v.und || v.en || v.ar || '') : String(v || '')).trim();
  const P = doc?.profile || {};
  const lines = [];
  const headline = pick(P.personal?.headline);
  if (headline) lines.push(headline);
  const exp = (P.experience || []).slice(0, 4).map((e) => {
    const title = pick(e.title);
    const comp = pick(e.company);
    const bullets = (e.bullets || []).slice(0, 2).map((b) => pick(b.text)).filter(Boolean).join('; ');
    return [title && comp ? `${title} @ ${comp}` : title || comp, bullets].filter(Boolean).join(': ');
  }).filter(Boolean);
  if (exp.length) lines.push(...exp);
  const skills = (P.skills || []).map((s) => pick(s.name)).filter(Boolean).slice(0, 14);
  if (skills.length) lines.push((loc === 'ar' ? 'المهارات: ' : 'Skills: ') + skills.join(', '));
  return lines.join('\n');
}

/**
 * Standard Browser Web Speech API live microphone dictation ($0, works in Chrome/Edge/Safari).
 */
export function createLiveMicDictation({ locale = 'en', onInterim, onFinal, onState }) {
  const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (typeof SR !== 'function') {
    return {
      supported: false,
      start: () => onState?.('unsupported'),
      stop: () => {},
    };
  }
  let rec = null;
  const stop = () => {
    try { rec?.stop(); } catch {}
    rec = null;
  };
  const start = () => {
    stop();
    rec = new SR();
    rec.lang = locale === 'ar' ? 'ar-EG' : 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onstart = () => onState?.('listening');
    rec.onerror = (e) => { onState?.(e?.error === 'not-allowed' ? 'denied' : 'error'); rec = null; };
    rec.onend = () => { onState?.('ended'); rec = null; };
    rec.onresult = (e) => {
      let interim = '';
      let finalTxt = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0]?.transcript || '';
        if (e.results[i].isFinal) finalTxt += t + ' ';
        else interim += t;
      }
      if (interim.trim()) onInterim?.(interim.trim());
      if (finalTxt.trim()) onFinal?.(finalTxt.trim());
    };
    try { rec.start(); } catch { onState?.('error'); }
  };
  return { supported: true, start, stop };
}
