import assert from 'node:assert/strict'
import fs from 'node:fs'
import Ajv2020 from 'ajv/dist/2020.js'
import {candidateSchema} from './candidate-schema.mjs'
const base=JSON.parse(fs.readFileSync(new URL('../cv.schema.json',import.meta.url)));
const ajv=new Ajv2020({strict:false,allErrors:true});
const candidate=ajv.compile(candidateSchema(base));const old=new Ajv2020({strict:false}).compile(base);
const dir=new URL('../corpus/cases/',import.meta.url);let n=0;
for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.json'))){
 const fixture=JSON.parse(fs.readFileSync(new URL(file,dir)));const doc=fixture.doc||fixture;
 assert.equal(candidate(doc),old(doc),file+' historical validity changed');n++;
 if(!old(doc))continue;
 const versioned=structuredClone(doc);
 for(const cv of versioned.cvs){cv.style={...cv.style,layoutVersion:'ats-v3',variant:'b',photoSizeMm:22,photoShape:'circle',fitTarget:1};}
 assert.ok(candidate(versioned),JSON.stringify(candidate.errors));n++;
 const invalid=structuredClone(versioned);delete invalid.cvs[0].style.variant;
 assert.equal(candidate(invalid),false);n++;
 invalid.cvs[0].style={...invalid.cvs[0].style,layoutVersion:'native-legacy',variant:'b'};
 assert.equal(candidate(invalid),false);n++;
}
console.log('additive candidate schema: '+n+'/'+n+' PASS, original unchanged');
