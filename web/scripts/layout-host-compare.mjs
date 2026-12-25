// The prior reconstructed no-photo host CLI is deliberately supplied separately; this is not an Android runtime test.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createServer} from 'vite'
import puppeteer from 'puppeteer-core'
const [inputDir,cli,outputDir]=process.argv.slice(2).map(v=>path.resolve(v));
fs.mkdirSync(outputDir,{recursive:true});
const root=new URL('../../',import.meta.url).pathname;
const manifest=JSON.parse(fs.readFileSync(path.join(root,'contracts/layout-versions/manifest.json')));
const server=await createServer({root:path.join(root,'web'),server:{host:'127.0.0.1',port:0,strictPort:true}});
server.middlewares.use((req,res,next)=>{if(req.url==='/layout-host-harness.html'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body>Local synthetic PDF parity</body></html>');}else next()});
await server.listen();
const base='http://127.0.0.1:'+server.httpServer.address().port;
const browser=await puppeteer.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await browser.newPage();p.setDefaultTimeout(120000);
await p.setRequestInterception(true);p.on('request',r=>r.url().startsWith(base)||r.url().startsWith('blob:')||r.url().startsWith('data:')?r.continue():r.abort());
const exec=(cmd,args)=>execFileSync(cmd,args,{maxBuffer:100*1024*1024});
function count(f){return Number(exec('pdfinfo',[f]).toString().match(/^Pages:\s+(\d+)/m)[1])}
function pdfWords(f){return exec('pdftotext',['-bbox',f,'-']).toString().split('\n').filter(l=>l.includes('<word ')).join('\n')}
function rasters(f){const prefix=path.join(outputDir,path.basename(f,'.pdf')+'-page');exec('pdftoppm',['-r','72',f,prefix]);return fs.readdirSync(outputDir).filter(n=>n.startsWith(path.basename(prefix)+'-')&&n.endsWith('.ppm')).sort().map(n=>{const f=path.join(outputDir,n),hash=createHash('sha256').update(fs.readFileSync(f)).digest('hex');fs.unlinkSync(f);return hash;})}
async function render(name,kind,level){
 const file=path.join(inputDir,name+'.'+kind+'.json');
 const data=JSON.parse(fs.readFileSync(file));data.header.photo=null;
 const version=data.style.layoutVersion;
 const basename=name+'-'+kind+'-L'+level;
 const web=path.join(outputDir,basename+'.web.pdf'),native=path.join(outputDir,basename+'.host.pdf'),d=path.join(outputDir,basename+'.json');
 fs.writeFileSync(d,JSON.stringify(data));
 const encoded=await p.evaluate(async({data,level})=>{
  const {pdf}=await import('/src/engine.js');const result=new Uint8Array(await pdf(data,{level}));
  let s='';for(const b of result)s+=String.fromCharCode(b);return btoa(s);
 },{data,level});
 fs.writeFileSync(web,Buffer.from(encoded,'base64'));
 const args=['--template',path.join(root,'contracts/layout-versions',version+'.typ'),'--data',d,'--level',String(level),'--fonts',path.join(root,'contracts/fonts-pdf'),'--tplhash',manifest.versions[version].sha256.slice(0,12),'--out',native];
 exec(cli,[...args,'--foot','0']);if(count(native)>1)exec(cli,[...args,'--foot','1']);
 const w=count(web),n=count(native);
 const standard=exec('pdftotext',[web,'-']).equals(exec('pdftotext',[native,'-']));
 const raw=exec('pdftotext',['-raw',web,'-']).equals(exec('pdftotext',['-raw',native,'-']));
 const bbox=pdfWords(web)===pdfWords(native);
 const raster=JSON.stringify(rasters(web))===JSON.stringify(rasters(native));
 console.log(JSON.stringify({case:basename,pagesWeb:w,pagesHost:n,standard,raw,bbox,raster}));
 return {pass:w===n&&standard&&raw&&bbox&&raster,web,native};
}
try {
 await p.goto(base+'/layout-host-harness.html',{waitUntil:'domcontentloaded'});
 const cases=[
  ['01-ar-experienced-native-legacy-a','web',0],
  ['02-en-experienced-web-legacy-b','web',0],
  ['06-ar-multi-page-ats-v3-b','web',0],
  ['zz-longtoken-ats-v3-b','web',3],
  ...['ar','en'].flatMap(lang=>['clean-1','classic-1','minimal-1','executive-1','organised-1','creative-1'].map(id=>['style-'+lang+'-'+id+'-b','snapshot-3',3]))
 ];
 let count=0;const fails=[];
 for(const row of cases){try{const r=await render(...row);if(r.pass)count++;else fails.push(row.join('/'));}catch(e){console.error(row.join('/'),e.message);fails.push(row.join('/'));}}
 console.log('actual host (prior no-photo ABI) versus browser PDF',count+'/'+cases.length,'failures',fails);
 assert.equal(fails.length,0);
}finally{await browser.close();await server.close()}
