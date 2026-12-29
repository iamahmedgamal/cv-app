// Real application browser UI, synthetic auth and CV only; no external HTTP.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import puppeteer from 'puppeteer-core';
const [chrome,outArg,phase='after']=process.argv.slice(2);assert(chrome&&outArg);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),out=path.resolve(outArg);
process.env.CV_WEB_TARGET='disabled';delete process.env.CV_WEB_STAGING_ORIGIN;delete process.env.CV_WEB_STAGING_FIREBASE_CONFIG;
const {default:base}=await import('../vite.config.js');
const fake=path.join(root,'scripts','onboarding-auth-fixture.mjs'),dist=path.join(out,'dist-'+phase);await fs.mkdir(out,{recursive:true});
await build({...base,configFile:false,root,plugins:[{name:'synthetic-auth-only',enforce:'pre',resolveId(id,importer){if(id==='./firebase.js'&&importer?.replaceAll('\\','/').endsWith('/src/app.js'))return fake;}}],build:{...base.build,outDir:dist,emptyOutDir:true}});
const mime={'.html':'text/html','.css':'text/css','.js':'application/javascript','.wasm':'application/wasm','.ttf':'font/ttf','.svg':'image/svg+xml','.gz':'application/octet-stream','.json':'application/json'};
const server=http.createServer(async(req,res)=>{try {const f=path.resolve(dist,decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/,''));assert(f.startsWith(dist+path.sep));const b=await fs.readFile(f);res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});res.end(b);}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const sample={schemaVersion:1,activeCvId:'cv1',profileUpdatedAtMillis:100,applications:[],profile:{personal:{fullName:{ar:'نور مثال',en:'Nour Example'},headline:{ar:'محللة أعمال',en:'Business analyst'},email:'nour@example.invalid',phone:'+20 100 000 0000',city:{ar:'القاهرة',en:'Cairo'},country:{ar:'مصر',en:'Egypt'},links:[]},summary:{ar:'محللة أعمال بخبرة في التقارير والعمليات.',en:'Business analyst experienced in reporting and operations.'},experience:[{id:'e1',title:{ar:'محللة أعمال',en:'Business analyst'},company:{und:'Example Studio'},location:{ar:'القاهرة',en:'Cairo'},start:'2022-01',end:'',bullets:[{id:'b1',text:{ar:'تابعت التقارير الشهرية',en:'Prepared monthly reports'}}]}],education:[{id:'d1',degree:{ar:'بكالوريوس تجارة',en:'Business degree'},school:{ar:'جامعة تجريبية',en:'Example University'},start:'2018',end:'2022'}],skills:[{id:'s1',name:{und:'Excel'}},{id:'s2',name:{und:'Reporting'}}],languages:[{id:'l1',name:{ar:'العربية',en:'Arabic'},level:'native'}]},cvs:[{id:'cv1',name:'Synthetic CV',locale:'en',templateId:'clean-1',preset:'international',sections:['summary','experience','education','skills','languages'].map((kind,i)=>({id:kind,kind,visible:true,order:i})),fields:{},style:{layoutVersion:'ats-v3',variant:'b',dateFormat:'MMM YYYY',digits:'latin',fontSizeScale:1},updatedAtMillis:100}]};
const matrix=[{w:2048,h:1080,lang:'ar',scheme:'dark'},{w:2048,h:1080,lang:'en',scheme:'light'},{w:1440,h:900,lang:'ar',scheme:'light'},{w:1440,h:900,lang:'en',scheme:'dark'},{w:390,h:844,lang:'ar',scheme:'dark'},{w:390,h:844,lang:'en',scheme:'light'}];
const browser=await puppeteer.launch({executablePath:chrome,headless:true,args:['--no-sandbox','--disable-background-networking','--disable-sync','--no-first-run','--disable-extensions']});
const results=[];
try{for(const m of matrix){
 const ctx=await browser.createBrowserContext();const p=await ctx.newPage();const errors=[],outside=[];
 await p.setRequestInterception(true);p.on('request',r=>{const u=r.url();if(u.startsWith(origin+'/')||u.startsWith('data:')||u.startsWith('blob:'))r.continue();else{outside.push(new URL(u).origin);r.abort();}});
 p.on('pageerror',e=>errors.push(String(e)));await p.setViewport({width:m.w,height:m.h});await p.emulateMediaFeatures([{name:'prefers-color-scheme',value:m.scheme}]);
 await p.evaluateOnNewDocument((d,l)=>{d.cvs[0].locale=l;localStorage.setItem('cv-studio.document.v1',JSON.stringify(d));localStorage.setItem('cv-studio.local-owner','uid-qa-a');localStorage.setItem('cv-onboarding-qa-provider','uid-qa-a');localStorage.setItem('cv-studio.ui',l)},sample,m.lang);
 await p.goto(origin+'/app.html?lang='+m.lang,{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>!document.getElementById('app').hidden&&!document.getElementById('app').inert,{timeout:90000});
 await p.waitForFunction(()=>document.querySelectorAll('#pages canvas').length>0,{timeout:90000});
 await p.evaluate(()=>document.fonts.ready);
 await new Promise(r=>setTimeout(r,500));
 const measurements=await p.evaluate(()=>{
  const b=s=>{const e=document.querySelector(s),r=e?.getBoundingClientRect(),c=e&&getComputedStyle(e);return r?{x:r.x,y:r.y,width:r.width,height:r.height,font:c.fontSize,background:c.backgroundColor,foreground:c.color,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth}:null};
  return {dir:document.documentElement.dir,width:innerWidth,scroll:document.documentElement.scrollWidth,top:b('.topbar'),layout:b('.layout'),editor:b('.editor-panel'),preview:b('.preview-panel'),paper:b('#pages .typst-page'),field:b('.field-input'),pair:b('.localized-pair'),brand:b('.brand .mark'),mark:b('.brand .cv-mark img'),nav:b('.workspace-nav button'),navBar:b('.workspace-bar'),action:b('#download'),sync:b('#sync'),selected:b('.tpl.on'),writes:globalThis.__cvSyntheticAuth.writes()};
 });
 assert.equal(measurements.dir,m.lang==='ar'?'rtl':'ltr');assert.equal(measurements.writes,0);assert(measurements.scroll<=m.w+1,JSON.stringify(measurements));assert.equal(errors.length,0,errors.join('\n'));assert.equal(outside.length,0,outside.join('\n'));
 if(m.w>=1400)assert(measurements.editor.width>400&&measurements.preview.width>400&&measurements.paper.width>200);
 const label=phase+'-'+m.w+'-'+m.lang+'-'+m.scheme;
 await p.screenshot({path:path.join(out,label+'.png')});
 if(phase==='after' && m.w>=1400){
  await p.click('.step-nav button:nth-child(3)');
  await p.waitForFunction(()=>{const h=document.querySelector('.topbar').getBoundingClientRect(),d=document.getElementById('section-design').getBoundingClientRect();return scrollY>0&&d.top>=h.bottom&&d.top<innerHeight;},{timeout:5000});
  measurements.sectionJump=await p.evaluate(()=>({scrollY,headerBottom:document.querySelector('.topbar').getBoundingClientRect().bottom,designTop:document.getElementById('section-design').getBoundingClientRect().top,previewTop:document.querySelector('.preview-panel').getBoundingClientRect().top}));
  assert(measurements.sectionJump.previewTop>=measurements.sectionJump.headerBottom);
 }
 results.push({label,...measurements});
 console.log('PASS',label,'layout/editor/preview',Math.round(measurements.layout.width),Math.round(measurements.editor.width),Math.round(measurements.preview.width),'paper',Math.round(measurements.paper.width),'nav',measurements.nav.font,'field',measurements.field.font);
 await ctx.close();
}}finally{await browser.close();await new Promise(r=>server.close(r));}
await fs.writeFile(path.join(out,phase+'-measurements.json'),JSON.stringify(results,null,2));
