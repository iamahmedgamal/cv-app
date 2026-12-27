# Remove names from printed CV footers (Web)
Exact review parent 8c7ea6b6f9829c543432a77eb54975a8586fc589.

Owner-requested presentation policy: keep the multi-page hairline, footer margin, typography and localized page counter; remove only the repeated person/document name cell. Header name, all content, layout-version selection, stored render block identity, and the original four frozen template files/manifest are unchanged. The unversioned fallback matches the exact web-legacy source. The engine verifies original source SHA-256, changes exactly one grid cell from `nm` to `[]`, validates the independently pinned derivative SHA-256, and passes the actual derivative prefix in PDF Keywords (`tpl-…`). The original snapshot hash is separately preserved and checked; the derivative is never claimed to be the immutable original.

| Original layout | Actual derivative SHA-256 |
|---|---|
| native-legacy | 2fa767364d9d9db463fd60c0e78bc7d10f9036963d224ba61f6fbe468a0837f2 |
| web-legacy | c701dcb6b0af2e873a106220db2c15894a00eb8371a6ea5b3c00e3bff878df56 |
| ats-v2 | bca6b2dfaf644b4919de0fdd0ac2be571e6fa9f1b20a6adbb06fd4f14b2e718a |
| ats-v3 | 56697878606f6e897c3af3a122e23b3f3b9f6a168379a229f96bcefc4e56cf27 |

These exactly match the independent native lane's derivative mapping. Web-only companion fix: strip all-empty contact rows in a copied resolved render payload (e.g. default empty link in a new CV); no mutation to profile, resolver, ATS data or any nonempty contact.

Actual browser/WASM test: 12/12 synthetic two-page AR/EN cases across four versioned families, fallback, and historical source-hash snapshot. Real canvas pages equal actual PDF pages and baseline original rendering page count. Person name remains first header exactly once and never in footer, exact extracted page counter text unchanged on both pages, actual derived metadata verified. Dangling separator removed with visible fictional email. PDF raster inspected. Pure exact hash/empty-contact check passed, original layout router 70/70, Web route/provenance 48/48, Web tests 77/77, disabled build passed. No production/auth/release changes. Existing legacy browser harnesses now expect actual derivative hash in exported PDF Keywords; no original source/golden hash overwritten.

Run `cd web; CV_WEB_TARGET=disabled npm run build; node scripts/footer-policy-check.mjs; CV_WEB_TARGET=disabled CHROME=/path/to/chromium node scripts/footer-policy-browser.mjs /isolated/output`. Browser evidence uses fictional data and all off-origin network blocked.
