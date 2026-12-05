#!/usr/bin/env python3
"""Render-block fixtures for the template fork lane: one block per look and per fit level, as the app stores them.

WHY THIS FILE EXISTS. The block is produced by cv.core.RenderSnapshot.build (android/core/src/main/kotlin/cv/core/
RenderSnapshot.kt). The machine that wrote these files has no JVM, Gradle or Android SDK, so that function could not be
called. This is a line-for-line transcription of it (parse, compress, build), used to write the JSON the fork lane needs
to measure the template's block branches. It is not the source of truth: RenderSnapshot.kt is. It refuses to write
anything unless it reproduces the values the Kotlin tests assert, so a transcription that drifts fails here instead of
producing plausible wrong fixtures.

Regenerate with:  python3 engine-pdf/web/blocks/gen.py
When Gradle is back, the settling check is that RenderSnapshot.build with the same inputs writes byte-identical files.
"""
import hashlib
import json
import math
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
TEMPLATE = os.path.join(ROOT, "android/app/src/main/assets/pdf/template.typ")
TOKENS = os.path.join(ROOT, "android/app/src/main/assets/contract/tokens.json")
PAGE_MM = {"A4": (210.0, 297.0), "Letter": (215.9, 279.4)}

ROW = re.compile(r'^\s*"([a-z0-9-]+)":\s*\((.*)\),\s*$')


def pair(body, key):
    m = re.search(rf"{key}:\s*\(([^,]+),\s*([^)]+)\)", body)
    return (m.group(1).strip(), m.group(2).strip()) if m else None


def scalar(body, key):
    m = re.search(rf"{key}:\s*([0-9.]+(?:pt|em|mm)?)", body)
    return m.group(1) if m else None


def decl(text, key):
    m = re.search(rf"(?m)^#let {re.escape(key)} = (.*)$", text)
    return m.group(1) if m else None


def lits(text, key):
    d = decl(text, key)
    return re.findall(r"[0-9.]+(?:pt|em|mm)", d) if d else []


def mm(text, key):
    for lit in reversed(lits(text, key)):
        if lit.endswith("mm"):
            return float(lit[:-2])
    return None


def q(text, key):
    for lit in reversed(lits(text, key)):
        if lit.endswith("pt") or lit.endswith("em"):
            return lit
    return None


def family(text, name):
    d = decl(text, name)
    if not d:
        return set()
    m = re.search(r"tpl in \(([^)]*)\)", d)
    if not m:
        return set()
    return {v.strip().strip('"') for v in m.group(1).split(",") if v.strip()}


def parse(text):
    looks = {}
    for line in text.splitlines():
        m = ROW.match(line)
        if not m:
            continue
        lid, body = m.group(1), m.group(2)
        name, role, sec, lead = pair(body, "name"), pair(body, "role"), pair(body, "sec"), pair(body, "lead")
        contact, track, bodySize = scalar(body, "contact"), scalar(body, "track"), scalar(body, "body")
        secgap, entrygap, bulletgap = scalar(body, "secgap"), scalar(body, "entrygap"), scalar(body, "bulletgap")
        margin = scalar(body, "margin")
        if None in (name, role, sec, lead, contact, track, bodySize, secgap, entrygap, bulletgap, margin):
            continue
        looks[lid] = dict(name=name, role=role, contact=contact, sec=sec, track=track, body=bodySize,
                          lead=lead, secgap=secgap, entrygap=entrygap, bulletgap=bulletgap, margin=float(margin))
    if not looks:
        return None
    rail_w, rail_gap, rail_pad = mm(text, "rail-w"), mm(text, "rail-gap"), mm(text, "rail-pad")
    rail_body, rail_contact = q(text, "rbody"), q(text, "rcontact")
    if None in (rail_w, rail_gap, rail_pad, rail_body, rail_contact):
        return None
    band_looks, reversed_looks = family(text, "band-look"), family(text, "reversed")
    if not band_looks:
        return None
    floors, band_floor = {}, 0.0
    for m in re.finditer(r'(tpl == "([a-z0-9-]+)"|tpl in \(([^)]*)\)|band-look(?: or tpl == "twotone-1")?) '
                         r'\{ calc\.max\(mxb, ([0-9.]+)mm\) \}', text):
        v = float(m.group(4))
        if m.group(2):
            floors[m.group(2)] = v
        for lid in [x.strip().strip('"') for x in (m.group(3) or "").split(",") if x.strip()]:
            floors[lid] = v
        if m.group(1).startswith("band-look"):
            band_floor = v
    gm = re.search(r"if band-look and (?:idx == 1|first) \{ ([0-9.]+) \}", text)
    gap_mul = float(gm.group(1)) if gm else 1.0
    panel_inset = next((x for x in reversed(lits(text, "bpad")) if x.endswith("pt")), "6pt")
    return dict(looks=looks, rail_w=rail_w, rail_gap=rail_gap, rail_pad=rail_pad, rail_body=rail_body,
                rail_contact=rail_contact, band_looks=band_looks, reversed_looks=reversed_looks,
                floors=floors, band_floor=band_floor, gap_mul=gap_mul, panel_inset=panel_inset,
                rail_looks={"sidebar-1", "sidebarcolour-1"})


def num(s):
    return float(re.sub(r"(pt|em|mm)$", "", s))


def fmt(v):
    """Kotlin's fmt: two decimals, then an integer with no decimal point, else Java's shortest double string."""
    r = math.floor(v * 100.0 + 0.5) / 100.0
    return str(int(r)) if r == math.floor(r) else repr(r)


def compress(l, level):
    if level < 3:
        return l

    def cap(s, ceiling, lit):
        return lit if num(s) > ceiling else s

    out = dict(l)
    out["name"] = (cap(l["name"][0], 24.0, "24pt"), cap(l["name"][1], 23.0, "23pt"))
    out["lead"] = (cap(l["lead"][0], 0.756, "0.756em"), cap(l["lead"][1], 0.886, "0.886em"))
    out["secgap"] = cap(l["secgap"], 12.0, "12pt")
    out["entrygap"] = cap(l["entrygap"], 7.0, "7pt")
    return out


def build(text, look_id, margins_key="normal", level=0, footer=False, direction="ltr", scale=1.0,
          accent="#141414", page="A4"):
    template_hash = hashlib.sha256(text.encode()).hexdigest()[:12]
    t = parse(text)
    if t is None or look_id not in t["looks"]:
        return None
    raw = t["looks"][look_id]
    l = compress(raw, level)
    if level >= 3:
        body_used = "10pt" if num(l["body"]) > 10.0 else l["body"]
    else:
        body_used = fmt(num(l["body"]) * scale) + "pt"
    off = {"compact": -3.0, "relaxed": 4.0}.get(margins_key, 0.0)
    mx0 = max(12.0, raw["margin"] + off)
    mxb = min(mx0, 12.0) if level >= 2 else mx0
    floor = t["floors"].get(look_id, 0.0)
    if not floor and (look_id in t["band_looks"] or look_id == "twotone-1"):
        floor = t["band_floor"]
    side = max(mxb, floor) if floor > 0 else mxb
    has_rail = look_id in t["rail_looks"]
    start = side + (t["rail_w"] + t["rail_gap"] if has_rail else 0.0)
    my = 12.0 if level >= 2 else max(12.0, mx0 - 4.0)
    top = my + (0.3 if level >= 3 else 1.0)
    bottom = my + (5.2 if footer else 1.2)
    band_pad = next((x for x in reversed(lits(text, "bpad")) if x.endswith("pt")), None)
    outsets = [x for x in lits(text, "bset") if x.endswith("pt")]
    w, h = PAGE_MM.get(page, PAGE_MM["A4"])

    block = {
        "schema": 1,
        "fitLevel": level,
        "templateId": look_id,
        "templateHash": template_hash,
        "page": {"width": fmt(w) + "mm", "height": fmt(h) + "mm"},
        "size": {
            "name": {"ltr": l["name"][0], "rtl": l["name"][1]},
            "role": {"ltr": l["role"][0], "rtl": l["role"][1]},
            "contact": l["contact"],
            "sec": {"ltr": l["sec"][0], "rtl": l["sec"][1]},
            "track": l["track"],
            "body": body_used,
            "lead": {"ltr": l["lead"][0], "rtl": l["lead"][1]},
            "secgap": l["secgap"],
            "entrygap": l["entrygap"],
            "bulletgap": l["bulletgap"],
        },
        "margins": {"top": fmt(top) + "mm", "bottom": fmt(bottom) + "mm",
                    "start": fmt(start) + "mm", "end": fmt(side) + "mm"},
        "rail": ({"dropped": False, "width": fmt(t["rail_w"]) + "mm", "gap": fmt(t["rail_gap"]) + "mm",
                  "pad": fmt(t["rail_pad"]) + "mm", "textWidth": fmt(t["rail_w"] - 2 * t["rail_pad"]) + "mm",
                  "body": t["rail_body"], "contact": t["rail_contact"]}
                 if has_rail else {"dropped": True}),
        "accent": accent,
        "inputs": {"footer": footer, "dir": direction, "fontSizeScale": scale},
    }
    if look_id in t["band_looks"]:
        pad_f = 0.3 if level >= 3 else 1.0
        block["band"] = {
            "reversed": look_id in t["reversed_looks"],
            "fill": accent if look_id == "bandcolour-1" else ("#EDEDED" if look_id == "creative-1" else "#F2F2F2"),
            "padding": band_pad or "0pt",
            "outset": (outsets[0] if len(outsets) > 0 else "8pt") if look_id == "creative-1"
                      else (outsets[1] if len(outsets) > 1 else "6pt"),
            "insetTop": fmt(math.floor(6.5 * pad_f * 100.0 + 0.5) / 100.0) + "pt",
            "insetBottom": fmt(math.floor(max(5.0 * pad_f, 9.0) * 100.0 + 0.5) / 100.0) + "pt",
            "marginFloor": fmt(t["band_floor"]) + "mm",
            "sectionGapMul": t["gap_mul"],
        }
    return block


def self_check(text):
    """The values the Kotlin tests assert. A transcription that drifts from RenderSnapshot.kt fails here."""
    def s(b, path):
        for k in path.split("."):
            b = b[k]
        return b

    t = parse(text)
    assert t is not None, "template.typ does not parse: no document would get a block"
    assert len(t["looks"]) == 19, f"19 looks expected, got {len(t['looks'])}"
    assert (t["rail_w"], t["rail_gap"], t["rail_pad"]) == (58.0, 8.0, 4.0)
    assert (t["rail_body"], t["rail_contact"]) == ("8.5pt", "8.5pt")
    assert t["band_looks"] == {"band-1", "bandcolour-1", "creative-1"}, t["band_looks"]
    assert t["reversed_looks"] == {"bandcolour-1", "twotone-1"}, t["reversed_looks"]
    assert t["gap_mul"] == 0.5 and t["band_floor"] == 14.5 and t["panel_inset"] == "0pt"
    assert t["floors"]["cards-1"] == 15.0 and t["floors"]["boldheaders-1"] == 12.3

    c = build(text, "clean-1")
    assert (s(c, "margins.end"), s(c, "margins.start"), s(c, "margins.top"), s(c, "margins.bottom")) == \
        ("15mm", "15mm", "13mm", "13.2mm"), c["margins"]
    assert s(c, "size.body") == "10.5pt" and "band" not in c
    sb = build(text, "sidebar-1")
    assert (s(sb, "margins.end"), s(sb, "margins.start")) == ("14mm", "80mm"), sb["margins"]
    c2 = build(text, "clean-1", level=2)
    assert (s(c2, "margins.end"), s(c2, "margins.top")) == ("12mm", "13mm"), c2["margins"]
    b1 = build(text, "band-1")
    assert (s(b1, "band.fill"), s(b1, "band.outset"), s(b1, "band.sectionGapMul"), s(b1, "band.marginFloor"),
            s(b1, "band.insetBottom")) == ("#F2F2F2", "6pt", 0.5, "14.5mm", "9pt"), b1["band"]
    cr = build(text, "creative-1")
    assert (s(cr, "band.fill"), s(cr, "band.outset")) == ("#EDEDED", "8pt"), cr["band"]
    bc = build(text, "bandcolour-1", accent="#0F766E")
    assert (s(bc, "band.fill"), s(bc, "band.reversed"), s(bc, "band.insetBottom")) == ("#0F766E", True, "9pt"), bc["band"]
    assert s(build(text, "boldheaders-1", level=2), "margins.end") == "12.3mm"
    assert s(build(text, "magazine-1", level=2), "margins.end") == "12.3mm"
    assert s(build(text, "band-1", level=2), "margins.end") == "14.5mm"
    assert s(build(text, "twotone-1", level=3), "margins.end") == "14.5mm"
    m3 = build(text, "magazine-1", level=3)
    assert s(m3, "size.name") == {"ltr": "24pt", "rtl": "23pt"}, s(m3, "size.name")
    assert s(m3, "size.secgap") == "12pt" and s(m3, "size.entrygap") == "7pt"
    assert build(text, "nope-1") is None
    print("self-check: all 20 asserted values reproduced")


SCHEMA = os.path.join(ROOT, "contracts/resolved-cv.schema.json")


def validate(value, schema, path="render"):
    """The contract's own rules, read from contracts/resolved-cv.schema.json rather than restated here."""
    errs = []
    t = schema.get("type")
    if "const" in schema and value != schema["const"]:
        errs.append(f"{path}: must be {schema['const']}, got {value!r}")
    if t == "object":
        if not isinstance(value, dict):
            return [f"{path}: must be an object"]
        for k in schema.get("required", []):
            if k not in value:
                errs.append(f"{path}.{k}: missing")
        for k, sub in schema.get("properties", {}).items():
            if k in value:
                errs += validate(value[k], sub, f"{path}.{k}")
    elif t == "array":
        if not isinstance(value, list):
            errs.append(f"{path}: must be an array")
        for i, v in enumerate(value if isinstance(value, list) else []):
            errs += validate(v, schema.get("items", {}), f"{path}[{i}]")
    elif t == "string":
        if not isinstance(value, str):
            errs.append(f"{path}: must be a string, got {value!r}")
        elif "pattern" in schema and not re.match(schema["pattern"], value):
            errs.append(f"{path}: {value!r} does not match {schema['pattern']}")
    elif t == "integer":
        if not isinstance(value, int) or isinstance(value, bool):
            errs.append(f"{path}: must be an integer, got {value!r}")
    elif t == "number":
        if not isinstance(value, (int, float)) or isinstance(value, bool):
            errs.append(f"{path}: must be a number, got {value!r}")
    elif t == "boolean":
        if not isinstance(value, bool):
            errs.append(f"{path}: must be a boolean, got {value!r}")
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]:
            errs.append(f"{path}: {value} below {schema['minimum']}")
        if "maximum" in schema and value > schema["maximum"]:
            errs.append(f"{path}: {value} above {schema['maximum']}")
    return errs


def write(path, block):
    render_schema = json.load(open(SCHEMA, encoding="utf-8"))["$defs"]["Render"]
    errs = validate(block, render_schema)
    assert not errs, f"{os.path.basename(path)} does not satisfy the contract: {errs}"
    body = json.dumps(block, ensure_ascii=False, indent=2) + "\n"
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(body)
    return hashlib.sha256(body.encode()).hexdigest()


def main():
    text = open(TEMPLATE, encoding="utf-8").read()
    self_check(text)
    looks = list(parse(text)["looks"].keys())
    colours = {}
    try:
        root = json.load(open(TOKENS, encoding="utf-8"))
        for lid, v in (root.get("templates", {}).get("items", {}) or {}).items():
            c = (v or {}).get("colour")
            if c:
                colours[lid] = c
    except FileNotFoundError:
        pass

    for d in ("tokens", "stress", "letter", "rtl"):
        p = os.path.join(HERE, d)
        if os.path.isdir(p):
            for f in os.listdir(p):
                if f.endswith(".json"):
                    os.remove(os.path.join(p, f))
    for f in os.listdir(HERE):
        if f.endswith(".json") and f != "MANIFEST.json":
            os.remove(os.path.join(HERE, f))

    manifest = {
        "template": "android/app/src/main/assets/pdf/template.typ",
        "templateSha256": hashlib.sha256(text.encode()).hexdigest(),
        "templateHashInBlocks": hashlib.sha256(text.encode()).hexdigest()[:12],
        "generatedBy": "engine-pdf/web/blocks/gen.py, a transcription of cv.core.RenderSnapshot.build",
        "sets": {},
        "blocks": [],
    }

    # 1. the base set: what case 02-en-experienced would carry, one per look per level
    base_inputs = {"case": "engine-pdf/web/cases/02-en-experienced.resolved.json", "page": "A4", "dir": "ltr",
                   "margins": "normal", "fontSizeScale": 1.0, "footer": False, "accent": "#141414"}
    manifest["sets"]["base"] = dict(base_inputs, note="the case's own style.accent is #141414, and in the app the "
                                                       "document's accent wins over the look's tokens colour")
    for look in looks:
        for level in range(4):
            b = build(text, look, level=level)
            name = f"{look}.L{level}.json"
            sha = write(os.path.join(HERE, name), b)
            manifest["blocks"].append(dict(base_inputs, file=name, look=look, level=level, sha256=sha))

    # 2. the signature-colour set: the same blocks with the look's own tokens colour, for the colour paths
    tok_inputs = dict(base_inputs, accent="the look's templates.items colour in contracts/tokens.json")
    manifest["sets"]["tokens"] = dict(tok_inputs, note="accent = tokens colour; identical to the base set for a look "
                                                      "with no colour of its own")
    for look in sorted(colours):
        for level in range(4):
            b = build(text, look, level=level, accent=colours[look])
            name = f"tokens/{look}.L{level}.json"
            sha = write(os.path.join(HERE, name), b)
            manifest["blocks"].append(dict(tok_inputs, file=name, look=look, level=level,
                                           accentValue=colours[look], sha256=sha))

    # 3. the stress set: case 06-ar-multi-page (rtl) for the three looks with structure the base set does not reach
    stress_inputs = {"case": "engine-pdf/web/cases/06-ar-multi-page.resolved.json", "page": "A4", "dir": "rtl",
                     "margins": "normal", "footer": False, "accent": "#141414"}
    manifest["sets"]["stress"] = dict(stress_inputs, note="rtl multi-page; band-1 at level 0 is the fontSizeScale 1.4 "
                                                         "variant (body 10.5pt x 1.4 = 14.7pt)")
    for look in ("sidebar-1", "band-1", "creative-1"):
        for level in (0, 3):
            scale = 1.4 if (look == "band-1" and level == 0) else 1.0
            b = build(text, look, level=level, direction="rtl", scale=scale)
            name = f"stress/{look}.L{level}" + (f".s{scale}" if scale != 1.0 else "") + ".json"
            sha = write(os.path.join(HERE, name), b)
            manifest["blocks"].append(dict(stress_inputs, file=name, look=look, level=level,
                                           fontSizeScale=scale, sha256=sha))

    # 4. the two axes the base set holds fixed: page size and direction. Each file differs from its base counterpart in
    # exactly one field, so the full grid would be 152 copies of a one-field delta; levels 0 and 3 cover both ends of the
    # level axis, where the caps and the pad/gap factors fire.
    for name, kw, extra in (("letter", {"page": "Letter"}, {"page": "Letter"}),
                            ("rtl", {"direction": "rtl"}, {"dir": "rtl"})):
        set_inputs = dict(base_inputs, **extra)
        manifest["sets"][name] = dict(set_inputs, note=f"{name} axis, levels 0 and 3 only: every value except "
                                                        f"{'page size' if name == 'letter' else 'direction'} equals the base set")
        for look in looks:
            for level in (0, 3):
                b = build(text, look, level=level, **kw)
                fname = f"{name}/{look}.L{level}.json"
                sha = write(os.path.join(HERE, fname), b)
                manifest["blocks"].append(dict(set_inputs, file=fname, look=look, level=level, sha256=sha))

    with open(os.path.join(HERE, "MANIFEST.json"), "w", encoding="utf-8") as f:
        f.write(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    print(f"wrote {len(manifest['blocks'])} blocks for {len(looks)} looks at levels 0-3, plus {len(colours)} colour "
          f"looks and 6 stress blocks")
    print("template sha256", manifest["templateSha256"])


if __name__ == "__main__":
    main()
