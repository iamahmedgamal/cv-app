# CVLineo — product and launch roadmap

**Status:** planned product direction only. Billing, paid entitlement services and administration are not enabled by this document.

## Free core and optional Pro hypothesis
- Keep bilingual writing, import, optional personal fields, at least three verified accessible ATS-friendly looks, and unlimited watermark-free PDF export available without paying. A user can work without an account; no paid server or API is needed for the core.
- Validate a one-time Pro purchase for extra template families, richer design customization and convenient version organization. Do not charge for fixing accessibility, reliable export or privacy. No subscription at initial launch, and no ads interrupting the editor or export.
- For digital features in the Google Play build, use Play Billing after verification. Prices, currencies and offers come from the store, not a hard-coded price or admin toggle. A purchase in PENDING must not unlock Pro. Verify the purchased entitlement before activation, handle acknowledgement/restore/revocation and test intermittent networks. Do not simulate a successful purchase in production or persist payment secrets in the repository.

## Administration, future scope
- An app-scoped, access-controlled dashboard can manage template version/availability, free/Pro catalog and compatibility, RTL/LTR test results and PDF/ATS release gates. It must not collect CV content, personal details, photos or user document names.
- Prefer bounded reads, aggregated opt-in operational metrics, versioned draft/preview/rollback, server-side role and app separation, and a last-known-good offline default. The core must continue without live dashboard access. Do not require paid infrastructure.

## Launch gates
- Verified Android target API and 16 KB packaging; run the actual ARM renderer and accessibility/edge-to-edge checks on devices. A debug APK or unsigned AAB is not a release.
- Reconcile native and web contract/template provenance, retain frozen regression expectations, and check real exported Arabic/English PDF text, page breaks and hidden-field privacy. No claim of complete ATS coverage without evidence.
- Verify sign-in, sync, account deletion, local persistence, and signed release/update with a valid isolated test account. If billing is introduced, pass actual Play test purchases, cancellation, restoration, refund and offline entitlement cases before enabling it.
- Confirm Play listing/privacy policy reflect actual deployed behavior; publish only after the owner approves the verified release. No production deployment or purchases are implied here.
