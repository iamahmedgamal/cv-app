// PDF bytes -> text lines, in the order a person reads them.
//
// pdf.js walks a page left to right and hands back one item per shaped run, each with its x position, its width and its
// own direction. On an Arabic page that means the words arrive in visual order: "أحمد جمال" comes back as جمال then
// أحمد, and "مدير حساب Key Account Manager" as the Arabic words in mirror order with the English run on the wrong
// side. Reversing the whole line fixes the Arabic and breaks the English inside it, and reversing only the English
// breaks the Arabic. Both are wrong because a line is not a list of words: it is a list of *runs*.
//
// So the line is rebuilt the way the bidi algorithm lays it out. Words are grouped into runs (a run is a stretch of
// left-to-right words, or one right-to-left word), the runs are ordered in the paragraph's direction, and inside a run
// the words keep their own left-to-right order. That is what makes "مدير حساب Key Account Manager" come back whole,
// and "Orange Egypt" stay "Orange Egypt" inside an Arabic sentence.

import { clean } from './parse.js';

const isArabicChar = (c) => {
  const n = c.codePointAt(0);
  return (n >= 0x0600 && n <= 0x06FF) || (n >= 0xFB50 && n <= 0xFDFF) || (n >= 0xFE70 && n <= 0xFEFF);
};
const hasArabic = (s) => [...s].some(isArabicChar);
const hasLatin = (s) => /[A-Za-z0-9]/.test(s);
const hasLetter = (s) => /[A-Za-z0-9\u0600-\u06FF]/.test(s);

// One line's items -> one string, in reading order.
export function joinRuns(items, rtl) {
  const all = items
    .filter(i => typeof i.str === 'string' && i.str.length > 0)
    .map(i => ({ ...i }))
    .sort((a, b) => a.x - b.x);
  const size = Math.max(1, ...all.map(w => w.size || 0));

  // A space the PDF actually set is the only evidence of a word break. Geometry alone is not: an Arabic word is often
  // emitted as several shaped pieces whose gaps are smaller than a space, and joining those with a space splits the
  // word ("حسا ب ا"). So a space item sets a flag for the next word, and nothing else does.
  const words = [];
  let pendingSpace = false;
  let bullet = false;
  for (const it of all) {
    // A zero-width "space" is not a word break: Typst emits one between the shaped pieces of an Arabic word (the base
    // letters and the piece carrying a mark), and treating it as a break splits "حسابًا" into "حسا ب ا".
    if (!it.str.trim()) { if ((it.w || 0) > 0.5) pendingSpace = true; continue; }
    // A list marker belongs to the line, not to the run it happens to touch: it is lifted out here so grouping and run
    // order cannot push it into the middle of the sentence, which is what happened to every bullet in an Arabic list.
    // A bullet is lifted out of the line; a middle dot is not a bullet, it is the separator a skills or courses line
    // uses between its items, and lifting it joined every item on the line into one.
    if (/^[•▪◦‣∙]$/.test(it.str.trim())) { bullet = true; continue; }
    words.push({ ...it, spaceBefore: pendingSpace });
    pendingSpace = false;
  }

  // 1. group into runs. A run of left-to-right words continues while the next word is left-to-right, was set after a
  //    space, and is close enough to be part of the same phrase; anything else is its own run.
  const units = [];
  for (const w of words) {
    if (!hasLetter(w.str)) {
      // A separator is its own unit and nothing else: its x position is what puts it between the two words it separates,
      // and gluing it to a neighbour either strands it at the end of a right-to-left line or buries it inside a word.
      units.push({ items: [w], latin: false, x: w.x, w: w.w });
      continue;
    }
    const last = units[units.length - 1];
    if (last && last.latin && hasLatin(w.str) && !hasArabic(w.str) && w.spaceBefore) {
      last.items.push(w);
      last.w = w.x + w.w - last.x;
      continue;
    }
    units.push({ items: [w], latin: hasLatin(w.str) && !hasArabic(w.str), x: w.x, w: w.w });
  }

  // 2b. a percent sign belongs to the number it follows. The engine draws "٢٥%" as two runs, and in a right-to-left
  //     line the sign sits to the *left* of the digits, so leaving it as a run of its own reverses it into "%٢٥".
  const isNumber = (u) => u && u.items.length === 1 && /^[0-9\u0660-\u0669\u06F0-\u06F9]+$/.test(u.items[0].str.trim());
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!(u.items.length === 1 && /^[%\u2030]$/.test(u.items[0].str.trim()))) continue;
    const host = isNumber(units[i + 1]) ? units[i + 1] : isNumber(units[i - 1]) ? units[i - 1] : null;
    if (!host) continue;
    host.items.push({ ...u.items[0], after: true });
    host.w = Math.max(host.w, u.x + u.w - host.x);
    units.splice(i, 1);
    i--;
  }

  // 3. order the runs. A right-to-left paragraph reads its runs from the right; inside a run the words keep their own
  //    left-to-right order, which is the order they were collected in.
  const ordered = rtl ? units.slice().reverse() : units;

  let text = '';
  let prev = null;
  let markBefore = false;
  for (const unit of ordered) {
    const inside = unit.items
      .sort((a, b) => (a.after ? 1 : 0) - (b.after ? 1 : 0) || a.x - b.x)
      .map((it, i) => (i && it.spaceBefore ? ` ${it.str}` : it.str))
      .join('');
    if (!text) { text = inside; prev = unit; continue; }
    // Whether two runs were set apart is a question about the page, not about the order they are read in: the distance
    // between their boxes. Two pieces of one Arabic word touch (0 pt); two words are a space apart (about 0.25 em).
    const gap = Math.max(0, Math.max(prev.x, unit.x) - Math.min(prev.x + prev.w, unit.x + unit.w));
    const startsWithPunct = /^[،,.;:!?)\]}»"'’]/.test(inside.trim());
    // A combining mark (a haraka) is part of the letter it sits on, never a word of its own, whatever the engine's
    // advance says: "حسابًا" must not come back as "حسا ًيبا".
    const markOnly = /^[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]+$/.test(inside.trim());
    text += (startsWithPunct || markOnly || markBefore || gap < 0.6 ? '' : ' ') + inside;
    markBefore = markOnly;
    prev = unit;
  }
  if (bullet) text = `• ${text}`;
  return clean(text);
}

/**
 * @param {any} pdfjs the pdf.js module (legacy build in Node, the bundled build in the browser)
 * @param {Uint8Array} data
 * @returns {Promise<{text:string,size:number,page:number}[]>}
 */
// A hole in a line is a gap wider than a space with nothing in it. pdf.js drops text runs that carry a directional
// control, and what it leaves behind is exactly that: the line reads on with a hole where the run used to be, and the
// letter that was in the run is gone. The line is still worth reading, so it is not thrown away; it is marked, and the
// importer asks the person to check anything it took from a marked line rather than presenting it as fact.
export function hasHole(items, size) {
  // Every item counts, spaces included: a space the PDF set sits between two words and closes the gap, so what is left
  // is a gap nothing was drawn in. A column gap is much wider than a letter, so the window is bounded at both ends.
  const SEPARATOR = /^[•·▪◦‣∙|–—-]$/;
  const all = items.slice().sort((a, b) => a.x - b.x);
  const min = size * 0.6;
  const max = size * 1.2;
  for (let i = 1; i < all.length; i++) {
    const prev = all[i - 1];
    const next = all[i];
    const gap = next.x - (prev.x + (prev.w || 0));
    // A gap the width of a letter or two with nothing in it is a run that was dropped. A column gap is far wider, and
    // a gap beside a bullet or a pipe is the layout of the line, not a hole in it.
    if (gap > min && gap < max && !SEPARATOR.test(prev.str.trim()) && !SEPARATOR.test(next.str.trim())) return true;
  }
  return false;
}

export async function pdfLines(pdfjs, data) {
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: true }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const words = [];
    const spaces = [];
    for (const it of content.items) {
      if (typeof it.str !== 'string' || it.str === '') continue;
      const size = Math.hypot(it.transform[2], it.transform[3]) || 0;
      const item = { str: it.str, x: it.transform[4], w: it.width || 0, size, y: it.transform[5], dir: it.dir };
      if (!it.str.trim()) spaces.push(item); else words.push(item);
    }
    // Rows: words whose baselines sit within a couple of points of each other. The tolerance is in points, not ems,
    // because a line's items share one baseline exactly and a neighbouring line is a whole leading away.
    const rows = [];
    for (const w of words.sort((a, b) => b.y - a.y)) {
      const row = rows.find(r => Math.abs(r.y - w.y) <= 2.5);
      if (row) row.items.push(w);
      else rows.push({ y: w.y, items: [w] });
    }
    // A space can sit on a slightly different baseline than the words it separates; it belongs to the nearest row.
    for (const sp of spaces) {
      let best = null;
      for (const r of rows) if (!best || Math.abs(r.y - sp.y) < Math.abs(best.y - sp.y)) best = r;
      if (best && Math.abs(best.y - sp.y) <= 3) best.items.push(sp);
    }
    pages.push({ p, rows });
  }

  // The paragraph direction belongs to the document, not to each line: an Arabic CV's lines are right-to-left even
  // when the line happens to be mostly English. A line with no Arabic in it at all reads left to right.
  let ar = 0; let la = 0;
  for (const { rows } of pages) for (const { items } of rows) for (const it of items) {
    for (const c of it.str) { if (isArabicChar(c)) ar++; else if (/[A-Za-z]/.test(c)) la++; }
  }
  const docRtl = ar > la * 0.3;

  const lines = [];
  for (const { p, rows } of pages) {
    for (const { items } of rows) {
      const lineArabic = items.some(i => hasArabic(i.str));
      const text = joinRuns(items, docRtl && lineArabic);
      const size = Math.max(...items.map(i => i.size));
      // A line of two stray marks is shaping debris, not content.
      if (!text || [...text].filter(c => hasLetter(c)).length < 2) continue;
      lines.push({ text, size, page: p, hole: hasHole(items, size) });
    }
  }
  return lines;
}
