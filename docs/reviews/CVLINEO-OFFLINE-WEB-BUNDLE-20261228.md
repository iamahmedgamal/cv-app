# Private fictional Web review bundle, 2026-12-28

Exact product source `cd9f71242f81d71904cd97f49393217f025eac2b`. This commit adds only review package source, launch helpers and proof. It is not a production target and not a published site. Binary ZIP and screenshots are delivered privately, not stored on GitHub.

ZIP `CVLineo-Offline-Web-cd9f7124-20261228.zip`, 14,204,069 bytes, SHA256 `b0390a78a5fa8dc4440663af2ee5ca1d2341049e0166af3908e3d092d332a638`. ZIP integrity passed. Exact shipped JS/HTML checked against production config values: no production API key/app ID/auth domain/storage bucket present. No actual OAuth/sync/provider/payment or account data. The private launch script uses existing Node.js >=20; localhost port 4179 only. All external requests blocked by browser CSP; microphone/camera disabled. Typst requires eval in this private offline fixture only and the package must never be publicly hosted.

Actual disabled-target Web npm test passed (32/32 target checks, studio/reliability/onboarding/restore suites and 24/24 TAP), build succeeded. Fixture-only Vite plugin adds a local synthetic identity, bilingual seed, disables sync and actual Google sign-in, and runs two previously saved fictional cover-selection responses inside the browser exactly against original typed contract and exact selected fact/requirement sets. Any other case fails closed, no invented facts. The demo-only attempt/free-trial state is in memory and resets on reload; no real entitlement, billing or hosted quota proof.

Actual packaged Chromium browser 2/2:
- Arabic 390px RTL with canvas PDF preview, explicit selected-fact review/consent, fictional saved response, ACK before apply, manual reviewed transcript append preserves baseline.
- English 1440px LTR with same flow.
- 0 page errors and 0 external requests in both; no microphone or actual AI invoked.

Run in exact source checkout:
```sh
cd web
npm ci --no-audit --no-fund
CV_WEB_TARGET=disabled npm test
CV_WEB_TARGET=disabled npm run build
node scripts/offline-fictional-review-build.mjs /absolute/output/review
cp labs/offline-review/{SERVE-LOCAL.mjs,START-CVLINEO-OFFLINE.cmd,README-FIRST.txt} /absolute/output/review/
# Start the local-only server and run the same packaged test. Adjust Chromium binary path to an existing local binary.
node /absolute/output/review/SERVE-LOCAL.mjs
node scripts/offline-fictional-review-test.mjs /absolute/output/review
```

The packaged test requires /tmp/chromium in original test environment. No external service, production/main, or fresh live inference was touched. Existing hosted QA remains closed (see hosted read-only evidence).
