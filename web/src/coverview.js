// The cover letter screen: paste the posting, get a letter built from the CV, edit it, copy it.
//
// The letter is never presented as finished prose from a machine. The screen shows the two lists that matter — the
// posting's words the CV backs up, and the ones it does not — so the person can see exactly what the letter is built on
// and what they still have to say themselves.
import { buildCoverLetter } from './cover.js';

const h = (tag, props, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(4)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
};

export function mountCover(host, ctx) {
  const { doc, cv, t, uiLang, onChange } = ctx;
  const ar = uiLang === 'ar';
  const locale = cv.locale === 'ar' ? 'ar' : 'en';
  doc.cover = doc.cover && typeof doc.cover === 'object' ? doc.cover : { posting: '', role: '', company: '', text: '' };
  const state = doc.cover;

  // The newest tracked application names the job, so the letter does not start by asking for what the tracker knows.
  const latest = (doc.applications || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];

  const posting = h('textarea', { class: 'field-input cover-posting', dir: 'auto', rows: 6, placeholder: t('coverPaste'), value: state.posting || '' });
  const role = h('input', { class: 'field-input', dir: 'auto', value: state.role || (latest && latest.role) || '', placeholder: t('appRole') });
  const company = h('input', { class: 'field-input', dir: 'auto', value: state.company || (latest && latest.company) || '', placeholder: t('appCompany') });
  const out = h('textarea', { class: 'field-input cover-text', dir: locale === 'ar' ? 'rtl' : 'ltr', rows: 14, value: state.text || '' });
  const notes = h('div', { class: 'cover-notes' });
  const status = h('span', { class: 'cover-status' });

  const save = () => {
    state.posting = posting.value;
    state.role = role.value;
    state.company = company.value;
    state.text = out.value;
    onChange();
  };
  for (const el of [posting, role, company, out]) el.addEventListener('input', save);

  const generate = () => {
    const r = buildCoverLetter({
      profile: doc.profile, locale, posting: posting.value, role: role.value, company: company.value,
    });
    out.value = r.text;
    save();
    notes.replaceChildren(
      r.matched.length
        ? h('p', { class: 'cover-note' }, h('strong', {}, t('coverMatched')), ' ', r.matched.join(' · '))
        : h('p', { class: 'cover-note' }, t('coverNoMatch')),
      r.missing.length
        ? h('p', { class: 'cover-note missing' }, h('strong', {}, t('coverMissing')), ' ', r.missing.slice(0, 8).join(' · '))
        : null,
      h('p', { class: 'cover-note' }, t('coverHonest')),
    );
    status.textContent = `${out.value.split(/\s+/).filter(Boolean).length} ${t('coverWords')}`;
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(out.value);
      status.textContent = t('coverCopied');
    } catch {
      out.select();
      status.textContent = t('coverSelect');
    }
  };

  host.replaceChildren(
    h('section', { class: 'card' },
      h('div', { class: 'tracker-head' },
        h('h2', {}, t('coverTitle')),
        h('div', { class: 'tracker-counts' }, status)),
      h('p', { class: 'import-hint' }, t('coverHint')),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('coverPosting')), posting),
      h('div', { class: 'pair' },
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('appRole')), role),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('appCompany')), company)),
      h('div', { class: 'cover-actions' },
        h('button', { class: 'primary', id: 'cover-generate', onclick: generate }, t('coverGenerate')),
        h('button', { class: 'ghost', id: 'cover-copy', onclick: copy }, t('coverCopy')))),
    h('section', { class: 'card' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('coverLetter')), out),
      notes,
      ar ? null : null),
  );
  if (state.text) status.textContent = `${state.text.split(/\s+/).filter(Boolean).length} ${t('coverWords')}`;
}
