/** Actual built app shell, disabled and wrong-origin staging/production. No successful auth or Firebase network allowed. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import {blankDoc} from '../src/doc.js';
const [chrome,disabledDist,stagingDist,output,productionDist]=process.argv.slice(2);
assert(chrome&&disabledDist&&stagingDist&&output,'usage: node scripts/firebase-target-browser-qa.mjs <chrome> <disabled-dist> <wrong-origin-staging-dist> <output> [wrong-origin-production-dist]');
const roots={disabled:path.resolve(disabledDist),staging:path.resolve(stagingDist),...(productionDist?{production:path.resolve(productionDist)}:{})};
const out=path.resolve(output);await fs.mkdir(out,{recursive:true});
const mime={'.html':'text/html','.css':'text/css','.js':'application/javascript','.mjs':'application/javascript','.wasm':'application/wasm','.ttf':'font/ttf','.svg':'image/svg+xml','.gz':'application/octet-stream','.png':'image/png'};
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');const [,target,...parts]=url.pathname.split('/');const root=roots[target];assert(root);const f=path.resolve(root,decodeURIComponent(parts.join('/')));assert(f.startsWith(root+path.sep));const bytes=await fs.readFile(f);res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});res.end(bytes);}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await puppeteer.launch({executablePath:chrome,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-sync','--no-first-run','--disable-extensions','--disable-gpu']});
const result=[];
try{
 for(const target of Object.keys(roots))for(const lang of ['en','ar']){
  const ctx=await browser.createBrowserContext();const p=await ctx.newPage();const blocked=[],errors=[];
  await p.setRequestInterception(true);p.on('request',r=>{const u=r.url();if(u.startsWith(origin+'/')||u.startsWith('data:')||u.startsWith('blob:'))r.continue();else{try{blocked.push(new URL(u).origin);}catch{blocked.push('unknown');}r.abort();}});p.on('pageerror',err=>errors.push(err.message));
  const d=blankDoc(lang);d.profile.personal.fullName[lang]=lang==='ar'?'سيرة تجريبية فقط':'Fictional QA only';const raw=JSON.stringify(d);
  await p.evaluateOnNewDocument((origin,raw)=>{if(location.origin===origin){localStorage.setItem('cv-studio.document.v1',raw);localStorage.setItem('cv-studio.local-owner','synthetic-unverified-account');}},origin,raw);
  await p.setViewport({width:390,height:844});await p.goto(`${origin}/${target}/app.html?lang=${lang}&target=production&projectId=rafeeq-cv`,{waitUntil:'domcontentloaded'});
  const unavailable=lang==='ar'?'تسجيل الدخول مش متاح في النسخة دي.':'Sign-in is not configured for this build.';const recovery=lang==='ar'?'تصدير نسخة للاسترجاع':'Export recovery backup';
  await p.waitForFunction(t=>document.getElementById('onboarding')?.innerText.includes(t),{},unavailable);
  await p.waitForFunction(t=>[...document.querySelectorAll('#onboarding button')].some(x=>x.textContent.trim()===t),{},recovery);
  const observed=await p.evaluate(()=>({hidden:document.getElementById('app').hidden,inert:document.getElementById('app').inert,dir:document.documentElement.dir,gate:document.getElementById('onboarding').innerText,buttons:[...document.querySelectorAll('#onboarding button')].map(x=>x.textContent.trim()),raw:localStorage.getItem('cv-studio.document.v1'),owner:localStorage.getItem('cv-studio.local-owner'),viewport:innerWidth,scroll:document.documentElement.scrollWidth}));
  assert(observed.hidden&&observed.inert);assert.equal(observed.dir,lang==='ar'?'rtl':'ltr');assert(observed.buttons.includes(recovery));assert(!observed.buttons.some(x=>/Google|Pro/i.test(x)));assert.equal(observed.raw,raw);assert.equal(observed.owner,'synthetic-unverified-account');assert(observed.scroll<=observed.viewport+1);assert.deepEqual(blocked,[],'unexpected external page requests');assert.deepEqual(errors,[],'page errors');
  if(target==='staging')assert(observed.gate.includes(lang==='ar'?'نسخة اختبار':'Test environment'));
  await p.screenshot({path:path.join(out,`${target}-${lang}.png`)});result.push({target,lang,hidden:observed.hidden,inert:observed.inert,dir:observed.dir,rawUnchanged:true,recoveryAction:true,externalRequests:blocked.length,pageErrors:errors.length});await ctx.close();console.log('PASS actual browser gate',target,lang);
 }
 await fs.writeFile(path.join(out,'results.json'),JSON.stringify(result,null,2)+'\n');console.log(`${result.length}/${result.length} actual browser gate scenarios passed`);
}finally{await browser.close();await new Promise(r=>server.close(r));}
