// Local production-build smoke test. All non-local network requests are blocked: no account data is used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import puppeteer from 'puppeteer-core';
import { blankDoc } from '../src/doc.js';
const root=fileURLToPath(new URL('../dist/',import.meta.url));
const out=path.resolve(process.argv[2]||'browser-test-output');
fs.mkdirSync(out,{recursive:true});
const mime={'.html':'text/html','.css':'text/css','.js':'application/javascript','.mjs':'application/javascript','.wasm':'application/wasm','.gz':'application/gzip','.ttf':'font/ttf','.json':'application/json','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
 let url=new URL(req.url,'http://localhost').pathname;
 if(url==='/')url='/index.html';
 let file=path.resolve(root,'.'+decodeURIComponent(url));
 if(!file.startsWith(path.resolve(root)+path.sep)){res.writeHead(403).end();return}
 try{res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await puppeteer.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const errors=[];
async function page(width,height,lang){
 const context=await browser.createBrowserContext(); const p=await context.newPage();p.setDefaultNavigationTimeout(120000);p.setDefaultTimeout(120000);await p.setViewport({width,height,deviceScaleFactor:1,isMobile:width<500,hasTouch:width<500});
 p.on('pageerror',e=>errors.push(e.message));await p.setRequestInterception(true);p.on('request',r=>r.url().startsWith(base)||r.url().startsWith('blob:')||r.url().startsWith('data:')?r.continue():r.abort());
 await p.evaluateOnNewDocument(l=>{try{localStorage.setItem('cv-studio.landing',l);localStorage.setItem('cv-studio.ui',l)}catch{}},lang);
 return p;
}
function demo(lang){
 const d=blankDoc(lang);
 const lt=(ar,en)=>({ar,en});
 d.profile.personal={...d.profile.personal,fullName:lt('سارة أمين','Sara Amin'),headline:lt('محللة أعمال','Business analyst'),city:lt('القاهرة','Cairo'),country:lt('مصر','Egypt'),email:'sara@example.com'};
 d.profile.summary=lt('خبرة في تحليل البيانات وتحسين العمليات ودعم اتخاذ القرار. أدرت حسابًا رئيسيًا بتقدير جيد جدًا.','Business analyst experienced in data analysis, process improvement and decision support.');
 d.profile.experience=[
  {id:'e1',title:lt('محللة أعمال','Business analyst'),company:{und:'Example Studio'},start:'2022-01',end:'2025-12',bullets:[{id:'b1',text:lt('حللت أداء المنتجات وقللت وقت إعداد التقارير بنسبة 30%.','Analysed product performance and reduced reporting time by 30%.')}]},
  {id:'e2',title:lt('منسقة عمليات','Operations coordinator'),company:{und:'Example Works'},start:'2020-01',end:'2021-12',bullets:[{id:'b2',text:lt('تابعت مؤشرات الأداء وطورت إجراءات العمل اليومية.','Tracked performance metrics and improved daily workflows.')}]}
 ];
 d.profile.education=[{id:'ed1',degree:lt('بكالوريوس','Bachelor’s degree'),field:lt('إدارة الأعمال','Business administration'),school:lt('جامعة نموذجية','Example University'),start:'2016-09',end:'2020-06'}];
 d.profile.skills=[{id:'s1',name:{und:'Excel'}},{id:'s2',name:{und:'SQL'}},{id:'s3',name:{und:'Power BI'}}];
 d.profile.personal.email='PRIVATE_EMAIL_SENTINEL@example.com';
 d.profile.personal.phone='+999 123456789';
 d.profile.personal.address=lt('PRIVATE_ADDRESS_SENTINEL','PRIVATE_ADDRESS_SENTINEL');
 d.profile.personal.links=[{id:'privatelink',url:'https://example.invalid/PRIVATE_LINK_SENTINEL'}];
 d.profile.experience[0].bullets.push({id:'privatebullet',text:lt('PRIVATE_BULLET_SENTINEL','PRIVATE_BULLET_SENTINEL')});
 d.profile.experience[0].start='2098-01';d.profile.experience[1].end='2099-01';
 d.cvs[0].fields=Object.fromEntries(['personal.email','personal.phone','personal.links.privatelink','personal.address','experience.e1.bullets.privatebullet','experience.e1.start','experience.e2.end'].map(p=>[p,{visible:false}]));

 return d;
}
async function seed(p,lang){await p.evaluateOnNewDocument(d=>localStorage.setItem('cv-studio.document.v1',JSON.stringify(d)),demo(lang));}
function shot(p,name){return p.screenshot({path:path.join(out,name+'.png'),fullPage:false});}
async function noOverflow(p,label){const widths=await p.evaluate(()=>({viewport:innerWidth,doc:document.documentElement.scrollWidth,body:document.body.scrollWidth}));assert.ok(widths.doc<=widths.viewport+1&&widths.body<=widths.viewport+1,label+JSON.stringify(widths));}
async function captureDownload(p,name,selector='#download',type='application/pdf'){
 await p.evaluate(t=>{window.__pdfs=[];const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{if(b?.type===t)window.__pdfs.push(b);return orig(b)};},type);
 await p.click(selector);
 await p.waitForFunction(()=>window.__pdfs.length===1,{timeout:120000});
 const encoded=await p.evaluate(async()=>{const b=new Uint8Array(await window.__pdfs[0].arrayBuffer());let s='';for(const v of b)s+=String.fromCharCode(v);return btoa(s)});
 const file=path.join(out,name);fs.writeFileSync(file,Buffer.from(encoded,'base64'));return file;
}
const templateHash=createHash('sha256').update(fs.readFileSync(path.join(root,'template.typ'))).digest('hex').slice(0,12);
const assertPrivate=s=>{assert.ok(!/PRIVATE_|123456789|2098|2099/.test(s),s);};
let n=0;
try{
 for(const lang of ['ar','en']){
  for(const width of [320,1280]){
   const p=await page(width,width===320?740:900,lang);
   await p.goto(base+'/index.html',{waitUntil:'networkidle0'}); await p.evaluate(()=>document.fonts.ready);
   assert.equal(await p.$eval('html',el=>el.dir),lang==='ar'?'rtl':'ltr');assert.equal(await p.$eval('#brand-name',el=>el.textContent),'CVLineo');assert.match(await p.title(),/CVLineo/);assert.equal(await p.$eval('#brand-name',el=>el.dir),'ltr');assert.ok(await p.$eval('#brand-lockup',e=>e.complete&&e.naturalWidth>0)); await noOverflow(p,'landing '+lang+' '+width);
   assert.equal(await p.$eval('#open-hero',el=>new URL(el.href).searchParams.get('lang')),lang);
   assert.ok((await p.$eval('.sample-sheet',el=>el.getBoundingClientRect().width))>180);
   await shot(p,'landing-'+lang+'-'+width);n++;console.log('ok',n,'landing',lang,width);
   await p.browserContext().close();
  }
 }
 const desktop=await page(1280,900,'en'); await seed(desktop,'en');
 await desktop.goto(base+'/app.html?lang=en',{waitUntil:'domcontentloaded'});
 await desktop.waitForSelector('#section-personal');assert.equal(await desktop.$eval('#workspace-brand',el=>el.textContent),'CVLineo');assert.match(await desktop.title(),/CVLineo/);await desktop.waitForFunction(()=>document.querySelector('.mini-mark img')?.complete&&document.querySelector('.mini-mark img')?.naturalWidth>0);
 await desktop.waitForFunction(()=>!document.querySelector('#status').textContent.includes('Rendering'),{timeout:120000});
 await desktop.evaluate(()=>document.fonts.ready);
 await noOverflow(desktop,'desktop editor');

 await desktop.waitForFunction(()=>!document.querySelector('#download').disabled&&document.querySelectorAll('#pages canvas').length>0,{timeout:120000});
 await shot(desktop,'editor-en-1280');
 const pdfFile=await captureDownload(desktop,'demo.pdf');
 const text=execFileSync('pdftotext',[pdfFile,'-'],{encoding:'utf8'});assert.ok(text.includes('Sara Amin')&&text.includes('Business analyst')&&text.includes('Excel')&&text.includes('Example Works')&&text.includes('2020')&&text.includes('2025'),text);
 assertPrivate(text);const info=execFileSync('pdfinfo',[pdfFile],{encoding:'utf8'});assertPrivate(info);assert.ok(info.includes('tpl-'+templateHash),info);
 await desktop.click('#more-label');const dx=await captureDownload(desktop,'demo.docx','#download-docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document');const xml=execFileSync('unzip',['-p',dx,'word/document.xml'],{encoding:'utf8'});assertPrivate(xml);assert.ok(xml.includes('Sara Amin')&&xml.includes('Example Works')&&xml.includes('Excel')&&xml.includes('2020')&&xml.includes('2025'));await desktop.click('#more-label');n++;console.log('ok',n,'actual browser DOCX privacy + PDF metadata provenance');
 const canvases=await desktop.$$eval('#pages canvas',el=>el.length);
 const pages=Number(execFileSync('pdfinfo',[pdfFile],{encoding:'utf8'}).match(/^Pages:\s+(\d+)/m)[1]);assert.equal(canvases,pages);
 n++;console.log('ok',n,'real Typst PDF, extracted name/headline and matching',pages,'page(s)');
 // Desktop chrome labels must change too, not only form labels.
 await desktop.click('#lang-toggle');
 assert.equal(await desktop.$eval('html',el=>el.dir),'rtl');assert.equal(await desktop.$eval('#workspace-brand',el=>el.textContent),'CVLineo');assert.match(await desktop.$eval('#download',el=>el.textContent),/[\u0600-\u06ff]/);
 n++;console.log('ok',n,'language switches whole workspace chrome');
 await desktop.browserContext().close();
 const mobile=await page(320,740,'ar'); await seed(mobile,'ar');
 await mobile.goto(base+'/app.html?lang=ar',{waitUntil:'domcontentloaded'});
 await mobile.waitForSelector('#section-personal');assert.equal(await mobile.$eval('#workspace-brand',el=>el.textContent),'CVLineo');assert.equal(await mobile.$eval('#workspace-brand',el=>el.dir),'ltr');await mobile.evaluate(()=>document.fonts.ready);await noOverflow(mobile,'mobile RTL workspace');
 await shot(mobile,'editor-ar-320');
 assert.equal(await mobile.$eval('.workspace-intro h1, .work-kicker + h1',el=>el.textContent),'سيرتي');
 await mobile.click('#preview-tab');
 await mobile.waitForFunction(()=>document.querySelectorAll('#pages canvas').length>0&&!document.querySelector('#download').disabled,{timeout:120000});
 await noOverflow(mobile,'mobile RTL preview');
 await shot(mobile,'preview-ar-320');n++;console.log('ok',n,'320px RTL editor and real preview');
 const arPdf=await captureDownload(mobile,'demo-ar.pdf');
 const arText=execFileSync('pdftotext',[arPdf,'-'],{encoding:'utf8'});
 assert.ok((arText.match(/[\u0600-\u06ff]/g)||[]).length>100&&arText.includes('Excel')&&arText.includes('SQL')&&arText.includes('2020')&&arText.includes('2025'),arText);
 assert.ok(arText.includes('حسابا')&&arText.includes('رئيسيا')&&arText.includes('جدا'),'Arabic marked words must extract whole after projection');
 assert.ok(!/[\u064B-\u065F\u0670]/u.test(arText),'Arabic PDF text layer must omit documented marks');
 const savedAr=await mobile.evaluate(()=>JSON.parse(localStorage.getItem('cv-studio.document.v1')).profile.summary.ar);
 assert.ok(savedAr.includes('حسابًا')&&savedAr.includes('رئيسيًا')&&savedAr.includes('جدًا'),'stored profile must retain original marks');
 assertPrivate(arText);const arInfo=execFileSync('pdfinfo',[arPdf],{encoding:'utf8'});assertPrivate(arInfo);assert.ok(arInfo.includes('tpl-'+templateHash));
 const arPages=Number(execFileSync('pdfinfo',[arPdf],{encoding:'utf8'}).match(/^Pages:\s+(\d+)/m)[1]);
 assert.equal(await mobile.$$eval('#pages canvas',el=>el.length),arPages);n++;console.log('ok',n,'Arabic actual PDF extractable text, Latin skills, and matching',arPages,'page(s)');

 await mobile.click('#lang-toggle');await noOverflow(mobile,'mobile EN preview');assert.equal(await mobile.$eval('html',el=>el.dir),'ltr');
 await mobile.click('#edit-tab');await noOverflow(mobile,'mobile EN editor'); await shot(mobile,'editor-en-320');
 n++;console.log('ok',n,'320px LTR editor');
 await mobile.browserContext().close();
 const privacy=await page(1280,900,'en');
 const old=demo('en');
 old.conflict={previous:'INTERNAL_DIAGNOSTIC_SENTINEL'};old.cvConflicts=[{old:'INTERNAL_DIAGNOSTIC_SENTINEL'}];
 old.cover={body:'OLD_COVER_SENTINEL'};old.applications=[{id:'a',company:'OLD_TRACKER_SENTINEL'}];
 await privacy.evaluateOnNewDocument(d=>localStorage.setItem('cv-studio.document.v1',JSON.stringify(d)),old);
 privacy.on('dialog',d=>d.accept());
 await privacy.goto(base+'/app.html?lang=en',{waitUntil:'domcontentloaded'});
 await privacy.waitForSelector('#section-personal');
 const stored=()=>privacy.evaluate(()=>localStorage.getItem('cv-studio.document.v1'));
 assert.ok(!(await stored()).includes('INTERNAL_DIAGNOSTIC_SENTINEL'));
 assert.ok((await stored()).includes('OLD_COVER_SENTINEL'));
 await privacy.click('#more-label');
 const backup=await captureDownload(privacy,'personal-backup.json','#download-json','application/json');
 const backupText=fs.readFileSync(backup,'utf8');assert.ok(!backupText.includes('INTERNAL_DIAGNOSTIC_SENTINEL'));assert.ok(backupText.includes('OLD_COVER_SENTINEL'));
 await privacy.click('#reset');
 await privacy.waitForFunction(()=>!(/OLD_COVER_SENTINEL|OLD_TRACKER_SENTINEL|PRIVATE_EMAIL_SENTINEL/.test(localStorage.getItem('cv-studio.document.v1')||'')));
 const reset=JSON.parse(await stored());assert.equal(reset.cover,undefined);assert.deepEqual(reset.applications,[]);
 n++;console.log('ok',n,'actual local backup and reset remove legacy diagnostic/cover copies');
 // Device erase deletes the persisted document, not merely selected form fields.
 const erase=await privacy.waitForFunction(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Erase this device'));
 await erase.asElement().click();
 await privacy.waitForFunction(()=>localStorage.getItem('cv-studio.document.v1')===null);
 n++;console.log('ok',n,'actual erase this device removes persistent document');
 await privacy.browserContext().close();
 assert.deepEqual(errors,[]);console.log('BROWSER CHECK OK:',n,'cases, no uncaught page errors');
}finally{await browser.close();await new Promise(r=>server.close(r));}
