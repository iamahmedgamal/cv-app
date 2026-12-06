#let data = json(bytes(sys.inputs.at("data")))
// ---- render block (STYLE-SURFACE-SPEC 6a, contracts 1.0.65). When the document carries one, the values below are the
// document's own literals and nothing is derived again; absent, every line computes exactly as it did before. A block
// that is present must be complete: a missing value is refused, never filled with a default.
#let rb = data.at("render", default: none)
#let len-of(s) = float(s.slice(0, s.len() - 2))
#let mmv(s) = len-of(s) * 1mm
#let ptv(s) = len-of(s) * 1pt
#let emv(s) = len-of(s) * 1em
#let rb-required = ("schema", "fitLevel", "templateId", "templateHash", "page", "size", "margins", "rail", "accent", "inputs")
#let rb-missing(r) = {
  let top = rb-required.filter(k => not (k in r))
  let page = if "page" in r { ("width", "height").filter(k => not (k in r.page)).map(k => "page." + k) } else { () }
  let size = if "size" in r { ("name", "role", "contact", "sec", "track", "body", "lead", "secgap", "entrygap", "bulletgap").filter(k => not (k in r.size)).map(k => "size." + k) } else { () }
  let pairs = if "size" in r {
    ("name", "role", "sec", "lead").map(p => if p in r.size { ("ltr", "rtl").filter(k => not (k in r.size.at(p))).map(k => "size." + p + "." + k) } else { () }).flatten()
  } else { () }
  let margins = if "margins" in r { ("top", "bottom", "start", "end").filter(k => not (k in r.margins)).map(k => "margins." + k) } else { () }
  let rail = if "rail" in r and not ("dropped" in r.rail and r.rail.dropped == true) { ("dropped", "width", "gap", "pad", "textWidth", "body", "contact").filter(k => not (k in r.rail)).map(k => "rail." + k) } else { () }
  let inputs = if "inputs" in r { ("footer", "dir", "fontSizeScale").filter(k => not (k in r.inputs)).map(k => "inputs." + k) } else { () }
  let band = if "band" in r { ("reversed", "fill", "padding", "outset", "insetTop", "insetBottom", "marginFloor", "sectionGapMul").filter(k => not (k in r.band)).map(k => "band." + k) } else { () }
  top + page + size + pairs + margins + rail + inputs + band
}
#if rb != none {
  let bad = rb-missing(rb)
  if bad.len() > 0 { panic("render block incomplete: " + bad.join(", ")) }
  if rb.schema != 1 { panic("render block schema " + str(rb.schema) + " is not 1") }
}
#let lvl = int(sys.inputs.at("level", default: "0"))
#let tpl = data.templateId
#if rb != none and rb.templateId != tpl { panic("render block is for " + rb.templateId + ", the document is " + tpl) }
// The block's values belong to the level it was computed at. Any other level is a fit probe: it derives from the table,
// exactly as a document without a block does, so a sweep can still find the level that fits.
#let use-rb = rb != none and lvl == rb.fitLevel
// The footer strip is a render-time input, never a stored one: the engine compiles a document with foot=0, counts the
// pages and recompiles with foot=1 only when there are two or more, because reserving the strip can change the page
// count. A block therefore cannot carry it - rb.inputs.footer is a record of what the document was when it was stored,
// and reading it here left every multi-page document rendered from a block without its strip.
#let foot = int(sys.inputs.at("foot", default: "0"))
#let isr = if rb != none { rb.inputs.dir == "rtl" } else { data.dir == "rtl" }
// v2 look (lane G redesign): per-template numbers. Arabic values differ only where the script needs it.
#let P = (
  "clean-1": (name: (24pt, 23pt), role: (10pt, 11pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10.5pt, lead: (0.756em, 0.886em), secgap: 12pt, entrygap: 7pt, bulletgap: 2.6pt, margin: 15),
  "institutional-1": (name: (20pt, 20pt), role: (10pt, 11pt), contact: 9pt, sec: (9pt, 12pt), track: 0.085em, body: 10pt, lead: (0.786em, 0.916em), secgap: 11pt, entrygap: 10pt, bulletgap: 2.4pt, margin: 18),
  "classic-1": (name: (26pt, 24pt), role: (10pt, 11pt), contact: 8.5pt, sec: (10pt, 12.5pt), track: 0.09em, body: 10.5pt, lead: (0.766em, 0.906em), secgap: 13pt, entrygap: 7.5pt, bulletgap: 2.8pt, margin: 18),
  "compact-1": (name: (20pt, 20pt), role: (8.5pt, 9.5pt), contact: 8pt, sec: (9pt, 11.5pt), track: 0.078em, body: 10pt, lead: (0.736em, 0.836em), secgap: 9pt, entrygap: 5.5pt, bulletgap: 2pt, margin: 14),
  "minimal-1": (name: (22pt, 21pt), role: (10pt, 11pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10.5pt, lead: (0.836em, 0.966em), secgap: 16pt, entrygap: 13pt, bulletgap: 3pt, margin: 22),
  "executive-1": (name: (26pt, 24pt), role: (10pt, 11pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.09em, body: 10.5pt, lead: (0.786em, 0.916em), secgap: 14pt, entrygap: 12pt, bulletgap: 2.8pt, margin: 18),
  "boldheaders-1": (name: (23pt, 22pt), role: (10pt, 11pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10.5pt, lead: (0.756em, 0.886em), secgap: 13pt, entrygap: 10.5pt, bulletgap: 2.6pt, margin: 15),
  "magazine-1": (name: (32pt, 30pt), role: (10pt, 11pt), contact: 8.5pt, sec: (10pt, 12.5pt), track: 0.085em, body: 10.5pt, lead: (0.786em, 0.916em), secgap: 14pt, entrygap: 12pt, bulletgap: 2.8pt, margin: 16),
  "cards-1": (name: (22pt, 21pt), role: (10pt, 11pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10pt, lead: (0.736em, 0.866em), secgap: 12pt, entrygap: 8pt, bulletgap: 2.4pt, margin: 15),
  "marker-1": (name: (23pt, 22pt), role: (10pt, 11pt), contact: 8.5pt, sec: (10pt, 12.5pt), track: 0.085em, body: 10.5pt, lead: (0.786em, 0.916em), secgap: 13pt, entrygap: 11pt, bulletgap: 2.6pt, margin: 16),
  "organised-1": (name: (22pt, 21pt), role: (10pt, 11pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10.5pt, lead: (0.786em, 0.916em), secgap: 12pt, entrygap: 10pt, bulletgap: 2.4pt, margin: 16),
  "creative-1": (name: (23pt, 22pt), role: (10pt, 11pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10.5pt, lead: (0.786em, 0.916em), secgap: 12pt, entrygap: 10.5pt, bulletgap: 2.6pt, margin: 15),
  "twotone-1": (name: (28pt, 26pt), role: (10pt, 11pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10.5pt, lead: (0.786em, 0.916em), secgap: 12pt, entrygap: 11pt, bulletgap: 2.6pt, margin: 15),
  "band-1": (name: (23pt, 22pt), role: (10pt, 11pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10.5pt, lead: (0.786em, 0.916em), secgap: 12pt, entrygap: 10.5pt, bulletgap: 2.6pt, margin: 15),
  "bandcolour-1": (name: (24pt, 23pt), role: (10pt, 11pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10.5pt, lead: (0.786em, 0.916em), secgap: 12pt, entrygap: 10.5pt, bulletgap: 2.6pt, margin: 15),
  "sidebar-1": (name: (21pt, 20pt), role: (9.5pt, 10.5pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10pt, lead: (0.736em, 0.866em), secgap: 10pt, entrygap: 9pt, bulletgap: 2.2pt, margin: 14),
  "sidebarcolour-1": (name: (21pt, 20pt), role: (9.5pt, 10.5pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10pt, lead: (0.736em, 0.866em), secgap: 10pt, entrygap: 9pt, bulletgap: 2.2pt, margin: 14),
  "timeline-1": (name: (22pt, 21pt), role: (10pt, 11pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10pt, lead: (0.736em, 0.866em), secgap: 12pt, entrygap: 11pt, bulletgap: 2.4pt, margin: 16),
  "tabular-1": (name: (22pt, 21pt), role: (10pt, 11pt), contact: 8.5pt, sec: (9.5pt, 12pt), track: 0.085em, body: 10pt, lead: (0.736em, 0.866em), secgap: 12pt, entrygap: 10pt, bulletgap: 2.4pt, margin: 16),
  "framed-1": (name: (26pt, 24pt), role: (10pt, 11pt), contact: 8.5pt, sec: (10pt, 12.5pt), track: 0.085em, body: 10.5pt, lead: (0.786em, 0.916em), secgap: 12pt, entrygap: 10.5pt, bulletgap: 2.6pt, margin: 16),
).at(data.templateId, default: none)
// Level 3 is maximum compression: every look comes down to one dense floor, so a look's roomier defaults cannot cost a page when the user asks for fewer pages. Gaps never exceed the clean-1 values and leading never exceeds it either; the 1em floor above headings still applies on top.
#let P = if lvl >= 3 { (
  name: (calc.min(P.name.at(0), 24pt), calc.min(P.name.at(1), 23pt)), role: P.role, contact: P.contact, sec: P.sec, track: P.track, body: P.body,
  lead: (calc.min(P.lead.at(0), 0.756em), calc.min(P.lead.at(1), 0.886em)),
  secgap: calc.min(P.secgap, 12pt), entrygap: calc.min(P.entrygap, 7pt), bulletgap: P.bulletgap, margin: P.margin) } else { P }
#let Pt = P
#let P = if use-rb { (
  name: (ptv(rb.size.name.ltr), ptv(rb.size.name.rtl)),
  role: (ptv(rb.size.role.ltr), ptv(rb.size.role.rtl)),
  contact: ptv(rb.size.contact),
  sec: (ptv(rb.size.sec.ltr), ptv(rb.size.sec.rtl)),
  track: emv(rb.size.track),
  body: ptv(rb.size.body),
  lead: (emv(rb.size.lead.ltr), emv(rb.size.lead.rtl)),
  secgap: ptv(rb.size.secgap),
  entrygap: ptv(rb.size.entrygap),
  bulletgap: ptv(rb.size.bulletgap),
  margin: Pt.margin,
) } else { Pt }
#let L = (i) => if isr { i.at(1) } else { i.at(0) }
#let pad = if lvl >= 3 { 0.3 } else { 1.0 }
#let off = (compact: -3, normal: 0, relaxed: 4).at(data.style.margins, default: 0)
// sidebar family: a 58 mm rail at the start margin (4 mm insets, 50 mm of text) carries the contacts, the skills and the
// languages; the main column carries the name and everything else. The rail is a second reading block, never a second
// column of roles. Page margins are asymmetric: start 14 + 58 + 8 = 80 mm, end 14 mm.
#let side-look = if rb != none { not rb.rail.dropped } else { tpl in ("sidebar-1", "sidebarcolour-1") }
#let side-colour = tpl == "sidebarcolour-1"
// the rail's numbers do not vary by fit level, so the block's own numbers are used whenever it has a rail
#let rail-stored = rb != none and not rb.rail.dropped
#let rail-w = if rail-stored { mmv(rb.rail.width) } else { 58mm }
#let rail-gap = if rail-stored { mmv(rb.rail.gap) } else { 8mm }
#let rail-pad = if rail-stored { mmv(rb.rail.pad) } else { 4mm }
#let rail-text-w = if rail-stored { mmv(rb.rail.textWidth) } else { rail-w - 2 * rail-pad }
#let rbody = if rail-stored { ptv(rb.rail.body) } else { 8.5pt }
// Rail contacts keep their own size token: a clipped contact is one line, so its size is tuned on its own without
// moving the skills, the languages or the rail headings.
#let rcontact = if rail-stored { ptv(rb.rail.contact) } else { 8.5pt }
#let rail-edge = if isr { "left" } else { "right" }
// timeline: a 26 mm date rail with a hairline down the page, the role text in the main column. Dates stay text.
#let tl-look = tpl == "timeline-1"
#let tl-w = 34mm
#let tl-gap = 4mm
#let tl-ind = tl-w + tl-gap
#let tl-side = if isr { "right" } else { "left" }
// tabular: dates in a 30 mm label column beside each role, inside the text column, with an accent rule under each heading
#let tab-look = tpl == "tabular-1"
#let lab-w = if tab-look { 38mm } else { tl-w }
#let lab-gap = if tab-look { 6mm } else { tl-gap }
#let mx0 = calc.max(12, P.margin + off) * 1mm
#let mxb = if lvl >= 2 { calc.min(mx0, 12mm) } else { mx0 }
#let band-look = if rb != none { "band" in rb } else { tpl in ("band-1", "bandcolour-1", "creative-1") }
// the half section gap before a band's first section: stored with the band, 0.5 by the template's own rule
#let band-mul(first) = if use-rb and "band" in rb { if first { rb.band.sectionGapMul } else { 1.0 } } else { if band-look and first { 0.5 } else { 1.0 } }
#let mx = if use-rb { mmv(rb.margins.end) } else if tpl == "cards-1" { calc.max(mxb, 15mm) } else if band-look or tpl == "twotone-1" { calc.max(mxb, 14.5mm) } else if tpl in ("boldheaders-1", "marker-1", "magazine-1") { calc.max(mxb, 12.3mm) } else { mxb }
#let mstart = if use-rb { mmv(rb.margins.start) } else if side-look { mx + rail-w + rail-gap } else { mx }
// the header allowance is not stored, so the header's own offset is recovered from the stored top
#let my = if use-rb { mmv(rb.margins.top) - (if lvl >= 3 { 0.3mm } else { 1.0mm }) } else if lvl >= 2 { 12mm } else { calc.max(12mm, mx0 - 4mm) }
#let mtop = if use-rb { mmv(rb.margins.top) } else { my + (if lvl >= 3 { 0.3mm } else { 1.0mm }) }
// the block stores the bottom margin with the footer off (1.2mm allowance); a document that prints a footer needs the
// 5.2mm allowance, so the 4mm difference is added here, exactly as the no-block path adds it from the same base
#let mbot = if use-rb { mmv(rb.margins.bottom) + (if foot == 1 { 4.0mm } else { 0mm }) } else { my + (if foot == 1 { 5.2mm } else { 1.2mm }) }
#let scale = data.style.fontSizeScale
#let body = if use-rb { ptv(rb.size.body) } else if lvl >= 3 { calc.min(10pt, P.body) } else { P.body * scale }
#let gap = if lvl >= 1 { 0.6 } else { 1.0 }
// Spacing floor (v1.0.27): a section heading and an entry heading keep at least one body line (1em of the body size) above them at EVERY level.
#let floor = body
#let ink = rgb("#141414")
#let muted = rgb("#4A4A4A")
#let c333 = rgb("#333333")
#let bulcol = rgb("#6B6B6B")
#let hair = rgb("#BDBDBD")
#set document(title: data.header.name.map(r => r.text).join(), author: (), keywords: if sys.inputs.at("tplhash", default: none) == none { () } else { ("tpl-" + sys.inputs.at("tplhash"),) })
#let accent = if rb != none { rgb(rb.accent) } else { rgb(data.style.accent) }
#let colour-look = tpl in ("boldheaders-1", "magazine-1", "cards-1", "marker-1", "framed-1")
#let white = rgb("#FFFFFF")
#let rail-fg = if side-colour { white } else { ink }
#let rail-muted = if side-colour { white } else { c333 }
// reversed: the header text sits inside a colour fill and is painted white
#let reversed = if rb != none and "band" in rb { rb.band.reversed } else { tpl in ("bandcolour-1", "twotone-1") }
#let tt-skip = tpl == "twotone-1" and data.sections.len() > 0 and data.sections.at(0).kind == "summary"
#let dg(n, chars) = str(n).clusters().map(c => chars.clusters().at(int(c))).join()
// Footer (v2.1): hairline, document name on the start edge, "Page k of N" on the end edge; only on CVs of 2 or more pages. It sits inside the existing bottom margin (no extra margin, so 1-page capacity is unchanged).
#let footer-fn = context {
  let total = counter(page).final().first()
  let f = data.at("footer", default: none)
  if f != none and total > 1 {
    let here = counter(page).get().first()
    let nm = data.header.name.map(r => r.text).join()
    block(width: 100%, breakable: false, inset: (top: 1.6mm))[
      #line(length: 100%, stroke: 0.5pt + hair)
      #v(1.2mm)
      #text(size: 7.5pt, top-edge: "cap-height", bottom-edge: "baseline", fill: rgb("#575757"))[#grid(columns: (1fr, auto), column-gutter: 8pt, nm, [#f.page #dg(here, f.digitChars) #f.of #dg(total, f.digitChars)])]
    ]
  }
}
#let fx = calc.max(0mm, calc.min(6mm, mx - 12.2mm))
#let fy = calc.max(0mm, calc.min(5mm, my - 12.2mm))
#let bl = L(P.lead) - (if lvl >= 1 { 0.08em } else { 0em })
#let rs(r) = if r.at("isolate", default: false) { "\u{2066}" + r.text + "\u{2069}" } else { r.text }
#let wa-end = regex("^(|.*\\s)(\u{0648}|\u{05D5}) $")
#let break-token-to(raw, sz, avail) = {
  let cs = raw.clusters()
  let out = ()
  let i = 0
  while i < cs.len() {
    let lo = 1
    let hi = cs.len() - i
    while lo < hi {
      let mid = calc.ceil((lo + hi) / 2)
      if measure(text(size: sz)[#cs.slice(i, i + mid).join()]).width <= avail { lo = mid } else { hi = mid - 1 }
    }
    out.push(cs.slice(i, i + lo).join())
    i += lo
  }
  out.join(linebreak())
}
#let runstr(runs) = {
  let out = ()
  let i = 0
  while i < runs.len() {
    let r = runs.at(i)
    if r.at("isolate", default: false) {
      let group = ()
      let rawgroup = ""
      let more = true
      while more {
        let token = runs.at(i)
        let punct = if i + 1 < runs.len() and runs.at(i + 1).text.match(regex("^[.,;:!?،؛]+$")) != none { runs.at(i + 1).text } else { "" }
        rawgroup += token.text + punct
        group.push(text(dir: ltr)[#("\u{2066}" + token.text + punct + "\u{2069}")])
        i += if punct == "" { 1 } else { 2 }
        if i + 1 < runs.len() and runs.at(i).text.match(regex("^ *و *$")) != none and runs.at(i + 1).at("isolate", default: false) {
          rawgroup += runs.at(i).text
          group.push(runs.at(i).text)
          i += 1
        } else { more = false }
      }
      out.push(context {
        let avail = if side-look { 50mm } else { page.width - 2 * mx - 20pt - (if tl-look { tl-ind } else if tab-look { lab-w + lab-gap } else { 0pt }) }
        let ct = text(dir: if isr { rtl } else { ltr })[#group.join()]
        if measure(ct).width > avail {
          box(width: avail)[#text(dir: ltr)[#break-token-to(rawgroup, text.size, avail)]]
        } else { box(ct) }
      })
    } else { out.push(r.text); i += 1 }
  }
  out.join()
}
#let sect-title(t, wrapped: false, idx: 0, ab: none) = {
  let sz = L(P.sec)
  let lab = if isr or side-look { text(size: sz, weight: "bold", fill: ink)[#t] } else { text(size: sz, weight: "bold", fill: ink, tracking: P.track)[#smallcaps(t)] }
  // the first heading under a header panel sits closer to it: the panel already separates the sections
  let sg = band-mul(idx == 1)
  let above = if ab != none { ab } else if wrapped { 0pt } else { (calc.max(P.secgap * gap, floor) + bl) * sg }
  if tpl == "institutional-1" {
    block(above: above, below: 4pt * gap, breakable: false, sticky: true, width: 100%, fill: rgb("#F2F2F2"), inset: (x: 5pt, y: 3pt * pad))[#lab]
  } else if tpl == "classic-1" {
    block(above: above, below: 4pt * gap, breakable: false, sticky: true, width: 100%)[
      #align(center)[#box(stroke: (bottom: 0.8pt + accent), inset: (bottom: if lvl >= 1 { if isr { 2.5pt } else { 1.5pt } } else if isr { 4pt } else { 2pt }))[#lab]]
    ]
  } else if tpl == "compact-1" {
    block(above: above, below: 3.5pt * gap, breakable: false, sticky: true, width: 100%)[
      #lab
      #v(if isr { 2.5pt } else { 0.5pt })
      #line(length: 100%, stroke: 1.1pt + accent)
    ]
  } else if tpl == "minimal-1" {
    block(above: above, below: 4pt * gap, breakable: false, sticky: true, width: 100%)[#text(size: sz, weight: "bold", fill: ink)[#t]]
  } else if tpl == "executive-1" {
    block(above: above, below: 4pt * gap, breakable: false, sticky: true, width: 100%)[
      #line(length: 100%, stroke: 0.8pt + accent)
      #v(if isr { 3pt } else { 2pt })
      #lab
    ]
  } else if tpl == "boldheaders-1" {
    block(above: above, below: 4pt * gap, breakable: false, sticky: true, width: 100%, fill: accent, inset: (x: 6pt, y: (if isr { 4pt } else { 3pt }) * pad))[
      #text(size: sz, weight: "bold", fill: white, tracking: if isr { 0pt } else { P.track })[#if isr { t } else { smallcaps(t) }]
    ]
  } else if tpl == "magazine-1" {
    let dc = data.at("footer", default: (digitChars: "0123456789")).digitChars
    let no = if idx > 0 { text(size: sz, weight: "bold", fill: accent)[#(if idx < 10 { dc.clusters().at(0) } else { "" })#dg(idx, dc)#(" ")] } else { none }
    block(above: above, below: 4pt * gap, breakable: false, sticky: true, width: 100%)[
      #if no == none { lab } else { [#no #h(6pt) #lab] }
      #v(if isr { 2pt } else { 0pt })
      #line(length: 100%, stroke: 0.6pt + hair)
    ]
  } else if tpl == "bandcolour-1" {
    block(above: above, below: 4pt * gap, breakable: false, sticky: true, width: 100%)[
      #lab
      #v(if isr { 2.5pt } else { 1.5pt })
      #line(length: 100%, stroke: 0.8pt + accent)
    ]
  } else if tpl == "marker-1" {
    block(above: above, below: 4pt * gap, breakable: false, sticky: true, width: 100%)[
      #grid(columns: (auto, 1fr), column-gutter: 6pt, align: horizon, box(width: 7pt, height: 7pt, fill: accent), lab)
      #v(if isr { 3pt } else { 2pt })
      #line(length: 100%, stroke: 2pt + accent)
    ]
  } else if tab-look {
    block(above: above, below: 4pt * gap, breakable: false, sticky: true, width: 100%)[
      #lab
      #v(if isr { 2.5pt } else { 1.5pt })
      #line(length: 100%, stroke: 0.8pt + accent)
    ]
  } else {
    block(above: above, below: 4pt * gap, breakable: false, sticky: true, width: 100%)[
      #lab
      #v(if isr { 2pt } else { 0pt })
      #line(length: 100%, stroke: (if isr { 0.8pt } else { 0.6pt }) + rgb("#D6D6D6"))
    ]
  }
}
// Widest-prefix break for a token with no break opportunity (a long URL, email or unbroken address). The characters
// are untouched: only where the line turns over changes, exactly as a natural wrap would. Used by the rail (50 mm of
// text) and by the main column's contact line, which is where a 290-character address used to paint past the margin.
#let contact(c) = context {
  let k = c.runs.at(0).at("kind", default: "")
  let t = runstr(c.runs)
  let raw = c.runs.map(r => r.text).join()
  // available width of the column this contact sits in (the band panel insets 6 pt each side)
  let avail = page.width - 2 * mx - 12pt
  // a contact item wider than its column steps the type down before it is ever broken mid-token: an email or a URL
  // split across lines is unreadable and looks like a bug to the person whose CV it is
  let fits = raw.contains(" ") or measure(text(size: P.contact)[#raw]).width <= avail
  let sz = P.contact
  if not fits { for cand in (P.contact - 0.5pt, P.contact - 1pt, P.contact - 1.5pt, 7pt, 6.5pt, 6pt) { if measure(text(size: cand)[#raw]).width <= avail { sz = cand; fits = true; break } } }
  let body = if fits { if sz == P.contact { t } else { text(size: sz)[#runstr(c.runs)] } } else { break-token-to(raw, sz, avail) }
  // every contact item is one box, so a line break can only fall between items and never inside an email or a URL
  if k == "phone" { box(body) } else if k == "email" { link("mailto:" + raw)[#box(body)] } else if k == "url" { link(if raw.starts-with("http") { raw } else { "https://" + raw })[#box(body)] } else { box(body) }
}
#let has-photo = sys.inputs.at("photo", default: "0") == "1"
#let pdef = (:).at("x", default: none)
#let pshape = sys.inputs.at("pshape", default: "default")
#let psize = float(sys.inputs.at("psize", default: "22")) * 1mm
#let photo-box() = {
  let sh = if pshape == "default" { "square" } else { pshape }
  box(width: psize, height: psize, clip: true, radius: if sh == "circle" { psize / 2 } else if sh == "rounded" { 3mm } else { 0pt }, image("/photo.img", width: psize, height: psize, fit: "cover"))
}
// photo at the header end of a header row (single-column looks); the masthead keeps its text, the photo sits on the inline-end side in both scripts
#let with-photo(x) = if has-photo { grid(columns: (1fr, auto), column-gutter: 10pt, x, photo-box()) } else { x }
// A centred masthead stays centred on the page when a photo is present: the photo column is mirrored by an equal
// spacer column, so the text column keeps the page's own centre instead of shifting away from the photo.
#let with-photo-centered(x) = if has-photo { grid(columns: (psize, 1fr, psize), column-gutter: 10pt, align: horizon, none, x, photo-box()) } else { x }
#let masthead-text = [
#text(size: L(P.name), weight: "bold", top-edge: "bounds", fill: if reversed { white } else if colour-look { ink } else { accent })[#runstr(data.header.name)]
#if "headline" in data.header [
  #v(if side-look { 3pt } else { 0.8 * bl })
  // each headline run is its own line: an Arabic role and an English title must never share a line, and a wrap inside
  // one of them must not pull the other up beside it
  #data.header.headline.enumerate().map(p => if p.at(0) == 0 { text(size: L(P.role), fill: if reversed { white } else { ink })[#runstr((p.at(1),))] } else { [#linebreak()#text(size: L(P.role), fill: if reversed { white } else { ink })[#runstr((p.at(1),))]] }).join()
]
]
// Contact row. Measured, not assumed: every item is measured at its real width. A row that fits on one line is set with
// separators between the items; a row that does not fit is set with plain gaps and no separator glyphs at all, so no line
// can begin or end with one. An item wider than the row is never shrunk below the contact size and never broken inside a
// segment: a URL may break after a slash, and an item whose segments still do not fit is dropped rather than half-shown.
#let contact-row(inset-end: 0pt) = context {
  let avail = page.width - 2 * mx - inset-end
  let sepw = measure(text(size: P.contact)[#(if isr { "   \u{2022}   " } else { "   \u{00b7}   " })]).width
  let mk(c, body) = {
    let raw = c.runs.map(r => r.text).join()
    let k = c.runs.at(0).at("kind", default: "")
    if k == "email" { link("mailto:" + raw)[#box(body)] } else if k == "url" { link(if raw.starts-with("http") { raw } else { "https://" + raw })[#box(body)] } else { box(body) }
  }
  let cells = ()
  for c in data.header.contacts {
    let raw = c.runs.map(r => r.text).join()
    // measure the content that will actually be rendered (the boxed, isolated run string), not the raw text: measuring
    // the raw string under-reports and the box then breaks inside the token
    // measure the boxed text itself: measure() on a link reports no usable width, which is how a token that does not
    // fit kept being treated as fitting
    // A single Latin token is set in its own LTR box without isolation marks inside it: the marks made a box that
    // measures 473.23 pt wrap over 3.3 lines in a 493.23 pt row, while the same string without them measured 478.85 pt
    // and laid out on one line. The marks stay outside the box, where they order the row and not the box's own layout.
    let isLatin = c.runs.len() == 1 and c.runs.at(0).at("dir", default: "") == "ltr"
    let inner = if isLatin { box(text(size: P.contact, dir: ltr)[#raw]) } else { box(text(size: P.contact)[#runstr(c.runs)]) }
    let wrapped = if isLatin { [#"\u{2066}"#inner#"\u{2069}"] } else { inner }
    let w = measure(inner).width
    let body = mk(c, inner)
    if w <= avail {
      cells.push((kind: "inline", w: w, body: body))
    } else if raw.contains("/") {
      let segs = raw.split("/")
      let pieces = ()
      let acc = ""
      for (i, sg) in segs.enumerate() {
        acc = acc + sg
        if i < segs.len() - 1 { pieces.push(acc + "/"); acc = "" } else if acc != "" { pieces.push(acc) }
      }
      if pieces.len() > 1 and pieces.all(x => measure(box(text(size: P.contact)[#x])).width <= avail) {
        // one block per piece: a linebreak inside a link/box does not break anything, so the pieces are separate blocks
        cells.push((kind: "block", w: avail, body: pieces.map(x => mk(c, box(text(size: P.contact)[#x])))))
      }
    }
  }
  let inline = cells.filter(c => c.kind == "inline")
  let blocks = cells.filter(c => c.kind == "block")
  let inlineTotal = inline.fold(0pt, (a, c) => a + c.w) + (if inline.len() > 1 { (inline.len() - 1) * sepw } else { 0pt })
  let sep = text(size: P.contact, fill: c333)[#(if isr { "   \u{2022}   " } else { "   \u{00b7}   " })]
  let row = if inlineTotal <= avail {
    inline.enumerate().map(p => if p.at(0) < inline.len() - 1 { [#p.at(1).body#sep] } else { p.at(1).body }).join()
  } else {
    // stacked: one item per line, centred, no separators at all. Every item gets the whole row, so nothing is ambiguous
    // and nothing can dangle - packing items onto shared lines is what made a phone number read as part of an email.
    inline.map(c => block(width: 100%)[#c.body]).join()
  }
  block(width: 100%, inset: ((if isr { "left" } else { "right" }): inset-end))[
    #row
    #if blocks.len() > 0 [ #linebreak() #blocks.map(c => c.body.map(b => block(width: 100%)[#b]).join()).join() ]
  ]
}
#let contacts-line = data.header.contacts.map(c => box(contact(c))).join(text(fill: if tpl == "framed-1" or reversed { white } else { muted })[#(if isr { "\u{200f}   •   \u{200f}" } else { "   ·   " })])
#let masthead = [
#masthead-text
#v(0.7 * bl)
#if tpl == "framed-1" [
  #block(width: 100%, fill: accent, inset: (x: 6pt, y: 4pt), above: 0pt, below: 0pt)[#text(size: P.contact, fill: white)[#contacts-line]]
] else [
  #text(size: P.contact, fill: if reversed { white } else { c333 })[#contacts-line]
]
]
#let band-fill = if use-rb and "band" in rb { rgb(rb.band.fill) } else if tpl == "bandcolour-1" { accent } else if tpl == "creative-1" { rgb("#EDEDED") } else { rgb("#F2F2F2") }
#let bpad = if use-rb and "band" in rb { ptv(rb.band.padding) } else { 0pt }
#let bset = if use-rb and "band" in rb { ptv(rb.band.outset) } else if tpl == "creative-1" { 8pt } else { 6pt }
#let band-inset-top = if use-rb and "band" in rb { ptv(rb.band.insetTop) } else { 6.5pt * pad }
#let band-inset-bottom = if use-rb and "band" in rb { ptv(rb.band.insetBottom) } else { calc.max(5pt * pad, 9pt) }
// the panel keeps at least 1.5 mm of its own fill under the last line at every level: decorative padding scales with the
// fit level, but a header band that lets the contact line touch its bottom edge is not a band
#let banded(x) = block(width: 100%, fill: band-fill, inset: (x: bpad, top: band-inset-top, bottom: band-inset-bottom), outset: (x: bset), above: 0pt, below: 0pt)[#x]
#let with-photo-start(x) = if has-photo { grid(columns: (auto, 1fr), column-gutter: 10pt, align: horizon, photo-box(), x) } else { x }
#let skill-section(s, sz: body, fg: ink, above: floor) = {
  // consecutive skills with the same group label share a label line ("Label:") and one keyword line; ungrouped skills are one inline list
  let gl(it) = { let l = it.lines.at(0); if "group" in l { l.group.map(r => r.text).join() } else { none } }
  let segs = ()
  for it in s.items {
    let g = gl(it)
    if segs.len() > 0 and segs.last().g == g { segs.last().items.push(it) } else { segs.push((g: g, items: (it,), label: if g == none { none } else { it.lines.at(0).group })) }
  }
  let ordered = segs.filter(sg => sg.g == none) + segs.filter(sg => sg.g != none)
  ordered.map(sg => {
    let kw = sg.items.map(it => box(runstr(it.lines.at(0).runs))).join([#h(4pt)#text(dir: if isr { rtl } else { ltr })[#if isr { "\u{200f}" }·#if isr { "\u{200f}" }]#h(4pt)])
    if sg.g == none { block(above: above, below: 0pt)[#text(size: sz, fill: fg)[#kw]] } else {
      block(above: above, below: 0pt, breakable: false)[#text(size: sz, weight: if isr { "regular" } else { "bold" }, fill: fg)[#runstr(sg.label):] #v(bl) #text(size: sz, fill: fg)[#kw]]
    }
  }).join()
}
// ---- sidebar rail ------------------------------------------------------------------------------------------------
#let plaintext(l) = l.runs.map(r => r.text).join()
// Rail budget. The rail is a fixed 58 mm block on page 1 and cannot flow to page 2, so its size is decided from the
// data before layout. 29 characters per line is conservative at 8.5 pt in 50 mm of rail text for both scripts; 48 lines
// stays inside the 250 mm a Letter page leaves between the margins. Past that the skills and languages print in the
// main column at their resolved position and the rail keeps the contacts (and the photo). Nothing is ever dropped.
#let rail-cpl = 29
#let rail-max-lines = 48
#let rail-est-lines = {
  let n = 0
  for c in data.header.contacts { n += calc.max(1, calc.ceil(plaintext(c).len() / rail-cpl)) }
  for s in data.sections.filter(s => s.kind in ("skills", "languages")) {
    n += 2
    for it in s.items { for l in it.lines { n += calc.max(1, calc.ceil(plaintext(l).len() / rail-cpl)) } }
  }
  if has-photo { n += 8 }
  n
}
#let rail-full = rail-est-lines <= rail-max-lines
#let rail-sections = if rail-full { data.sections.filter(s => s.kind in ("skills", "languages")) } else { () }
#let rail-heading(t) = block(above: 0pt, below: 2pt, breakable: false, width: 100%)[#text(size: rbody, weight: "bold", fill: rail-fg)[#t]]
// Rail contacts. A contact that fits the column - it has a space to wrap at, or it is narrower than the 50 mm text
// column - prints as it always has. A contact that cannot fit (a URL or an address with no break opportunity, wider
// than the column) is CLIPPED, not broken: the whole string stays on one line at full length, so the text layer keeps
// it complete and the link carries the raw URL; the visible part is cut 7 pt short of the column edge, and three drawn
// dots mark the cut in that gutter. The clip is one line high (1.2 em of the contact size), so a long address can
// never grow the rail. The dots are drawn, not typed: a font ellipsis changes with the script and the fallback chain.
#let clip-gutter = 7pt
#let clip-w = rail-text-w - clip-gutter
#let rail-line-h = 1.2 * rcontact
#let rail-row-h = 5.2mm
#let rail-natural-w(raw) = measure(text(size: rcontact, top-edge: "bounds", bottom-edge: "bounds")[#raw], width: 100000pt).width
#let rail-fits(raw) = raw.contains(" ") or rail-natural-w(raw) <= rail-text-w
// three circles, radius 0.56 pt, centres 1.42 pt apart, on a line 0.62 em below the top of the line box
#let rail-dots(fill) = box(width: 3.96pt, height: 1.12pt)[
  // physical left, not start: in an RTL rail the group would otherwise mirror and sit one pitch further in
  #place(top + left, dx: 0pt, circle(radius: 0.56pt, fill: fill))
  #place(top + left, dx: 1.42pt, circle(radius: 0.56pt, fill: fill))
  #place(top + left, dx: 2.84pt, circle(radius: 0.56pt, fill: fill))
]
#let rail-clip(c) = {
  let raw = c.runs.map(r => r.text).join()
  let k = c.runs.at(0).at("kind", default: "")
  let t = text(size: rcontact, top-edge: 0.8em, bottom-edge: 0.2em, fill: rail-muted)[#runstr(c.runs)]
  let w = rail-natural-w(raw) + 1pt
  // The cut follows the run's own direction, not the document's: an isolated LTR run starts at the box's physical left
  // and overflows right, an isolated RTL run starts at the box's physical right and overflows left. The box and the dots
  // move to the side the overflow happens on, so an Arabic contact line clips exactly like an English one.
  let run-rtl = c.runs.at(0).at("dir", default: "ltr") == "rtl"
  // the run starts at the clip box's start edge and overflows towards its cut edge: left for an LTR run, right for an
  // RTL one. The offset is arithmetic on the clip box, so it does not depend on the paragraph direction.
  let inner = box(width: w, height: rail-line-h)[#place(top + left, dx: if run-rtl { clip-w - w } else { 0pt }, t)]
  let clipped = box(width: clip-w, height: rail-line-h, clip: true, inner)
  let target = if k == "email" { "mailto:" + raw } else if k == "url" { if raw.starts-with("http") { raw } else { "https://" + raw } } else { none }
  // Dots mark a clip, always. There is no suppression threshold and no direction exception: the clip box is 7 pt
  // narrower than the column, so any clip hides at least 7 pt and a threshold could never fire.
  let dot-dx = if run-rtl { 3.9pt - 1.98pt } else { rail-text-w - 3.9pt - 1.98pt }
  let dots = place(top + left, dx: dot-dx, dy: 0.62 * rcontact - 0.56pt, rail-dots(rail-muted))
  block(width: 100%, height: rail-line-h)[
    #place(top + left, dx: if run-rtl { clip-gutter } else { 0pt }, if target == none { clipped } else { link(target)[#clipped] })
    #dots
  ]
}
#let rail-contact-line(c) = context {
  let raw = c.runs.map(r => r.text).join()
  if rail-fits(raw) {
    let k = c.runs.at(0).at("kind", default: "")
    let body = contact(c)
    if k == "email" { link("mailto:" + raw)[#body] } else if k == "url" { link(if raw.starts-with("http") { raw } else { "https://" + raw })[#body] } else { body }
  } else { rail-clip(c) }
}
#let rail-contacts = block(above: 0pt, below: 0pt, width: 100%)[
  #data.header.contacts.map(c => block(below: 0pt, width: 100%, height: rail-row-h)[#text(size: rbody, fill: rail-muted, top-edge: 0.8em, bottom-edge: 0.2em)[#rail-contact-line(c)]]).join()]
#let rail-langs(s) = s.items.map(it => block(above: 2.5pt, below: 0pt, width: 100%)[
  #it.lines.map(l => if l.role == "title" { text(size: rbody, weight: "bold", fill: rail-fg, runstr(l.runs)) } else { text(size: rbody, fill: rail-muted, runstr(l.runs)) }).join(linebreak())]).join()
#let rail-body = [
  #set align(if isr { right } else { left })
  #if has-photo [
    #block(above: 0pt, below: 4mm, width: 100%)[#align(center, photo-box())]
  ]
  #rail-contacts
  #for s in rail-sections [
    #v(7pt)
    #rail-heading(s.title.text)
    #if s.kind == "skills" { skill-section(s, sz: rbody, fg: rail-fg, above: 2.5pt) } else { rail-langs(s) }
  ]
]
// the rail treatment is painted only where rail content exists, inside the page margin, on page 1: the fill hugs the
// content (4 mm inset all round) and the ink look gets a 0.6 pt rule on its inline-end edge instead of a fill
#let rail-box = block(width: rail-w, inset: rail-pad, fill: if side-colour { accent } else { none }, stroke: if side-colour { none } else { ((rail-edge): 0.6pt + ink) })[#rail-body]
#let page-w = if rb != none { mmv(rb.page.width) } else if data.page == "Letter" { 215.9mm } else { 210mm }
#let page-h = if rb != none { mmv(rb.page.height) } else if data.page == "Letter" { 279.4mm } else { 297mm }
#set page(width: page-w, height: page-h, margin: if side-look { (left: if isr { mx } else { mstart }, right: if isr { mstart } else { mx }, top: mtop, bottom: mbot) } else { (x: mx, top: mtop, bottom: mbot) }, footer: footer-fn, footer-descent: 0mm, background: if tpl == "framed-1" { context { let w = page.width; let h = page.height; place(top + left, dx: mx - fx, dy: my - fy, rect(width: w - 2 * (mx - fx), height: h - 2 * (my - fy) - 1mm, stroke: 0.6pt + accent)) } } else if tl-look { context {
  // the date rail's hairline runs the full text height so it never breaks between entries
  let w = page.width; let h = page.height
  let x = if isr { w - mx - tl-w - tl-gap / 2 } else { mx + tl-w + tl-gap / 2 }
  // page 1: the rule starts below the masthead, so it never crosses the name, role or contacts
  let y0 = if here().page() == 1 and query(<tl-start>).len() > 0 { query(<tl-start>).first().location().position().y + 4mm } else { mtop }
  place(top + left, dx: x, dy: y0, line(length: h - y0 - mbot, angle: 90deg, stroke: 0.5pt + hair))
} }, foreground: if side-look { context {
  // page 1 only: the rail never repeats on a continuation page, and the main column keeps its x-position there
  if counter(page).get().first() == 1 {
    place(top + left, dx: if isr { page.width - mx - rail-w } else { mx }, dy: mtop, rail-box)
  }
} })
#set text(font: ("Noto Sans", "Noto Naskh Arabic", "Noto Emoji"), size: body, lang: data.locale, dir: if isr { rtl } else { ltr }, fill: rgb("#1A1A1A"))
#set par(leading: L(P.lead) - (if lvl >= 1 { 0.08em } else { 0em }), spacing: P.bulletgap * gap, justify: false)
#let tt-body = if tt-skip { data.sections.at(0).items.map(it => it.lines.map(l => runstr(l.runs)).join(" ")).join(parbreak()) } else { "" }
// Centred mastheads (classic-1, institutional-1) with a photo. The shape is chosen by measured fit, not by look: a
// contact row that overlaps the headline is worse than a header that is merely ordinary. The corner shape is used only
// when the name fits one line AND the contact row fits one line in the width the photo leaves; otherwise the symmetric
// grid is used, where the text column is narrower on both sides.
#let masthead-shape = context {
  let room = page.width - 2 * mx
  let nameH = measure(block(width: room)[#text(size: L(P.name), weight: "bold")[#runstr(data.header.name)]]).height
  let nameOne = nameH <= 1.25 * L(P.name)
  let sepw = measure(text(size: P.contact)[#(if isr { "   \u{2022}   " } else { "   \u{00b7}   " })]).width
  let cw = 0pt
  for (i, c) in data.header.contacts.enumerate() {
    cw += measure(text(size: P.contact)[#runstr(c.runs)]).width
    if i > 0 { cw += sepw }
  }
  if nameOne and cw <= room - (psize + 10pt) { "corner" } else { "grid" }
}
#let centred-header = if has-photo {
  context {
    let shape = masthead-shape
    if sys.inputs.at("masthead-probe", default: "0") == "1" { set document(title: "masthead:" + shape) }
    if shape == "corner" {
      block(width: 100%)[
        #place(top + end, photo-box())
        #align(center)[#masthead-text]
        #v(0.7 * bl)
        #contact-row(inset-end: psize + 10pt)
      ]
    } else {
      // symmetric grid: the name and headline keep the page centre between two equal photo columns, and the contact row
      // runs the full text width below them, so a long email is never broken to fit a narrower column
      block(width: 100%)[
        #grid(columns: (psize, 1fr, psize), column-gutter: 10pt, align: horizon, none, align(center)[#masthead-text], photo-box())
        #v(0.7 * bl)
        #contact-row()
      ]
    }
  }
} else {
  [#align(center)[#masthead-text]
   #v(0.7 * bl)
   #contact-row()]
}
#if tpl == "twotone-1" [
  #block(width: 100%, fill: accent, inset: (x: 6pt, top: calc.max(9pt * pad, 4pt), bottom: calc.max(11pt * pad, 10.5pt)), outset: (x: 6pt), above: 0pt, below: 0pt)[
    #with-photo(masthead)
    #if tt-skip [
      #v(7pt * pad)
      #text(size: L(P.sec), weight: "bold", fill: white, tracking: if isr { 0pt } else { P.track })[#if isr { data.sections.at(0).title.text } else { smallcaps(data.sections.at(0).title.text) }]
      #v(0.6 * bl)
      #text(size: body + 1pt, fill: white)[#tt-body]
    ]
  ]
  #v(2pt * pad)
] else if band-look [
  #banded(with-photo-start(masthead))
] else if tpl in ("classic-1", "institutional-1") [
  #centred-header
  #v(4pt)
  #line(length: 100%, stroke: 1pt + accent)
] else if side-look [
  #masthead-text
] else if tpl == "magazine-1" [
  #with-photo(masthead)
  #v(4pt * pad)
  #line(length: 100%, stroke: 2pt + accent)
] else [#with-photo(masthead)]
#if tl-look [#box(width: 0pt, height: 0pt)<tl-start>]
#let entry-ct = (it, ix, s, tl: false) => {
  let emp(x) = { let l = x.lines.find(l => l.role == "subtitle"); if l == none { none } else { l.runs.map(r => r.text).join() } }
  let cont = s.kind == "experience" and ix > 0 and emp(it) != none and emp(s.items.at(ix - 1)) == emp(it)
  let ls0 = it.lines
  // continuation role: the employer line is not repeated (the group already shows it)
  let ls = if cont { ls0.filter(l => l.role != "subtitle") } else { ls0 }
  // Rule (v1.0.66): an entry head is never left with fewer than two of its bullets on the page it starts on. The
  // first two bullets are therefore part of the unbreakable head block; the remaining bullets may continue overleaf.
  // Keeping whole entries together instead would open white gaps at the foot of a page, which reads worse on a CV.
  let b1 = ls.position(l => l.role == "bullet")
  let b2 = if b1 == none { none } else { ls.slice(b1 + 1).position(l => l.role == "bullet") }
  let fb = if b1 == none { ls.len() } else if b2 == none { b1 + 1 } else { b1 + b2 + 2 }
  let head0 = ls.slice(0, calc.min(fb, ls.len()))
  let dtl = if tl or tab-look { head0.find(l => l.role == "date") } else { none }
  let head = if tl or tab-look { head0.filter(l => l.role != "date") } else { head0 }
  let rest = ls.slice(calc.min(fb, ls.len()))
  let keep = calc.min(2, rest.len())
  let mid = rest.slice(0, rest.len() - keep)
  let end = rest.slice(rest.len() - keep)
  let rl(l) = {
    if l.role == "title" { par(text(weight: "bold", fill: ink, runstr(l.runs))) }
    else if l.role == "subtitle" { par(text(fill: c333, runstr(l.runs))) }
    else if l.role == "date" { par(text(size: body - 1pt, fill: muted, { show "\u{2013}": set text(font: "Noto Naskh Arabic"); runstr(l.runs) })) }
    else if l.role == "meta" { par(text(size: body - 1pt, fill: muted, runstr(l.runs))) }
    else if l.role == "bullet" { par(hanging-indent: 11pt, [#h(2pt)#text(fill: bulcol)[•]#h(4pt)#runstr(l.runs)]) }
    else { par(runstr(l.runs)) }
  }
  let ti = head.position(l => l.role == "title")
  let di = head.position(l => l.role == "date")
  let headr = if ti != none and di != none {
    let row = grid(columns: (1fr, auto), column-gutter: 8pt, rl(head.at(ti)), align(horizon, rl(head.at(di))))
    let others = head.enumerate().filter(p => p.at(0) != ti and p.at(0) != di).map(p => p.at(1))
    let sub = others.filter(l => l.role == "subtitle")
    let rest2 = others.filter(l => l.role != "subtitle")
    (row, if sub.len() > 0 { v(bl) }, sub.map(rl).join(), if rest2.len() > 0 { v(bl + P.bulletgap * gap) }, rest2.map(rl).join()).join()
  } else { head.map(rl).intersperse(v(bl)).join() }
  let rls(a) = a.map(l => rl(l)).intersperse(v(bl)).join()
  let abv = calc.max(P.entrygap * gap, floor) + (if ix > 0 { bl } else { 0pt })
  let habv = if tl or cont or tpl == "cards-1" { 0pt } else { abv }
  let inner = (
    block(breakable: false, above: habv, below: if rest.len() == 0 { 4pt * gap } else { 0pt })[#headr],
    if mid.len() > 0 { block(breakable: true, below: 0pt, above: bl + P.bulletgap * gap)[#rls(mid)] },
    if keep > 0 { block(breakable: false, below: 4pt * gap, above: bl + P.bulletgap * gap)[#rls(end)] },
  ).join()
  if (tl or tab-look) and dtl != none {
    // the date and the entry head share one unbreakable block, so a page break can never separate them; the bullets
    // continue in the main column
    let rld(l) = par(text(size: rbody, fill: muted, { show "\u{2013}": set text(font: "Noto Naskh Arabic"); runstr(l.runs) }))
    let wrap(x, ab) = block(above: ab, below: 0pt, width: 100%, inset: if tab-look { (x: 0pt) } else { ((tl-side): tl-ind) })[#x]
    (
      context {
        let date = par(text(size: rbody, fill: muted, { show "\u{2013}": set text(font: "Noto Naskh Arabic"); runstr(dtl.runs) }))
        if measure(date).width <= lab-w {
          block(above: abv, below: if rest.len() == 0 { 4pt * gap } else { 0pt }, breakable: false)[
            #grid(columns: (lab-w, 1fr), column-gutter: lab-gap, align: top, date, headr)]
        } else {
          // Dates wider than the rail keep their size and characters, above the main-column head.
          // Never squeeze them into illegibility or split a range across lines.
          block(above: abv, below: if rest.len() == 0 { 4pt * gap } else { 0pt }, breakable: false, inset: ((tl-side): lab-w + lab-gap))[
            #date
            #v(2pt)
            #headr
          ]
        }
      },
      if mid.len() > 0 { wrap(block(breakable: true, above: 0pt, below: 0pt)[#rls(mid)], bl + P.bulletgap * gap) },
      if keep > 0 { wrap(block(breakable: false, above: 0pt, below: 4pt * gap)[#rls(end)], bl + P.bulletgap * gap) },
    ).join()
  } else if tl {
    block(above: abv, below: 0pt, width: 100%, inset: ((tl-side): tl-ind))[#inner]
  } else if tpl == "cards-1" {
    let e = if isr { "right" } else { "left" }
    block(above: abv, below: 0pt, breakable: true, width: 100%, inset: (x: 0pt, y: 5pt * pad), outset: (x: 7pt), stroke: (left: 0.5pt + hair, right: 0.5pt + hair, top: 0.5pt + hair, bottom: 0.5pt + hair, (e): if cont { 0.5pt + hair } else { 2.5pt + accent }))[#inner]
  } else if cont {
    // 10 pt indent and a 1 pt hairline on the inline-start edge
    let side = if isr { "right" } else { "left" }
    block(above: abv, below: 0pt, breakable: true, width: 100%, inset: ((side): 10pt), stroke: ((side): 1pt + hair))[#inner]
  } else { inner }
}
// organised-1: the section name sits in a 34 mm gutter, the content in the main column, a hairline between sections.
// Each entry is its own grid row, so a page break lands between entries and never inside one.
#let org-label(t) = block(width: 100%, breakable: false)[#text(size: L(P.sec), weight: "bold", fill: accent, tracking: if isr { 0pt } else { 0.02em })[#t]]
#let org-section(si, s) = {
  let tags = s.items.len() > 0 and s.items.all(it => it.lines.len() == 1 and it.lines.at(0).role == "tag")
  let rule = if si > 0 { block(above: calc.max(P.secgap * gap, floor) + bl, below: 0pt, breakable: false, width: 100%)[#line(length: 100%, stroke: 0.5pt + hair)] } else { none }
  let topgap = if si > 0 { calc.max(P.secgap * gap, floor) + bl } else { calc.max(P.secgap * gap, floor) + bl }
  if rule != none { rule }
  let rowgap = calc.max(P.entrygap * gap, floor) + bl
  if tags {
    block(above: topgap, below: 0pt, breakable: false)[#grid(columns: (34mm, 1fr), column-gutter: 10pt, align: top, org-label(s.title.text), skill-section(s))]
  } else {
    s.items.enumerate().map(p => block(above: if p.at(0) == 0 { topgap } else { rowgap }, below: 0pt, breakable: true)[#grid(columns: (34mm, 1fr), column-gutter: 10pt, align: top,
      if p.at(0) == 0 { org-label(s.title.text) } else { none },
      entry-ct(p.at(1), p.at(0), s))]).join()
  }
}
#for (si, s) in data.sections.enumerate() [#if side-look and rail-full and s.kind in ("skills", "languages") [
] else if tpl == "organised-1" [#org-section(si, s)] else [#if not (tt-skip and si == 0) [
  #let tags = s.items.len() > 0 and s.items.all(it => it.lines.len() == 1 and it.lines.at(0).role == "tag")
  #let hasDate = s.items.any(it => it.lines.any(l => l.role == "date"))
  #let whole = tags or ((if tl-look { not hasDate } else { true }) and s.kind in ("education", "languages") and s.items.len() <= 6)
  #let tlind = if tl-look { ((tl-side): tl-ind) } else { (x: 0pt) }
  #let content = if tags { skill-section(s) } else { s.items.enumerate().map(p => entry-ct(p.at(1), p.at(0), s, tl: tl-look)).join() }
  #if whole [
    #block(above: (calc.max(P.secgap * gap, floor) + bl) * band-mul(si == 0), below: 0pt, breakable: false, width: 100%, inset: tlind)[#sect-title(s.title.text, wrapped: true, idx: si + 1)#content]
  ] else [
    #block(above: (calc.max(P.secgap * gap, floor) + bl) * band-mul(si == 0), below: 0pt, breakable: false, width: 100%, inset: tlind)[#sect-title(s.title.text, idx: si + 1, ab: 0pt)]
    #content
  ]
]
]]
