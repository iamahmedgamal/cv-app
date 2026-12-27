// Explicit output presentation policy: immutable template source identity is
// verified first, then a separately pinned derivative blanks the name cell
// in the footer ONLY. Both preview and PDF use the derivative. Stored
// snapshots retain their original source hash; PDF Keywords use actual bytes.
const NAME_CELL='#grid(columns: (1fr, auto), column-gutter: 8pt, nm, [#f.page';
const EMPTY_CELL='#grid(columns: (1fr, auto), column-gutter: 8pt, [], [#f.page';
export const FOOTER_DERIVED_SHA256=Object.freeze({
  'native-legacy':'2fa767364d9d9db463fd60c0e78bc7d10f9036963d224ba61f6fbe468a0837f2',
  'web-legacy':'c701dcb6b0af2e873a106220db2c15894a00eb8371a6ea5b3c00e3bff878df56',
  'ats-v2':'bca6b2dfaf644b4919de0fdd0ac2be571e6fa9f1b20a6adbb06fd4f14b2e718a',
  'ats-v3':'56697878606f6e897c3af3a122e23b3f3b9f6a168379a229f96bcefc4e56cf27',
});
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
export async function footerPolicy(source,version,sourceSha256) {
  if(!Object.hasOwn(FOOTER_DERIVED_SHA256,version)||await digest(source)!==sourceSha256)throw new Error('CV layout source hash mismatch');
  if(source.split(NAME_CELL).length!==2)throw new Error('Unexpected CV footer structure');
  const actual=source.replace(NAME_CELL,EMPTY_CELL),actualSha256=await digest(actual);
  if(actualSha256!==FOOTER_DERIVED_SHA256[version])throw new Error('CV footer derivative hash mismatch');
  return Object.freeze({source:actual,sourceSha256,actualSha256});
}
// A blank default URL can produce an empty contact run. Avoid a dangling
// separator/link in the rendered header without editing the user's profile.
export function withoutEmptyContacts(resolved) {
  if(!Array.isArray(resolved?.header?.contacts))return resolved;
  const contacts=resolved.header.contacts.filter(c=>c.runs?.some(r=>typeof r.text==='string'&&r.text.trim()!==''));
  return {...resolved,header:{...resolved.header,contacts}};
}
