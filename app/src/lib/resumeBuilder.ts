import { SKILL_WORDS, parseResume } from './jobFinder';
import { cleanInline } from './markdown';

export interface TailoredResume {
  text: string;
  matched: string[];
  gaps: string[];
  score: number;
  warnings: string[];
}

const EXTRA_TERMS = [
  'copywriting','social media','content marketing','email marketing','seo','google analytics',
  'customer success','customer experience','technical support','troubleshooting','ticketing',
  'recruiting','talent acquisition','employee relations','performance management','payroll',
  'data entry','google workspace','microsoft office','powerpoint','canva','notion','slack',
  'trello','asana','monday.com','jira','confluence','wordpress','woocommerce','shopify',
  'html','css','javascript','typescript','react','python','sql','api','crm','salesforce',
  'hubspot','zendesk','freshdesk','intercom','live chat','phone support','email support',
  'quality assurance','project management','operations','virtual assistant','community management',
  'video editing','graphic design','figma','accounting','bookkeeping','data annotation','ai training',
  'tableau','power bi','looker','data visualization','google sheets','airtable','excel','data analysis',
  'french','spanish','german','portuguese','arabic','yoruba','hausa','igbo','english',
  'content writing','copywriter','content writer','community manager','social media management',
];

const ALIASES: Record<string, string[]> = {
  'content writing': ['content writer','copywriting','copywriter','wrote content','writing content','content creation','created content'],
  'community management': ['community manager','managed community','managing community','community','online community'],
  'community': ['community management','community manager'],
  'social media': ['social media management','managed social media'],
  'copywriting': ['copywriter','content writing','content writer'],
  'recruiting': ['recruitment','recruiter'],
  'recruitment': ['recruiting','recruiter'],
  'customer support': ['customer service','support specialist','happiness engineer'],
  'hr': ['human resources','people operations','hr manager'],
  'data analysis': ['data analyst','analysed data','analyzed data'],
  'english': ['english language','fluent english'],
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').replace(/\s+/g, ' ').trim();
const hasTerm = (text: string, term: string) => {
  const hay = ` ${norm(text)} `;
  const needle = norm(term);
  return needle.length > 1 && hay.includes(` ${needle} `);
};

export function jobKeywords(jobText: string): string[] {
  const terms = [...new Set([...SKILL_WORDS, ...EXTRA_TERMS])];
  const found = terms.filter((term) => hasTerm(jobText, term)
    || (ALIASES[term] ?? []).some((a) => hasTerm(jobText, a)));
  // Drop a term already covered by a longer matched phrase (community inside community management).
  return found.filter((term) => !found.some((other) => other !== term && other.includes(term)));
}
export function resumeHasTerm(resumeText: string, term: string): boolean {
  return hasTerm(resumeText, term) || (ALIASES[term] ?? []).some((a) => hasTerm(resumeText, a));
}

function sourceLines(resumeText: string): string[] {
  return resumeText.replace(/\r/g, '').split('\n').map((l) => cleanInline(l.replace(/^[-•*]\s*/, ''))).filter(Boolean);
}

function sectionLines(lines: string[], names: string[]): string[] {
  const out: string[] = [];
  let active = false;
  for (const line of lines) {
    const key = norm(line).replace(/:$/, '');
    if (names.some((n) => key === n || key.startsWith(`${n} `))) { active = true; continue; }
    if (/^(summary|profile|skills|core skills|experience|work experience|employment|education|certifications|certificates|projects|languages|tools)$/.test(key)) active = false;
    else if (active && line.length > 2) out.push(line);
  }
  return [...new Set(out)].slice(0, 12);
}

export function buildTailoredResume(input: {
  resumeText: string;
  role: string;
  company?: string;
  jobText: string;
}): TailoredResume {
  const profile = parseResume(input.resumeText);
  const lines = sourceLines(input.resumeText);
  const keywords = jobKeywords(input.jobText);
  const matched = keywords.filter((term) => resumeHasTerm(input.resumeText, term));
  const gaps = keywords.filter((term) => !resumeHasTerm(input.resumeText, term));
  const role = cleanInline(input.role) || cleanInline(profile.headline) || 'Professional';
  const company = cleanInline(input.company ?? '');

  // Skills in the tailored resume come only from the user's own resume.
  const allSkills = [...new Set([
    ...matched,
    ...profile.skills,
    ...EXTRA_TERMS.filter((term) => resumeHasTerm(input.resumeText, term)),
  ])];
  const sourceSkills = allSkills.filter((term) => !allSkills.some((other) => other !== term && other.includes(term)));

  const relevance = (line: string) => matched.reduce((n, term) => n + (hasTerm(line, term) ? 2 : 0), 0)
    + (/\d/.test(line) ? 1 : 0);
  const experience = sectionLines(lines, ['experience', 'work experience', 'employment', 'career history']);
  const historyFallback = lines.filter((l) => l.length > 12 && !/@|https?:\/\//i.test(l)
    && (/(19|20)\d{2}/.test(l) || /\b(founder|ceo|manager|specialist|engineer|writer|journalist|tutor|officer|lead|director|consultant)\b/i.test(l)));
  const bullets = [...new Set([...experience, ...profile.bullets, ...historyFallback])]
    .filter((line) => line.length > 12 && !/@|https?:\/\//i.test(line))
    .sort((a, b) => relevance(b) - relevance(a))
    .slice(0, 10);
  const education = sectionLines(lines, ['education']);
  const certifications = sectionLines(lines, ['certifications', 'certificates', 'licenses']);
  const projects = sectionLines(lines, ['projects']);
  const languages = sectionLines(lines, ['languages']);

  const summaryParts: string[] = [];
  if (profile.summary) summaryParts.push(cleanInline(profile.summary.replace(/https?:\/\/[^\s)]+/g, '').replace(/\s+/g, ' ')));
  else {
    const base = cleanInline(profile.headline) || role;
    summaryParts.push(`${base}${profile.years ? ` with ${profile.years} of experience` : ''}.`);
    if (matched.length) summaryParts.push(`Relevant experience includes ${matched.slice(0, 6).join(', ')}.`);
    if (company) summaryParts.push(`Applying for the ${role} role at ${company}.`);
  }

  const parts: string[] = [
    profile.name || 'Your name',
    role,
    [profile.email, profile.phone, ...profile.links].filter(Boolean).join(' | '),
    '',
    'SUMMARY',
    summaryParts.join(' '),
    '',
    'CORE SKILLS',
    sourceSkills.join(' | ') || 'Add your true skills in your profile resume first.',
    '',
    'EXPERIENCE',
    ...(bullets.length ? bullets.map((b) => `- ${b}`) : ['- Add your true work history in your profile resume first.']),
  ];
  if (projects.length) parts.push('', 'PROJECTS', ...projects.map((p) => `- ${p}`));
  if (education.length) parts.push('', 'EDUCATION', ...education.map((p) => `- ${p}`));
  if (certifications.length) parts.push('', 'CERTIFICATIONS', ...certifications.map((p) => `- ${p}`));
  if (languages.length) parts.push('', 'LANGUAGES', languages.join(' | '));

  const warnings: string[] = [];
  if (!profile.name) warnings.push('Name not found in your resume.');
  if (!profile.email) warnings.push('Email not found in your resume.');
  if (!bullets.length) warnings.push('No work-history lines found. Add true experience before applying.');
  if (gaps.length) warnings.push(`Not shown in your resume: ${gaps.join(', ')}. Add only if true.`);
  if (!input.jobText.trim()) warnings.push('Paste the job description for a tailored match.');

  return {
    text: parts.filter((p, i, a) => p !== '' || a[i - 1] !== '').join('\n').trim(),
    matched,
    gaps,
    score: keywords.length ? Math.round((matched.length / keywords.length) * 100) : 0,
    warnings,
  };
}

export function resumeFileBase(name: string, role: string, company = ''): string {
  const clean = [name, role, company].join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return clean ? `${clean}-resume` : 'resume';
}

export function htmlToJobText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|li|h1|h2|h3|h4|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l.length > 2)
    .join('\n').slice(0, 30000);
}

/** Plain ATS-friendly PDF, generated on the device. */
export function resumePdfBytes(text: string): Uint8Array {
  const wrap = (line: string, width = 92): string[] => {
    if (!line) return [''];
    const words = line.split(/\s+/); const out: string[] = []; let cur = '';
    for (const word of words) {
      if (`${cur} ${word}`.trim().length > width && cur) { out.push(cur); cur = word; }
      else cur = `${cur} ${word}`.trim();
    }
    if (cur) out.push(cur);
    return out;
  };
  const lines = text.split('\n').flatMap((l) => wrap(l.replace(/[^\x20-\x7E]/g, '-')));
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += 48) pages.push(lines.slice(i, i + 48));
  if (!pages.length) pages.push(['']);
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((page, i) => {
    const contentId = 5 + i * 2;
    objects[pageIds[i]] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`;
    const stream = ['BT', '/F1 11 Tf', '48 744 Td', '14 TL', ...page.map((line, j) =>
      `${j ? 'T* ' : ''}(${esc(line)}) Tj`), 'ET'].join('\n');
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let pdf = '%PDF-1.4\n'; const offsets: number[] = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStored(files: [string, string][]): Uint8Array {
  const enc = new TextEncoder(); const chunks: Uint8Array[] = []; const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameBytes = enc.encode(name); const data = enc.encode(content); const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true);
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
    cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
    cen.setUint16(28, nameBytes.length, true); cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let pos = 0; for (const chunk of all) { out.set(chunk, pos); pos += chunk.length; }
  return out;
}

/** Plain ATS-friendly Word .docx, generated on the device. */
export function resumeDocxBytes(text: string): Uint8Array {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const paragraphs = text.split('\n').map((line) => {
    const heading = /^[A-Z][A-Z ]{2,}$/.test(line.trim());
    const bold = heading || line === text.split('\n')[0];
    return `<w:p><w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(line)}</w:t></w:r></w:p>`;
  }).join('');
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>`;
  return zipStored([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ['word/document.xml', document],
  ]);
}
