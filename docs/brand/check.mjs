import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const root = new URL('../../', import.meta.url);
const read = p => readFileSync(new URL(p,root));
const text = p => read(p).toString('utf8');
const manifest = JSON.parse(text('docs/brand/asset-manifest.json'));
assert.equal(manifest.version,3);
assert.equal(new Set(manifest.files.map(x=>x.path)).size,manifest.files.length);
for(const entry of manifest.files){
 const b=read(entry.path);assert.equal(b.length,entry.bytes,entry.path+' size');assert.equal(createHash('sha256').update(b).digest('hex'),entry.sha256,entry.path+' SHA256');
 if(entry.path.endsWith('.png')){assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(b.readUInt32BE(16),entry.width);assert.equal(b.readUInt32BE(20),entry.height);if(entry.mode==='RGBA')assert.equal(b[25],6);}
 if(entry.role==='runtime web copy')assert.deepEqual(b,read(entry.source),entry.path+' canonical parity');
}
const mark=text('branding/assets/mark-forest.svg').match(/<path d="([^"]+)"/)[1];
for(const file of ['mark-ink','mark-reverse','adaptive-foreground','adaptive-monochrome','app-icon','favicon'])assert.ok(text('branding/assets/'+file+'.svg').includes(mark),file+' geometry');
for(const file of ['cvlineo_launcher_foreground.xml','cvlineo_launcher_monochrome.xml','ic_launcher.xml'])assert.ok(text('android/app/src/main/res/drawable/'+file).includes(mark),file+' native geometry');
const expected=['docs/brand/references/identity-board-v3.png','docs/brand/exports/mark-forest-512.png','docs/brand/exports/app-icon-512.png','docs/brand/exports/favicon-16.png','docs/brand/exports/favicon-32.png'];for(const p of expected)assert.ok(manifest.files.some(f=>f.path===p));
console.log(`CVLineo ${manifest.files.length} canonical / exported / runtime / reference artifacts: SHA and geometry checks PASS`);
