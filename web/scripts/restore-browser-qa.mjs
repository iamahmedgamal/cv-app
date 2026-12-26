import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import puppeteer from 'puppeteer-core';
import baseConfig from '../vite.config.js';

const [chrome,output]=process.argv.slice(2);
assert(chrome&&output,'Usage: node scripts/onboarding-browser-qa.mjs /path/to/Chrome /isolated/output');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const out=path.resolve(output),dist=path.join(out,'fake-provider-dist');
await fs.mkdir(out,{recursive:true});
const fake=path.join(root,'scripts','onboarding-auth-fixture.mjs');
await build({...baseConfig,configFile:false,root,plugins:[{name:'synthetic-auth-only',enforce:'pre',resolveId(id,importer){if(id==='./firebase.js'&&importer?.replaceAll('\\','/').endsWith('/src/app.js'))return fake;}}],build:{...baseConfig.build,outDir:dist,emptyOutDir:false}});
const mime={'.html':'text/html','.css':'text/css','.js':'application/javascript','.mjs':'application/javascript','.wasm':'application/wasm','.ttf':'font/ttf','.svg':'image/svg+xml','.gz':'application/octet-stream'};
const server=http.createServer(async(req,res)=>{try{const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/,''),f=path.resolve(dist,rel);assert(f.startsWith(dist+path.sep));const buf=await fs.readFile(f);res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});res.end(buf);}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await puppeteer.launch({executablePath:chrome,headless:true,args:['--disable-background-networking','--disable-sync','--no-first-run','--disable-extensions']});
const opened=async context=>{const p=await context.newPage();await p.setRequestInterception(true);p.on('request',r=>{const u=r.url();(u.startsWith(origin+'/')||u.startsWith('data:')||u.startsWith('blob:'))?r.continue():r.abort();});await p.setViewport({width:390,height:844});return p;};
const click=async(p,text)=>{const ok=await p.evaluate(t=>{const x=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===t&&!e.disabled&&e.getClientRects().length);if(x){x.click();return true;}return false;},text);assert(ok,text);};
const open=async p=>p.waitForFunction(()=>!document.getElementById('app').hidden&&!document.getElementById('app').inert);
const gate=async(p,text)=>p.waitForFunction(t=>document.getElementById('app').hidden&&document.getElementById('app').inert&&document.getElementById('onboarding').innerText.includes(t),{},text);
const capture=async(p,name,dir)=>{await p.evaluate(()=>document.fonts.ready);const m=await p.evaluate(()=>({dir:document.documentElement.dir,w:innerWidth,scroll:document.documentElement.scrollWidth}));assert.equal(m.dir,dir);assert(m.scroll<=m.w+1,JSON.stringify(m));await p.screenshot({path:path.join(out,name+'.png')});console.log('PASS screenshot',name,m.w,dir);};
const DOC='cv-studio.document.v1';
try {
 const ctx=await browser.createBrowserContext(),page=await opened(ctx);
 const orig=JSON.parse(await fs.readFile(path.join(root,'../android/app/src/test/resources/harness/home-three-cvs.json'),'utf8'));
 for(const [i,c] of orig.cvs.entries())c.name='QA original web '+(i+1);
 const replacement=structuredClone(orig);for(const [i,c] of replacement.cvs.entries())c.name='QA restored web '+(i+1);
 const good=path.join(out,'synthetic-good-backup.json'),bad=path.join(out,'synthetic-damaged-backup.json');
 await fs.writeFile(good,JSON.stringify({app:'cv-studio',kind:'backup',version:1,document:replacement}));
 await fs.writeFile(bad,'{"document":');
 await page.evaluateOnNewDocument((doc,key)=>{
   if(!localStorage.getItem('qa-seeded')){
     localStorage.setItem(key,JSON.stringify(doc));localStorage.setItem('qa-seeded','yes');
     localStorage.setItem('cv-onboarding-qa-provider','uid-qa-restore');
     localStorage.setItem('cv-studio.local-owner','uid-qa-restore');
     sessionStorage.setItem('qa-offline','yes');
   }
 },orig,DOC);
 await page.goto(origin+'/app.html?lang=en',{waitUntil:'domcontentloaded'});await open(page);
 assert(await page.evaluate(()=>!!navigator.locks?.request),'actual Chromium Web Locks unavailable');
 await page.waitForFunction(()=>document.querySelectorAll('#editor input,#editor textarea').length>2);
 const disk=()=>page.evaluate(k=>localStorage.getItem(k),DOC);
 const baseline=await disk();assert(baseline.includes('QA original web 1'));
 const chooser=async()=>{
   if(!await page.evaluate(()=>document.querySelector('#more-label').parentElement.open))await page.click('#more-label');await page.waitForSelector('#restore-json',{visible:true});const [f]=await Promise.all([page.waitForFileChooser(),page.click('#restore-json')]);return f;
 };
 const status=(t)=>page.waitForFunction(t=>document.querySelector('#status')?.textContent.includes(t),{},t);
 page.on('dialog',d=>{if(d.type()!=='confirm'||!d.message().startsWith('Restoring replaces')){void d.dismiss();throw Error('unexpected synthetic dialog');}void d.accept();});
 await (await chooser()).accept([bad]);await status('damaged or incompatible');assert.equal(await disk(),baseline);await capture(page,'01-web-damaged-rejected','ltr');
 await page.evaluate(()=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='cv-studio.document.v1'&&String(v).includes('QA restored web 1'))throw Error('synthetic quota');return o.call(this,k,v);};});
 await (await chooser()).accept([good]);await status('previous data is unchanged');assert.equal(await disk(),baseline);await capture(page,'02-web-quota-rollback','ltr');
 // Fresh browser page clears only the injected test JS interception; existing localStorage and synthetic identity retained.
 await page.reload({waitUntil:'domcontentloaded'});await open(page);
 assert.equal(await disk(),baseline);
 const pending=await chooser();
 const other=await opened(ctx);await other.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});
 const otherRaw=JSON.stringify({...JSON.parse(baseline),profileUpdatedAtMillis:987654});
 await other.evaluate((k,v)=>localStorage.setItem(k,v),DOC,otherRaw);
 await pending.accept([good]);await status('document or account changed');assert.equal(await disk(),otherRaw);await capture(page,'03-web-stale-picker-rejected','ltr');await other.close();
 await page.reload({waitUntil:'domcontentloaded'});await open(page);
 await (await chooser()).accept([good]);await page.waitForFunction(k=>localStorage.getItem(k)?.includes('QA restored web 1'),{},DOC);await capture(page,'04-web-restored-success','ltr');
 const after=await disk();await page.reload({waitUntil:'domcontentloaded'});await open(page);assert.equal(await disk(),after);await capture(page,'05-web-restored-reload','ltr');
 console.log('PASS actual web restore: malformed backup, quota failure, another-tab revision rejection, successful durable local commit and reload; no actual provider');
} finally {await browser.close();await new Promise(r=>server.close(r));}
