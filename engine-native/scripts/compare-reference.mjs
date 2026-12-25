// Real host CLI vs actual pinned WASM reference on exactly the same resolved, projected data and locked template.
// node compare-reference.mjs <cvrender> <locked-reference-dir> <contracts-dir> <out-dir> legacy|candidate
// This refuses TEMPLATE_ALLOW_UNLOCKED and does not modify any lock or golden. Use a separately prepared diagnostic
// reference tree bearing its exact chosen historical/candidate hash; never overwrite a release lock to run this.
import fs from 'node:fs';import path from 'node:path';import { pathToFileURL } from 'node:url';import { createHash } from 'node:crypto';import { execFileSync, spawnSync } from 'node:child_process';import assert from 'node:assert/strict';
assert.notEqual(process.env.TEMPLATE_ALLOW_UNLOCKED,'1','do not bypass engine lock');
const [binArg,refArg,contractsArg,outArg,mode]=process.argv.slice(2);assert.ok(binArg&&refArg&&contractsArg&&outArg&&['legacy','candidate'].includes(mode),'usage: cvrender reference contracts out legacy|candidate');
const [bin,ref,contracts,out]=[binArg,refArg,contractsArg,outArg].map(x=>path.resolve(x));fs.mkdirSync(out,{recursive:true});
const sha=x=>createHash('sha256').update(x).digest('hex');const tpl=path.join(ref,'template.typ'),hash=sha(fs.readFileSync(tpl));assert.equal(fs.readFileSync(tpl+'.sha256','utf8').trim(),hash);
const required=mode==='legacy'?'b6ae604db388392ae4aad469f8b329d24d69fd47111158310d9b3213115ec3bf':'d3421c1264433fc07cb0398acd00b8a06e7e7dfdb54a346b64bd80c8ab8f114b';assert.equal(hash,required,'select reviewed exact historical/ATS candidate template');
process.env.CV_FONTS_DIR=path.join(contracts,'fonts-pdf');
const engine=await import(pathToFileURL(path.join(ref,'engine.mjs'))),{resolve}=await import(pathToFileURL(path.join(contracts,'reference/resolve.mjs')));assert.equal(engine.templateHash,hash);
const project=x=>typeof x==='string'?x.replace(/[\u064B-\u065F\u0670]/g,''):Array.isArray(x)?x.map(project):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,project(v)])):x;
const norm=x=>x.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim();
const matrix=[['02-en-experienced','clean-1','a',0],['01-ar-experienced','clean-1','a',0],['02-en-experienced','sidebar-1','a',0],['02-en-experienced','band-1','a',0],['06-ar-multi-page','band-1','a',0],['06-ar-multi-page','clean-1','a',3]];
if(mode==='candidate')for(const look of ['clean-1','classic-1','minimal-1','executive-1','creative-1','organised-1'])matrix.push(['02-en-experienced',look,'b',0],['01-ar-experienced',look,'b',0]);
let failures=0;for(const [fixture,look,variant,level] of matrix){
 const d=JSON.parse(fs.readFileSync(path.join(contracts,'corpus/cases',fixture+'.json'),'utf8')),cv=d.cvs[0];cv.templateId=look;cv.style={...(cv.style||{}),variant};
 // Explicit block-free engine-level comparison. Projection occurs once identically both sides; does not claim that product callers agree.
 const r=project(resolve(d,cv.id));delete r.render;
 const id=[fixture,look,variant,'L'+level].join('.'),input=path.join(out,id+'.json'),plain=path.join(out,id+'.foot0.pdf'),reserved=path.join(out,id+'.foot1.pdf'),native=path.join(out,id+'.native.pdf'),web=path.join(out,id+'.web.pdf');fs.writeFileSync(input,JSON.stringify(r));
 function render(foot,file){const s=execFileSync(bin,['--template',tpl,'--data',input,'--level',String(level),'--fonts',process.env.CV_FONTS_DIR,'--tplhash',hash,'--out',file,'--foot',String(foot)],{encoding:'utf8'});const n=JSON.parse(s.trim()).pageCount;assert.ok(n>=1);return n;}
 const first=render(0,plain),second=first>1?render(1,reserved):first,raw=fs.readFileSync(first>1?reserved:plain);fs.writeFileSync(native,engine.stripSuspects(raw));
 const w=await engine.renderLevel(r,level);fs.writeFileSync(web,w.pdf);
 function meta(f){const i=execFileSync('pdfinfo',[f],{encoding:'utf8'});assert.ok(i.includes('tpl-'+hash.slice(0,12)));return Number(i.match(/^Pages:\s+(\d+)/m)[1]);}
 const infoPages=meta(native),webPages=meta(web);
 const nt=norm(execFileSync('pdftotext',[native,'-'],{encoding:'utf8'})),wt=norm(execFileSync('pdftotext',[web,'-'],{encoding:'utf8'}));
 const nr=norm(execFileSync('pdftotext',['-raw',native,'-'],{encoding:'utf8'})),wr=norm(execFileSync('pdftotext',['-raw',web,'-'],{encoding:'utf8'}));
 const bboxes=f=>execFileSync('pdftotext',['-bbox',f,'-'],{encoding:'utf8'}).match(/<page\b[^>]*>|<word\b[^>]*>[^<]*<\/word>/g)?.join('\n')||'';
 const bboxA=bboxes(native),bboxB=bboxes(web),bboxSame=bboxA.length>0&&bboxA===bboxB;
 let rasterSame=infoPages===webPages;
 for(let n=1;rasterSame&&n<=webPages;n++){const raster=f=>sha(execFileSync('pdftoppm',['-r','72','-f',String(n),'-l',String(n),'-singlefile','-png',f],{maxBuffer:32*1024*1024}));rasterSame=raster(native)===raster(web);}
 const mask=spawnSync(process.execPath,[path.join(ref,'normalise-pdf.mjs'),'--same',native,web],{encoding:'utf8'});const maskedSame=mask.status===0;
 const pageSame=second===w.pageCount&&infoPages===webPages&&infoPages===second;
 const titles=r.sections.map(s=>norm(s.title.text)),atsEn=fixture.startsWith('02-en')&&mode==='candidate'&&variant==='b';const titlesSame=!atsEn||titles.every(t=>nt.includes(t)&&nr.includes(t)&&wt.includes(t)&&wr.includes(t));const name=norm(r.header.name.map(x=>x.text).join(''));const namesSame=!atsEn||(nt.includes(name)&&nr.includes(name)&&wt.includes(name)&&wr.includes(name));
 const pass=pageSame&&nt===wt&&nr===wr&&bboxSame&&rasterSame&&maskedSame&&titlesSame&&namesSame;if(!pass)failures++;
 console.log(JSON.stringify({id,templateHash:hash,firstPassPages:first,footerPass:first>1,secondPassPages:second,webPages,pageSame,standardTextSame:nt===wt,rawTextSame:nr===wr,bboxSame,rasterSame,maskedSame,maskStatus:mask.status,atsTitlesSame:titlesSame,atsNameSame:namesSame,pass}));
}
console.error(`Exact engine comparison ${matrix.length-failures}/${matrix.length} passing; failed ${failures}. Not device/product parity.`);process.exitCode=failures?1:0;
