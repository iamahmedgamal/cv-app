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
 let a=await tab(1200,900);await nav(a,page+'?source=api&lang=en');assert.equal(await a.eval("document.documentElement.dataset.qaBalance"),'11');await capture(a,'android-web-before',1200,'ltr');console.log('PASS web balance 11 before connected Android request; awaiting Android');
 const deadline=Date.now()+600000;let final;
 while(Date.now()<deadline){
  await sleep(2000);
  await a.eval("document.querySelector('.lab-message button')?.click();true");
  await sleep(300);
  final=await a.eval("document.documentElement.dataset.qaBalance");
  if(final==='10')break;
  assert(final==='11'||final===undefined,'unexpected shared balance '+final);
 }
 assert.equal(final,'10','no actual Android credit spend observed');await capture(a,'android-web-after',1200,'ltr');
 console.log('PASS actual web refresh showed 10 after Android mock request; no web spend');
}finally{for(const t of tabs)t.close();proc.kill()}
