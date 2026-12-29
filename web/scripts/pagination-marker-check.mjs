import test from 'node:test';import assert from 'node:assert/strict';
import {isPaginationMarker,withoutPaginationLines} from '../src/pagination-marker.js';
import {parseCv} from '../src/import/parse.js';
import {strongestBullet,reviewedCoverFacts,buildReviewedCoverLetter,buildCoverLetter} from '../src/cover.js';
const MARKERS=['Page 1 of 2',' PAGE 2 OF 2 ','Page 1/2','Page ١ of ٢','صفحة ١ من ٢','الصفحة ۲ من ۳','• Page 1 of 2','\u200fصفحة 2 من 2\u200e'];
const REAL=['Prepared Page 1 of 2 of the manual','Reviewed 12 reports','راجعت صفحة 1 من 2 من دليل التشغيل','Page 2 of 1','Page 0 of 2','Page 1 of 2 for audit','Name Page 1 of 2','Page 1 of 2\nActual work','Page 1'];
test('only exact full valid pagination markers, ASCII/Arabic digits and extractor decoration',()=>{
 for(const x of MARKERS)assert.equal(isPaginationMarker(x),true,x);
 for(const x of REAL)assert.equal(isPaginationMarker(x),false,x);
 assert.equal(withoutPaginationLines('Reviewed 3 cases\nPage 1 of 2\nHandled 5 issues'),'Reviewed 3 cases\nHandled 5 issues');
 assert.equal(withoutPaginationLines(REAL[0]),REAL[0]);
});
test('fresh bilingual import removes header and section pagination before recognition, preserves real sentences and inputs',()=>{
 for(const lang of ['en','ar']){
  const ar=lang==='ar',name=ar?'اسم تجريبي':'Fictional Candidate',headline=ar?'محلل':'Analyst',experience=ar?'الخبرات':'Experience',real=ar?REAL[2]:REAL[0],example=ar?'راجعت التقارير':'Reviewed reports';
  const lines=[name,ar?'صفحة ١ من ٢':'Page 1 of 2',headline,experience,headline,ar?'شركة تجريبية':'Example Co','Jan 2022 – Jun 2024','• '+example,'• '+(ar?'صفحة 2 من 2':'Page ١ of ٢'),'• '+real].map(text=>({text}));
  const before=JSON.stringify(lines),p=parseCv(lines,{locale:lang});
  assert.equal(p.profile.personal.fullName[lang],name);assert.equal(p.profile.personal.headline[lang],headline);
  assert.deepEqual(p.profile.experience.flatMap(x=>x.bullets.map(b=>b.text[lang])),[example,real]);assert.equal(JSON.stringify(lines),before);
 }
});
test('fresh LinkedIn normalization never turns isolated page marker into experience or header',()=>{
 const lines=['Fictional Candidate','Page 1 of 2','Operations Analyst','Contact','https://linkedin.com/in/fictional','Top Skills','Excel','Experience','Example Co','Analyst','Jan 2022 - Jun 2024','Reviewed reports','Page 1 of 2','Page ٢ of ٢','Prepared Page 1 of 2 of the manual'].map(text=>({text}));
 const p=parseCv(lines,{locale:'en'});assert.equal(p.source,'linkedin');assert.equal(p.profile.personal.headline.en,'Operations Analyst');
 const bullets=p.profile.experience.flatMap(x=>x.bullets.map(b=>b.text.en));assert.ok(bullets.includes('Prepared Page 1 of 2 of the manual'));assert.ok(bullets.includes('Reviewed reports'));assert.ok(!bullets.some(isPaginationMarker));
});
test('stored profile selects actual whole bullets instead of numeric footer and never mutates it',()=>{
 for(const lang of ['en','ar']){
  const ar=lang==='ar',lt=s=>({[lang]:s}),marker=ar?'صفحة ١ من ٢':'Page 1 of 2',actual=ar?'راجعت التقارير':'Reviewed reports';
  const profile={personal:{fullName:lt('Fictional'),headline:lt('Analyst')},summary:lt(marker),experience:[{title:lt('Analyst'),bullets:[{text:lt(marker)},{text:lt(actual)}]}]};
  const before=JSON.stringify(profile),f=reviewedCoverFacts(profile,lang,ar?'صفحة تقارير':'Page reports');
  assert.equal(strongestBullet(profile,lang).text,actual);assert.equal(f.example,actual);assert.equal(f.summary,'');assert.ok(!f.matched.some(x=>/page|صفحة/i.test(x)));
  const text=buildReviewedCoverLetter({facts:f,locale:lang});assert.ok(text.includes(actual));assert.ok(!text.includes(marker));assert.equal(JSON.stringify(profile),before);
  assert.ok(!buildCoverLetter({profile,locale:lang,posting:''}).text.includes(marker));
 }
});
test('marker-only old CV produces no example heading, even when stale caller supplies marker directly; real sentence is retained',()=>{
 for(const lang of ['ar','en']){
  const ar=lang==='ar',marker=ar?'صفحة 1 من 2':'Page 1 of 2',lt=s=>({[lang]:s}),p={personal:{fullName:lt('Fictional'),headline:lt('Analyst')},summary:lt(''),experience:[{title:lt('Analyst'),bullets:[{text:lt(marker)}]}]};
  const f=reviewedCoverFacts(p,lang,'');assert.equal(f.example,'');assert.equal(strongestBullet(p,lang),null);
  const heading=ar?'ومن الأمثلة الواردة في سيرتي:':'One example from my CV:';
  assert.ok(!buildReviewedCoverLetter({facts:{...f,example:marker},locale:lang}).includes(heading));
  const embedded=ar?REAL[2]:REAL[0];
  p.experience[0].bullets.push({text:lt(embedded)});assert.equal(strongestBullet(p,lang).text,embedded);
 }
});
