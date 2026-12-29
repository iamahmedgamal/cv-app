// CVLineo Extra Export/Import & Snapshots Module
// Closes Web-Android parity gaps: Markdown export, JSON Resume export/import,
// Full Backup export/import, and local named Snapshots + Trash/Restore ($0, 100% local).

const SNAPSHOTS_KEY = 'cvlineo_cv_snapshots_v1';
const TRASH_KEY = 'cvlineo_cv_trash_v1';

const pick = (v, loc) =>
  (v && typeof v === 'object' ? v[loc] || v.und || v.en || v.ar || '' : String(v || '')).trim();

/**
 * Export active CV to clean, ATS-friendly Markdown (.md).
 */
export function exportToMarkdown(doc, cv) {
  const loc = cv?.locale === 'ar' ? 'ar' : 'en';
  const ar = loc === 'ar';
  const P = doc?.profile || {};
  const per = P.personal || {};
  const lines = [];

  const name = pick(per.fullName, loc);
  const headline = pick(per.headline, loc);
  if (name) lines.push(`# ${name}`);
  if (headline) lines.push(`**${headline}**`);

  const contact = [
    pick(per.email, loc),
    pick(per.phone, loc),
    [pick(per.city, loc), pick(per.country, loc)].filter(Boolean).join(', '),
    pick(per.linkedin, loc),
    pick(per.website, loc),
  ].filter(Boolean);
  if (contact.length) lines.push('', contact.join(' · '));

  const summary = pick(P.summary, loc);
  if (summary) {
    lines.push('', `## ${ar ? 'الملخص المهني' : 'Professional Summary'}`, '', summary);
  }

  const exp = (P.experience || []).filter((e) => pick(e.title, loc) || (e.bullets || []).length);
  if (exp.length) {
    lines.push('', `## ${ar ? 'الخبرات العملية' : 'Experience'}`);
    for (const e of exp) {
      const title = pick(e.title, loc);
      const comp = pick(e.company, loc);
      const dates = [e.start, e.end].filter(Boolean).join(' – ');
      lines.push('', `### ${title}${comp ? ` — ${comp}` : ''}${dates ? ` (${dates})` : ''}`);
      for (const b of e.bullets || []) {
        const t = pick(b.text, loc);
        if (t) lines.push(`- ${t}`);
      }
    }
  }

  const edu = (P.education || []).filter((e) => pick(e.degree, loc) || pick(e.school, loc));
  if (edu.length) {
    lines.push('', `## ${ar ? 'التعليم' : 'Education'}`);
    for (const e of edu) {
      const deg = pick(e.degree, loc);
      const school = pick(e.school, loc);
      const dates = [e.start, e.end].filter(Boolean).join(' – ');
      lines.push(`- **${deg}**${school ? `, ${school}` : ''}${dates ? ` (${dates})` : ''}`);
    }
  }

  const skills = (P.skills || []).map((s) => pick(s.name, loc)).filter(Boolean);
  if (skills.length) {
    lines.push('', `## ${ar ? 'المهارات' : 'Skills'}`, '', skills.join(' · '));
  }

  const langs = (P.languages || []).filter((l) => pick(l.name, loc));
  if (langs.length) {
    lines.push('', `## ${ar ? 'اللغات' : 'Languages'}`);
    for (const l of langs) {
      lines.push(`- ${pick(l.name, loc)}${l.level ? ` (${l.level})` : ''}`);
    }
  }

  const courses = (P.courses || []).filter((c) => pick(c.name, loc));
  if (courses.length) {
    lines.push('', `## ${ar ? 'الدورات والشهادات' : 'Courses & Certifications'}`);
    for (const c of courses) {
      lines.push(`- ${pick(c.name, loc)}${pick(c.issuer, loc) ? ` — ${pick(c.issuer, loc)}` : ''}`);
    }
  }

  return lines.join('\n').trim() + '\n';
}

/**
 * Export active CV to standard JSON Resume v1 format (https://jsonresume.org/schema/).
 */
export function exportToJsonResume(doc, cv) {
  const loc = cv?.locale === 'ar' ? 'ar' : 'en';
  const P = doc?.profile || {};
  const per = P.personal || {};
  return {
    $schema: 'https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json',
    basics: {
      name: pick(per.fullName, loc),
      label: pick(per.headline, loc),
      email: pick(per.email, loc),
      phone: pick(per.phone, loc),
      url: pick(per.website, loc),
      summary: pick(P.summary, loc),
      location: {
        city: pick(per.city, loc),
        countryCode: pick(per.country, loc),
      },
      profiles: pick(per.linkedin, loc)
        ? [{ network: 'LinkedIn', url: pick(per.linkedin, loc) }]
        : [],
    },
    work: (P.experience || []).map((e) => ({
      name: pick(e.company, loc),
      position: pick(e.title, loc),
      startDate: e.start || '',
      endDate: e.end || '',
      highlights: (e.bullets || []).map((b) => pick(b.text, loc)).filter(Boolean),
    })),
    education: (P.education || []).map((e) => ({
      institution: pick(e.school, loc),
      studyType: pick(e.degree, loc),
      area: pick(e.field, loc),
      startDate: e.start || '',
      endDate: e.end || '',
    })),
    skills: (P.skills || [])
      .map((s) => pick(s.name, loc))
      .filter(Boolean)
      .map((name) => ({ name })),
    languages: (P.languages || []).map((l) => ({
      language: pick(l.name, loc),
      fluency: l.level || '',
    })),
    certificates: (P.courses || []).map((c) => ({
      name: pick(c.name, loc),
      issuer: pick(c.issuer, loc),
      date: c.date || '',
    })),
  };
}

/**
 * Import standard JSON Resume object into a CVLineo profile patch for the given locale.
 */
export function parseJsonResumeIntoProfile(json, locale = 'en') {
  if (!json || typeof json !== 'object' || !json.basics) return null;
  const loc = locale === 'ar' ? 'ar' : 'en';
  const wrap = (v) => (v ? { [loc]: String(v).trim() } : { [loc]: '' });
  const b = json.basics || {};
  return {
    personal: {
      fullName: wrap(b.name),
      headline: wrap(b.label),
      email: b.email || '',
      phone: b.phone || '',
      city: wrap(b.location?.city),
      country: wrap(b.location?.countryCode || b.location?.region),
      website: b.url || '',
      linkedin: b.profiles?.find((p) => /linkedin/i.test(p.network || p.url || ''))?.url || '',
    },
    summary: wrap(b.summary),
    experience: (json.work || []).map((w, i) => ({
      id: `imp_exp_${Date.now()}_${i}`,
      title: wrap(w.position),
      company: wrap(w.name || w.company),
      start: w.startDate || '',
      end: w.endDate || '',
      bullets: (w.highlights || []).map((h, j) => ({
        id: `imp_b_${i}_${j}`,
        text: wrap(h),
      })),
    })),
    education: (json.education || []).map((e, i) => ({
      id: `imp_edu_${Date.now()}_${i}`,
      degree: wrap(e.studyType || e.area),
      school: wrap(e.institution),
      start: e.startDate || '',
      end: e.endDate || '',
    })),
    skills: (json.skills || [])
      .flatMap((s) => (Array.isArray(s.keywords) && s.keywords.length ? [s.name, ...s.keywords] : [s.name]))
      .filter(Boolean)
      .slice(0, 30)
      .map((name, i) => ({ id: `imp_sk_${Date.now()}_${i}`, name: wrap(name) })),
    languages: (json.languages || []).map((l, i) => ({
      id: `imp_lg_${Date.now()}_${i}`,
      name: wrap(l.language),
      level: l.fluency || '',
    })),
  };
}

// ---- Local Named Snapshots & Trash/Restore ----
function readList(key) {
  try {
    const raw = localStorage.getItem(key);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeList(key, arr) {
  try {
    localStorage.setItem(key, JSON.stringify(arr.slice(0, 25)));
  } catch { /* ignore quota */ }
}

export function listSnapshots() {
  return readList(SNAPSHOTS_KEY);
}

export function saveNamedSnapshot(label, doc) {
  const list = readList(SNAPSHOTS_KEY);
  const entry = {
    id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: String(label || '').trim() || new Date().toLocaleString(),
    createdAt: Date.now(),
    doc: JSON.parse(JSON.stringify(doc)),
  };
  list.unshift(entry);
  writeList(SNAPSHOTS_KEY, list);
  return entry;
}

export function deleteSnapshot(id) {
  const list = readList(SNAPSHOTS_KEY);
  const removed = list.find((s) => s.id === id);
  writeList(SNAPSHOTS_KEY, list.filter((s) => s.id !== id));
  if (removed) {
    const trash = readList(TRASH_KEY);
    trash.unshift({ ...removed, deletedAt: Date.now() });
    writeList(TRASH_KEY, trash);
  }
}

export function listTrash() {
  return readList(TRASH_KEY);
}

export function restoreFromTrash(id) {
  const trash = readList(TRASH_KEY);
  const item = trash.find((t) => t.id === id);
  if (!item) return null;
  writeList(TRASH_KEY, trash.filter((t) => t.id !== id));
  const list = readList(SNAPSHOTS_KEY);
  list.unshift(item);
  writeList(SNAPSHOTS_KEY, list);
  return item;
}

export function triggerFileDownload(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
