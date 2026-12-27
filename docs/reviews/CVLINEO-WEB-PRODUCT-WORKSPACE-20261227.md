# CVLineo Web product workspace: actual visual review

Base 4b06a83ff69054a9ac08f8a93138e72ebb246665. All captures use a fictional profile, synthetic Auth, and local requests only. No user CV, external provider, actual cloud sync, real sign-in or publication. Native lane unchanged.

## Measured UX findings and changes

The previous desktop editor already used the available 2048px monitor (editor ~837px plus reading pane); the approved landing is a restrained, product-specific editorial design. Both were reviewed in the actual browser rather than gratuitously restyled. Note that headless Chromium in this environment sometimes omits the Typst canvas glyph raster in both before and after editor captures; those are shell/layout evidence, not new proof of document visual fidelity. The renderer and already verified PDF/export contracts were not changed.

Cover and applications were still both capped at 760px, even at 2048 and 1440. The entire cover draft was below a long form, the before/after document columns just 343px, and a click before source confirmation reported only at the faraway top of the old card. Now the workspace has clear role, reviewed facts, and saved-draft hierarchy; two panes on desktop, stacked on phone, with full-width actual preview comparison. Source labels and exact values have structured rows rather than misleading claims; the local-only/no-AI status remains explicit. Company and posting optionality are stated. Confirmation retains existing guard and re-review on changes, with inline accessible feedback and focus on the missing checkbox. Successful preview focuses the review heading beneath the masthead; accept focuses the editable saved letter. Copy and packet actions are next to the saved draft. The actual visual test also found a stray literal "null" from an absent disabled AI panel passed to replaceChildren, now removed without enabling any feature.

Applications use the same larger work area, compact one-row identity/status/notes columns on wide desktop, and stacked phones. Date, status, role/company and delete controls have descriptive bilingual accessible names; notes have a placeholder plus accessible name; editable fields and date/status/delete targets are minimum 44px. No application state behavior, cloud data, CV profile/layout, fact guard, template, renderer, import filter, auth or billing semantics changed.

## Actual browser measurements (before to after)
- 2048 EN light: cover/tracker 760 to 1480px; preview comparison column 343 to 675px; date/status heights 32 to 44px; status 12 to 14px.
- 1440 AR dark: cover/tracker 760 to 1440px; preview column 343 to 655px; date/status 32 to 44px, font 12 to 14px.
- 390 EN dark / 320 AR light: no horizontal overflow, stacked review; date/status 44px, font 13px minimum. Unconfirmed preview focus now on confirmation, feedback in viewport, and review heading is below sticky masthead. Exact fictional experience preserved.
- All four before and all four after real browser scenarios complete; actual AR/EN stored pagination regression and local coach/packet persistence browser checks at 320px remain passing. Existing 79 Web plus 9 local preview/pagination tests, pure coach/packet tests, six staging client safety checks and disabled-target build pass. No external requests or page errors in synthetic QA. Images before/after are captured, not composed.

Run from web/: node scripts/product-workspace-visual-qa.mjs /path/to/chromium /tmp/proof before|after. Existing browser local-coach / local-packet scripts verify the behavior after layout changes. This separate review branch is not a live deployment or an updated Android build.
