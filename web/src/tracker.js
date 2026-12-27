// Applications tracker: prepared draft packets and jobs the user has recorded as sent.
//
// It is part of the same document as the CV (doc.applications), so it saves and syncs the way everything else does and
// there is no second store to keep in step. Everything here is local: a pasted link is read, never fetched, so the
// tracker works with the network off and no site learns which jobs someone is applying to.
//
// The point is that a person applying online should not have to type what the link already says. A link carries the
// company and the job id for most of the sites people use, so those are read from the URL and the rest is one field
// each, editable in place.

const STATUSES = ['draft','applied', 'interview', 'offer', 'rejected'];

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
 * Greenhouse and Lever, a subdomain on Workable and Recruitee, and LinkedIn carries the title in the slug
 * ("key-account-manager-at-acme-3812345678").
 *
 * A value read from a slug is a *guess*, and it is marked as one in the row rather than presented as fact: the person
 * sees the best reading of their own link and corrects it in place, which is the same pattern the importer uses. A
 * blank field is the fallback for a link that genuinely carries nothing (a bare numeric job id), not the default.
 */
export function readJobUrl(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  let url;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  const host = url.hostname.replace(/^www\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  // An id, a uuid, or a slug made only of hex pieces: none of them is a role.
  const looksLikeId = (v) => {
    const t = String(v || '').replace(/[-_]/g, '');
    return /^[0-9a-f]{6,}$/i.test(t) && (/\d/.test(t)) || /^\d{3,}$/.test(v);
  };
  // Path words that describe the site's plumbing, not the job.
  const PLUMBING = new Set(['jobs', 'job', 'positions', 'position', 'o', 'j', 'p', 'view', 'careers', 'career', 'apply', 'opening', 'openings', 'detail', 'details']);
  const HOST_GENERIC = new Set(['careers', 'career', 'jobs', 'job', 'apply', 'boards', 'board', 'hire', 'hiring', 'recruiting', 'talent']);
  const pretty = (slug) => {
    if (PLUMBING.has(String(slug || '').toLowerCase())) return '';
    if (looksLikeId(slug)) return '';
    const words = decodeURIComponent(slug || '')
      .replace(/\.(html?|php|aspx)$/i, '')
      .replace(/[-_+]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const kept = words.split(' ').filter(w => !looksLikeId(w)).join(' ');
    if (!kept) return '';
    return kept.replace(/^./, c => c.toUpperCase()).slice(0, 90);
  };
  let company = ''; let role = ''; let guessed = false;
  // `guessed` is about the role only, because the role is the one field the row puts a "read from the link, check it"
  // note over. A company name that came from the board's own subdomain is not something anyone needs to re-check, and
  // marking the row for it made a link with no role in it look like a link with a guessed role.
  const fromSlug = (slug, isCompany) => {
    const v = pretty(slug);
    if (!v) return;
    if (isCompany) { company = company || v; return; }
    role = role || v;
    guessed = true;
  };

  if (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io') {
    fromSlug(parts[0], true);
    fromSlug(parts[parts.length - 1], false);
    if (!role && parts.length > 2) fromSlug(parts[parts.length - 2], false);
  } else if (host === 'jobs.lever.co') {
    fromSlug(parts[0], true);
    fromSlug(parts[1], false);
  } else if (host.endsWith('.workable.com')) {
    fromSlug(host.split('.')[0], true);
    fromSlug(parts[1] || parts[0], false);
  } else if (host.endsWith('.recruitee.com')) {
    fromSlug(host.split('.')[0], true);
    fromSlug(parts[1], false);
  } else if (host === 'jobs.smartrecruiters.com') {
    fromSlug(parts[0], true);
    fromSlug(parts[1], false);
  } else if (host === 'linkedin.com') {
    // /jobs/view/<title-slug>-at-<company>-<id>, or /jobs/view/<id> when the link carries nothing readable.
    const slug = parts[0] === 'jobs' && parts[1] === 'view' ? parts.slice(2).join('-') : '';
    const cleaned = slug.replace(/-?\d{6,}$/, '');
    const at = cleaned.split(/-at-/i);
    if (at.length === 2) { role = pretty(at[0]); company = pretty(at[1]); guessed = Boolean(role); }
    else if (cleaned && !looksLikeId(cleaned)) { role = pretty(cleaned); guessed = Boolean(role); }
  } else if (host === 'wuzzuf.net' || host === 'bayt.com') {
    // The slug runs "<id>-<title>-<city>-<employer>", so the title ends at the first place name. Cutting there gives a
    // role instead of a role with a city and a company stuck to its tail.
    const PLACES = new Set(['cairo', 'giza', 'alexandria', 'alex', 'egypt', 'riyadh', 'jeddah', 'dubai', 'doha', 'kuwait',
      'manama', 'muscat', 'amman', 'beirut', 'casablanca', 'tunis', 'algiers', 'remote', 'onsite', 'hybrid']);
    const words = (parts[parts.length - 1] || '').replace(/\.(html?|php|aspx)$/i, '').split('-').filter(Boolean);
    const cut = words.findIndex(w => PLACES.has(w.toLowerCase()));
    const title = (cut > 0 ? words.slice(0, cut) : words).join('-');
    role = pretty(title);
    guessed = Boolean(role);
  } else {
    // careers.somecompany.com names the company in the second label, not in "careers".
    const labels = host.split('.');
    const companyLabel = labels.find(l => !HOST_GENERIC.has(l)) || labels[0];
    fromSlug(companyLabel, true);
    fromSlug(parts[parts.length - 1], false);
  }
  return { url: url.toString(), host, company, role, guessed };
}

export function blankApplication(parsed) {
  return {
    id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    role: (parsed && parsed.role) || '',
    company: (parsed && parsed.company) || '',
    guessed: Boolean(parsed && parsed.guessed),
    checked: false,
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
  const out = { all: list.length, draft:0, applied: 0, interview: 0, offer: 0, rejected: 0 };
  for (const a of list) if (out[a.status] !== undefined) out[a.status]++;
  return out;
}

/**
 * @param {HTMLElement} host
 * @param {{doc:any, t:(k:string)=>string, uiLang:'ar'|'en', onChange:()=>void}} ctx
 */
export function mountTracker(host, ctx) {
  const { doc, t, uiLang, onChange, openCv, openPacket } = ctx;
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
        const input = h('input', { class: cls, value: app[key] || '', placeholder: placeholder || '', dir: 'auto','aria-label':t(key==='role'?'appRole':'appCompany') });
        input.addEventListener('input', () => { app[key] = input.value; app.checked = true; onChange(); });
        if (!app[key] && key === 'role') input.dataset.empty = 'true';
        return input;
      };
      const note=h('textarea',{class:'field-input app-note',rows:2,value:app.notes||'',dir:'auto','aria-label':ar?'ملاحظات':'Notes',placeholder:ar?'ملاحظات عن الطلب':'Notes about this application'});note.addEventListener('input',()=>{app.notes=note.value;onChange()});
      const date = h('input', { class: 'app-date', type: 'date', value: app.date || '',dir:'ltr','aria-label':ar?'تاريخ الطلب':'Application date' });
      date.addEventListener('change', () => { app.date = date.value; onChange(); render(); });
      const status = h('select', { class: `app-status ${app.status}`,'aria-label':ar?'حالة الطلب':'Application status' },
        STATUSES.map(s => h('option', { value: s, selected: app.status === s }, s==='draft'?(ar?'مسودة لم تُرسل':'Draft · not sent'):t(`status_${s}`))));
      status.addEventListener('change', () => { app.status = status.value; onChange(); render(); });
      // A row without a role is incomplete whatever the company says, and a "check" note only makes sense over a value
      // that was actually read.
      const needs = !app.role;
      const check = !needs && app.guessed && !app.checked;
      const linked=doc.cvs?.find(c=>c.id===app.cvId);
      return h('li', { class: `app-row${needs ? ' needs' : ''}${check ? ' check' : ''}` },
        h('div', { class: 'app-main' },
          field('role', 'app-role', needs ? t('appAskRole') : t('appRole')),
          field('company', 'app-company', needs ? t('appAskCompany') : t('appCompany')),
          needs ? h('span', { class: 'app-needs' }, t('appNeeds')) : check ? h('span', { class: 'app-needs' }, t('appCheck')) : null),
        h('div', { class: 'app-meta app-controls' },
          date,
          status,
          app.url ? h('a', { class: 'app-link', href: app.url, target: '_blank', rel: 'noopener noreferrer' }, t('appOpen')) : null,
          h('button', { class: 'ghost app-del', title: t('remove'),'aria-label':t('remove'), onclick: () => { list.splice(list.indexOf(app), 1); onChange(); render(); } }, '×')),
        app.cvId?h('div',{class:'app-meta app-packet-actions'},linked?h('span',{},linked.name):h('span',{},ar?'نسخة السيرة غير متاحة':'CV version unavailable'),linked?h('button',{class:'ghost',type:'button',onclick:()=>openCv?.(linked.id)},ar?'افتح السيرة':'Open CV'):null,linked?h('button',{class:'ghost',type:'button',onclick:()=>openPacket?.(app.id)},ar?'افتح الخطاب':'Open letter'):null):null,
        note);
    });

    const urlInput = h('input', { class: 'field-input app-url', id: 'app-url', dir: 'ltr', placeholder: t('appPaste'),'aria-label':t('appPaste') });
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
          h('h2', {}, countsNow.draft?(ar?'طلباتك ومسوداتك':'Applications and drafts'):t('applications')),
          h('div', { class: 'tracker-counts' },
            h('span', {}, `${countsNow.all} ${t('appTotal')}`),
            countsNow.interview ? h('span', { class: 'pill interview' }, `${countsNow.interview} ${t('status_interview')}`) : null,
            countsNow.offer ? h('span', { class: 'pill offer' }, `${countsNow.offer} ${t('status_offer')}`) : null)),
        h('p', { class: 'import-hint' }, countsNow.draft?(ar?'المسودات لم تُرسل. غيّر الحالة بنفسك بعد التقديم.':'Drafts have not been submitted. Update the status after applying.'):t('appHint')),
        h('div', { class: 'app-add' }, urlInput, addBtn)),
      list.length
        ? h('ul', { class: 'app-list' }, rows)
        : h('section', { class: 'card' }, h('p', { class: 'import-hint' }, ar
          ? 'لا توجد وظائف بعد. الصق رابط وظيفة في الأعلى وسيُضاف هنا، ويمكنك تسجيل إرسال السيرة وما حدث بعدها.'
          : 'No applications yet. Paste a job link above and it lands here, so you can record that the CV went out and what came back.')));
  };

  render();
}
