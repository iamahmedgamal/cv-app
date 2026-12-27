# Hosted fixture QA: one authorized attempted preview, unconfirmed result

Source review base: 674449103fe90611e18a61c5e4e25d4bb5ebea1f. This is an evidence and diagnostic-source checkpoint only. Consumer AI is disabled; no deployment, new request, credential, identity or endpoint is included.

## Observed result
After the earlier successful authenticated disarmed 503 and externally verified route/auth guards, a separate authorized fresh Google QA session selected fixed fictional case final-2, checked consent and made one attempted preview at 18:34:14–18:34:34 UTC. The owner screenshot showed the local session counter 1/3 and the generic Arabic status “لا توجد معاينة مؤكدة. لا نفترض حالة الرصيد ولا نعيد الطلب تلقائيًا.” No accepted preview or ACK control appeared. The temporary routes were then switched OFF and QA_ARMED=false verified. Do not infer that inference executed, that a preview was delivered, or that credits were debited. No retry is authorized.

## Concrete earlier result on the same fixture
Saved real Clef final-2 evidence: requirement R1 probability 0.9957 and confidence 0.9871; optional F2 probability 0.5385 and confidence 0.0059 (skip probability 0.4615). The correct conceptual ID did not meet the strict 0.8 acceptance thresholds; replay reason UNCERTAIN_CHOICE, no preview. This makes the same safe refusal plausible, but not proven by the later screenshot.

## Generic client branch, exact cause not established
The privately compiled harness counted a selected attempt before obtaining the token or sending HTTP. Its UI displayed the same generic text for every unsuccessful result other than a strictly verified QA_DISARMED503. That included a parsed HTTP denial (401 auth, 409 admission/cap, 422 confidence, 503 provider hold, etc.), HTTP200 with failed strict preview/expiry/whole-fact validation, malformed/oversized response, lost session, token refresh failure, network/CORS/timeout. Since the old screenshot did not capture a sanitized code, these cannot be separated retrospectively. Do not treat a plausible confidence fallback as confirmed provider execution.

## Narrow safe improvement
Restore the exact previously verified temporary QA-only protocol into this source branch, with endpoint still null, separate no-credit ACK and 3/day server / 4-total limits. Add diagnostics exposing only a bounded numeric HTTP status and exact allowlisted status/code pair for a strict denial body, or local fixed codes for unavailable token, ambiguous transport/timeout, unreadable response or rejected strict preview contract. Unrecognized/extra error data is not echoed; no payload, account, receipt, token or URL logged. No retry, no relaxed confidence threshold, no production activation.

Actual verification: 12/12 synthetic Node contract tests (7 existing + 5 new diagnostic tests), including 422 UNCERTAIN_CHOICE, 409 cap, 503 hold, strict HTTP/code mismatch or extra data redaction, malformed/oversized body preserving status, invalid/expired HTTP200 preview, token and transport failure, and no ACK after denial. Disabled-only Vite build completed. No authentic sign-in, model or network invocation was made for these tests.

Keep temporary service closed. Further hosted work requires a new explicit owner-approved QA window; this checkpoint does not authorize reopening the routes.
