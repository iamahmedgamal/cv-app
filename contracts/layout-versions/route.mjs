export const templateIds = new Set(['clean-1','classic-1','compact-1','minimal-1','executive-1','boldheaders-1','magazine-1','cards-1','marker-1','organised-1','creative-1','twotone-1','band-1','bandcolour-1','sidebar-1','sidebarcolour-1','timeline-1','tabular-1','framed-1','institutional-1'])
// Pure candidate routing. Do not rewrite a user's document just to open it.
// The caller supplies a local origin only when it actually knows the document's provenance.
const hashes = {
  'native-legacy':'b6ae604db388392ae4aad469f8b329d24d69fd47111158310d9b3213115ec3bf',
  'web-legacy':'d09dba13702bb322fd0ee5460d183d8b977d408ca94d75b79ae42a496f8e989d',
  'ats-v2':'d3421c1264433fc07cb0398acd00b8a06e7e7dfdb54a346b64bd80c8ab8f114b',
  'ats-v3':'d22b68353c23af9b7783f5c6b3bd914bbabf19d53c2466440094d1281a83c790'
}
const issue = reason=>({status:'blocked',reason})
export function layoutRoute(cv, origin='unknown') {
  if(!templateIds.has(cv?.templateId))return issue('unsupported-template');
  const style=cv?.style || {};
  const specified=style.layoutVersion;
  const variant=style.variant;
  if(specified==='choice-required'&&cv?.render==null) return {status:'choice-required',choices:['native-legacy','web-legacy']};
  const render=cv?.render;
  if (specified != null && !Object.hasOwn(hashes,specified)) return issue('unsupported-layout');
  if (variant != null && !['a','b'].includes(variant)) return issue('unsupported-variant');
  if (render != null) {
    const hash=render.templateHash;
    const entry=Object.entries(hashes).find(([,v])=>hash===v||hash===v.slice(0,12));
    if (!entry) return issue('unknown-snapshot-hash');
    if (render.templateId !== cv.templateId) return issue('snapshot-template-conflict');
    if (specified != null && specified !== entry[0]) return issue('snapshot-version-conflict');
    if (entry[0] === 'native-legacy' && variant === 'b') return issue('snapshot-variant-conflict');
    if (entry[0].startsWith('ats-v') && variant == null) return issue('snapshot-variant-required');
    return {status:'ok',version:entry[0],variant:variant || (entry[0]==='native-legacy'?'a':'b'),sha256:entry[1]};
  }
  if (specified != null) {
    if (specified==='native-legacy' && variant==='b') return issue('unsupported-variant');
    if (specified.startsWith('ats-v') && variant==null) return issue('variant-required');
    return {status:'ok',version:specified,variant:variant || (specified==='native-legacy'?'a':'b'),sha256:hashes[specified]};
  }
  // Explicit A/B was a web UI property. A native render block above takes priority over this evidence.
  const version=variant!=null || origin==='web-local'?'web-legacy':origin==='native-local'?'native-legacy':null;
  if (!version) return {status:'choice-required',choices:['native-legacy','web-legacy']};
  return {status:'ok',version,variant:variant || (version==='native-legacy'?'a':'b'),sha256:hashes[version]};
}
