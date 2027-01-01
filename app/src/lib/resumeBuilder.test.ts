import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTailoredResume, htmlToJobText, jobKeywords, resumeDocxBytes, resumeFileBase, resumePdfBytes } from './resumeBuilder';
import { makeResumeVersion, upsertResumeVersion } from './resumeParse';

const resume = `Ada Lovelace
Customer Support Specialist
ada@example.com | https://linkedin.com/in/ada
SUMMARY
Customer support specialist with 5 years of experience helping remote customers.
CORE SKILLS
Zendesk, WordPress, live chat
EXPERIENCE
- Resolved 100 tickets weekly in Zendesk
- Trained 4 new support agents
EDUCATION
- BA Communication, Example University`;

test('tailored resume matches only true keywords and shows gaps', () => {
  const out = buildTailoredResume({
    resumeText: resume, role: 'Support Lead', company: 'Acme',
    jobText: 'We need Zendesk, live chat, Salesforce and SQL experience.',
  });
  assert.deepEqual(out.matched.sort(), ['live chat', 'zendesk']);
  assert.deepEqual(out.gaps.sort(), ['salesforce', 'sql']);
  assert.match(out.text, /CORE SKILLS/);
  assert.doesNotMatch(out.text, /salesforce|sql/i);
  assert.match(out.text, /Resolved 100 tickets/);
  assert.ok(out.warnings.some((w) => /Add only if true/.test(w)));
});

test('job keywords, link text and file names', () => {
  assert.ok(jobKeywords('HR manager with recruiting and onboarding').includes('recruiting'));
  assert.equal(htmlToJobText('<h1>Role</h1><p>Use Zendesk &amp; Slack</p><script>x</script>'), 'Role\nUse Zendesk & Slack');
  assert.equal(resumeFileBase('Ada Lovelace', 'Support Lead', 'Acme'), 'ada-lovelace-support-lead-acme-resume');
});

test('PDF and DOCX downloads are real files', () => {
  const pdf = resumePdfBytes('Ada Lovelace\nSUMMARY\nSupport specialist');
  assert.equal(new TextDecoder().decode(pdf.slice(0, 8)), '%PDF-1.4');
  const docx = resumeDocxBytes('Ada Lovelace\nSUMMARY\nSupport specialist');
  assert.deepEqual([...docx.slice(0, 2)], [0x50, 0x4b]);
  assert.match(new TextDecoder().decode(docx), /word\/document\.xml/);
});

test('versions are saved per job, not only per role', () => {
  const a = makeResumeVersion('Support', 'a', new Date('2027-01-01T00:00:00Z'), { company: 'Acme', jobUrl: 'https://a.example/job' });
  const b = makeResumeVersion('Support', 'b', new Date('2027-01-01T01:00:00Z'), { company: 'Beta', jobUrl: 'https://b.example/job' });
  const c = makeResumeVersion('Support', 'c', new Date('2027-01-01T02:00:00Z'), { company: 'Acme', jobUrl: 'https://a.example/job' });
  const list = upsertResumeVersion(upsertResumeVersion([a], b), c);
  assert.equal(list.length, 2);
  assert.equal(list[0].text, 'c');
});

test('tableau and french gaps surface; alias evidence matches', () => {
  const r = `Oghenerukevwe Idiasirue
Content and Social Media Lead
fomaidiasirue@gmail.com | https://www.upwork.com/freelancers/~012a1718639830badf
Copywriter and community manager who wrote content for remote teams and managed community groups with clear weekly updates for clients.
Founder and CEO, BestieConnect, Dec 2025 - present
HR Manager, Community LifeGate Hospital, Jun 2021 - Sep 2022
Journalist, FRCN, 2018 - 2025`;
  const out = buildTailoredResume({ resumeText: r, role: 'Content Lead', company: 'Acme',
    jobText: 'Need content writing, community management, Tableau dashboards and fluent French.' });
  assert.ok(out.matched.includes('content writing'), out.matched.join(','));
  assert.ok(out.matched.includes('community management'), out.matched.join(','));
  assert.ok(out.gaps.includes('tableau'), out.gaps.join(','));
  assert.ok(out.gaps.includes('french'), out.gaps.join(','));
  assert.doesNotMatch(out.text.split('SUMMARY')[1].split('CORE SKILLS')[0], /upwork\.com/);
  assert.doesNotMatch(out.text.split('\n')[2], /012a1718639830badf \|/);
  assert.doesNotMatch(out.text, /Add your true work history/);
  assert.match(out.text, /BestieConnect/);
  assert.equal(out.score, Math.round((out.matched.length / (out.matched.length + out.gaps.length)) * 100));
});
