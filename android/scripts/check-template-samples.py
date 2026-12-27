#!/usr/bin/env python3
"""Verify native local files are exact already-rendered Web atlas bytes. No SDK/network required."""
from pathlib import Path
import json
import hashlib
import re

root = Path(__file__).resolve().parents[2]
web = root / "web/public/brand/template-previews"
native = root / "android/app/src/main/res/drawable-nodpi"
mapping = (root / "android/app/src/main/kotlin/cv/app/TemplateSample.kt").read_text()
editor = (root / "android/app/src/main/kotlin/cv/app/CvEditor.kt").read_text()
expected = {(v, variant, lang) for v, variants in (
    ("native-legacy", "a"), ("web-legacy", "ab"), ("ats-v2", "ab"), ("ats-v3", "ab"))
    for variant in variants for lang in ("ar", "en")}
assert len(expected) == 14
for v, variant, lang in sorted(expected):
    source = web / f"{v}-{variant}-{lang}.webp"
    stem = source.stem.replace("-", "_")
    target = native / f"cv_sample_{stem}.webp"
    assert target.read_bytes() == source.read_bytes(), str(target)
    assert f"R.drawable.cv_sample_{stem}" in mapping
    print("PASS", v, variant, lang, hashlib.sha256(target.read_bytes()).hexdigest()[:12])
assert {f.name for f in native.glob("cv_sample_*.webp")} == {
    f"cv_sample_{v.replace('-', '_')}_{variant}_{lang}.webp" for v, variant, lang in expected}
assert 'LayoutVersion.hashes[route.version] != route.sha256' in mapping
assert 'VersionedResolver.route(cv)' in editor and 'TemplateSample.atlas(route, cv.locale)' in editor
assert 'Bitmap.createBitmap(atlas, (tile % 3) * 255, (tile / 3) * 360, 255, 360)' in editor
for lang in ("ar", "en"):
    strings = json.loads((root / f"android/app/src/main/assets/ui/{lang}.json").read_text())
    for key in ("ui.cv.templateRenderedSample", "ui.cv.templateOwnSketch", "ui.cv.templateSketch"):
        assert isinstance(strings[key], str) and strings[key]
print("PASS 14 byte-identical atlases; mapping, tile coordinates and bilingual copy. Native build not run by this check.")
