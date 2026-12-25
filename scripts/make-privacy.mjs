// Generates web/public/privacy.html from docs/privacy-template.html, substituting the one app-name placeholder.
// The name is the only thing in this page that cannot be decided yet, so it lives in app-name.json and nowhere else.
import { readFileSync, writeFileSync } from 'node:fs';
const identity = JSON.parse(readFileSync('app-name.json', 'utf8'));
const name = identity.name_latin;
const template = readFileSync('docs/privacy-template.html', 'utf8');
if (!template.includes('__APP_NAME__')) throw new Error('privacy template has no __APP_NAME__ placeholder');
const out = template.split('__APP_NAME__').join(name).split('__APP_NAME_AR__').join(identity.name_ar);
writeFileSync('web/public/privacy.html', out);
console.log('web/public/privacy.html written for "' + name + '" (' + out.length + ' bytes)');
