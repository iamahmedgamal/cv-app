# CVLineo — versioned layout migration (isolated test candidate, not a release)
Base production web-import b64067097fa6f0974ab0ba5002553c8d262b5e75; offline native lab fc65d315188cf6c346cb7ec26ac7a198d8ed01d9. No changes to primary, contracts/VERSION, historical schemas/goldens, engine baseline hash, signing, production IDs or Firebase. The candidate is not a Play release, and this branch does not include a new binary.

## Immutable routes and safe preservation
Registry: contracts/layout-versions/manifest.json. Four source hashes:
- native-legacy b6ae604db388…: prior Android A, original native A palette and snapshot geometry.
- web-legacy d09dba13702b…: previous website A/B, B default on untagged locally viewed website CVs.
- ats-v2 d3421c126443…: earlier isolated ATS correction, no default promotion.
- ats-v3 d22b68353c23…: same ATS correction, optional photo slots restored for B clean/classic/minimal/executive and classic A, and round→circle remapping for this explicit new version.

Unknown/mismatched snapshot hash or template is blocked. Snapshot layout precedes current defaults. Locally viewed legacy CVs retain the last surface's family; an originless restore/sync with no variant or snapshot is marked choice-required, never silently switched. A known historical template ID remains exact (including 14 formerly collapsed into six website suggestions). Changing version is explicit; old PDF files are never rewritten. The new version is opt-in, not default.

Old native JNI never accepted image bytes. Where a legacy native template already contains a slot, a newly exported user-selected visible photo is now restored without changing the stored snapshot. A historical template genuinely missing the slot stays unchanged and tells the user to choose the new layout. Photo fitting runs on text alone, then largest candidate that does not add a page, and tests actual final footer-aware pages. A hidden photo is never sent to the native renderer. Legacy round shape stays as rendered; new v3 fixes the circle alias. No personal images used.

The additive proposed schema overlay is not a published version: explicit variant/layoutVersion + photo size/shape/fit target, including an unresolved marker. Original contract/corpus stays frozen. Legacy native palette asset differed from current web (creative A and six B colors), so separate immutable palettes are pinned rather than replacing historical values. The new native render snapshot explicitly mirrors B overrides after maximum compression and band/reversed/fill geometry.

## Executed browser proof
Node 24, pinned Vite and Chrome-for-Testing 159.0.8154.112, local-only Puppeteer, all external requests blocked. Actual production-style browser npm run build passed. Existing 27 unit checks passed, versioned routing and integrity 70/70, resolver 30/30, additive schema 56/56. Actual 30/30 browser PDF outputs: native and web historical, both languages, new v3 classic A plus all four affected B photo slots, hidden photo, PDF metadata hash, no private sentinel, correct preview/PDF page count; eight pairs of v2/v3 B without photo are identical in 96dpi raster, standard and raw text extraction. A second 3/3 actual browser check verifies the accurate previous-layout omission warning, old native sidebar snapshot remains sidebar-1 (not mapped to organised), old native clean snapshot, and stored block unchanged. All fixtures synthetic. Old Arabic mark projection remains as originally defined for that render family; v3 and legacy native strip render-only marks, web-legacy preserves old web behavior. No frozen normalised-byte expectation regenerated.

## Remaining
- Native candidate new photo-enabled JNI from separate Rust WIP d050a3460e07…; full host/ARM linking and exact real app APK gate pending. Old arm binary is not suitable for new photo tests.
- Actual cross-platform resolved/snapshot and native PDF semantic/raster output for AR/EN all required cases; strict existing lock/golden gate remains pre-existing red, no bypass. Actual ARM64 device run/Play acceptance remains mandatory.
- Current web/app improvements are isolated candidates; no separate deployment, release signing or production network calls. No interim APK delivery.
