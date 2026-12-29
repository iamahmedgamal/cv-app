import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareLocalCoverPreview,acceptLocalCoverPreview} from '../src/cover-draft-review.js';
const base={cvId:'cv-1',locale:'en',facts:{name:'Fictional Candidate',headline:'Analyst',summary:'Helped with 12 reports. Did not approve payments.',example:'Reviewed 4 spreadsheets.',matched:['Excel'],missing:['Engineering','Salesforce']},role:'Analyst',company:'Example Co.',includeSummary:true,includeExample:true,includeMatches:true,previousText:'My hand-edited draft.',confirmed:true};
test('review requires explicit confirmation and never mutates existing draft',()=>{
 assert.equal(prepareLocalCoverPreview({...base,confirmed:false}),null);
 const preview=prepareLocalCoverPreview(base);assert.equal(preview.before,base.previousText);
 assert.equal(base.previousText,'My hand-edited draft.');assert.ok(preview.after.includes(base.facts.summary));
 assert.ok(preview.after.includes(base.facts.example));assert.ok(!preview.after.includes('Salesforce'));
 assert.deepEqual(acceptLocalCoverPreview(preview,base),{ok:true,text:preview.after});
});
test('stale draft or identity, locale, source, target, choices or confirmation invalidates acceptance',()=>{
 const p=prepareLocalCoverPreview(base);
 for(const delta of [{cvId:'cv-2'},{locale:'ar'},{facts:{...base.facts,summary:'New fact'}},{role:'Other'},{company:'Other'},{includeExample:false},{includeSummary:false},{includeMatches:false},{previousText:'New manual edits'},{confirmed:false}])assert.equal(acceptLocalCoverPreview(p,{...base,...delta}).ok,false);
});
test('Arabic exact negatives and explicit selection, no invented qualifications',()=>{
 const input={...base,locale:'ar',facts:{name:'اسم تجريبي',headline:'محلل',summary:'ساعدت في 12 تقرير. لا أوافق على المدفوعات.',example:'راجعت 4 ملفات.',matched:['إكسل'],missing:['قيادة فريق']},includeExample:false,includeMatches:false};
 const p=prepareLocalCoverPreview(input);assert.ok(p.after.includes(input.facts.summary));assert.ok(!p.after.includes(input.facts.example));assert.ok(!p.after.includes('قيادة فريق'));assert.ok(!p.after.includes('إكسل'));
 assert.equal(acceptLocalCoverPreview(p,input).text,p.after);
});
test('identical preview is accurately marked, outstanding preview cannot be accepted without snapshot',()=>{
 const p=prepareLocalCoverPreview(base);const same=prepareLocalCoverPreview({...base,previousText:p.after});
 assert.equal(same.changed,false);assert.equal(acceptLocalCoverPreview(null,base).ok,false);
});
