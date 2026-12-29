# Review-first local cover draft (no online AI)

Base: d8227e891251c2dd6900f7d26b8ce438689a7d20.
The prior cover screen wrote a generated local letter straight into the draft after fact confirmation. Existing text only had a generic replace dialog. This review candidate adds a full current/proposed comparison, explicit accept or keep-existing controls, visible name/headline source facts, and a stale-snapshot gate. Source changes, selected sections, job target, CV identity, locale or manual text changes invalidate acceptance. Preview remains in memory and only accepted text reaches the existing save path. Local coach, manual cover drafting and job packets remain free, factual and usable without a network/model; copy is of the saved draft, not an unaccepted preview. Connected AI is explicitly unavailable, with no misleading credit or Pro promise. Existing disabled staging client seam, Firebase, sync, export engines, Android, billing and deployment are unchanged.

Verification with synthetic identity and data only:
- Four new Node preview invariants (including exact Arabic negative fact, no missing qualifications, stale fields and no unreviewed accept) pass.
- Existing 79 Web checks, separate pure coach/cover and packet invariants pass; disabled-target Vite build succeeds.
- Actual headless Chromium AR and EN at 320px: no preview prior to fact confirmation; preview leaves draft unchanged; discard leaves draft unchanged; intervening manual edit invalidates preview; explicit subsequent preview/accept works; no hidden fields or unsupported terms; no horizontal overflow or external requests. Both locale screenshots inspected.
- Actual bilingual job packet regression: separate local CV version, draft status and notes, accepted cover restored after reload; no hidden facts or external requests.

No production AI or cross-device job-packet storage implied. No live data or real sign-in used during the tests.
