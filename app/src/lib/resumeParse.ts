/** Client-side resume file reading: PDF, Word .docx, .txt/.md.
 *  Nothing is uploaded anywhere — parsing happens in the browser.
 *  PDF: text-showing operators in (possibly FlateDecode) streams.
 *  Scanned/image PDFs have no text layer and will read empty — the UI
 *  says so plainly and offers paste instead. */

async function inflate(bytes: Uint8Array, format: 'deflate' | 'deflate-raw'): Promise<Uint8Array | null> {
  try {
    const stream = new Blob([bytes as BlobPart]).stream()
      .pipeThrough(new DecompressionStream(format));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch { return null; }
}

const latin1 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return s;
};

function pdfLiteral(raw: string): string {
  return raw
    .replace(/\\([nrtbf()\\])/g, (_, c: string) => ({ n: '\n', r: '', t: ' ', b: '', f: '', '(': '(', ')': ')', '\\': '\\' } as Record<string, string>)[c] ?? c)
    .replace(/\\(\d{1,3})/g, (_, o: string) => String.fromCharCode(parseInt(o, 8)));
}

function pdfHex(raw: string): string {
  const clean = raw.replace(/\s/g, '');
  let out = '';
  // UTF-16BE with BOM, common in Word-exported PDFs
  if (/^feff/i.test(clean)) {
    for (let i = 4; i + 4 <= clean.length; i += 4) out += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16));
    return out;
  }
  for (let i = 0; i + 2 <= clean.length; i += 2) out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
  return out;
}

/** Extract readable text from one PDF content stream (already inflated). */
export function pdfStreamText(content: string): string {
  const parts: string[] = [];
  const token = /\((?:\\.|[^\\()])*\)|<([0-9a-fA-F\s]{4,})>|\b(Tj|TJ|'|"|Td|TD|T\*)\b/g;
  let m: RegExpExecArray | null;
  let pending: string[] = [];
  while ((m = token.exec(content))) {
    if (m[0].startsWith('(')) pending.push(pdfLiteral(m[0].slice(1, -1)));
    else if (m[1]) pending.push(pdfHex(m[1]));
    else if (m[2] === 'Td' || m[2] === 'TD' || m[2] === 'T*') {
      if (pending.length) { parts.push(pending.join('')); pending = []; }
    } else if (pending.length) { parts.push(pending.join('')); pending = []; }
  }
  if (pending.length) parts.push(pending.join(''));
  return parts.map((p) => p.trim()).filter(Boolean).join('\n');
}

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const raw = latin1(bytes);
  const texts: string[] = [];
  const streamRe = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = streamRe.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    const chunk = bytes.subarray(start, end);
    const inflated = (await inflate(chunk, 'deflate')) ?? (await inflate(chunk, 'deflate-raw'));
    const content = inflated ? latin1(inflated) : latin1(chunk);
    if (/\b(Tj|TJ)\b/.test(content)) {
      const t = pdfStreamText(content);
      if (t) texts.push(t);
    }
    streamRe.lastIndex = end + 9;
  }
  return cleanExtracted(texts.join('\n'));
}

/** word/document.xml -> plain text, one paragraph per line. */
export function docxXmlToText(xml: string): string {
  return cleanExtracted(
    xml
      .replace(/<w:tab[^>]*\/>/g, ' ')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'"),
  );
}

/** Minimal ZIP reader (stored + deflate entries) for .docx files. */
export async function extractZipEntry(bytes: Uint8Array, wanted: string): Promise<Uint8Array | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    if (view.getUint32(offset, true) !== 0x04034b50) break; // local file header
    const method = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = latin1(bytes.subarray(offset + 30, offset + 30 + nameLen));
    const dataStart = offset + 30 + nameLen + extraLen;
    const data = bytes.subarray(dataStart, dataStart + compSize);
    if (name === wanted) {
      if (method === 0) return data;
      if (method === 8) return inflate(data, 'deflate-raw');
      return null;
    }
    if (compSize === 0 && method !== 0) break; // data-descriptor sizes: stop, cannot walk
    offset = dataStart + compSize;
  }
  return null;
}

export async function extractDocxText(bytes: Uint8Array): Promise<string> {
  const xml = await extractZipEntry(bytes, 'word/document.xml');
  if (!xml) return '';
  return docxXmlToText(new TextDecoder().decode(xml));
}

export function cleanExtracted(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
    .join('\n')
    .slice(0, 60_000);
}

export type ResumeFileKind = 'pdf' | 'docx' | 'text' | 'doc' | 'unknown';
export function resumeFileKind(name: string, type = ''): ResumeFileKind {
  if (/\.pdf$/i.test(name) || type === 'application/pdf') return 'pdf';
  if (/\.docx$/i.test(name) || type.includes('wordprocessingml')) return 'docx';
  if (/\.doc$/i.test(name)) return 'doc';
  if (/\.(txt|md)$/i.test(name) || type.startsWith('text/')) return 'text';
  return 'unknown';
}

export async function extractResumeText(file: File): Promise<{ text: string; kind: ResumeFileKind }> {
  const kind = resumeFileKind(file.name, file.type);
  if (kind === 'text') return { text: cleanExtracted(await file.text()), kind };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (kind === 'pdf') return { text: await extractPdfText(bytes), kind };
  if (kind === 'docx') return { text: await extractDocxText(bytes), kind };
  return { text: '', kind };
}

export interface ResumeVersion {
  id: string; role: string; text: string; createdAt: string;
  company?: string; jobUrl?: string; matched?: string[]; gaps?: string[]; score?: number;
}
export function makeResumeVersion(
  role: string, text: string, now = new Date(),
  job: { company?: string; jobUrl?: string; matched?: string[]; gaps?: string[]; score?: number } = {},
): ResumeVersion {
  return {
    id: `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    role: role.trim() || 'General',
    text,
    createdAt: now.toISOString().slice(0, 10),
    company: job.company?.trim() || undefined,
    jobUrl: job.jobUrl?.trim() || undefined,
    matched: job.matched, gaps: job.gaps, score: job.score,
  };
}
export function resumeVersionKey(v: ResumeVersion): string {
  return [v.company ?? '', v.role, v.jobUrl ?? ''].join('|').toLowerCase().replace(/\s+/g, ' ').trim();
}
/** One current version per job (company + role + link), newest first. */
export function upsertResumeVersion(list: ResumeVersion[], v: ResumeVersion): ResumeVersion[] {
  return [v, ...list.filter((x) => resumeVersionKey(x) !== resumeVersionKey(v))].slice(0, 50);
}
