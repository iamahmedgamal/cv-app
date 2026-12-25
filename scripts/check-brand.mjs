/** Public brand regression. Technical identifiers must not be renamed with the display name. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
const rd = p => fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const brand=JSON.parse(rd('app-name.json'));
assert.equal(brand.name_latin,'CVLineo');assert.equal(brand.name_ar,'CVLineo');assert.equal(brand.subtitle,'Resume Builder');
assert.match(rd('web/index.html'),/CVLineo/);
assert.match(rd('web/app.html'),/CVLineo — Resume Builder/);
assert.match(rd('web/public/privacy.html'),/Privacy Policy — CVLineo/);
assert.match(rd('web/public/privacy.html'),/سياسة الخصوصية — CVLineo/);
assert.match(rd('android/app/src/main/res/values/strings.xml'),/>CVLineo<\/string>/);
assert.match(rd('android/app/src/main/res/values-ar/strings.xml'),/>CVLineo<\/string>/);
for(const [lang,name] of [['ar',brand.name_ar],['en',brand.name_latin]]){
 const strings=JSON.parse(rd('android/app/src/main/assets/ui/'+lang+'.json'));
 assert.ok(strings['ui.studio.workspace'].includes(name));assert.ok(strings['ui.about.p1'].includes(name));
}
assert.match(rd('store/listing-en.md'),/CVLineo: Resume Builder/);
assert.match(rd('store/listing-ar.md'),/CVLineo: صانع سيرة ذاتية/);
assert.match(rd('web/src/doc.js'),/cv-studio\.document\.v1/);
assert.match(rd('web/src/studio.js'),/app: 'cv-studio', kind: 'backup'/);
assert.match(rd('android/gradle.properties'),/cvPackageId=app\.cvbuilder\.local/);
assert.match(rd('android/app/src/main/kotlin/cv/app/WebsiteLink.kt'),/https:\/\/cv-studio-0i4\.pages\.dev\//);
console.log('CVLineo public brand and stable technical identities: OK');

const palette=JSON.parse(rd('branding/tokens.json')).colors;
for(const token of ['forest','ink','paper','muted','border','danger']) assert.ok(rd('web/src/ui-theme.css').includes(palette[token]));
assert.ok(rd('android/app/src/main/kotlin/cv/app/Theme.kt').includes(palette.forest));
const source=rd('branding/assets/mark-forest.svg');
assert.equal(rd('web/public/brand/mark-forest.svg'),source);
assert.equal(rd('web/public/brand/wordmark-ar-forest.svg'),rd('branding/assets/wordmark-ar-forest.svg'));
assert.equal(rd('web/public/brand/wordmark-en-forest.svg'),rd('branding/assets/wordmark-en-forest.svg'));
assert.equal(rd('web/public/favicon.svg'),rd('branding/assets/favicon.svg'));
assert.match(rd('android/app/src/main/res/drawable-v26/ic_launcher.xml'),/adaptive-icon/);
assert.match(rd('android/app/src/main/res/drawable-v33/ic_launcher.xml'),/monochrome/);
assert.ok(rd('branding/assets/wordmark-ar-forest.svg').includes('CVLineo'));
assert.ok(rd('branding/assets/wordmark-ar-forest.svg').includes('أنشئ سيرتك الذاتية'));
console.log('Approved Folio Rule artwork and palette: OK');
