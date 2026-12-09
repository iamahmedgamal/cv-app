// Rule tests for the account-deletion marker. Run with: npm --prefix rules-tests test
// Needs no project credentials: the emulator uses the demo project and the local rules file.
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore'

const RULES = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
const UID = 'alice'
const OTHER = 'bob'
const profile = (uid) => doc(db(uid), 'users', uid, 'meta', 'profile')
const cv = (uid, id) => doc(db(uid), 'users', uid, 'cvs', id)

function db(uid) {
  return testEnv.authenticatedContext(uid).firestore()
}

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-cv',
  firestore: { rules: RULES, host: '127.0.0.1', port: 8088 },
})

async function seed(write) {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (ctx) => write(ctx.firestore()))
}

test('1. the owner writes normally while the account is alive', async () => {
  await seed(async (f) => {
    await setDoc(doc(f, 'users', UID, 'meta', 'profile'), { json: '{}', changedAtMillis: 1 })
    await setDoc(doc(f, 'users', UID, 'cvs', 'a'), { json: '{}', updatedAtMillis: 1 })
  })
  await assertSucceeds(setDoc(profile(UID), { json: '{"a":1}', changedAtMillis: 2 }))
  await assertSucceeds(setDoc(cv(UID, 'b'), { json: '{}', updatedAtMillis: 2 }))
})

test('2. a deleted account cannot create or update anything', async () => {
  await seed(async (f) => {
    await setDoc(doc(f, 'users', UID, 'meta', 'profile'), { deletedAtMillis: 111 })
    await setDoc(doc(f, 'users', UID, 'cvs', 'a'), { json: '{}', updatedAtMillis: 1 })
  })
  await assertFails(setDoc(cv(UID, 'new'), { json: '{}', updatedAtMillis: 2 }))
  await assertFails(setDoc(cv(UID, 'a'), { json: '{"resurrected":true}', updatedAtMillis: 2 }))
})

test('3. the wipe can still delete what is behind the marker', async () => {
  await seed(async (f) => {
    await setDoc(doc(f, 'users', UID, 'meta', 'profile'), { deletedAtMillis: 111 })
    await setDoc(doc(f, 'users', UID, 'cvs', 'a'), { json: '{}', updatedAtMillis: 1 })
    await setDoc(doc(f, 'users', UID, 'cvs', 'a', 'versions', '7'), { savedAtMillis: 1, cvId: 'a' })
  })
  await assertSucceeds(deleteDoc(doc(db(UID), 'users', UID, 'cvs', 'a', 'versions', '7')))
  await assertSucceeds(deleteDoc(cv(UID, 'a')))
})

test('4. the marker itself can never be deleted', async () => {
  await seed(async (f) => {
    await setDoc(doc(f, 'users', UID, 'meta', 'profile'), { deletedAtMillis: 111 })
  })
  await assertFails(deleteDoc(profile(UID)))
})

test('5. the marker cannot be nulled away', async () => {
  await seed(async (f) => {
    await setDoc(doc(f, 'users', UID, 'meta', 'profile'), { deletedAtMillis: 111 })
  })
  await assertFails(setDoc(profile(UID), { deletedAtMillis: null }))
  await assertFails(setDoc(profile(UID), { json: '{}', changedAtMillis: 3 }))
})

test('6. a resumed wipe may rewrite the same marker', async () => {
  await seed(async (f) => {
    await setDoc(doc(f, 'users', UID, 'meta', 'profile'), { deletedAtMillis: 111 })
  })
  await assertSucceeds(setDoc(profile(UID), { deletedAtMillis: 222 }))
})

test('7. nobody reads another account', async () => {
  await seed(async (f) => {
    await setDoc(doc(f, 'users', UID, 'meta', 'profile'), { json: '{}', changedAtMillis: 1 })
  })
  await assertFails(getDoc(doc(db(OTHER), 'users', UID, 'meta', 'profile')))
})

test.after(async () => { await testEnv.cleanup() })
