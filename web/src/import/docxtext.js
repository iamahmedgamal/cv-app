// A .docx is a zip of XML. This reads the paragraphs out of word/document.xml without a dependency, so the site keeps
// working offline and the import never leaves the browser.
//
// Word stores text in runs (<w:t>), and a word broken across runs must not gain a space ("Soft" + "ware" is
// "Software"). So each paragraph is read run by run and joined with nothing; a real space is its own run, and a tab
// (<w:tab/>) becomes a space. Table cells come out as their own paragraphs, which is what a CV's layout needs.

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

function findEocd(view) {
  for (let i = view.byteLength - 22; i >= Math.max(0, view.byteLength - 66000); i--) {
    if (view.getUint32(i, true) === EOCD) return i;
  }
  return -1;
}

// Central-directory walk: name -> { method, offset, size }.
function zipEntries(buf) {
  const view = new DataView(buf);
  const eocd = findEocd(view);
  if (eocd < 0) throw new Error('not a zip');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const out = new Map();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== CENTRAL) break;
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const offset = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nameLen));
    out.set(name, { method, compSize, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

async function readEntry(buf, entry) {
  const view = new DataView(buf);
  if (view.getUint32(entry.offset, true) !== LOCAL) throw new Error('bad zip entry');
  const nameLen = view.getUint16(entry.offset + 26, true);
  const extraLen = view.getUint16(entry.offset + 28, true);
  const start = entry.offset + 30 + nameLen + extraLen;
  const data = new Uint8Array(buf, start, entry.compSize);
  if (entry.method === 0) return new TextDecoder().decode(data);
  if (entry.method !== 8) throw new Error('unsupported zip method');
  if (typeof DecompressionStream === 'undefined') throw new Error('this browser cannot open .docx');
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new TextDecoder().decode(new Uint8Array(await new Response(stream).arrayBuffer()));
}

const decodeXml = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&amp;/g, '&');

/**
 * @param {ArrayBuffer} buf
 * @returns {Promise<{text:string,size:number}[]>}
 */
export async function docxLines(buf) {
  const entries = zipEntries(buf);
  const main = entries.get('word/document.xml');
  if (!main) throw new Error('this file has no document body');
  const xml = await readEntry(buf, main);
  // A hyperlink's address lives in the part's .rels, not in the paragraph: a CV prints "LinkedIn" and the URL sits
  // beside it in the file. Read as text alone, the address was lost and the import kept a link whose value is a word.
  const rels = new Map();
  const relEntry = entries.get('word/_rels/document.xml.rels');
  if (relEntry) {
    const relXml = await readEntry(buf, relEntry);
    for (const m of relXml.matchAll(/<Relationship\b[^>]*?\bId="([^"]+)"[^>]*?\bTarget="([^"]+)"[^>]*?>/g)) {
      const target = decodeXml(m[2]);
      if (/^https?:\/\//i.test(target)) rels.set(m[1], target);
    }
  }
  const lines = [];
  for (const para of xml.split(/<\/w:p>/)) {
    if (!para.includes('<w:t')) continue;
    let text = '';
    const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g;
    let m;
    while ((m = re.exec(para))) {
      if (m[1] !== undefined) text += decodeXml(m[1]);
      else text += ' ';
    }
    // Each hyperlink in the paragraph, in the order it prints: the address follows its own text when the text is not
    // already the address, so the importer sees the URL the person can click.
    const links = [];
    for (const h of para.matchAll(/<w:hyperlink\b[^>]*?\br:id="([^"]+)"[^>]*>([\s\S]*?)<\/w:hyperlink>/g)) {
      const target = rels.get(h[1]);
      if (!target) continue;
      const shown = [...h[2].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(x => decodeXml(x[1])).join('').trim();
      if (shown && target.includes(shown.replace(/^https?:\/\//i, '').replace(/\/$/, ''))) continue;
      links.push(target);
    }
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean) lines.push({ text: clean, size: 0 });
    else if (links.length) lines.push({ text: links[0], size: 0 });
    else continue;
    for (const extra of links) if (!clean.includes(extra)) lines.push({ text: extra, size: 0 });
  }
  return lines;
}
