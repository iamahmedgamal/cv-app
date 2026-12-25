import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import Ajv2020 from 'ajv/dist/2020.js'

const json = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'))
const validate = new Ajv2020({ allErrors: true, strict: false }).compile(json('../cv.schema.json'))
const input = json('../corpus/cases/02-en-experienced.json')
let cases = 0
const check = (edit, expected, label) => {
  const doc = structuredClone(input)
  doc.cvs[0].style = { ...doc.cvs[0].style }
  edit(doc.cvs[0].style)
  assert.equal(validate(doc), expected, label + ' ' + JSON.stringify(validate.errors))
  cases++
}
check(s => delete s.variant, true, 'legacy documents without a variant remain valid')
for (const variant of ['a', 'b']) {
  check(s => { s.variant = variant }, true, 'explicit ' + variant)
  check(s => { s.variant = variant; s.accent = '#123456' }, true, 'explicit accent with ' + variant)
}
for (const variant of ['', 'c', 'B', 1, null, [], {}]) {
  check(s => { s.variant = variant }, false, 'invalid variant ' + JSON.stringify(variant))
}
check(s => { s.variant = 'a'; s.unrelated = true }, false, 'arbitrary style keys stay forbidden')
check(s => { s.variant = 'b'; s.accent = 'wrong' }, false, 'existing accent validation stays strict')
console.log('VARIANT SCHEMA OK (' + cases + ' cases; old documents retained, exact a/b allowed, invalid and unrelated keys rejected)')
