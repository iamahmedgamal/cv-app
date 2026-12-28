// CVLineo Zero-Cost Cloudflare Worker
// Free Plan Safe: enforces hard global daily neuron cap (8,500 / 10,000) & per-user daily cap.
// Never incurs paid usage; automatically returns local_fallback when daily free pool is full.

import { AI_ACTIONS, FREE_LIMITS, executeAssist, runLocalSmartFallback } from './providers.mjs';
import { cleanText, verifyFacts } from './fact-guard.mjs';

const utcDay = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

export function createDailyQuotaStore({ clock = Date.now } = {}) {
  let currentDay = utcDay(clock());
  let globalNeurons = 0;
  const userCalls = new Map();

  function rollover() {
    const today = utcDay(clock());
    if (today !== currentDay) {
      currentDay = today;
      globalNeurons = 0;
      userCalls.clear();
    }
  }

  return {
    status(userKey = 'anon') {
      rollover();
      const used = userCalls.get(userKey) || 0;
      const globalLeft = Math.max(0, Math.floor((FREE_LIMITS.globalDailyNeuronsCap - globalNeurons) / FREE_LIMITS.neuronsPerCallEstimate));
      const userLeft = Math.max(0, FREE_LIMITS.perUserDailyCalls - used);
      return {
        utcDay: currentDay,
        remainingToday: Math.min(userLeft, globalLeft),
        userDailyLimit: FREE_LIMITS.perUserDailyCalls,
        globalPoolAvailable: globalLeft > 0,
      };
    },
    consume(userKey = 'anon') {
      rollover();
      const used = userCalls.get(userKey) || 0;
      if (used >= FREE_LIMITS.perUserDailyCalls) return { ok: false, reason: 'USER_DAILY_LIMIT' };
      if (globalNeurons + FREE_LIMITS.neuronsPerCallEstimate > FREE_LIMITS.globalDailyNeuronsCap) {
        return { ok: false, reason: 'GLOBAL_FREE_POOL_EXHAUSTED' };
      }
      userCalls.set(userKey, used + 1);
      globalNeurons += FREE_LIMITS.neuronsPerCallEstimate;
      return { ok: true };
    },
  };
}

function corsHeaders(origin, allowedOrigins = []) {
  const allow =
    !origin || allowedOrigins.length === 0 || allowedOrigins.includes('*') || allowedOrigins.includes(origin)
      ? origin || '*'
      : 'null';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Id',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
  };
}

export function createWorkerHandler({ quotaStore = createDailyQuotaStore(), fetchImpl = fetch } = {}) {
  return {
    async fetch(request, env = {}) {
      const url = new URL(request.url);
      const allowed = String(env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim()).filter(Boolean);
      const headers = corsHeaders(request.headers.get('Origin'), allowed);

      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers });
      }

      const clientKey =
        request.headers.get('X-Client-Id')?.slice(0, 64) ||
        request.headers.get('CF-Connecting-IP') ||
        'anon';

      if (request.method === 'GET' && url.pathname === '/v1/ai/status') {
        const q = quotaStore.status(clientKey);
        return new Response(
          JSON.stringify({
            ok: true,
            service: 'cvlineo-ai-free',
            freeTierOnly: true,
            actions: AI_ACTIONS,
            providersAvailable: {
              workersAi: Boolean(env.AI),
              geminiFree: Boolean(env.GEMINI_API_KEY),
              localFallback: true,
            },
            quota: q,
          }),
          { status: 200, headers }
        );
      }

      if (request.method === 'POST' && url.pathname === '/v1/ai/assist') {
        let body;
        try {
          body = await request.json();
        } catch {
          return new Response(JSON.stringify({ ok: false, error: 'INVALID_JSON' }), { status: 400, headers });
        }

        const hasCloud = Boolean(env.AI || env.GEMINI_API_KEY);
        const reservation = hasCloud ? quotaStore.consume(clientKey) : { ok: false, reason: 'NO_CLOUD_PROVIDER' };

        if (!reservation.ok) {
          // Graceful $0 degradation: return local smart fallback instead of hard error
          const text = cleanText(body?.text || '').slice(0, FREE_LIMITS.maxInputChars);
          if (!text || !AI_ACTIONS.includes(body?.action)) {
            return new Response(JSON.stringify({ ok: false, error: 'INVALID_REQUEST' }), { status: 400, headers });
          }
          const suggestion = runLocalSmartFallback(body);
          return new Response(
            JSON.stringify({
              ok: true,
              action: body.action,
              locale: body.locale === 'ar' ? 'ar' : 'en',
              tier: 'local_fallback',
              provider: 'local',
              original: text,
              suggestion,
              factGuard: verifyFacts(text, suggestion, { allowTranslation: body.action === 'translate' }),
              autoApply: false,
              fallbackReason: reservation.reason,
              quota: quotaStore.status(clientKey),
            }),
            { status: 200, headers }
          );
        }

        const result = await executeAssist(body, {
          aiBinding: env.AI || null,
          geminiApiKey: env.GEMINI_API_KEY || null,
          fetchImpl,
        });
        const status = result.ok ? 200 : 400;
        return new Response(
          JSON.stringify({ ...result, quota: quotaStore.status(clientKey) }),
          { status, headers }
        );
      }

      return new Response(JSON.stringify({ ok: false, error: 'NOT_FOUND' }), { status: 404, headers });
    },
  };
}

export default createWorkerHandler();
