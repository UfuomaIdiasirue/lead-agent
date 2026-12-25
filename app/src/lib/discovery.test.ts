import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classify, dateLabel, dedupKeyFor, extractKeywords, filterCandidates,
  filterCandidatesWithStats, isJunkCandidate, isNearDuplicate, normalizeUrl,
  buyerQuality, opportunityQuality, planQueries, recencyCutoff, recencyPoints, relevancePoints, scoreCandidate,
  stemWord, titleSimilarity, type Candidate,
} from './discovery';

const NOW = new Date('2026-12-22T12:00:00Z');

function cand(partial: Partial<Candidate>): Candidate {
  return {
    sourceKey: 'hn_algolia', name: 'Test Person', kind: 'person',
    title: 'Looking for MCP agent tools', quote: 'We are looking for an MCP agent tool with security checks.',
    url: 'https://news.ycombinator.com/item?id=1',
    publishedAt: '2026-12-21T12:00:00Z', ...partial,
  };
}

test('extractKeywords drops stopwords, goal words first then business keywords', () => {
  const kws = extractKeywords('developers asking for MCP agent security tools', ['checkpoint']);
  assert.equal(kws[0], 'mcp'); assert.ok(kws.includes('checkpoint'));
  assert.ok(kws.includes('mcp') && kws.includes('agent'));
  assert.ok(!kws.includes('asking') && !kws.includes('tools'));
});

test('planQueries builds capped intent queries and keeps sources', () => {
  const plan = planQueries({ goal: 'developers asking for MCP agent tools', mode: 'users', geography: 'Nigeria' });
  assert.ok(plan.queries.length >= 3 && plan.queries.length <= 16);
  assert.ok(plan.queries.some((q) => q.includes('looking for')));
  assert.ok(plan.queries.some((q) => q.includes('Nigeria')));
  assert.equal(plan.sources.length, 13);
});

test('scoring: explicit fresh request scores high with reasons', () => {
  const plan = planQueries({ goal: 'MCP agent security', mode: 'users' });
  const score = scoreCandidate(cand({}), plan, NOW);
  assert.ok(score.total >= 60, `total ${score.total}`);
  assert.equal(score.intent, 25);
  assert.equal(score.recency, 15);
  assert.ok(score.reasons.length >= 3);
  assert.equal(classify(cand({}), score, 'users'), 'active_buyer');
});

test('scoring: old irrelevant mention scores low, unknown date labelled', () => {
  const plan = planQueries({ goal: 'MCP agent security', mode: 'users' });
  const old = cand({ title: 'Random post', quote: 'An agent did a thing once.', publishedAt: null });
  const score = scoreCandidate(old, plan, NOW);
  assert.ok(score.total < 45);
  assert.ok(score.reasons.some((r) => r.includes('date unknown')));
});

test('dedup: tracking params and www collapse to one key', () => {
  assert.equal(
    normalizeUrl('https://www.example.com/post/?utm_source=x&id=2#top'),
    'https://example.com/post?id=2',
  );
  const a = cand({ url: 'https://example.com/a?utm_medium=email' });
  const b = cand({ url: 'https://www.example.com/a/' });
  assert.equal(dedupKeyFor(a), dedupKeyFor(b));
});

test('filterCandidates dedups, requires evidence + relevance, sorts by score', () => {
  const plan = planQueries({ goal: 'MCP agent security', mode: 'users' });
  const kept = filterCandidates([
    cand({}),
    cand({ url: 'https://news.ycombinator.com/item?id=1&utm_source=x' }),
    cand({ url: 'https://example.com/2', quote: '' }),
    cand({ url: 'https://example.com/3', title: 'Cooking', quote: 'Best jollof recipe ever.' }),
  ], plan, NOW);
  assert.equal(kept.length, 1);
});

test('vague goal "get users iin usa": geography extracted, tooVague, no junk queries', () => {
  const plan = planQueries({ goal: 'get users iin usa', mode: 'users', businessKeywords: [] });
  assert.equal(plan.geography, 'United States');
  assert.equal(plan.tooVague, true);
  assert.equal(plan.queries.length, 0);
  assert.ok(plan.warnings.some((w) => w.includes('no topic')));
  const withBiz = planQueries({ goal: 'get users iin usa', mode: 'users', businessKeywords: ['staff wellbeing', 'burnout'] });
  assert.equal(withBiz.tooVague, false);
  assert.ok(withBiz.queries[0].includes('staff wellbeing'));
  assert.ok(withBiz.queries.some((q) => q.includes('United States')));
});

test('weak matches surface instead of silent zero, labelled weak', () => {
  const plan = planQueries({ goal: 'MCP agent security checkpoint', mode: 'partners' });
  const weakOnly = [cand({ title: 'Agent chat', quote: 'My agent replied slowly today.', url: 'https://example.com/weak1' })];
  const out = filterCandidates(weakOnly, plan, NOW);
  assert.equal(out.length, 1);
  assert.equal(out[0].score.weak, true);
});

test('recency: old kept+labelled by default, newer ranks first; explicit window drops old', () => {
  const plan = planQueries({ goal: 'developers asking for MCP agent tools', mode: 'users' });
  assert.equal(plan.recency, 'any');
  const old = cand({ url: 'https://example.com/old', publishedAt: '2021-03-01T00:00:00Z' });
  const fresh = cand({ url: 'https://example.com/new', publishedAt: '2026-12-20T00:00:00Z' });
  const stats = filterCandidatesWithStats([old, fresh], plan, NOW);
  assert.equal(stats.kept.length, 2);
  assert.equal(stats.kept[0].candidate.url, 'https://example.com/new');
  assert.equal(stats.oldKept, 1);
  assert.match(dateLabel(old.publishedAt, NOW), /OLD \(2021\)/);
  assert.equal(dateLabel(null, NOW), 'Date unknown');
  const strict = planQueries({ goal: 'developers asking for MCP agent tools', mode: 'users', recency: '90d' });
  const dropped = filterCandidatesWithStats([old, fresh], strict, NOW);
  assert.equal(dropped.droppedOld, 1);
  assert.equal(dropped.kept.length, 1);
  assert.ok(recencyCutoff('12mo', NOW));
  assert.equal(recencyCutoff('any', NOW), null);
});

test('competitor reviews mode: complaint queries + classification', () => {
  const plan = planQueries({ goal: 'users unhappy with Acme bad reviews', mode: 'competitor_reviews' });
  assert.ok(plan.queries.some((q) => /unhappy with|switching from/.test(q)));
  const c = cand({ title: 'Unhappy with Acme', quote: 'Frustrated with Acme, switching from it, looking for MCP agent alternative.' });
  const score = scoreCandidate(c, plan, NOW);
  assert.equal(classify(c, score, 'competitor_reviews'), 'active_buyer');
});

test('grants/credits plan searches everywhere: companies, directories, X', () => {
  const plan = planQueries({ goal: 'open source AI search tool', mode: 'grants' });
  assert.ok(plan.queries.some((q) => q.includes('site:x.com')), plan.queries.join(' | '));
  assert.ok(plan.queries.some((q) => q.includes('site:f6s.com')));
  assert.ok(plan.queries.some((q) => q.includes('startupscredits.com')));
  assert.ok(plan.queries.some((q) => /for open source/.test(q)));
  assert.ok(plan.queries.some((q) => /eligibility countries individual company NGO/.test(q)));
  assert.ok(plan.queries.length <= 16);
  const credits = planQueries({ goal: 'AI search startup', mode: 'credits' });
  assert.ok(credits.queries.some((q) => q.includes('site:x.com')));
});

test('exact site: goal is kept verbatim, keywords stay clean', () => {
  const plan = planQueries({ goal: 'site:exa.ai grant credits open source apply', mode: 'grants' });
  assert.equal(plan.queries[0], 'site:exa.ai grant credits open source apply');
  assert.ok(!plan.keywords.some((k) => k.includes('site') || k.includes('exa.ai')));
});

test('grant page with one topic match + grant words is kept (Exa case)', () => {
  const plan = planQueries({ goal: 'open source AI search tool', mode: 'grants' });
  const exa = cand({
    name: 'exa.ai', title: 'Exa for Open Source',
    quote: 'Cash grants and Exa credits for open-source projects. Check eligibility and apply.',
    url: 'https://exa.ai/oss',
  });
  const kept = filterCandidates([exa], plan, NOW);
  assert.equal(kept.length, 1);
  assert.equal(classify(exa, kept[0].score, 'grants'), 'grant');
});

test('stemming: word forms match, lookalikes do not', () => {
  assert.equal(stemWord('managers'), stemWord('managing'));
  assert.equal(stemWord('hiring'), stemWord('hired'));
  assert.equal(stemWord('hiring'), stemWord('hire'));
  assert.equal(stemWord('companies'), stemWord('company'));
  assert.equal(stemWord('grants'), stemWord('grant'));
  assert.equal(stemWord('running'), stemWord('run'));
  assert.notEqual(stemWord('customers'), stemWord('custom'));
  assert.notEqual(stemWord('career'), stemWord('car'));
  // Stemmed floor: "managing/hired" satisfies keywords manager/hiring.
  const plan = planQueries({ goal: 'HR managers hiring wellbeing', mode: 'partners' });
  const kept = filterCandidates([
    cand({ title: 'People team update', quote: 'Managing HR here, we hired two people and wellbeing is our focus.', url: 'https://example.com/stem' }),
  ], plan, NOW);
  assert.equal(kept.length, 1);
});

test('relevance: title-weighted + exact-phrase bonus', () => {
  const kws = ['mcp', 'agent', 'security'];
  const inTitle = relevancePoints('MCP agent security guide', 'Some text.', kws);
  const inQuote = relevancePoints('Weekly roundup', 'Notes on mcp, agent and security topics.', kws);
  const scatteredTitle = relevancePoints('Security for your agent and mcp setup', 'Some text.', kws);
  assert.equal(inTitle.points, 25);
  assert.ok(inTitle.points > scatteredTitle.points, `${inTitle.points} > ${scatteredTitle.points}`);
  assert.ok(scatteredTitle.points > inQuote.points, `${scatteredTitle.points} > ${inQuote.points}`);
  assert.deepEqual(inTitle.titleMatched, kws);
  assert.deepEqual(inQuote.titleMatched, []);
});

test('recency buckets: unknown below dated-fresh, future clamped', () => {
  assert.equal(recencyPoints('2026-12-22T00:00:00Z', NOW), 15);
  assert.ok(recencyPoints(null, NOW) < recencyPoints('2026-12-12T12:00:00Z', NOW)); // unknown < 10d old
  assert.ok(recencyPoints(null, NOW) < recencyPoints('2026-10-23T12:00:00Z', NOW)); // unknown < 60d old
  assert.ok(recencyPoints(null, NOW) > recencyPoints('2024-01-01T00:00:00Z', NOW)); // unknown > old
  assert.equal(recencyPoints('2027-06-01T00:00:00Z', NOW), recencyPoints(null, NOW)); // far future = unknown
  assert.equal(recencyPoints('2026-12-23T12:00:00Z', NOW), 15); // 1d future = timezone/scheduled, clamped
  assert.match(dateLabel('2027-06-01T00:00:00Z', NOW), /future date/);
  // Finer buckets are strictly ordered.
  const ages = [0, 2, 5, 10, 20, 45, 75, 120, 200, 300, 500, 900];
  const pts = ages.map((d) => recencyPoints(new Date(NOW.getTime() - d * 86_400_000).toISOString(), NOW));
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i] <= pts[i - 1], `${ages[i]}d ${pts[i]} <= ${pts[i - 1]}`);
  assert.ok(new Set(pts).size >= 8, `buckets ${pts.join(',')}`);
});

test('unknown date ranks below dated fresh with identical text', () => {
  const plan = planQueries({ goal: 'MCP agent security', mode: 'users' });
  const kept = filterCandidates([
    cand({ url: 'https://a.example.com/undated', title: 'MCP agent security help wanted', quote: 'We are looking for MCP agent security advice from founders.', publishedAt: null }),
    cand({ url: 'https://b.example.com/fresh', title: 'MCP agent security question', quote: 'We are looking for MCP agent security advice from founders today.', publishedAt: '2026-12-20T12:00:00Z' }),
  ], plan, NOW);
  assert.equal(kept.length, 2);
  assert.equal(kept[0].candidate.url, 'https://b.example.com/fresh');
});

test('junk filter drops scams, keeps genuine posts', () => {
  assert.ok(isJunkCandidate('MCP agent security', 'Crypto giveaway! Double your bitcoin, send 1 btc get 2 back. MCP agent security.', 'https://spam.example.com'));
  assert.ok(isJunkCandidate('Buy followers cheap', 'Buy instagram followers and likes for your MCP agent security page.', 'https://spam.example.com/2'));
  assert.ok(!isJunkCandidate('Casino software security', 'We build security tooling for casino operators and need an MCP agent review.', 'https://example.com/casino'));
  const plan = planQueries({ goal: 'MCP agent security', mode: 'users' });
  const stats = filterCandidatesWithStats([
    cand({}),
    cand({ url: 'https://spam.example.com/x', title: 'MCP agent security giveaway', quote: 'Crypto giveaway: double your bitcoin today, MCP agent security fans!' }),
  ], plan, NOW);
  assert.equal(stats.kept.length, 1);
  assert.equal(stats.droppedJunk, 1);
});

test('near-duplicate titles dedup syndicated copies, keep distinct posts', () => {
  const a = { title: 'Acme launches staff wellbeing tool for remote teams', quote: 'Acme today launched a staff wellbeing tool for remote teams with burnout alerts.', url: 'https://news-a.example.com/story', publishedAt: '2026-12-20T00:00:00Z' };
  const b = { title: 'Acme launches staff wellbeing tool for remote teams!', quote: 'Acme today launched a staff wellbeing tool for remote teams with burnout alerts included.', url: 'https://news-b.example.com/story', publishedAt: '2026-12-21T00:00:00Z' };
  assert.ok(titleSimilarity(a.title, b.title) >= 0.9);
  assert.ok(isNearDuplicate(a, b));
  // Same generic job title, different descriptions: both are real posts.
  const job1 = { title: 'Customer Support Specialist', quote: 'Support our Shopify merchants by email from Lagos, Zendesk experience needed.', url: 'https://jobs.example.com/1', publishedAt: '2026-12-20T00:00:00Z' };
  const job2 = { title: 'Customer Support Specialist', quote: 'Phone support for banking customers in Toronto, French required, night shifts.', url: 'https://jobs.example.com/2', publishedAt: '2026-12-20T00:00:00Z' };
  assert.ok(!isNearDuplicate(job1, job2));
  // Same title a year apart is a new edition: kept, old labelled below.
  const oldEdition = { ...a, url: 'https://news-a.example.com/old', publishedAt: '2024-12-20T00:00:00Z' };
  assert.ok(!isNearDuplicate(a, oldEdition));
  const plan = planQueries({ goal: 'staff wellbeing burnout', mode: 'partners' });
  const kept = filterCandidates([
    cand({ ...a, name: 'news-a.example.com' }),
    cand({ ...b, name: 'news-b.example.com' }),
  ], plan, NOW);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].candidate.url, 'https://news-b.example.com/story'); // newer copy kept
});

test('query order: exact phrase, intent, geography, current year first', () => {
  const plan = planQueries({ goal: 'HR managers staff wellbeing burnout', mode: 'users', geography: 'Nigeria', now: NOW });
  assert.ok(plan.queries.length <= 16);
  assert.ok(plan.queries[0].includes('looking for')); // want-intent first
  assert.ok(plan.queries[0].includes('Nigeria')); // geography in first query
  assert.ok(plan.queries.some((q) => q.includes('no system'))); // no-system angle
  assert.ok(plan.queries.some((q) => q.includes('unhappy'))); // unhappy-seeking-better angle
  // Server runs only the first 3, browser sources the first 2: best first.
  const grants = planQueries({ goal: 'open source AI search', mode: 'grants', now: NOW });
  assert.ok(grants.queries[0].includes('2026') && grants.queries[0].includes('applications open'));
});

test('geography aliases: Lagos counts for Nigeria, bulk is not UK', () => {
  const plan = planQueries({ goal: 'staff wellbeing burnout', mode: 'users', geography: 'Nigeria' });
  const lagos = scoreCandidate(cand({ title: 'Staff wellbeing', quote: 'Our Lagos team struggles with burnout.', location: null }), plan, NOW);
  assert.equal(lagos.geography, 10);
  const ukPlan = planQueries({ goal: 'staff wellbeing burnout', mode: 'users', geography: 'United Kingdom' });
  const bulk = scoreCandidate(cand({ title: 'Staff wellbeing', quote: 'Bulk buying guide to fight burnout.', location: null }), ukPlan, NOW);
  assert.equal(bulk.geography, 2);
});


test('buyer quality rejects articles/vendors/review pages, keeps people asking', () => {
  const article = cand({ title: 'Top 10 employee burnout tools guide', quote: 'Our platform helps companies. Book a demo.', url: 'https://vendor.example/blog/burnout' });
  assert.equal(buyerQuality(article, 'customers').reject, true);
  const review = cand({ title: 'Acme reviews', quote: 'Users rate Acme 4 stars for wellbeing.', url: 'https://www.g2.com/products/acme/reviews' });
  assert.equal(buyerQuality(review, 'competitor_reviews').reject, true);
  const buyer = cand({ title: 'HR manager looking for burnout help', quote: 'We need recommendations. Our team is struggling with employee burnout. Contact hr@acme.example', url: 'https://www.linkedin.com/posts/acme-burnout' });
  assert.equal(buyerQuality(buyer, 'customers').reject, false);
  const plan = planQueries({ goal: 'employee burnout wellbeing HR managers', mode: 'customers', geography: 'Nigeria' });
  assert.match(plan.queries[0], /looking for/);
  assert.ok(plan.queries.some((q) => /linkedin\.com/.test(q)));
  const kept = filterCandidates([article, review, buyer], plan, NOW);
  assert.deepEqual(kept.map((k) => k.candidate.url), [buyer.url]);
});

test('every search searches everywhere: Wellfound YC Fortune Reddit X Facebook universities embassies directories', () => {
  for (const mode of ['customers', 'grants', 'jobs', 'ngos']) {
    const plan = planQueries({ goal: 'employee burnout wellbeing', mode, geography: 'Nigeria', now: NOW });
    const all = plan.queries.join(' | ');
    for (const needle of ['wellfound.com', 'ycombinator.com', 'fortune.com', 'reddit.com', 'x.com', 'facebook.com', 'instagram.com', 'tiktok.com', 'youtube.com', '.edu', 'embassy', '.gov', 'clutch.co', 'greenhouse.io']) {
      assert.ok(all.includes(needle), `${mode} missing ${needle}: ${all}`);
    }
    assert.ok(plan.queries.length <= 16);
  }
});

test('buyer gate: want / no-system / unhappy-better keep; already-has, vendor, hiring-only reject', () => {
  const has = cand({ title: 'We created a burnout system', quote: 'We built our wellbeing programme for staff. Our system helps teams.', url: 'https://example.com/post' });
  assert.equal(buyerQuality(has, 'customers').reject, true);
  assert.equal(buyerQuality(has, 'customers').signal, 'already_has');
  const unhappy = cand({ title: 'Food vendor is bad', quote: 'I bought food from them, their food is bad. Can I get a better food vendor? Recommendations please.', url: 'https://reddit.com/r/x/1' });
  assert.equal(buyerQuality(unhappy, 'customers').reject, false);
  assert.equal(buyerQuality(unhappy, 'customers').label, 'Unhappy — wants better');
  const noSys = cand({ title: 'HR team manual work', quote: 'We don\'t have a system for staff wellbeing. Doing it manually with spreadsheets.', url: 'https://example.com/a' });
  assert.equal(buyerQuality(noSys, 'customers').signal, 'no_system');
  const hiringOnly = cand({ title: 'Acme hiring, raised funding', quote: 'Acme is hiring and expanding after a funding round. Founder, contact page.', url: 'https://example.com/news-acme' });
  assert.equal(buyerQuality(hiringOnly, 'customers').reject, true);
  const painTrigger = cand({ title: 'Burnout rising as team grows', quote: 'Staff burnout and turnover are rising while we are hiring 50 people and returning to office.', url: 'https://example.com/b' });
  assert.equal(buyerQuality(painTrigger, 'customers').signal, 'pain_trigger');
});

test('opportunity gate: grants/credits/jobs need apply route, closed and scams rejected', async () => {
  const { opportunityQuality } = await import('./discovery');
  assert.equal(opportunityQuality({ title: 'Grant call', quote: 'Applications open. Eligibility: NGOs. Deadline 2027-01-01. Apply now.', url: 'https://example.org/grant' }, 'grants').reject, false);
  assert.equal(opportunityQuality({ title: 'Grant news', quote: 'A foundation announced a grant last year.', url: 'https://example.org/news/grant' }, 'grants').reject, true);
  assert.equal(opportunityQuality({ title: 'Credits', quote: 'Applications closed. Paused.', url: 'https://example.org/credits' }, 'credits').reject, true);
  assert.equal(opportunityQuality({ title: 'Remote role', quote: 'Hiring remote copywriter. Apply now. Salary stated.', url: 'https://example.org/jobs/1' }, 'jobs').reject, false);
  assert.equal(opportunityQuality({ title: 'Job', quote: 'Pay a fee to apply. Guaranteed income.', url: 'https://example.org/jobs/2' }, 'jobs').reject, true);
  const jobPlan = planQueries({ goal: 'copywriter social media', mode: 'jobs', now: NOW });
  assert.match(jobPlan.queries.join(' '), /apply/);
  const grantPlan = planQueries({ goal: 'AI safety', mode: 'grants', now: NOW });
  assert.match(grantPlan.queries.join(' '), /eligibility/);
});

test('buyer gate adversarial: vendor/article/negation/job-seeker/users-mode leaks rejected', () => {
  const vendor = cand({ title: 'Looking for employee burnout tools?', quote: 'Our platform helps teams. Book a demo. Trusted by HR leaders.', url: 'https://vendor.example/product' });
  assert.equal(buyerQuality(vendor, 'customers').reject, true);
  assert.equal(buyerQuality(vendor, 'users').reject, true);
  const article = cand({ title: 'Why HR managers are looking for wellbeing tools', quote: 'Companies need recommendations for staff wellbeing.', url: 'https://news.example/blog/wellbeing' });
  assert.equal(buyerQuality(article, 'customers').reject, true);
  const neg = cand({ title: 'Wellbeing update', quote: 'We do not need a wellbeing tool and are not looking for a provider.', url: 'https://example.com/update' });
  assert.equal(buyerQuality(neg, 'customers').reject, true);
  const seeker = cand({ title: 'HR specialist', quote: 'I need a job in employee wellbeing. Looking for remote HR roles.', url: 'https://example.com/profile' });
  assert.equal(buyerQuality(seeker, 'customers').reject, true);
  const posting = cand({ title: 'Hiring: HR Manager', quote: 'We need an HR manager. Our team is struggling with burnout and turnover. Apply now. Salary and responsibilities listed.', url: 'https://example.com/jobs/hr' });
  assert.equal(buyerQuality(posting, 'customers').reject, true);
  const template = cand({ title: 'Wellbeing spreadsheet template', quote: 'Download our spreadsheet to track staff wellbeing.', url: 'https://example.com/template' });
  assert.equal(buyerQuality(template, 'customers').reject, true);
  const generic = cand({ title: 'Burnout rising', quote: 'Employee stress and burnout are rising as hybrid companies return to office, a report says.', url: 'https://news.example/story' });
  assert.equal(buyerQuality(generic, 'customers').reject, true);
  const plan = planQueries({ goal: 'employee burnout wellbeing HR managers', mode: 'customers', geography: 'Nigeria' });
  assert.ok(plan.queries.slice(0, 6).some((q) => /request for proposals/.test(q)), 'RFP query in first 6');
  assert.ok(plan.queries.slice(0, 6).some((q) => /reddit\.com/.test(q)), 'social query in first 6');
});

test('goal-first keywords: explicit crypto goal beats business keywords', () => {
  const plan = planQueries({ goal: 'crypto wallet grants deadline', mode: 'grants', businessKeywords: ['staff wellbeing','employee burnout','hr software','mental health','people ops','retention','wellbeing programme'] });
  assert.ok(plan.keywords.slice(0,3).join(' ').includes('crypto'));
  assert.ok(plan.queries[0].includes('crypto'));
});
test('buyer gate rejects vendor case study and reported need, partners vendor too', () => {
  assert.equal(buyerQuality({title:'Acme wellbeing for modern teams',quote:'"We need happier staff," says an HR director. Acme delivers. Start free today.',url:'https://acme.example/customers/x'},'customers').reject,true);
  assert.equal(buyerQuality({title:'Top wellbeing platforms',quote:'Our platform. Book a demo',url:'https://x.example/'},'partners').reject,true);
  assert.equal(opportunityQuality({title:'Grant',quote:'Deadline January 31, 2020. Apply now. Eligibility NGOs.',url:'https://x.example/grant'},'grants').reject,true);
  assert.equal(opportunityQuality({title:'Grant',quote:'Applications are now closed. Eligibility NGOs.',url:'https://x.example/grant'},'grants').reject,true);
});
