import assert from 'node:assert/strict';
import { projectForRender } from '../../engine-pdf/web/project.mjs';
const source={header:{name:'حسابًا رئيسيًا', marked:'جيد جدًا',value:15,flag:false},
 sections:[{runs:[{text:'مُحللة'},{text:'English, 2026 / 4.5'}]}], photo:'data:image/png;base64,ABCDE', nullValue:null,
 '\u064e key':'أمانة', style:{variant:'b'}};
const before=JSON.stringify(source);
const result=projectForRender(source);
assert.equal(result.header.name,'حسابا رئيسيا');
assert.equal(result.header.marked,'جيد جدا');
assert.equal(result.sections[0].runs[0].text,'محللة');
assert.equal(result.sections[0].runs[1].text,source.sections[0].runs[1].text);
assert.equal(result.photo,source.photo);
assert.equal(result['\u064e key'],source['\u064e key']);
assert.equal(result.style.variant,'b');
assert.equal(result.header.value,15);
assert.equal(result.header.flag,false);
assert.equal(result.nullValue,null);
assert.equal(JSON.stringify(source),before,'rendering must not mutate stored/model content');
assert.notEqual(result,source);
assert.notEqual(result.sections,source.sections);
assert.equal(JSON.stringify(projectForRender(result)),JSON.stringify(result),'projection idempotent');
const allowed = String.fromCharCode(0x064a,0x0660,0x0661,0x0671,0x06d6);
assert.equal(projectForRender(allowed),allowed,'only documented marks are stripped');
console.log('projection-check: 15 assertions green; model unchanged and exact Kotlin codepoint range');
