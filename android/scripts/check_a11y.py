#!/usr/bin/env python3
"""Static accessibility checks for the Compose UI (no device needed).

Rules (each one is a real screen-reader / touch / large-font risk):
  A1 Icon() must pass a contentDescription (null only inside a labeled parent).
  A2 Image() must pass a non-null contentDescription.
  A3 .clickable must pass a role.
  A4 Text with maxLines must set overflow.
  A5 No literal font sizes in UI code: every size comes from tokens (sp).
  A6 No literal user-visible strings in Text(...): all copy comes from the contract.
  A7 No physical left/right padding or alignment: use start/end so RTL mirrors.
  A8 Every IconButton / Switch must carry a label (contentDescription) somewhere.
"""
import re, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent / "app/src/main/kotlin/cv/app"
files = sorted(root.glob("*.kt"))
problems = []

def add(rule, f, ln, msg):
    problems.append((rule, f.name, ln, msg))

for f in files:
    lines = f.read_text(encoding="utf-8").splitlines()
    for i, line in enumerate(lines, 1):
        s = line.strip()
        # A1: a label may be the 2nd positional arg (Icon(icon, "label", ...)) or contentDescription = "..."
        m = re.search(r"\bIcon\(\s*([\w.]+)\s*(?:,\s*([^,()]*)\s*,|\s*\)|,\s*modifier)", s)
        if m and "IconButton(" not in s:
            second = (m.group(2) or "").strip()
            if second in ("", "null") and "contentDescription" not in s:
                add("A1", f, i, "Icon() without a label")
        # A2
        m = re.search(r"\bImage\(\s*[\w.]+,\s*(null|[^,]+),", s)
        if m and m.group(1) == "null":
            add("A2", f, i, "Image() with null contentDescription")
        # A3
        if ".clickable(" in s and "role" not in s:
            add("A3", f, i, "clickable without role")
        # A4
        if "maxLines" in s and "overflow" not in s:
            add("A4", f, i, "maxLines without overflow")
        # A5
        if re.search(r"fontSize\s*=\s*\d", s):
            add("A5", f, i, "literal fontSize")
        # A6
        m = re.search(r'\bText\(\s*"([^"]{2,})"', s)
        if m:
            # strip ${...} interpolations; what is left must not contain words (punctuation separators are fine)
            lit = m.group(1)
            lit = re.sub(r"\$\{[^}]*\}", "", lit)      # ${expr}
            lit = re.sub(r"\$\{[^}]*$", "", lit)        # ${expr cut off by a nested quote
            lit = re.sub(r"\$[A-Za-z_][\w.]*", "", lit)  # $name
            if re.search(r"[A-Za-z\u0600-\u06FF]{2}", lit):
                add("A6", f, i, 'literal UI string: "%s"' % lit[:40])
        # A7
        if re.search(r"padding\(\s*(left|right)\s*=", s) or "Alignment.CenterLeft" in s or "Alignment.CenterRight" in s:
            add("A7", f, i, "physical left/right in layout")
        # A8
        if "IconButton(" in s and "contentDescription" not in s and "AppIconButton" not in s:
            add("A8", f, i, "IconButton without a label")

print("checked %d Kotlin files under %s" % (len(files), root))
by_rule = {}
for r, fn, ln, msg in problems:
    by_rule.setdefault(r, []).append((fn, ln, msg))
for r in sorted(by_rule):
    print("  %s: %d" % (r, len(by_rule[r])))
    for fn, ln, msg in by_rule[r]:
        print("     %s:%d  %s" % (fn, ln, msg))
print("RESULT: %s (%d findings)" % ("PASS" if not problems else "FAIL", len(problems)))
sys.exit(0 if not problems else 1)
