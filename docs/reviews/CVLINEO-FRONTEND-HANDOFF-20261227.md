# CVLineo frontend handoff — visual priority, 2026-12-27

## Design system

Start with the original owner-approved Folio Rule v3 in [BRAND.md](../brand/BRAND.md), not a redesign. The source SVGs in branding/assets/ and exported identity assets are the canonical geometry. English product name in both languages. Preserve forest/ivory editorial character, no gradients, stock illustrations, emoji icons, or generic AI decoration.

- Light: canvas #F8F6EF, paper #FFFFFF, ink #172B28, muted #52635C, action #17483F, rule #D1DAD1. Dark: #15231F canvas, #1D302A surface, #F8F6EF ink, #B6C9BE muted, #C8DECD action, #526A60 rule. Actual CSS in web/src/ui-theme.css and styles.css, Native theme in Theme.kt/Tokens.kt.
- Runtime UI font is IBM Plex Sans Arabic, exact tracked regular/bold font files. Use its Arabic/Latin forms consistently; do not replace PDF contract typography. Preserve logical RTL spacing and LTR page coordinates.
- New original visual assets: web/public/brand/template-previews/ contains 14 WebP atlases and manifest from 84 actual pinned-engine fictional PDFs, plus six custom maskable SVG icons in workspace-icons/. No unrelated stock or generated imagery. Thumbnails map to selected print language, registered version, and look; unknown routes do not fake a document. Desktop 124×175px; narrow 94×133px. Actual user CV is rendered separately.
- Motion: 160ms tactile template selection/hover, 140ms menu entry, 180ms actual preview opacity transition. A real render-busy state, not an artificial timer, controls loading indication; show completion or error. Reduced-motion disables motion/transitions and smooth scrolling; text/focus/selection labels remain. Do not introduce decorative continuous animation.

## Screen-by-screen

| Surface | Current approach | Next designer gate |
|---|---|---|
| Landing and first sign-in | Original brand, free-start copy, mandatory sign-in; staging only | Recheck native/web sign-in at 320px and large fonts, offline/error state and recovery clarity |
| Home / account | Native premium Home review, real document-led resume cards; existing settings and account recovery | Fresh physical-device screenshot matrix AR/EN light/dark/system, no duplicate settings |
| Editor | Wider desktop work area, clear section controls and mobile editor/preview navigation | All long labels, Arabic LTR numbers, 320px, keyboard and TalkBack |
| Template selector | Authentic bilingual engine thumbnails, selected check, keyboard focus, explicit layout version/look | Compare current Android chooser and align actual image assets using separately tested native implementation |
| PDF preview and export | Real page canvas and visible export control; actual busy/error state | Keep saved PDF contract invariant; check PDF and Word accessibility/local persistence |
| Cover letter | Free local factual coach and draft preview, explicit review/apply; no fabricated qualifications | Keep wide desktop split, narrow one-column, editable requirements, honest AI-unavailable fallback |
| Applications | Local job packet workflow, wide desktop layout and responsive narrow fields | Revisit keyboard navigation and long application names |
| Account/sync/recovery | Real staging login and phone-created CV seen in web by owner | Preserve offline draft, account ownership, no silent deletion; separate production rules migration |

The latest visual review and screenshot evidence are in branch b62093137f6977e30d7ac0ab0f1ed76a998b78df and its [visual asset report](CVLINEO-TEMPLATE-VISUAL-ASSETS-20261227.md). Actual before/after 4+4 browser captures at 1440 EN/light, 1440 AR/dark, 390 EN/dark, 320 AR/light, with visible real rendered glyphs. Current Android screenshot evidence predates this Web-only asset change: no claim of Android parity until built and tested.

## Private staging executable Web package

Built from identical Web source in 619747545d678c90aa7e7d7855a709d9ba1b53bc (docs-only live QA successor of visual branch). ZIP SHA256 99e92c6de517779eb0bc2e68f11f10a4178806951e2857e26a7cfe8cab546766; 13,996,633 bytes. Local-only launcher Start-CVLineo.cmd, Python 3; app and asset localhost HTTP200 and browser auth/disabled AI gate AR/EN both passed. No personal data or account credentials in public source. The owner holds the private executable package. No deployment.

## Backend work is separate

The selected-facts product client, consent, explicit ACK/apply, privacy filtering and no-match fallback are already wired to a disabled-by-default source transport. Actual single fictional hosted preview and ACK succeeded; [evidence](CVLINEO-HOSTED-FIXTURE-QA-20261227.md) records limits. It is not production AI authorization. Next: durable authoritative shared quota/trial, provider/quality/consent gates, exact production authorization and staging proof, and secure deployment review. Billing/ads/LinkedIn and native voice draft are separate, unactivated lanes. Keep free core working; do not embed private endpoint or key.
