/** Public brand regression. Technical identifiers must not be renamed with the display name. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
const rd = p => fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const brand=JSON.parse(rd('app-name.json'));
assert.equal(brand.name_latin,'CVLineo');assert.equal(brand.name_ar,'سي في لينيو');assert.equal(brand.subtitle,'Resume Builder');
assert.match(rd('web/index.html'),/CVLineo/);
assert.match(rd('web/app.html'),/CVLineo — Resume Builder/);
assert.match(rd('web/public/privacy.html'),/Privacy Policy — CVLineo/);
assert.match(rd('web/public/privacy.html'),/سياسة الخصوصية — سي في لينيو/);
assert.match(rd('android/app/src/main/res/values/strings.xml'),/>CVLineo<\/string>/);
assert.match(rd('android/app/src/main/res/values-ar/strings.xml'),/>سي في لينيو<\/string>/);
for(const [lang,name] of [['ar',brand.name_ar],['en',brand.name_latin]]){
 const strings=JSON.parse(rd('android/app/src/main/assets/ui/'+lang+'.json'));
 assert.ok(strings['ui.studio.workspace'].includes(name));assert.ok(strings['ui.about.p1'].includes(name));
}
assert.match(rd('store/listing-en.md'),/CVLineo: Resume Builder/);
assert.match(rd('store/listing-ar.md'),/سي في لينيو: صانع سيرة ذاتية/);
assert.match(rd('web/src/doc.js'),/cv-studio\.document\.v1/);
assert.match(rd('web/src/studio.js'),/app: 'cv-studio', kind: 'backup'/);
assert.match(rd('android/gradle.properties'),/cvPackageId=app\.cvbuilder\.local/);
assert.match(rd('android/app/src/main/kotlin/cv/app/WebsiteLink.kt'),/https:\/\/cv-studio-0i4\.pages\.dev\//);
console.log('CVLineo public brand and stable technical identities: OK');
