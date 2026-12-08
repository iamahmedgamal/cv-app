// The document the editor holds: the same shape contracts/cv.schema.json describes, so the resolver and the template
// take it unchanged. Stored in the browser until sign-in exists, then mirrored to Firestore.
export const SECTION_KINDS = ['summary', 'experience', 'education', 'skills', 'languages', 'courses'];

let counter = 0;
export const uid = (prefix) => `${prefix}${Date.now().toString(36).slice(-4)}${(counter++).toString(36)}`;

const lt = (ar = '', en = '') => ({ ar, en });

export function blankDoc() {
  const ar = typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('ar');
  return {
    schemaVersion: 1,
    profile: {
      personal: {
        fullName: lt('', ''),
        headline: lt('', ''),
        email: '',
        phone: '',
        city: lt('', ''),
        country: lt('', ''),
        links: [{ id: 'li', url: '' }],
        birthDate: '',
        nationality: lt('', ''),
        maritalStatus: '',
        militaryStatus: '',
        drivingLicense: lt('', ''),
      },
      summary: lt('', ''),
      experience: [{
        id: uid('e'), title: lt('', ''), company: { und: '' }, location: lt('', ''),
        start: '', end: '', bullets: [{ id: uid('b'), text: lt('', '') }],
      }],
      education: [{ id: uid('d'), degree: lt('', ''), field: lt('', ''), school: lt('', ''), start: '', end: '', grade: lt('', '') }],
      skills: [{ id: uid('s'), name: { und: '' } }],
      languages: [{ id: uid('l'), name: lt('', ''), level: '' }],
      courses: [{ id: uid('c'), name: lt('', ''), provider: { und: '' }, date: '' }],
    },
    cvs: [{
      id: 'cv1',
      name: ar ? 'سيرتي' : 'My CV',
      locale: ar ? 'ar' : 'en',
      templateId: 'clean-1',
      preset: 'international',
      sections: SECTION_KINDS.map((kind, i) => ({ id: kind, kind, visible: true, order: i })),
      fields: {},
      style: { dateFormat: 'MMM YYYY', digits: 'latin', fontSizeScale: 1 },
    }],
  };
}

const KEY = 'cv-studio.document.v1';

export function loadDoc() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blankDoc();
    const doc = JSON.parse(raw);
    if (!doc || doc.schemaVersion !== 1 || !doc.cvs || !doc.cvs.length) return blankDoc();
    return doc;
  } catch {
    return blankDoc();
  }
}

let saveTimer = 0;
export function saveDoc(doc) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(doc)); } catch { /* storage full or blocked: the session still works */ }
  }, 250);
}

export function currentCv(doc, cvId) {
  return doc.cvs.find(c => c.id === cvId) || doc.cvs[0];
}
