// CVLineo Design Parity, Named Snapshots, Trash/Restore, and Extra Export/Import Panel
// Closes Web-Android gaps while staying 100% free ($0) and Folio Rule v3 faithful.

import {
  deleteSnapshot,
  exportToJsonResume,
  exportToMarkdown,
  listSnapshots,
  listTrash,
  parseJsonResumeIntoProfile,
  restoreFromTrash,
  saveNamedSnapshot,
  triggerFileDownload,
} from './export-extra.js';

const ACCENT_SWATCHES = [
  { hex: '', ar: 'افتراضي القالب', en: 'Template default' },
  { hex: '#17483F', ar: 'أخضر فورست', en: 'Forest' },
  { hex: '#1D3557', ar: 'كحلي كلاسيكي', en: 'Navy' },
  { hex: '#2B3A42', ar: 'رمادي صخري', en: 'Slate' },
  { hex: '#6B2D38', ar: 'عنابي داكن', en: 'Burgundy' },
  { hex: '#0F5257', ar: 'بترولي', en: 'Teal' },
  { hex: '#4A3F35', ar: 'إسبريسو', en: 'Espresso' },
  { hex: '#111827', ar: 'فحمي', en: 'Charcoal' },
];

const MARGIN_OPTIONS = [
  { id: 'compact', ar: 'مضغوط (محتوى أكثر)', en: 'Compact' },
  { id: 'normal', ar: 'قياسي (متوازن)', en: 'Standard' },
  { id: 'wide', ar: 'واسع (مريح للعين)', en: 'Generous' },
];

export function createParityCard({ h, doc, cv, uiLang, onStyleChange, onRestoreDoc, onImportJsonResume }) {
  const ar = uiLang === 'ar';
  const say = (a, e) => (ar ? a : e);
  const card = h('section', { class: 'card parity-card', id: 'section-tools' });

  function render() {
    const currentAccent = cv.style?.accent || '';
    const currentMargins = cv.style?.margins || 'normal';
    const snaps = listSnapshots();
    const trash = listTrash();

    const snapInput = h('input', {
      type: 'text',
      class: 'field-input',
      placeholder: say('اسم النسخة المحفوظة (مثلاً: نسخة شركة X)…', 'Snapshot label (e.g., Applied to Acme)…'),
      dir: 'auto',
    });

    const jsonFileInput = h('input', {
      type: 'file',
      accept: '.json,application/json',
      hidden: true,
    });
    jsonFileInput.addEventListener('change', async () => {
      const f = jsonFileInput.files?.[0];
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        if (parsed?.basics) {
          const patch = parseJsonResumeIntoProfile(parsed, cv.locale);
          if (patch) onImportJsonResume?.(patch);
        } else if (parsed?.profile && Array.isArray(parsed?.cvs)) {
          onRestoreDoc?.(parsed);
        }
      } catch { /* ignore invalid json */ }
      jsonFileInput.value = '';
    });

    card.replaceChildren(
      h('h2', {}, say('التخصيص والتصدير المتقدم والنسخ المحفوظة', 'Design Controls, Exports & Snapshots')),

      // 1) Accent Color Swatches
      h('div', { class: 'parity-block' },
        h('span', { class: 'field-label' }, say('لون الـ Accent في القالب', 'Template Accent Color')),
        h('div', { class: 'swatch-row' },
          ...ACCENT_SWATCHES.map((s) =>
            h(
              'button',
              {
                type: 'button',
                class: `swatch-btn${currentAccent === s.hex ? ' on' : ''}`,
                title: say(s.ar, s.en),
                'aria-pressed': String(currentAccent === s.hex),
                onclick: () => {
                  cv.style = cv.style || {};
                  if (s.hex) cv.style.accent = s.hex;
                  else delete cv.style.accent;
                  onStyleChange?.();
                  render();
                },
              },
              s.hex ? h('span', { class: 'swatch-dot', style: `background:${s.hex}` }) : h('span', { class: 'swatch-dot auto' }, '↺'),
              h('span', {}, say(s.ar, s.en))
            )
          )
        )
      ),

      // 2) Margins Selector
      h('div', { class: 'parity-block' },
        h('span', { class: 'field-label' }, say('هوامش الصفحة (Margins)', 'Page Margins')),
        h('div', { class: 'margin-row' },
          ...MARGIN_OPTIONS.map((m) =>
            h(
              'button',
              {
                type: 'button',
                class: `ghost small${currentMargins === m.id ? ' on' : ''}`,
                'aria-pressed': String(currentMargins === m.id),
                onclick: () => {
                  cv.style = cv.style || {};
                  cv.style.margins = m.id;
                  onStyleChange?.();
                  render();
                },
              },
              say(m.ar, m.en)
            )
          )
        )
      ),

      // 3) Extra Exports & JSON Resume Import
      h('div', { class: 'parity-block' },
        h('span', { class: 'field-label' }, say('صيغ التصدير والاستيراد الإضافية', 'Extra Export & Import Formats')),
        h('div', { class: 'version-actions' },
          h('button', {
            type: 'button',
            class: 'secondary small',
            onclick: () => {
              const md = exportToMarkdown(doc, cv);
              triggerFileDownload(`${(cv.name || 'CVLineo').replace(/\s+/g, '_')}.md`, md, 'text/markdown;charset=utf-8');
            },
          }, say('تنزيل Markdown (.md)', 'Download Markdown (.md)')),
          h('button', {
            type: 'button',
            class: 'secondary small',
            onclick: () => {
              const jr = JSON.stringify(exportToJsonResume(doc, cv), null, 2);
              triggerFileDownload(`${(cv.name || 'CVLineo').replace(/\s+/g, '_')}.resume.json`, jr, 'application/json;charset=utf-8');
            },
          }, say('تصدير JSON Resume', 'Export JSON Resume')),
          h('button', {
            type: 'button',
            class: 'ghost small',
            onclick: () => jsonFileInput.click(),
          }, say('استيراد JSON Resume / Backup', 'Import JSON Resume / Backup')),
          jsonFileInput
        )
      ),

      // 4) Named Snapshots & Trash/Restore
      h('div', { class: 'parity-block' },
        h('span', { class: 'field-label' }, say('لقطات محفوظة (Snapshots) وسلة المحذوفات', 'Named Snapshots & Trash')),
        h('div', { class: 'snap-create-row' },
          snapInput,
          h('button', {
            type: 'button',
            class: 'primary small',
            onclick: () => {
              saveNamedSnapshot(snapInput.value || `${cv.name || 'CV'} (${cv.locale.toUpperCase()})`, doc);
              snapInput.value = '';
              render();
            },
          }, say('+ حفظ لقطة', '+ Save Snapshot'))
        ),
        snaps.length
          ? h('ul', { class: 'snap-list' },
              ...snaps.slice(0, 8).map((s) =>
                h('li', { class: 'snap-item' },
                  h('span', { class: 'snap-label' }, `${s.label} · ${new Date(s.createdAt).toLocaleDateString()}`),
                  h('div', { class: 'snap-actions' },
                    h('button', {
                      type: 'button',
                      class: 'ghost small',
                      onclick: () => { onRestoreDoc?.(s.doc); },
                    }, say('استعادة', 'Restore')),
                    h('button', {
                      type: 'button',
                      class: 'ghost small danger',
                      onclick: () => { deleteSnapshot(s.id); render(); },
                    }, '×')
                  )
                )
              )
            )
          : h('p', { class: 'import-hint' }, say('لا توجد لقطات محفوظة بعد. احفظ لقطة قبل تعديل سيرتك لوظيفة جديدة.', 'No saved snapshots yet. Save a snapshot before tailoring for a new role.')),
        trash.length
          ? h('details', { class: 'visibility-options' },
              h('summary', {}, say(`سلة المحذوفات (${trash.length})`, `Trash (${trash.length})`)),
              h('ul', { class: 'snap-list' },
                ...trash.slice(0, 5).map((t) =>
                  h('li', { class: 'snap-item' },
                    h('span', { class: 'snap-label' }, t.label),
                    h('button', {
                      type: 'button',
                      class: 'ghost small',
                      onclick: () => { restoreFromTrash(t.id); render(); },
                    }, say('استرجاع', 'Recover'))
                  )
                )
              )
            )
          : null
      )
    );
  }

  render();
  return card;
}
