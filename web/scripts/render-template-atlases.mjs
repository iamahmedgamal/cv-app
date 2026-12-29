// Render actual first-page thumbnail samples through the same offline Web PDF
// engine used by CVLineo, then rasterize into fixed-layout sprite atlases.
// Fictional bilingual fixture only; no actual CV, auth, provider or network.
import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import {createServer} from 'vite';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import puppeteer from 'puppeteer-core';import {blankDoc} from '../src/doc.js';import {SIX_TEMPLATES} from '../src/studio.js';import {resolve} from '../../contracts/reference/resolve.mjs';
const [outArg,assetArg]=process.argv.slice(2);assert(outArg&&assetArg);const root=path.resolve('.'),out=path.resolve(outArg),assets=path.resolve(assetArg);await fs.mkdir(out,{recursive:true});await fs.mkdir(assets,{recursive:true});
const manifest=JSON.parse(await fs.readFile('../contracts/layout-versions/manifest.json','utf8'));
process.env.CV_WEB_TARGET='disabled';
const server=await createServer({root,server:{host:'127.0.0.1',port:0,strictPort:true}});server.middlewares.use((req,res,next)=>{if(req.url==='/thumbnail-harness.html'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body>Fictional CV template thumbnails</body></html>')}else next()});await server.listen();const base='http://127.0.0.1:'+server.httpServer.address().port;
const browser=await puppeteer.launch({executablePath:process.env.CHROME||'/tmp/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking']});const page=await browser.newPage(),errors=[],outside=[];await page.setRequestInterception(true);page.on('request',r=>{if(r.url().startsWith(base+'/')||r.url().startsWith('blob:')||r.url().startsWith('data:'))r.continue();else{outside.push(new URL(r.url()).origin);r.abort()}});page.on('pageerror',e=>errors.push(e.message));
const sample=lang=>{const d=blankDoc(lang),lt=(ar,en)=>({ar,en});d.profile.personal.fullName=lt('نور مثال','Nour Example');d.profile.personal.headline=lt('محللة أعمال','Business Analyst');d.profile.personal.email='sample@example.invalid';d.profile.personal.phone='+20 100 000 0000';d.profile.personal.city=lt('القاهرة','Cairo');d.profile.personal.country=lt('مصر','Egypt');d.profile.summary=lt('خبرة في التقارير الشهرية وتحليل البيانات وتنظيم عمليات الفريق. أراجع جودة البيانات وأوثق الإجراءات.','Experienced in monthly reporting, data analysis and team operations. I review data quality and document procedures.');d.profile.experience=[{id:'e1',title:lt('محللة أعمال','Business Analyst'),company:{und:'Example Studio'},location:lt('القاهرة','Cairo'),start:'2023-01',end:'2026-01',bullets:[{id:'b1',text:lt('أعددت 12 تقرير شهري وراجعت الأرقام باستخدام إكسل.','Prepared 12 monthly reports and checked figures using Excel.')},{id:'b2',text:lt('وثقت إجراءات العمل ونظمت ملفات الفريق.','Documented workflows and organized team records.')}]},{id:'e2',title:lt('مساعدة عمليات','Operations Assistant'),company:{und:'Fictional Works'},location:lt('القاهرة','Cairo'),start:'2021-01',end:'2022-12',bullets:[{id:'b3',text:lt('تابعت طلبات الفريق وعملت على ترتيب المستندات.','Tracked team requests and organized documents.')}]}];d.profile.education=[{id:'ed1',degree:lt('بكالوريوس تجارة','Business degree'),field:lt('إدارة أعمال','Business administration'),school:lt('جامعة تجريبية','Example University'),start:'2017',end:'2021'}];d.profile.skills=[{id:'s1',name:{und:'Excel'}},{id:'s2',name:{und:'Reporting'}},{id:'s3',name:{und:'Operations'}}];d.profile.languages=[{id:'l1',name:lt('العربية','Arabic'),level:'native'},{id:'l2',name:lt('الإنجليزية','English'),level:'advanced'}];return d;};
const groups=[],hash=b=>createHash('sha256').update(b).digest('hex'),expected={'native-legacy':'2fa767364d9d','web-legacy':'c701dcb6b0af','ats-v2':'bca6b2dfaf64','ats-v3':'56697878606f'};
try{await page.goto(base+'/thumbnail-harness.html');for(const lang of ['en','ar'])for(const [version,meta] of Object.entries(manifest.versions))for(const variant of meta.variants){
 const key=version+'-'+variant+'-'+lang,tiles=[];
 for(const tpl of SIX_TEMPLATES){
  const d=sample(lang),cv=d.cvs[0];cv.templateId=tpl.id;cv.style.layoutVersion=version;cv.style.variant=variant;const resolved=resolve(d,cv.id);
  const b64=await page.evaluate(async r=>{const {pdf}=await import('/src/engine.js');const bytes=await pdf(r,{level:0});let s='';for(const x of new Uint8Array(bytes))s+=String.fromCharCode(x);return btoa(s);},resolved);
  const bytes=Buffer.from(b64,'base64'),stem=key+'-'+tpl.id,pdf=path.join(out,stem+'.pdf');await fs.writeFile(pdf,bytes);
  const info=execFileSync('pdfinfo',[pdf],{encoding:'utf8'}),pages=Number(info.match(/^Pages:\s+(\d+)/m)[1]);
  assert.equal(pages,1,stem+' representative fixture fits a page');assert.ok(info.includes('tpl-'+expected[version]),stem+' derivative hash');
  const text=execFileSync('pdftotext',[pdf,'-'],{encoding:'utf8'});assert.ok(text.replace(/\p{Cf}/gu,'').includes('sample@example.invalid'),stem+' real printable text');
  execFileSync('pdftoppm',['-f','1','-singlefile','-scale-to','360','-png',pdf,path.join(out,stem)]);
  tiles.push({template:tpl.id,pdfSha256:hash(bytes),pages,sourceVersion:version,sourceHash:meta.sha256,derivedHashPrefix:expected[version]});
 }
 // 3 columns x 2 rows. Exact engine page pixels, resized uniformly to a
 // consistent A4 tile; no drawn or generated CV-shaped approximation.
 const file=key+'.webp';
 execFileSync('python',['-c',`from PIL import Image,ImageOps
import sys
atlas=Image.new('RGB',(765,720),'white')
for i,p in enumerate(sys.argv[2:]):
  im=Image.open(p).convert('RGB')
  tile=ImageOps.contain(im,(255,360),Image.Resampling.LANCZOS)
  atlas.paste(tile,((i%3)*255+(255-tile.width)//2,(i//3)*360+(360-tile.height)//2))
atlas.save(sys.argv[1],'WEBP',quality=90,method=6)`,path.join(assets,file),...SIX_TEMPLATES.map(t=>path.join(out,key+'-'+t.id+'.png'))]);
 groups.push({key,file,sha256:hash(await fs.readFile(path.join(assets,file))),tileWidth:255,tileHeight:360,columns:3,rows:2,tiles});
 console.log('PASS',key,'6 actual one-page PDF renders');
}assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.equal(groups.length,14);await fs.writeFile(path.join(assets,'manifest.json'),JSON.stringify({format:1,fictional:true,renderer:'CVLineo Web PDF level 0, no photo',templateOrder:SIX_TEMPLATES.map(x=>x.id),groups},null,2)+'\n');console.log('PASS',groups.length*6,'actual PDF samples');}finally{await browser.close();await server.close();}
