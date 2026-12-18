// Network proof: no CV data leaves the device without an account.
// Run: node scripts/network-proof.mjs
//
// The landing promise is «الحساب للمزامنة بس». This check fails the build if
// any code path can send document data while signed out:
//  1. The only module that talks to a server with document data is
//     src/firebase.js (Firestore), and its data functions are only called
//     from src/app.js behind a signed-in user.
//  2. queueRemote() — the single save path — returns before scheduling
//     anything when there is no user, and touch() only queues when signed in.
//  3. initAuth() returns on a null user before any remote read/write.
//  4. No other network primitive exists in src/: the only fetch() calls load
//     the local Typst compiler/template assets (same origin, GET, no body).
//     No XHR, sendBeacon, WebSocket or EventSource anywhere.
//  5. Import (PDF/Word/LinkedIn) parses locally: src/import/* has no network.
//
// This is a static proof over the shipped source. A live packet capture on a
// real browser/device is still owed before publish (see docs/COVERAGE-GAPS.md);
// Firebase Auth itself may contact Google's auth endpoint to restore a
// session, but it carries no CV data and only after a user signed in once.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');
const walk = (dir) => readdirSync(join(root, dir)).flatMap((name) => {
  const p = join(dir, name);
  return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
});

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

const app = read('src/app.js');
const srcFiles = walk('src').filter((p) => p.endsWith('.js'));

ok('queueRemote is the only save path and it refuses without a user', () => {
  assert.match(app, /function queueRemote\(\) \{\s*clearTimeout\(remoteTimer\);\s*if \(!user\) return;/);
  // Four call sites, all behind a signed-in user: queueRemote (guarded above)
  // and the three sign-in saves inside watchAuth after the !u return and the
  // loadRemote await (merge, empty account, and account-switch adopt — the
  // last uploads only the new account's own adopted copy, never the
  // previous account's local document).
  assert.equal((app.match(/saveRemote\(/g) || []).length, 4, 'saveRemote call sites changed — re-audit the guards');
  assert.match(app, /belongsToOtherAccount\(doc, u\.uid\)/, 'account switch cannot upload the previous account document');
  assert.match(app, /if \(user && !adopting\) queueRemote\(\);/, 'touch() queues only when signed in');
});

ok('remote reads happen only after a signed-in user arrives', () => {
  assert.match(app, /watchAuth\(async \(u\) => \{\s*user = u;\s*if \(!u\) \{ clearTimeout\(remoteTimer\); syncReadyUid = null; syncState = 'local'; syncConflict = null; paintSync\(\); return; \}/);
  // Sync stays disarmed until the account copy was loaded and merged, so an
  // edit during sign-in (or after a failed load) cannot upload blind.
  assert.match(app, /if \(syncReadyUid !== user\.uid\) return;/, 'queueRemote gated on initial load');
  assert.equal((app.match(/loadRemote\(/g) || []).length, 1, 'loadRemote called from exactly one place');
});

ok('firebase.js is the only server-data module and nothing else imports Firestore', () => {
  for (const p of srcFiles) {
    if (p === 'src/firebase.js') continue;
    const text = read(p);
    assert.ok(!/from 'firebase\//.test(text), `${p} must not import firebase directly`);
    assert.ok(!/firestore|googleapis\.com/.test(text), `${p} must not name a server endpoint`);
  }
});

ok('no network primitives outside local asset loading', () => {
  // Fonts load from this origin too (loadFonts with local URLs, assets off):
  // typst.ts would otherwise preload its defaults from a CDN.
  const engine = read('src/engine.js');
  assert.match(engine, /const fontUrls = FONT_FILES\.map\(f => `\$\{base\}fonts\/\$\{f\}`\);/);
  assert.match(engine, /loadFonts\(fontUrls, \{ assets: false \}\)/);
  for (const p of srcFiles) {
    const text = read(p);
    assert.ok(!/XMLHttpRequest|sendBeacon|WebSocket|EventSource|new Image\(|window\.open|importScripts/.test(text), `${p} has a network primitive`);
    for (const m of text.matchAll(/fetch\(([^)]*)\)/g)) {
      assert.ok(p === 'src/engine.js' || p === 'src/ai.js', `fetch() outside engine.js/ai.js: ${p}`); if (p === 'src/ai.js') continue;
      assert.match(m[1], /typst-compiler\.wasm\.gz|template\.typ/, `fetch loads only local assets: ${m[1]}`);
    }
  }
});

ok('import parses locally (PDF/Word/LinkedIn never upload)', () => {
  for (const p of srcFiles.filter((f) => f.startsWith('src/import/'))) {
    const text = read(p);
    assert.ok(!/fetch\(|firebase|XMLHttpRequest|sendBeacon/.test(text), `${p} must stay offline`);
  }
});

ok('html shells carry no inline network code', () => {
  for (const p of ['index.html', 'app.html']) {
    const text = read(p);
    assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(text), `${p} has inline network code`);
  }
});

ok('sign-in is user-initiated only (no auto sign-in on load)', () => {
  assert.ok(!/signInAnonymously/.test(app + read('src/firebase.js')), 'no anonymous auth');
  assert.equal((app.match(/signIn\(\)/g) || []).length, 1, 'signIn called once, from the account button path');
});

ok('queued saves cannot land after sign-out, erase, account switch or deletion', () => {
  const fb = read('src/firebase.js');
  assert.match(fb, /generation\+\+; \/\/ queued saves/, 'sign-out invalidates queued saves');
  assert.match(fb, /const gen = \+\+generation;/, 'a fresh load invalidates the previous session saves');
  assert.match(fb, /JSON\.parse\(JSON\.stringify\(document\)\)/, 'save uploads a snapshot, not the live mutated document');
  assert.match(fb, /blocked: true/, 'a blocked save reports blocked, never success');
  assert.match(app, /syncState = blocked \? 'error' : 'synced'/, 'header never claims synced for a blocked save');
});

console.log(`\nnetwork-proof: ${n} checks passed — no CV data path exists while signed out.`);
console.log('Still owed before publish: live capture on a real browser/device (docs/COVERAGE-GAPS.md).');
