import fs from 'node:fs';
const r = l => JSON.parse(fs.readFileSync(`i18n/ui.${l}.json`,'utf8')); const ar=r('ar'), en=r('en'), core=new Set([...Object.keys(JSON.parse(fs.readFileSync('i18n/ar.json','utf8')))]);
let bad=0; for (const k of new Set([...Object.keys(ar),...Object.keys(en)])) {
  if (!(k in ar)||!(k in en)) { console.error('parity', k); bad++; }
  if (!k.startsWith('ui.')) { console.error('prefix', k); bad++; }
  if (core.has(k)) { console.error('dup with core', k); bad++; } }
const pr=JSON.parse(fs.readFileSync('i18n/ui-params.json','utf8')); for (const [k,ps] of Object.entries(pr)) { if (k==='note') continue; for (const p of Object.keys(ps)) for (const [l,d] of [['ar',ar],['en',en]]) if (!d[k]?.includes('{'+p+'}')) { console.error('param',p,'missing in',l,k); bad++; } }
{ const fc = pr['ui.export.firstCost']?.mb; const lock = JSON.parse(fs.readFileSync('fonts.lock.json','utf8')).pdf.fonts.map(f => f.file.replace('.ttf',''));
  const counted = (fc?.counts || []).filter(x => !/wasm/i.test(x)).sort().join(); if (counted !== [...lock].sort().join()) { console.error('firstCost basis lists different pdf fonts than fonts.lock.json: re-measure and update ui-params.json'); bad++; } }
if (bad) process.exit(1); console.log('UI KEYS OK (' + Object.keys(en).length + ', ar/en parity)');
// Retired keys must not come back (one key per meaning). Add to this list when a key is retired; give the replacement.
{ const retired = { 'ui.design.over': 'ui.export.fitNotReached', 'ui.import.notBackup': 'import.error.notBackup', 'ui.export.seamNote': 'ui.export.text' }; let b2 = 0; for (const [k, to] of Object.entries(retired)) for (const [l, d] of [['ar', ar], ['en', en]]) if (k in d) { console.error(`retired key ${k} present in ui.${l}.json: use ${to}`); b2++; } if (b2) process.exit(1); }
