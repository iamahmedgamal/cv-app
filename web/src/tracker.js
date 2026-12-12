// The applications tracker: the list of jobs a CV was actually sent to, and what happened next.
//
// It is part of the same document as the CV (doc.applications), so it saves and syncs the way everything else does and
// there is no second store to keep in step. Everything here is local: a pasted link is read, never fetched, so the
// tracker works with the network off and no site learns which jobs someone is applying to.
//
// The point is that a person applying online should not have to type what the link already says. A link carries the
// company and the job id for most of the sites people use, so those are read from the URL and the rest is one field
// each, editable in place.

const STATUSES = ['applied', 'interview', 'offer', 'rejected'];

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

// The local date, not UTC: at 01:40 in Cairo the UTC date is still yesterday, and a job applied to this morning would
// be filed under the wrong day.
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * What a job URL already tells us. Every pattern here is a real board: the company is the first path segment on
 * Greenhouse and Lever, a subdomain on Workable and Recruitee, and the slug on SmartRecruiters. Anything else keeps the
 * host name as a guess the person can overwrite, and the role is left empty rather than invented.
 */
export function readJobUrl(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  let url;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  const host = url.hostname.replace(/^www\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  // A slug that is an id is not a name: "9f2c1a3b-77aa", "4012345" and "abc123def456" are all ids, and a role field
  // holding one looks filled in and tells the person nothing.
  const looksLikeId = (s) => /^[0-9a-f]{6,}(?:[-_][0-9a-f]{2,})*$/i.test(s) || /^\d{4,}$/.test(s) || /^[0-9a-f]{8}-[0-9a-f]{4}/i.test(s);
  const title = (slug) => {
    const s = decodeURIComponent(slug || '').replace(/\.(html?|php|aspx)$/i, '');
    if (!s || looksLikeId(s)) return '';
    const words = s.replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim();
    // A segment that is mostly an id ("job 9f2c1a3b 77aa") is dropped rather than shown as a role.
    const kept = words.split(' ').filter(w => !looksLikeId(w)).join(' ');
    if (!kept || looksLikeId(kept.replace(/\s/g, ''))) return '';
    return kept.replace(/^./, c => c.toUpperCase()).slice(0, 80);
  };
  let company = '';
  let role = '';
  if (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io') {
    company = title(parts[0]);
    role = title(parts[2]);
  } else if (host === 'jobs.lever.co') {
    company = title(parts[0]);
    role = title(parts[1]);
  } else if (host.endsWith('.workable.com')) {
    company = title(host.split('.')[0]);
    role = title(parts[1] || parts[0]);
  } else if (host.endsWith('.recruitee.com')) {
    company = title(host.split('.')[0]);
    role = title(parts[1]);
  } else if (host === 'jobs.smartrecruiters.com') {
    company = title(parts[0]);
    role = title(parts[1]);
  } else if (host === 'www.linkedin.com' || host === 'linkedin.com') {
    // A LinkedIn job id says nothing about the employer, and the page is not fetched to find out.
    role = '';
  } else if (host === 'wuzzuf.net' || host === 'www.wuzzuf.net' || host === 'bayt.com' || host === 'www.bayt.com') {
    const last = parts[parts.length - 1] || '';
    role = title(last.replace(/-jobs?-.*$/i, '').replace(/-j\d+$/i, ''));
  } else {
    company = title(host.split('.')[0]);
    role = title(parts[parts.length - 1]);
  }
  return { url: url.toString(), host, company, role };
}

export function blankApplication(parsed) {
  return {
    id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    role: (parsed && parsed.role) || '',
    company: (parsed && parsed.company) || '',
    url: (parsed && parsed.url) || '',
    date: today(),
    status: 'applied',
    notes: '',
  };
}

export function sortApplications(list) {
  return list.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || String(b.id).localeCompare(String(a.id)));
}

export function countByStatus(list) {
  const out = { all: list.length, applied: 0, interview: 0, offer: 0, rejected: 0 };
  for (const a of list) if (out[a.status] !== undefined) out[a.status]++;
  return out;
}

/**
 * @param {HTMLElement} host
 * @param {{doc:any, t:(k:string)=>string, uiLang:'ar'|'en', onChange:()=>void}} ctx
 */
export function mountTracker(host, ctx) {
  const { doc, t, uiLang, onChange } = ctx;
  doc.applications = Array.isArray(doc.applications) ? doc.applications : [];
  const list = doc.applications;
  const counts = countByStatus(list);
  const ar = uiLang === 'ar';

  const add = (parsed) => {
    list.push(blankApplication(parsed));
    onChange();
    render();
    // If the link said nothing about the job, the cursor lands where the person has to type.
    const fresh = host.querySelector('.app-row .app-role[data-empty="true"]');
    if (fresh) fresh.focus();
  };

  const render = () => {
    const countsNow = countByStatus(list);
    const rows = sortApplications(list).map((app) => {
      const field = (key, cls, placeholder) => {
        const input = h('input', { class: cls, value: app[key] || '', placeholder: placeholder || '', dir: 'auto' });
        input.addEventListener('input', () => { app[key] = input.value; onChange(); });
        if (!app[key] && key === 'role') input.dataset.empty = 'true';
        return input;
      };
      const date = h('input', { class: 'app-date', type: 'date', value: app.date || '' });
      date.addEventListener('change', () => { app.date = date.value; onChange(); render(); });
      const status = h('select', { class: `app-status ${app.status}` },
        STATUSES.map(s => h('option', { value: s, selected: app.status === s }, t(`status_${s}`))));
      status.addEventListener('change', () => { app.status = status.value; onChange(); render(); });
      const needs = !app.role && !app.company;
      return h('li', { class: `app-row${needs ? ' needs' : ''}` },
        h('div', { class: 'app-main' },
          field('role', 'app-role', needs ? t('appAskRole') : t('appRole')),
          field('company', 'app-company', needs ? t('appAskCompany') : t('appCompany')),
          needs ? h('span', { class: 'app-needs' }, t('appNeeds')) : null),
        h('div', { class: 'app-meta' },
          date,
          status,
          app.url ? h('a', { class: 'app-link', href: app.url, target: '_blank', rel: 'noopener noreferrer' }, t('appOpen')) : null,
          h('button', { class: 'ghost app-del', title: t('remove'), onclick: () => { list.splice(list.indexOf(app), 1); onChange(); render(); } }, '×')));
    });

    const urlInput = h('input', { class: 'field-input app-url', id: 'app-url', dir: 'ltr', placeholder: t('appPaste') });
    const addBtn = h('button', { class: 'primary', id: 'app-add' }, t('appAdd'));
    const commit = () => {
      const parsed = readJobUrl(urlInput.value);
      if (!parsed) { urlInput.focus(); return; }
      urlInput.value = '';
      add(parsed);
    };
    addBtn.addEventListener('click', commit);
    urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') commit(); });

    host.replaceChildren(
      h('section', { class: 'card tracker-card' },
        h('div', { class: 'tracker-head' },
          h('h2', {}, t('applications')),
          h('div', { class: 'tracker-counts' },
            h('span', {}, `${countsNow.all} ${t('appTotal')}`),
            countsNow.interview ? h('span', { class: 'pill interview' }, `${countsNow.interview} ${t('status_interview')}`) : null,
            countsNow.offer ? h('span', { class: 'pill offer' }, `${countsNow.offer} ${t('status_offer')}`) : null)),
        h('p', { class: 'import-hint' }, t('appHint')),
        h('div', { class: 'app-add' }, urlInput, addBtn)),
      list.length
        ? h('ul', { class: 'app-list' }, rows)
        : h('section', { class: 'card' }, h('p', { class: 'import-hint' }, ar
          ? 'لسه مفيش وظائف. الصق رابط وظيفة فوق وهيتضاف هنا، وتقدر تسجّل إنك اتبعتّ السيرة وإيه اللي حصل بعدها.'
          : 'No applications yet. Paste a job link above and it lands here, so you can record that the CV went out and what came back.')));
  };

  render();
}
