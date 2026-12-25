// Candidate version adapter. The historical generated resolver remains unchanged for existing contracts.
import {resolve} from './resolve.generated.js'
import manifest from '../../contracts/layout-versions/manifest.json';
import {layoutRoute} from '../../contracts/layout-versions/route.mjs'

export function resolveVersioned(doc, cvId, origin='unknown') {
  const cv=doc.cvs.find(c=>c.id===cvId);
  if(!cv) throw new Error('unknown CV');
  const route=layoutRoute(cv,origin);
  if(route.status!=='ok') {
    const e=new Error(route.status==='choice-required'?'Choose the original CV layout before exporting.':route.reason);
    e.layoutRoute=route;throw e;
  }
  // Do not overwrite a user's stored title, content, style fields or snapshot.
  const palette=route.version==='native-legacy'?manifest.palettes.nativeA:route.variant==='b'?{...manifest.palettes.webA,...manifest.palettes.webB}:manifest.palettes.webA;
  const routed={...cv,style:{accent:palette[cv.templateId]||'#141414',...cv.style,layoutVersion:route.version,variant:route.variant}};
  const resolved=resolve({...doc,cvs:doc.cvs.map(c=>c.id===cvId?routed:c)},cvId);
  return {...resolved,...(cv.render!=null?{render:cv.render}:{})};
}


// A restored/synced document with no provenance cannot be assigned our current layout merely because it is opened
// in a browser. Mark only ambiguous views, never touch their content, and persist the choice request across reload.
export function markAmbiguousLayouts(doc) {
  for (const cv of doc.cvs) if (layoutRoute(cv,'unknown').status==='choice-required') {
    cv.style={...cv.style,layoutVersion:'choice-required'};
  }
  return doc;
}


// Only an explicit user edit that changes page geometry releases a previously saved snapshot.
// Preserve the exact family/variant first so removing the snapshot cannot silently switch renderers.
export function releaseSnapshotForEdit(cv,origin='web-local'){
  if(cv.render==null)return true;
  const route=layoutRoute(cv,origin);
  if(route.status!=='ok')return false;
  cv.style=cv.style||{};cv.style.layoutVersion=route.version;cv.style.variant=route.variant;
  delete cv.render;return true;
}
