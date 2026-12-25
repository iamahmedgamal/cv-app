// The document has one shared profile. A merge never destroys other CV versions;
// a replacement is explicit and does not keep a fake old version pointing to new personal data.
import { blankDoc, uid } from '../doc.js';
import { arrangeImportedSection, mergeImportedSection } from '../studio.js';
export const SECTION_PATHS = ['experience', 'education', 'skills', 'languages', 'courses'];
export function applyCvImport(doc, activeId, parsed, chosen, { replace = false } = {}) {
  const loc = parsed.locale;
  const active = doc.cvs.find(cv => cv.id === activeId) || doc.cvs[0];
  if (replace) {
    const fresh = blankDoc();
    fresh.cvs[0].id = active.id;
    fresh.cvs[0].locale = loc;
    doc.profile = fresh.profile;
    doc.cvs = fresh.cvs;
  }
  const P = doc.profile;
  let n = 0;
  for (const f of chosen) {
    const p = f.path;
    if (p === 'personal.link') {
      P.personal.links = P.personal.links || [];
      if (!P.personal.links.some(link => link.url === f.value)) {
        const blank = P.personal.links.find(link => !link.url);
        if (blank) blank.url = f.value;
        else P.personal.links.push({ id: uid('l'), url: f.value });
      }
      n++;
    } else if (/^personal\.(fullName|headline|email|phone|city|country|birthDate|nationality|maritalStatus|militaryStatus|drivingLicense)$/.test(p)) {
      const k = p.slice('personal.'.length);
      if (['fullName', 'headline', 'city', 'country', 'nationality', 'drivingLicense'].includes(k)) P.personal[k] = { ...(P.personal[k] || {}), [loc]: f.value };
      else P.personal[k] = f.value;
      n++;
    } else if (p === 'summary') {
      P.summary = { ...P.summary, [loc]: f.value };
      n++;
    } else if (SECTION_PATHS.includes(p)) {
      const imported = arrangeImportedSection(p, parsed.profile[p] || []);
      P[p] = mergeImportedSection(p, replace ? [] : P[p] || [], imported).map((item) => ({
        ...item,
        id: item.id || uid(p[0]),
        ...(item.bullets ? { bullets: item.bullets.map(b => ({ ...b, id: b.id || uid('b') })) } : {}),
      }));
      n++;
    }
  }
  return n;
}
