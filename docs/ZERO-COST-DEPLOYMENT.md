# CVLineo — Zero-Cost ($0/month) Deployment & Operations Guide

CVLineo is engineered to run at **$0/month** for the owner while serving real users across **Web** and **Android (Google Play)** without hitting unexpected bills or blocking users when free cloud limits are reached.

---

## 1. Zero-Cost 3-Tier AI Architecture

| Tier | Engine | Owner Cost | Limits & Behavior |
|---|---|---|---|
| **Tier 0 (Default)** | Local Smart Engine (`web/src/ai-studio.js` & `android/core/.../FreeAiEngine.kt`) | **\$0** | **Unlimited**, works 100% offline. Covers Bullet Improvement, Summary Generation, Job Tailoring/ATS Keyword Matching, Grounded Cover Letters, and Live Mic Dictation (Web Speech API). |
| **Tier 1 (Shared Cloud)** | Cloudflare Workers AI (`services/cvlineo-ai-worker/worker.mjs`) | **\$0** | Uses Cloudflare's free **10,000 neurons/day** pool, hard-capped in code at **8,500 neurons/day** (`~185 calls/day`) and **8 calls/user/day**. When the daily pool fills, it **automatically falls back to Tier 0** — never incurring charges or dead-end errors. |
| **Tier 2 (Power Users)** | Optional BYOK Free Google Gemini Key (`gemini-2.5-flash`) | **\$0** | Users can paste their own free Google AI Studio key in **AI Studio → Free AI Setup**. Stored locally on the user's device only; requests go directly to Google with PII redacted and Fact-Guard verified. |

### Safety & Google Play Compliance
- **Fact-Guard**: Blocks invented numbers/percentages and leadership/role inflation before showing any suggestion.
- **PII Shield**: Strips email, phone, URLs, and personal names prior to any cloud AI request and restores them locally.
- **No Auto-Apply**: Every AI suggestion is shown in a **Before / After Diff Preview** and requires an explicit click to apply.
- **No Hardcoded Secrets**: Zero API keys or private credentials exist in the repository.

---

## 2. Deploy the Free AI Worker (Cloudflare Workers Free Plan — \$0)

```bash
cd services/cvlineo-ai-worker
npx wrangler login
npx wrangler deploy
```

- Optional: to also enable server-side **Gemini Free Tier** as primary before Workers AI, set the secret once:
  ```bash
  npx wrangler secret put GEMINI_API_KEY
  ```
- Optional: lock CORS to your production web domain by editing `ALLOWED_ORIGINS` in `services/cvlineo-ai-worker/wrangler.jsonc`.
- Verify health:
  ```bash
  curl https://cvlineo-ai-free.<your-subdomain>.workers.dev/v1/ai/status
  ```

---

## 3. Build & Host the Web App (\$0)

### Offline-First / Zero-Backend Build (Works on Cloudflare Pages, GitHub Pages, or Netlify Free)
```bash
cd web
npm ci
CV_WEB_TARGET=disabled npm run build
```
Publish `web/dist/` to **Cloudflare Pages** (unlimited free bandwidth) or **GitHub Pages**. Users can immediately create CVs, use the AI Studio, export PDF / Word / Markdown / JSON Resume, and save local Snapshots with **no mandatory login**.

### With Optional Firebase Sync (Firebase Spark Free Plan)
Set `CV_WEB_TARGET=production` (or `staging`) with your Firebase web config to enable optional Google Sign-In & Firestore sync alongside the free offline mode.

---

## 4. Android App (Google Play)
- Module `:core` includes `FreeAiEngine.kt` with full Fact-Guard, PII Redaction, and Local Smart Engine parity.
- Run unit tests:
  ```bash
  cd android
  ./gradlew :core:test
  ```
- Preserves verified **Android API 36** and **16 KB page alignment** packaging, offline-first core, and Google Play policy compliance.
