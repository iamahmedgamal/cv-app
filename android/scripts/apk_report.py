#!/usr/bin/env python3
"""Release APK size report: raw bytes, re-deflated bytes, asset/lib inventory.

re-deflated = every entry of the APK rewritten into a fresh zip at deflate level 9.
It removes packaging noise (entry order, stored-vs-deflated choices) so two builds
are comparable even when the packager's choices differ.
"""
import sys, os, zipfile, tempfile, collections

apk = sys.argv[1]
raw = os.path.getsize(apk)
groups = collections.Counter()
counts = collections.Counter()
libs, dicts, fonts, pdfbox = [], [], [], []
with zipfile.ZipFile(apk) as z:
    names = z.namelist()
    tmp = tempfile.NamedTemporaryFile(suffix=".zip", delete=False)
    tmp.close()
    with zipfile.ZipFile(tmp.name, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as out:
        for n in names:
            data = z.read(n)
            out.writestr(n, data)
            if n.startswith("lib/"):
                groups["lib/"] += len(data); libs.append((n, len(data)))
            elif n.startswith("assets/dict/"):
                groups["assets/dict/"] += len(data); dicts.append(n)
            elif n.startswith("assets/fonts/"):
                groups["assets/fonts/"] += len(data); fonts.append(n)
            elif "pdfbox" in n.lower() or n.startswith("assets/pdfbox"):
                groups["pdfbox assets"] += len(data); pdfbox.append(n)
            elif n.startswith("classes"):
                groups["dex"] += len(data)
            else:
                groups["other"] += len(data)
            counts[n.split("/")[0]] += 1
    redo = os.path.getsize(tmp.name)
    os.unlink(tmp.name)

print("APK          %s" % apk)
print("raw bytes    %s" % f"{raw:,}")
print("re-deflated  %s" % f"{redo:,}")
print("entries      %d" % len(names))
print()
print("uncompressed by group:")
for k, v in sorted(groups.items(), key=lambda kv: -kv[1]):
    print("  %-14s %s" % (k, f"{v:,}"))
print()
print("lib/ entries (%d):" % len(libs))
for n, s in sorted(libs): print("  %s  %s" % (f"{s:,}", n))
print("assets/dict entries: %d" % len(dicts))
print("assets/fonts entries (%d): %s" % (len(fonts), ", ".join(sorted(os.path.basename(f) for f in fonts))))
print("pdfbox-related assets (%d): %s" % (len(pdfbox), ", ".join(sorted(pdfbox)[:12])))
bad = [n for n in names if n.startswith("lib/") and not n.endswith("libcvtypst.so")]
print("unexpected lib entries: %s" % (bad or "none"))
