import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  amountIn, collectDailyFinds, dailyFindQueries, deadlinesIn, parseGrantsRadar, toDailyFind, type ServerCandidate,
} from '../../../supabase/functions/discover/lib';
import { visibleFinds, type DailyFind } from './dailyFinds';
import { mergeCheckedGrants, type CheckedGrantRow } from './checkedGrants';
import { GRANTS } from './grantsData';

const now = new Date('2026-12-28T10:00:00Z');
const page = (title: string, quote: string, url = 'https://fund.example.org/apply', publishedAt: string | null = null): ServerCandidate =>
  ({ sourceKey: 'exa-mcp', name: 'x', kind: 'organisation', title, quote, url, publishedAt });
const good = page('Community Climate Grant 2027', 'Grants of up to $20,000 for local groups. Deadline: 25 January 2027. Apply online.');

test('daily search covers every kind and looks for the coming year', () => {
  const q = dailyFindQueries(now);
  assert.deepEqual([...new Set(q.map((x) => x.kind))].sort(),
    ['accelerator', 'credits', 'embassy_grant', 'grant', 'investor', 'scholarship', 'tender']);
  assert.equal(new Set(q.map((x) => x.q)).size, 39);
  assert.ok(q.some((x) => x.q.includes('2027')) && !q.some((x) => x.q.includes('2026')));
  assert.ok(new Set(q.slice(0, 8).map((x) => x.kind)).size >= 4, 'each run mixes kinds');
});

test('deadlines and amounts are copied, never guessed', () => {
  assert.deepEqual(deadlinesIn('Deadline: 25 January 2027'), ['2027-01-25']);
  assert.deepEqual(deadlinesIn('Applications close on March 3rd, 2027 at noon'), ['2027-03-03']);
  assert.deepEqual(deadlinesIn('closing 2027-02-10'), ['2027-02-10']);
  assert.deepEqual(deadlinesIn('Deadline: 25 January.'), [], 'no year, no guess');
  assert.deepEqual(deadlinesIn('Deadline 31 February 2027'), []);
  assert.equal(amountIn('Awards up to US$10,000 each'), 'up to US$10,000');
  assert.equal(amountIn('€2.5 million fund'), '€2.5 million');
  assert.equal(amountIn('Generous support available'), null);
});

test('only real, open opportunities are kept', () => {
  const f = toDailyFind(good, 'grant', now)!;
  assert.equal(f.deadline, '2027-01-25');
  assert.equal(f.amount, 'up to $20,000');
  assert.equal(f.url_key, 'fund.example.org/apply');
  assert.ok(toDailyFind(page('2027 Global Health Grant', 'Apply now for funding.'), 'grant', now));
  const no: [string, string, string?, (string | null)?][] = [
    ['Community Grant 2025', 'Apply for funding now.'],
    ['Community Grant', 'Apply for funding. Deadline: 1 December 2026.'],
    ['Community Grant', 'Applications are now closed for this funding.'],
    ['Community Grant', 'Funding by invitation only. Eligibility rules apply.'],
    ['Top 10 grants for founders', 'Apply for funding today.'],
    ['25 grants you can apply for', 'Apply for funding today.'],
    ['Community Grant', 'Apply for funding.', 'https://www.reddit.com/r/grants'],
    ['Community Grant', 'Apply for funding.', 'javascript:alert(1)'],
    ['Community Grant', 'Apply for funding.', undefined, '2024-01-01T00:00:00Z'],
    ['Our annual picnic', 'Submit your photos by Friday.'],
  ];
  for (const [t, q, u, d] of no) assert.equal(toDailyFind(page(t, q, u, d ?? null), 'grant', now), null, `${t}: ${q}`);
  assert.ok(toDailyFind(page('Example Ventures', 'We invest in pre-seed startups. Send us your pitch.'), 'investor', now));
  assert.equal(toDailyFind(page('Example Ventures raises new fund', 'The firm announced news.'), 'investor', now), null);
});

test('runs carry on where they stopped, dedupe, and survive failures', async () => {
  const opts = { maxQueries: 8, maxMs: 90_000, now, sleepFn: async () => {} };
  const total = dailyFindQueries(now).length;
  const a = await collectDailyFinds({ ...opts, startIndex: total - 3, search: async () => [good, good] });
  assert.equal(a.nextIndex, 5);
  assert.equal(a.finds.length, 1);
  assert.equal(a.searched, 8);
  let n = 0;
  const limited = await collectDailyFinds({ ...opts, startIndex: 2, search: async () => { if (++n > 2) throw new Error('HTTP 429'); return []; } });
  assert.equal(limited.nextIndex, 4, 'a rate-limited search is tried again next time');
  const broken = await collectDailyFinds({ ...opts, startIndex: 0, search: async () => { throw new Error('HTTP 500'); } });
  assert.equal(broken.nextIndex, 3, 'a broken search never blocks the rest for ever');
  assert.equal(broken.errors.length, 3);
  let t = 0;
  const slow = await collectDailyFinds({ ...opts, startIndex: 0, clock: () => (t += 40_000), search: async () => [] });
  assert.ok(slow.searched < 8);
});

test('page shows open finds only, without repeating the checked list', () => {
  const f = (o: Partial<DailyFind>): DailyFind => ({ id: '1', kind: 'grant', title: 'A grant', url: 'https://a.org/x', site: 'a.org', summary: '', amount: null, deadline: null, rolling: false, first_seen_at: '2026-12-27T00:00:00Z', ...o });
  const list = [f({ id: 'old', deadline: '2026-12-01' }), f({ id: 'dupe', url: 'https://www.b.org/y/' }), f({ id: 'new', url: 'https://c.org', first_seen_at: '2026-12-28T00:00:00Z' }), f({ id: 'kenya', url: 'https://d.org', summary: 'For Kenya' })];
  const ids = (v: object) => visibleFinds(list, { checkedUrls: ['https://b.org/y'], today: '2026-12-28', ...v }).map((x) => x.id);
  assert.deepEqual(ids({}), ['new', 'kenya']);
  assert.deepEqual(ids({ country: 'Kenya' }), ['kenya', 'new']);
  assert.deepEqual(ids({ query: 'grants kenya' }), ['kenya']);
});

test('saved sources join the lap without pushing anything out', () => {
  const src = Array.from({ length: 9 }, (_, i) => ({ kind: 'grant' as const, q: `source ${i} {year}` }));
  const q = dailyFindQueries(now, src);
  assert.equal(q.length, 48, 'six runs of 8, one lap a day');
  assert.equal(new Set(q.map((x) => x.q)).size, 48);
  assert.ok(q.some((x) => x.q === 'source 8 2027'));
  assert.equal(dailyFindQueries(now, Array.from({ length: 60 }, (_, i) => ({ kind: 'grant' as const, q: `s${i}` }))).length, 99);
});

test('Spanish and Portuguese calls are read like English ones', () => {
  const br = toDailyFind(page('Edital Geral 2027', 'Inscrições abertas para organizações. Apoio de até R$ 50.000,00. Prazo: 3 de março de 2027.'), 'grant', now)!;
  assert.equal(br.deadline, '2027-03-03');
  assert.equal(br.amount, 'R$ 50.000,00');
  assert.ok(br.summary.includes('Inscrições'), 'shown in the original words');
  const cl = toDailyFind(page('Concurso Startup 2027', 'Postulaciones hasta 14/01/2027. Subsidio de $134.550.000 por proyecto.'), 'grant', now)!;
  assert.equal(cl.deadline, '2027-01-14');
  assert.equal(cl.amount, '$134.550.000');
  assert.equal(toDailyFind(page('Edital de apoio', 'Inscrições encerradas. Fundo para projetos.'), 'grant', now), null);
  assert.equal(toDailyFind(page('Convocatoria de fondos', 'Postulaciones. Fecha límite: 1 de diciembre de 2026.'), 'grant', now), null);
  assert.equal(amountIn('Total de R$ 7 milhões'), 'R$ 7 milhões');
  assert.equal(amountIn('BZ$100,000 for one project'), 'BZ$100,000');
});

test('Grants Radar issues are split into one find per grant', () => {
  const entry = (h: string, fields: string) => `<h3>${h}</h3><p><em>Para: equipos con una idea</em></p><ul><li><p><strong>Organiza:</strong> Fondo &amp; Red</p></li><li><p><strong>Dónde:</strong> Chile</p></li>${fields}</ul>`;
  const li = (l: string, v: string) => `<li><p><strong>${l}:</strong> ${v}</p></li>`;
  const issue = (title: string, date: string, html: string) => `<item><title><![CDATA[${title}]]></title><pubDate>${date}</pubDate><content:encoded><![CDATA[${html}]]></content:encoded></item>`;
  const link = (u: string) => li('Link para aplicar', `<a href="${u}">sitio</a>. Preguntas: <a href="https://docs.example.org/x">docs</a>`);
  const xml = `<rss><channel>${issue('Grants Radar LATAM - 28 de diciembre de 2026', 'Mon, 28 Dec 2026 14:02:31 GMT', [
    '<h2>Convocatorias</h2>',
    entry('Fondo Uno 2027 (cierra el 14 de enero de 2027)', li('Monto', 'hasta US$10,000. Sin equity') + li('Cierre', '14 de enero de 2027. Resultados el 1 de marzo de 2027.') + link('https://uno.example.org/apply?a=1&amp;b=2')),
    entry('Fondo Dos (cierra el martes, 5 de enero)', li('Monto', 'no publicado') + li('Cierre', 'martes, 5 de enero') + link('https://dos.example.org/')),
    entry('Fondo Pasado (cierra el 29 de diciembre)', li('Cierre', '29 de diciembre de 2026') + link('https://tres.example.org/')),
    entry('Sin enlace (cierra el 9 de enero)', li('Cierre', '9 de enero')),
    '<h2>Suscríbete</h2><p>Link para aplicar: <a href="https://raisemethod.substack.com/subscribe">x</a></p>',
  ].join(''))}${issue('Your runway is short', 'Wed, 23 Dec 2026 14:00:00 GMT', entry('X (cierra el 9 de enero)', li('Cierre', '9 de enero') + link('https://x.example.org/')))}</channel></rss>`;
  const finds = parseGrantsRadar(xml, new Date('2026-12-30T10:00:00Z'));
  assert.deepEqual(finds.map((f) => [f.title, f.deadline, f.amount]), [['Fondo Uno 2027', '2027-01-14', 'US$10,000'], ['Fondo Dos', '2027-01-05', null]]);
  assert.equal(finds[0].url, 'https://uno.example.org/apply?a=1&b=2');
  assert.match(finds[0].summary, /By Fondo & Red · Where: Chile · Found through Grants Radar LATAM$/);
  assert.deepEqual(parseGrantsRadar('<html>not a feed</html>'), []);
});

test('the checked list in Supabase leads, and the built-in list fills gaps', () => {
  const g = (rank: string, date_checked = '2026-12-30') => ({ ...GRANTS[0], rank, program: `Built ${rank}`, date_checked });
  const r = (id: string, o: Partial<CheckedGrantRow> = {}): CheckedGrantRow => ({
    id, program: `Row ${id}`, funder: 'F', focus: '', amount: '', deadline: 'Rolling', status: 'open', who_can_apply: '', countries: ['Kenya'],
    only_these_countries: true, individuals: '', nigeria: '', decision_time: '', effort: '', topics: null, tip: '', url: 'https://a.org',
    tier: 'C', date_checked: '2026-12-30', hidden: false, ...o });
  const out = mergeCheckedGrants([g('1'), g('2'), g('3'), g('4', '2027-02-01')], [r('1'), r('2', { hidden: true }), r('4'), r('new'), r('bad', { url: 'javascript:1' })]);
  assert.deepEqual(out.map((x) => x.program), ['Row 1', 'Built 3', 'Built 4', 'Row new']);
  assert.deepEqual([out[0].where, out[0].only], [['Kenya'], true]);
  assert.deepEqual(mergeCheckedGrants(GRANTS, []), GRANTS);
});
