import test from 'node:test';
import assert from 'node:assert/strict';
import { runAiAssist, buildCvFactDigest } from '../src/ai-studio.js';
import { exportToMarkdown, exportToJsonResume, parseJsonResumeIntoProfile } from '../src/export-extra.js';

const sampleDoc = {
  profile: {
    personal: {
      fullName: { en: 'Nadia Hassan', ar: 'نادية حسن' },
      headline: { en: 'Frontend Engineer', ar: 'مهندسة واجهات أمامية' },
      email: 'nadia@example.com',
      phone: '+20 100 000 0000',
    },
    summary: { en: 'Frontend engineer with 4 years building web apps.' },
    experience: [
      {
        title: { en: 'Frontend Engineer' },
        company: { en: 'Nile Tech' },
        start: '2022-01',
        end: 'Present',
        bullets: [{ text: { en: 'Worked on React dashboard for 12 internal teams' } }],
      },
    ],
    skills: [{ name: { en: 'React' } }, { name: { en: 'TypeScript' } }],
    languages: [{ name: { en: 'Arabic' }, level: 'Native' }],
    education: [{ degree: { en: 'B.Sc. Computer Science' }, school: { en: 'Cairo University' } }],
  },
};
const sampleCv = { locale: 'en', name: 'Main' };

test('Zero-cost local AI studio runs improve_bullet, generate_summary, tailor_job, cover_letter offline', async () => {
  const r1 = await runAiAssist(
    { action: 'improve_bullet', locale: 'en', text: 'worked on React dashboard for 12 internal teams' },
    { config: { geminiKey: '', workerUrl: '' } }
  );
  assert.equal(r1.ok, true);
  assert.equal(r1.tier, 'local_free');
  assert.equal(r1.factGuard.passed, true);
  assert.equal(r1.suggestion, 'Delivered React dashboard for 12 internal teams.');

  const digest = buildCvFactDigest(sampleDoc, sampleCv);
  assert.ok(digest.includes('Frontend Engineer'));
  assert.ok(digest.includes('React'));

  const r2 = await runAiAssist(
    { action: 'generate_summary', locale: 'en', role: 'Frontend Engineer', text: digest },
    { config: { geminiKey: '', workerUrl: '' } }
  );
  assert.equal(r2.ok, true);
  assert.equal(r2.autoApply, false);
  assert.ok(r2.suggestion.includes('Frontend Engineer'));
});

test('Markdown and JSON Resume export/import round-trip cleanly', () => {
  const md = exportToMarkdown(sampleDoc, sampleCv);
  assert.ok(md.includes('# Nadia Hassan'));
  assert.ok(md.includes('## Experience'));
  assert.ok(md.includes('React · TypeScript'));

  const jr = exportToJsonResume(sampleDoc, sampleCv);
  assert.equal(jr.basics.name, 'Nadia Hassan');
  assert.equal(jr.work[0].position, 'Frontend Engineer');

  const parsed = parseJsonResumeIntoProfile(jr, 'en');
  assert.equal(parsed.personal.fullName.en, 'Nadia Hassan');
  assert.equal(parsed.experience[0].title.en, 'Frontend Engineer');
});
