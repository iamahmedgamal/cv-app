import fs from 'node:fs';
const s = JSON.parse(fs.readFileSync('findings.schema.json','utf8'));
const codes = s.$defs.Finding.properties.code.enum; let bad = 0;
for (const l of ['ar','en']) { const c = JSON.parse(fs.readFileSync(`i18n/${l}.json`,'utf8'));
  for (const k of codes) if (!c['check.'+k.toLowerCase()]) { console.error('missing', l, 'check.'+k.toLowerCase()); bad++; }
  for (let i=1;i<=12;i++) if (!c['date.mmm.'+i]) { console.error('missing', l, 'date.mmm.'+i); bad++; } }
if (bad) process.exit(1); console.log('FINDINGS KEYS OK (' + codes.length + ' codes, ar+en)');
