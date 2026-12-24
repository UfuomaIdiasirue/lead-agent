import test from 'node:test'; import assert from 'node:assert/strict';
import {
  pdfStreamText, extractPdfText, docxXmlToText, extractDocxText,
  resumeFileKind, makeResumeVersion, upsertResumeVersion,
} from './resumeParse';

test('pdf stream text literal + hex + line moves', () => {
  const t = pdfStreamText('BT (Ada Lovelace) Tj 0 -14 Td (Customer Support \\(Zendesk\\)) Tj <48656c6c6f> Tj ET');
  assert.match(t, /Ada Lovelace/);
  assert.match(t, /Customer Support \(Zendesk\)/);
  assert.match(t, /Hello/);
});
test('pdf bytes uncompressed stream', async () => {
  const pdf = '%PDF-1.4\n1 0 obj<</Length 44>>stream\nBT (Ada Support Specialist) Tj ET\nendstream\nendobj';
  assert.match(await extractPdfText(new TextEncoder().encode(pdf)), /Ada Support Specialist/);
});
test('docx xml to text', () => {
  const xml = '<w:document><w:p><w:r><w:t>Ada &amp; Co</w:t></w:r></w:p><w:p><w:r><w:t>Zendesk support</w:t></w:r></w:p></w:document>';
  assert.equal(docxXmlToText(xml), 'Ada & Co\nZendesk support');
});
function storedZip(name: string, data: Uint8Array): Uint8Array {
  const nameBytes = new TextEncoder().encode(name);
  const out = new Uint8Array(30 + nameBytes.length + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x04034b50, true);
  v.setUint32(18, data.length, true); v.setUint32(22, data.length, true);
  v.setUint16(26, nameBytes.length, true);
  out.set(nameBytes, 30); out.set(data, 30 + nameBytes.length);
  return out;
}
test('docx zip stored entry', async () => {
  const xml = '<w:p><w:t>HR Manager</w:t></w:p>';
  const zip = storedZip('word/document.xml', new TextEncoder().encode(xml));
  assert.equal(await extractDocxText(zip), 'HR Manager');
});
test('file kinds + versions per role', () => {
  assert.equal(resumeFileKind('cv.PDF'), 'pdf');
  assert.equal(resumeFileKind('cv.docx'), 'docx');
  assert.equal(resumeFileKind('cv.doc'), 'doc');
  const a = makeResumeVersion('Support', 'v1', new Date('2026-12-24T00:00:00Z'));
  const b = makeResumeVersion('support', 'v2', new Date('2026-12-24T01:00:00Z'));
  const c = makeResumeVersion('HR Manager', 'v3', new Date('2026-12-24T02:00:00Z'));
  const list = upsertResumeVersion(upsertResumeVersion([a], b), c);
  assert.equal(list.length, 2);
  assert.equal(list.find((x) => x.role.toLowerCase() === 'support')?.text, 'v2');
});
