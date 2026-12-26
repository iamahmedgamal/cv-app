import fs from 'node:fs/promises';import path from 'node:path';import {spawn} from 'node:child_process';import assert from 'node:assert/strict';
const [base,chrome,out]=process.argv.slice(2);assert(new URL(base).hostname==='127.0.0.1');const profile=path.join(out,'headless-profile');
const proc=spawn(chrome,['--headless=new','--disable-gpu','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--no-first-run','--no-default-browser-check','--disable-sync','--disable-extensions','--disable-background-networking','--disable-component-update','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,msg,ms=12000){let stop=Date.now()+ms;while(Date.now()<stop){try{let x=await fn();if(x)return x}catch{}await sleep(100)}throw Error(msg)}
class CDP{
 constructor(ws){this.ws=ws;this.i=0;this.pending=new Map();ws.addEventListener('message',e=>{let x=JSON.parse(e.data);if(x.id&&this.pending.has(x.id)){let [ok,bad]=this.pending.get(x.id);this.pending.delete(x.id);x.error?bad(Error(JSON.stringify(x.error))):ok(x.result)}})}
 send(method,params={}){let id=++this.i;return new Promise((ok,bad)=>{this.pending.set(id,[ok,bad]);this.ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(this.pending.has(id)){this.pending.delete(id);bad(Error('CDP timeout '+method))}},35000)})}
 async eval(expr){let x=await this.send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true});if(x.exceptionDetails)throw Error(JSON.stringify(x.exceptionDetails));return x.result.value}
 close(){this.ws.close()}
}
let browserUrl, tabs=[];
async function tab(w,h,mobile=false){let r=await fetch(browserUrl+'/json/new?about:blank',{method:'PUT'});assert(r.ok);let j=await r.json();let ws=new WebSocket(j.webSocketDebuggerUrl);await new Promise((ok,bad)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',bad,{once:true})});let c=new CDP(ws);tabs.push(c);await c.send('Page.enable');await c.send('Runtime.enable');await c.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile});return c}
async function nav(c,url){await c.send('Page.navigate',{url});await until(()=>c.eval("document.documentElement.dataset.qaReady==='true'"),'preview not ready');await c.eval('document.fonts.ready.then(()=>true)')}
async function capture(c,name,width,dir){await c.send('Page.bringToFront');await sleep(150);let snap=await c.eval("({width:innerWidth,scroll:document.documentElement.scrollWidth,dir:document.documentElement.dir,loaded:document.fonts.status,body:document.body.innerText,theme:document.documentElement.dataset.theme})");assert.equal(snap.width,width);assert(snap.scroll<=width+1,JSON.stringify(snap));assert.equal(snap.dir,dir);assert(snap.body.length>100);const size=await c.send('Page.getLayoutMetrics');const dashboard=name.startsWith('dashboard');const h=dashboard?900:Math.min(4000,Math.ceil(size.cssContentSize.height));const img=await c.send('Page.captureScreenshot',dashboard?{format:'png',captureBeyondViewport:false}:{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width,height:h,scale:1}});const buf=Buffer.from(img.data,'base64');assert.equal(buf.readUInt32BE(16),width);await fs.writeFile(path.join(out,name+'.png'),buf);console.log('PASS screenshot',name,width+'x'+buf.readUInt32BE(20),dir,snap.theme)}
const page=base+'/web/labs/ai-policy/index.html';
try{
 const port=await until(async()=>{let v=await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8');return v.split('\n')[0]},'Chrome DevTools port missing');browserUrl='http://127.0.0.1:'+port;
 let a=await tab(1200,900),b=await tab(320,800,true);
 await nav(a,page+'?source=api&lang=en');await nav(b,page+'?source=api&lang=ar&theme=dark');
 assert.equal(await a.eval("document.documentElement.dataset.qaBalance"),'11');assert.equal(await b.eval("document.documentElement.dataset.qaBalance"),'11');
 await capture(a,'api-en-desktop-before',1200,'ltr');await capture(b,'api-ar-dark-320-before',320,'rtl');
 await a.eval("document.querySelector('.action button').click(); true");await until(()=>a.eval("document.documentElement.dataset.qaBalance==='10'"),'actual server request did not refresh balance');
 assert(await a.eval("document.body.innerText.includes('Mock request committed')"));
 await nav(b,page+'?source=api&lang=ar&theme=dark');assert.equal(await b.eval("document.documentElement.dataset.qaBalance"),'10');await capture(b,'api-ar-dark-320-after',320,'rtl');await capture(a,'api-en-desktop-after',1200,'ltr');
 console.log('PASS two browser views read the same server canonical account balance; one mock request 11 to 10; other refresh 10');
 for(const scene of ['sign_in','legacy','loading','offline','low','off']){
  await nav(b,page+'?lang=ar&theme=dark&scene='+scene);await capture(b,'fixture-ar-dark-320-'+scene,320,'rtl')
 }
 await nav(a,page+'?lang=en&theme=light&scene=ready');await capture(a,'fixture-en-light-desktop-ready',1200,'ltr');
 // Dashboard actual local authenticated UI. Synthetic ephemeral token is not saved or printed.
 await a.send('Page.navigate',{url:base+'/'});await until(()=>a.eval("!!document.querySelector('#login input#token')"),'dashboard login missing');
 const admin=process.env.CV_TEST_ADMIN;assert(admin&&admin.length>=24);
 await a.eval("document.querySelector('#token').value="+JSON.stringify(admin)+";document.querySelector('#login').requestSubmit();true");
 await until(()=>a.eval("document.querySelector('#panel')&&!document.querySelector('#panel').hidden"),'dashboard did not authenticate');
 // Never screenshot a visible token: require hidden form or blank password input.
 assert(await a.eval("document.querySelector('#login').hidden||document.querySelector('#token').value===''"));
 await a.eval("document.documentElement.dataset.qaReady='true';document.documentElement.dataset.theme='dashboard';true");await capture(a,'dashboard-ar-authenticated-desktop',1200,'rtl');
 await a.eval("document.querySelector('#lang').click();true");await until(()=>a.eval("document.documentElement.dir==='ltr'"),'dashboard locale switch failed');await capture(a,'dashboard-en-authenticated-desktop',1200,'ltr');
 console.log('PASS Dashboard actual local admin login and both locales, no token shown');
}finally{for(const t of tabs)t.close();proc.kill()}
