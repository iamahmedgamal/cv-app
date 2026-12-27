import {FOOTER_DERIVED_SHA256} from '../src/footer-policy.js';
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import puppeteer from 'puppeteer-core'
import {blankDoc} from '../src/doc.js'
import {syntheticPhoto} from './layout-test-photo.mjs'
const manifest=JSON.parse(fs.readFileSync(new URL('../../contracts/layout-versions/manifest.json',import.meta.url)));
const root=fileURLToPath(new URL('../dist/',import.meta.url));
const out=path.resolve(process.argv[2]||'/tmp/cv-layout-browser');
fs.mkdirSync(out,{recursive:true});
const mime={'.html':'text/html','.css':'text/css','.js':'application/javascript','.mjs':'application/javascript','.wasm':'application/wasm','.gz':'application/gzip','.ttf':'font/ttf','.json':'application/json','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost').pathname;
 const file=path.resolve(root,'.'+decodeURIComponent(url==='/'?'/app.html':url));
 if(!file.startsWith(path.resolve(root)+path.sep)){res.writeHead(403).end();return;}
 try{res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await puppeteer.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
let n=0;
async function run(lang,version,variant,showPhoto,template="clean-1",expectPhoto=showPhoto,snapshot=false){
 const doc=blankDoc(lang), cv=doc.cvs[0], lt=(ar,en)=>({ar,en});
 cv.templateId=template;cv.style.layoutVersion=version;cv.style.variant=variant;cv.style.photoShape='round';
 if(snapshot){cv.render=JSON.parse(fs.readFileSync(new URL('../../engine-pdf/web/blocks/'+template+'.L2.json',import.meta.url)));delete cv.style.layoutVersion;delete cv.style.variant;}
 cv.fields={'personal.photo':{visible:showPhoto},'personal.email':{visible:false}};
 doc.profile.personal={fullName:lt('سارة أمين','Sara Amin'),headline:lt('محللة أعمال','Business analyst'),photo:syntheticPhoto,email:'PRIVATE_SENTINEL@example.invalid'};
 doc.profile.summary=lt('أعددت حسابًا رئيسيًا جديدًا','Prepared reliable analysis');
 doc.profile.experience=[{id:'e1',title:lt('محللة أعمال','Business analyst'),company:{und:'Example Works'},start:'2020-01',end:'2025-12',bullets:[{id:'b1',text:lt('تحليل البيانات','Data analysis')}]}];
 doc.profile.education=[{id:'d1',degree:lt('بكالوريوس','Bachelor degree'),school:{und:'Example University'},start:'2016',end:'2020'}];
 doc.profile.skills=[{id:'s1',name:{und:'Excel'}}];
 const c=await browser.createBrowserContext();const p=await c.newPage();p.setDefaultTimeout(120000);
 p.on('pageerror',e=>console.error('pageerror',e.message));
 await p.setViewport({width:1280,height:900});
 await p.setRequestInterception(true);
 p.on('request',r=>r.url().startsWith(base)||r.url().startsWith('blob:')||r.url().startsWith('data:')?r.continue():r.abort());
 await p.evaluateOnNewDocument((d,l)=>{localStorage.setItem('cv-studio.document.v1',JSON.stringify(d));localStorage.setItem('cv-studio.ui',l)},doc,lang);
 try {
  await p.goto(base+'/app.html?lang='+lang,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>document.querySelector('#download')&&!document.querySelector('#download').disabled&&document.querySelectorAll('#pages canvas').length>0);
  if(version!=='ats-v2')assert.equal(await p.$eval('[data-layout-version="'+version+'"]',e=>e.getAttribute('aria-pressed')),'true');
  if(showPhoto&&!expectPhoto)assert.match(await p.$eval('#status',e=>e.textContent),lang==='ar'?/التصميم السابق لا يدعم الصورة/:/previous layout has no photo slot/);
  if(snapshot){const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('cv-studio.document.v1')).cvs[0]);assert.equal(stored.templateId,template);assert.deepEqual(stored.render,cv.render);assert.equal(stored.style.layoutVersion,'native-legacy');}
  const canvasCount=await p.$$eval('#pages canvas',a=>a.length);
  await p.evaluate(()=>{window.__pdfs=[];const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{if(b?.type==='application/pdf')window.__pdfs.push(b);return orig(b)};});
  await p.click('#download');await p.waitForFunction(()=>window.__pdfs.length===1);
  const encoded=await p.evaluate(async()=>{const b=new Uint8Array(await window.__pdfs[0].arrayBuffer());let s='';for(const v of b)s+=String.fromCharCode(v);return btoa(s)});
  const f=path.join(out,lang+'-'+version+'-'+variant+'-'+template+'-'+showPhoto+'.pdf');fs.writeFileSync(f,Buffer.from(encoded,'base64'));
  const info=execFileSync('pdfinfo',[f],{encoding:'utf8'}), text=execFileSync('pdftotext',[f,'-'],{encoding:'utf8'});
  assert.ok(info.includes('tpl-'+FOOTER_DERIVED_SHA256[version].slice(0,12)),info);
  assert.equal(Number(info.match(/^Pages:\s+(\d+)/m)[1]),canvasCount);
  assert.ok(!/PRIVATE_SENTINEL/.test(text+info));
  const images=execFileSync('pdfimages',['-list',f],{encoding:'utf8'}).trim().split('\n').slice(2).filter(Boolean).length;
  assert.equal(images>0,expectPhoto,'photo visibility not respected');
  if(lang==='en'){assert.ok(text.includes('Sara Amin')&&text.includes('Example Works'),text);}
  if(lang==='ar'&&version.startsWith('ats-v')){assert.ok(!/[\u064B-\u065F\u0670]/u.test(text));assert.ok(text.includes('حسابا'),text);}
  console.log('ok',++n,lang,version,variant,template,'photo',showPhoto,'images',images,'pages',canvasCount);
  if(snapshot){
   await p.waitForFunction(()=>!document.querySelector('#download').disabled);
   await p.evaluate(()=>{const selector=[...document.querySelectorAll('#section-design select')].find(s=>[...s.options].some(o=>o.value==='Letter'));if(!selector)throw Error('Paper size control missing');selector.value='Letter';selector.dispatchEvent(new Event('change',{bubbles:true}));});
   await p.waitForFunction(()=>{const c=JSON.parse(localStorage.getItem('cv-studio.document.v1')).cvs[0];return c.page==='Letter'&&!c.render&&c.style.layoutVersion==='native-legacy'});
   await p.waitForFunction(()=>!document.querySelector('#download').disabled&&document.querySelectorAll('#pages canvas').length>0);
   await p.evaluate(()=>window.__pdfs=[]);await p.click('#download');await p.waitForFunction(()=>window.__pdfs.length===1);
   const changed=await p.evaluate(async()=>{const b=new Uint8Array(await window.__pdfs[0].arrayBuffer());let s='';for(const v of b)s+=String.fromCharCode(v);return btoa(s)});
   const next=f.replace('.pdf','-letter.pdf');fs.writeFileSync(next,Buffer.from(changed,'base64'));
   const info2=execFileSync('pdfinfo',[next],{encoding:'utf8'});assert.match(info2,/Page size:\s+612 x 792 pts/);assert.ok(info2.includes('tpl-'+FOOTER_DERIVED_SHA256['native-legacy'].slice(0,12)));
   const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('cv-studio.document.v1')).cvs[0]);assert.equal(stored.templateId,template);
   console.log('ok',++n,lang,'explicit paper edit preserved native legacy template',template,'and rendered Letter');
  }
 } catch(e) { console.error('status',await p.$eval('#status',e=>e.textContent).catch(()=>''));throw e; } finally{await c.close();}
}
try{
 const cases=[
  ['en','native-legacy','a',false],['ar','native-legacy','a',true],
  ['en','web-legacy','b',false],['ar','web-legacy','b',true,'clean-1',false],
  ['en','ats-v3','a',true,'classic-1'],['ar','ats-v3','a',true,'classic-1'],
  ...['en','ar'].flatMap(lang=>['clean-1','classic-1','minimal-1','executive-1'].map(template=>[lang,'ats-v3','b',true,template])),
  ...['en','ar'].flatMap(lang=>['clean-1','classic-1','minimal-1','executive-1'].flatMap(template=>[['ats-v2'],['ats-v3']].map(([version])=>[lang,version,'b',false,template])))
 ];
 const snapshots=[['en','native-legacy','a',false,'sidebar-1',false,true],['ar','native-legacy','a',false,'clean-1',false,true]];
 for(const args of (process.env.LAYOUT_QUICK==='1'?[cases[3],...snapshots]:[...cases,...snapshots]))await run(...args);
 console.log('versioned real browser PDF checks',n+'/'+n)
}finally{await browser.close();server.close();}
