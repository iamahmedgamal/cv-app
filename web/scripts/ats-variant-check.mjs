// Real local production-bundle export regression. No account/network/user CV data.
// node scripts/ats-variant-check.mjs <dist> <output> [baseline|candidate]
// baseline mode is only comparative diagnostic, never a passing release gate.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import puppeteer from 'puppeteer-core';
import { blankDoc, normalizeDoc } from '../src/doc.js';
import { resolve } from '../../contracts/reference/resolve.mjs';
const root=path.resolve(process.argv[2]||'dist'), out=path.resolve(process.argv[3]||'ats-browser-proof');
const mode=process.argv[4]||'candidate'; assert.ok(['baseline','candidate'].includes(mode));
fs.mkdirSync(out,{recursive:true});
const mime={'.html':'text/html','.css':'text/css','.js':'application/javascript','.mjs':'application/javascript','.wasm':'application/wasm','.gz':'application/gzip','.ttf':'font/ttf','.json':'application/json','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{let url=new URL(req.url,'http://localhost').pathname;if(url==='/')url='/index.html';const file=path.resolve(root,'.'+decodeURIComponent(url));if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{const bytes=fs.readFileSync(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(bytes);}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const sha=b=>createHash('sha256').update(b).digest('hex');
const hash=sha(fs.readFileSync(path.join(root,'template.typ'))).slice(0,12);
const norm=s=>s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim();
const looks=['clean-1','classic-1','minimal-1','executive-1','creative-1'];
const cases=[...looks.map(x=>['en',x,'b']),['en','clean-1','a'],['en','organised-1','b'],['ar','clean-1','b'],['ar','minimal-1','b']];
const lt=(ar,en)=>({ar,en});
function demo(lang,look,variant){
  const d=blankDoc(lang),p=d.profile,c=d.cvs[0];
  p.personal={...p.personal,fullName:lt('سارة أمين','Sara Amin'),headline:lt('محللة أعمال','Business analyst'),city:lt('القاهرة','Cairo'),country:lt('مصر','Egypt'),email:'sara@example.invalid'};
  p.summary=lt('خبرة في تحليل البيانات وتحسين العمليات ودعم اتخاذ القرار.','Business analyst experienced in data analysis and process improvement.');
  p.experience=[{id:'e1',title:lt('محللة أعمال','Business analyst'),company:{und:'Example Studio'},start:'2022-01',end:'2025-12',bullets:[{id:'b1',text:lt('حللت أداء المنتجات وقللت وقت إعداد التقارير بنسبة 30%.','Analysed product performance and reduced reporting time by 30%.')}]}];
  p.education=[{id:'ed1',degree:lt('بكالوريوس','Bachelor’s degree'),field:lt('إدارة الأعمال','Business administration'),school:lt('جامعة نموذجية','Example University'),start:'2016-09',end:'2020-06'}];
  p.skills=[{id:'s1',name:{und:'Excel'}},{id:'s2',name:{und:'SQL'}}];
  p.languages=[{id:'l1',name:lt('الإنجليزية','English'),level:'B2'}];
  p.courses=[{id:'c1',name:lt('تحليل البيانات','Data analysis'),provider:{und:'Example Academy'},date:'2021-03'}];
  c.templateId=look;c.style.variant=variant;d.activeCvId=c.id;return normalizeDoc(d);
}
let browser;const seen=[];
try {
 browser=await puppeteer.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const [lang,look,variant] of cases){
  const id=[lang,look,variant].join('.'),doc=demo(lang,look,variant),r=resolve(doc,doc.cvs[0].id),titles=r.sections.map(s=>norm(s.title.text)),name=norm(r.header.name.map(x=>x.text).join(''));
  assert.equal(titles.length,6,`fixture must exercise all six sections: ${id}`);
  const ctx=await browser.createBrowserContext();try{
   const p=await ctx.newPage();p.setDefaultTimeout(120000);await p.setViewport({width:1280,height:900});p.on('pageerror',e=>seen.push(e.message));await p.setRequestInterception(true);p.on('request',q=>q.url().startsWith(base)||q.url().startsWith('blob:')||q.url().startsWith('data:')?q.continue():q.abort());
   await p.evaluateOnNewDocument((d,l)=>{localStorage.setItem('cv-studio.document.v1',JSON.stringify(d));localStorage.setItem('cv-studio.ui',l);},doc,lang);
   await p.goto(base+'/app.html?lang='+lang,{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>!document.querySelector('#download')?.disabled&&!!document.querySelector('#pages canvas'),{timeout:120000});
   await p.evaluate(()=>{window.__pdfs=[];const f=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{if(b?.type==='application/pdf')window.__pdfs.push(b);return f(b);};});await p.click('#download');await p.waitForFunction(()=>window.__pdfs.length===1,{timeout:120000});
   const b64=await p.evaluate(async()=>{const b=new Uint8Array(await window.__pdfs[0].arrayBuffer());let s='';for(const v of b)s+=String.fromCharCode(v);return btoa(s);});
   const file=path.join(out,id+'.pdf');fs.writeFileSync(file,Buffer.from(b64,'base64'));
   const text=norm(execFileSync('pdftotext',[file,'-'],{encoding:'utf8'})),raw=norm(execFileSync('pdftotext',['-raw',file,'-'],{encoding:'utf8'})),info=execFileSync('pdfinfo',[file],{encoding:'utf8'});
   assert.ok(info.includes('tpl-'+hash),`actual export template provenance missing ${id}`);
   const pages=Number(info.match(/^Pages:\s+(\d+)/m)[1]);assert.equal(await p.$$eval('#pages canvas',el=>el.length),pages,`preview and PDF count ${id}`);
   const missNorm=titles.filter(t=>!text.includes(t)),missRaw=titles.filter(t=>!raw.includes(t)),nameNorm=text.includes(name),nameRaw=raw.includes(name);
   if(mode==='candidate'&&lang==='en'){assert.deepEqual(missNorm,[],id+' standard text');assert.deepEqual(missRaw,[],id+' raw text');assert.ok(nameNorm&&nameRaw,id+' full name');}
   if(mode==='candidate'&&lang==='ar')assert.deepEqual(missNorm,[],id+' Arabic standard text');
   console.log(JSON.stringify({id,mode,hash,pages,missNorm,missRaw,nameNorm,nameRaw,normHash:sha(text),rawHash:sha(raw)}));
  }finally{await ctx.close();}
 }
 assert.deepEqual(seen,[]);console.error('ATS browser '+mode+': '+cases.length+' exports, no uncaught errors');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
