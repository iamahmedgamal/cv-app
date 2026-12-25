// Runs after NativePhotoLabRenderTest supplies genuine host JNI PDFs and exact resolved synthetic inputs.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createServer} from 'vite'
import puppeteer from 'puppeteer-core'
const dir=path.resolve(process.argv[2]);
const root=new URL('../',import.meta.url).pathname;
const server=await createServer({root,server:{host:'127.0.0.1',port:0,strictPort:true}});
server.middlewares.use((req,res,next)=>{if(req.url==='/layout-photo-harness.html'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body>Local synthetic photo parity</body></html>');}else next()});
await server.listen();const base='http://127.0.0.1:'+server.httpServer.address().port;
const browser=await puppeteer.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await browser.newPage();p.setDefaultTimeout(120000);await p.setRequestInterception(true);p.on('request',r=>r.url().startsWith(base)||r.url().startsWith('blob:')||r.url().startsWith('data:')?r.continue():r.abort());
const exec=(cmd,args)=>execFileSync(cmd,args,{maxBuffer:100*1024*1024});
function pages(f){return Number(exec('pdfinfo',[f]).toString().match(/^Pages:\s+(\d+)/m)[1]);}
function images(f){return exec('pdfimages',['-list',f]).toString().trim().split('\n').slice(2).filter(Boolean).length}
function words(f){return exec('pdftotext',['-bbox',f,'-']).toString().split('\n').filter(l=>l.includes('<word ')).join('\n')}
function raster(f){const prefix=path.join(dir,path.basename(f,'.pdf')+'-page');exec('pdftoppm',['-r','96',f,prefix]);return fs.readdirSync(dir).filter(n=>n.startsWith(path.basename(prefix)+'-')&&n.endsWith('.ppm')).sort().map(n=>{const f=path.join(dir,n),hash=createHash('sha256').update(fs.readFileSync(f)).digest('hex');fs.unlinkSync(f);return hash;})}
let count=0;const results=new Map();
try{
 await p.goto(base+'/layout-photo-harness.html',{waitUntil:'domcontentloaded'});
 const cases=fs.readdirSync(dir).filter(n=>n.endsWith('.input.json')).sort();
 assert.equal(cases.length,22,'must contain complete native JNI test evidence');
 for(const file of cases){
  const input=JSON.parse(fs.readFileSync(path.join(dir,file)));const name=file.replace('.input.json','');
  const native=path.join(dir,name+'.native.pdf'),web=path.join(dir,name+'.web.pdf');
  const encoded=await p.evaluate(async({data,level})=>{
   const {pdf}=await import('/src/engine.js');const result=new Uint8Array(await pdf(data,{level}));let s='';for(const b of result)s+=String.fromCharCode(b);return btoa(s);
  },{data:input.resolved,level:input.level});
  fs.writeFileSync(web,Buffer.from(encoded,'base64'));
  const r=raster(web),nr=raster(native),result={case:name,pages:pages(web)===input.pages&&pages(native)===input.pages,images:images(web)===images(native),std:exec('pdftotext',[web,'-']).equals(exec('pdftotext',[native,'-'])),raw:exec('pdftotext',['-raw',web,'-']).equals(exec('pdftotext',['-raw',native,'-'])),bbox:words(web)===words(native),raster:JSON.stringify(r)===JSON.stringify(nr)};
  console.log(JSON.stringify(result));
  if(Object.entries(result).filter(([k])=>k!=='case').every(([,v])=>v===true))count++;
  results.set(name,r);
 }
 for(const lang of ['ar','en'])assert.notDeepEqual(results.get(lang+'-clean-1-visible'),results.get(lang+'-clean-square'),'round and square photos must actually differ in raster');
 console.log('actual photo JNI/browser semantic and raster',count+'/'+cases.length);assert.equal(count,cases.length);
}finally{await browser.close();await server.close()}
