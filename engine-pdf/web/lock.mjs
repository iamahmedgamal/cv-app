import fs from 'node:fs'; import crypto from 'node:crypto';
const h = crypto.createHash('sha256').update(fs.readFileSync('template.typ','utf8')).digest('hex');
fs.writeFileSync('template.typ.sha256', h + '\n'); console.log('locked', h);
