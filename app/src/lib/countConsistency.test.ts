import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLeadDataset, dedupedLeadCount } from './leadDataset';
import { buildDailyBrief } from './dailyBrief';
import { evolveSuggestions } from './evolve';
import { plainSourceName, sourceRoi } from './growth';
import { hotLeads, hotLeadsPage } from './revenue';
import type { Evidence, Lead } from './types';

const lead = (patch: Partial<Lead>): Lead => ({
  id: '1', workspace_id: 'w', business_id: null, kind: 'organisation', name: 'Acme HR',
  website_url: 'https://acme.example', domain: 'acme.example', country: null, industry: null,
  classification: 'active_buyer', stage: 'new', score: 90, score_breakdown: {}, dedup_key: null,
  metadata: { title: 'We are looking for an employee wellbeing tool, budget ready' },
  source_keys: ['exa'], first_seen_at: '2026-12-30T00:00:00Z', last_seen_at: '2026-12-30T00:00:00Z',
  created_at: '2026-12-30T00:00:00Z', updated_at: '2026-12-30T00:00:00Z', ...patch,
});
const ev = (leadId: string, quote: string): Evidence => ({
  id: `e-${leadId}`, workspace_id: 'w', lead_id: leadId, source_key: 'exa',
  url: 'https://acme.example/post', title: 'Post', quote, published_at: '2026-12-30T00:00:00Z',
  created_at: '2026-12-30T00:00:00Z',
} as Evidence);
const intent = 'We are looking for an employee wellbeing tool. Please recommend one, budget ready.';
const now = new Date('2026-12-31T08:00:00Z');

test('one deduped dataset: duplicates hidden once, total and hot agree everywhere', () => {
  const leads: Lead[] = [];
  const evidence: Record<string, Evidence[]> = {};
  // 7 real hot buyers, each saved twice under a retitled duplicate row.
  for (let i = 0; i < 7; i++) {
    leads.push(lead({ id: `hot-${i}`, name: `Buyer ${i} HR team`, website_url: `https://buyer${i}.example`, domain: `buyer${i}.example` }));
    leads.push(lead({ id: `dup-${i}`, name: `Buyer ${i} HR team`, website_url: `https://buyer${i}.example`, domain: `buyer${i}.example`, score: 80 }));
    evidence[`hot-${i}`] = [ev(`hot-${i}`, intent)];
    evidence[`dup-${i}`] = [ev(`dup-${i}`, intent)];
  }
  // Raw-score 95 with no intent: Evolve used to call this hot, Leads did not.
  leads.push(lead({ id: 'no-intent', name: 'Quiet Co', website_url: 'https://quiet.example', domain: 'quiet.example', score: 95, metadata: {} }));
  evidence['no-intent'] = [ev('no-intent', 'Quiet Co has offices and a team page.')];

  const dataset = buildLeadDataset(leads, evidence, 'employee wellbeing', {}, now);
  assert.equal(dataset.total, 8);
  assert.equal(dataset.duplicatesHidden, 7);
  assert.equal(dataset.hotCount, 7);
  assert.equal(dedupedLeadCount(leads, evidence), 8);

  // Daily brief: headline counts all 7 hot, list shows first five.
  const brief = buildDailyBrief({ leads, evidence, offer: 'employee wellbeing', signals: [], deadlines: [], today: now });
  assert.equal(brief.hotTotal, 7);
  assert.equal(brief.hot.length, 5);
  assert.match(brief.headline, /^7 hot leads/);
  assert.match(brief.copyText, /2 more hot leads/);

  // Evolve and Revenue use the same hot count.
  const suggestions = evolveSuggestions({
    leads: dataset.leads, hotCount: dataset.hotCount, signals: [],
    feedback: { relevant: 0, notRelevant: 0, wrongAudience: 0 }, searchesRun: 3,
  });
  assert.ok(suggestions.some((x) => x.title === 'Work 7 hot leads before searching more'));
  assert.equal(hotLeads(leads, now, 10, 'employee wellbeing', evidence).length, 7);
});

test('Revenue hot heading uses full count when list is capped at ten', () => {
  const leads: Lead[] = [];
  const evidence: Record<string, Evidence[]> = {};
  for (let i = 0; i < 12; i++) {
    leads.push(lead({ id: `hot12-${i}`, name: `Buyer ${i} HR team`, website_url: `https://buyer12-${i}.example`, domain: `buyer12-${i}.example` }));
    evidence[`hot12-${i}`] = [ev(`hot12-${i}`, intent)];
  }
  const page = hotLeadsPage(leads, now, 10, 'employee wellbeing', evidence);
  assert.equal(page.total, 12);
  assert.equal(page.shown.length, 10);
  assert.equal(page.showingLabel, 'Showing first 10 of 12.');
});

test('source aliases merge: one Web search row, lead and revenue counted once', () => {
  const leads = [
    lead({ id: 'a', source_keys: ['exa', 'brave'], stage: 'customer',
      metadata: { conversion: { type: 'company', value: 100, currency: 'USD', at: '' } } }),
    lead({ id: 'b', name: 'Beta', source_keys: ['exa_mcp'] }),
    lead({ id: 'c', name: 'Gamma', source_keys: ['brave_search'] }),
    lead({ id: 'd', name: 'Delta', source_keys: ['hn'] }),
    lead({ id: 'e', name: 'Epsilon', source_keys: ['hn_algolia'] }),
  ];
  const roi = sourceRoi(leads);
  const web = roi.filter((r) => r.source === 'Web search');
  assert.equal(web.length, 1);
  assert.equal(web[0].leads, 3);
  assert.equal(web[0].customers, 1);
  assert.equal(web[0].revenue, 100);
  assert.equal(roi.filter((r) => r.source === 'Hacker News').length, 1);
  assert.equal(roi.find((r) => r.source === 'Hacker News')?.leads, 2);
  assert.equal(plainSourceName('exa_mcp'), 'Web search');
  assert.equal(plainSourceName('Web search'), 'Web search');
});
