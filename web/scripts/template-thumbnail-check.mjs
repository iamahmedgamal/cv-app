import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';import {thumbnailSpec,THUMBNAIL_TEMPLATES} from '../src/template-thumbnails.js';import {SIX_TEMPLATES} from '../src/studio.js';
const root=new URL('../public/brand/template-previews/',import.meta.url),m=JSON.parse(fs.readFileSync(new URL('manifest.json',root),'utf8')),routes=JSON.parse(fs.readFileSync(new URL('../../contracts/layout-versions/manifest.json',import.meta.url),'utf8'));
test('real 84 representative PDF samples, 14 assets, exact six order and immutable source/derived hashes',()=>{
 assert.equal(m.fictional,true);assert.deepEqual(m.templateOrder,SIX_TEMPLATES.map(t=>t.id));assert.deepEqual(m.templateOrder,THUMBNAIL_TEMPLATES);assert.equal(m.groups.length,14);
 const seen=new Set();
 for(const g of m.groups){
  assert.equal(g.tiles.length,6);assert.equal(g.columns,3);assert.equal(g.rows,2);assert.equal(g.tileWidth,255);assert.equal(g.tileHeight,360);assert.ok(!seen.has(g.key));seen.add(g.key);
  const bytes=fs.readFileSync(new URL(g.file,root));assert.equal(bytes.subarray(0,4).toString(),'RIFF');assert.equal(bytes.subarray(8,12).toString(),'WEBP');assert.equal(createHash('sha256').update(bytes).digest('hex'),g.sha256);
  for(const [i,t] of g.tiles.entries()){assert.equal(t.template,THUMBNAIL_TEMPLATES[i]);assert.equal(t.pages,1);assert.equal(t.sourceHash,routes.versions[t.sourceVersion].sha256);assert.match(t.pdfSha256,/^[a-f0-9]{64}$/);assert.match(t.derivedHashPrefix,/^[a-f0-9]{12}$/);}
 }
});
test('selected CV layout/variant/print locale maps to exact atlas tile; unresolved route never guesses',()=>{
 for(const [version,v] of Object.entries(routes.versions))for(const variant of v.variants)for(const locale of ['ar','en']){
  for(const [i,id] of THUMBNAIL_TEMPLATES.entries()){const t=thumbnailSpec(id,{status:'ok',version,variant},locale);assert.equal(t.url,'./brand/template-previews/'+version+'-'+variant+'-'+locale+'.webp');assert.equal(t.x,(i%3)*50+'%');assert.equal(t.y,Math.floor(i/3)*100+'%');assert.ok(m.groups.some(g=>t.url.endsWith(g.file)));}
 }
 for(const route of [{status:'choice-required',version:'ats-v3',variant:'a'},{status:'ok',version:'native-legacy',variant:'b'},{status:'ok',version:'evil',variant:'a'},{status:'ok',version:'__proto__',variant:'a'},null])assert.equal(thumbnailSpec('clean-1',route,'en'),null);
 assert.equal(thumbnailSpec('unknown',{status:'ok',version:'ats-v3',variant:'a'},'en'),null);
});
