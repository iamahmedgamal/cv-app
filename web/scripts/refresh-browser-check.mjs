// Local production-build smoke test. All non-local network requests are blocked: no account data is used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';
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
 const p=await browser.newPage();await p.setViewport({width,height,deviceScaleFactor:1,isMobile:width<500,hasTouch:width<500});
 p.on('pageerror',e=>errors.push(e.message));await p.setRequestInterception(true);p.on('request',r=>r.url().startsWith(base)||r.url().startsWith('blob:')||r.url().startsWith('data:')?r.continue():r.abort());
 await p.evaluateOnNewDocument(l=>{try{localStorage.setItem('cv-studio.landing',l);localStorage.setItem('cv-studio.ui',l)}catch{}},lang);
 return p;
}
function shot(p,name){return p.screenshot({path:path.join(out,name+'.png'),fullPage:false});}
async function noOverflow(p,label){const widths=await p.evaluate(()=>({viewport:innerWidth,doc:document.documentElement.scrollWidth,body:document.body.scrollWidth}));assert.ok(widths.doc<=widths.viewport+1&&widths.body<=widths.viewport+1,label+JSON.stringify(widths));}
let n=0;
try{
 for(const lang of ['ar','en']){
  for(const width of [320,1280]){
   const p=await page(width,width===320?740:900,lang);
   await p.goto(base+'/index.html',{waitUntil:'networkidle0'}); await p.evaluate(()=>document.fonts.ready);
   assert.equal(await p.$eval('html',el=>el.dir),lang==='ar'?'rtl':'ltr'); await noOverflow(p,'landing '+lang+' '+width);
   assert.equal(await p.$eval('#open-hero',el=>new URL(el.href).searchParams.get('lang')),lang);
   assert.ok((await p.$eval('.sample-sheet',el=>el.getBoundingClientRect().width))>180);
   await shot(p,'landing-'+lang+'-'+width);n++;console.log('ok',n,'landing',lang,width);
   await p.close();
  }
 }
 const desktop=await page(1280,900,'en');
 await desktop.goto(base+'/app.html?lang=en',{waitUntil:'domcontentloaded'});
 await desktop.waitForSelector('#section-personal');
 await desktop.waitForFunction(()=>!document.querySelector('#status').textContent.includes('Rendering'),{timeout:120000});
 await desktop.evaluate(()=>document.fonts.ready);
 await noOverflow(desktop,'desktop editor');
 await desktop.type('textarea[aria-label="Name — English"]','Demo Test');
 await desktop.type('textarea[aria-label="Headline — English"]','Business analyst');
 await desktop.waitForFunction(()=>!document.querySelector('#download').disabled&&document.querySelectorAll('#pages canvas').length>0,{timeout:120000});
 await shot(desktop,'editor-en-1280');
 await desktop.evaluate(()=>{window.__pdfs=[];const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{if(b?.type==='application/pdf')window.__pdfs.push(b);return orig(b)};});
 await desktop.click('#download');
 await desktop.waitForFunction(()=>window.__pdfs.length===1,{timeout:120000});
 const encoded=await desktop.evaluate(async()=>{const b=new Uint8Array(await window.__pdfs[0].arrayBuffer());let s='';for(const v of b)s+=String.fromCharCode(v);return btoa(s)});
 const pdfFile=path.join(out,'demo.pdf');fs.writeFileSync(pdfFile,Buffer.from(encoded,'base64'));
 const text=execFileSync('pdftotext',[pdfFile,'-'],{encoding:'utf8'});assert.ok(text.includes('Demo Test')&&text.includes('Business analyst'),text);
 const canvases=await desktop.$$eval('#pages canvas',el=>el.length);
 const pages=Number(execFileSync('pdfinfo',[pdfFile],{encoding:'utf8'}).match(/^Pages:\s+(\d+)/m)[1]);assert.equal(canvases,pages);
 n++;console.log('ok',n,'real Typst PDF, extracted name/headline and matching',pages,'page(s)');
 // Desktop chrome labels must change too, not only form labels.
 await desktop.click('#lang-toggle');
 assert.equal(await desktop.$eval('html',el=>el.dir),'rtl');assert.match(await desktop.$eval('#download',el=>el.textContent),/[\u0600-\u06ff]/);
 n++;console.log('ok',n,'language switches whole workspace chrome');
 await desktop.close();
 const mobile=await page(320,740,'ar');
 await mobile.goto(base+'/app.html?lang=ar',{waitUntil:'domcontentloaded'});
 await mobile.waitForSelector('#section-personal');await mobile.evaluate(()=>document.fonts.ready);await noOverflow(mobile,'mobile RTL workspace');
 await shot(mobile,'editor-ar-320');
 const name=await mobile.$('textarea[lang="ar"], label[lang="ar"] textarea');
 assert.ok(name);await name.type('اختبار');
 await mobile.click('#preview-tab');
 await mobile.waitForFunction(()=>document.querySelectorAll('#pages canvas').length>0&&!document.querySelector('#download').disabled,{timeout:120000});
 await noOverflow(mobile,'mobile RTL preview');
 await shot(mobile,'preview-ar-320');n++;console.log('ok',n,'320px RTL editor and real preview');
 await mobile.click('#lang-toggle');await noOverflow(mobile,'mobile EN preview');assert.equal(await mobile.$eval('html',el=>el.dir),'ltr');
 await mobile.click('#edit-tab');await noOverflow(mobile,'mobile EN editor'); await shot(mobile,'editor-en-320');
 n++;console.log('ok',n,'320px LTR editor');
 await mobile.close();
 assert.deepEqual(errors,[]);console.log('BROWSER CHECK OK:',n,'cases, no uncaught page errors');
}finally{await browser.close();await new Promise(r=>server.close(r));}
