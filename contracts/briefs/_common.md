# Common header for every lane brief
Read first, in this order: /contracts/README.md (rules), cv.schema.json, resolved-cv.schema.json, template-spec.md, test-matrix.md, locales.json, tokens.json, then your lane brief. Run `cd /contracts && npm run check` to see the goldens pass.
LOCAL ONLY: nothing is published, deployed, signed up for, paid for, or submitted to Google Play. Free public package registries only.
Write only inside your own folder. Need a contract change or another lane's file? Message the lead architect with the exact change; do not edit it.
Report format when done or blocked: what you built (paths), what you ran and the real output, what failed, what is unverified. Never claim a test passed that you did not run.
Environment note from the lead: the shared sandbox has 1 CPU, about 1 GB RAM, JDK 11, Node 22, Chrome, pdftotext/pdffonts, no Android SDK, no Rust, no emulator. Plan builds accordingly (small, incremental, no parallel Gradle daemons). If your lane needs more, say so in your first report.
