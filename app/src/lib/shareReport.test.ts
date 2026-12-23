import assert from 'node:assert/strict';
import test from 'node:test';
import { analyserShareSummary, growthShareSummary, shareHtml } from './shareReport.ts';
test('share summaries are privacy-safe and honest', () => {
  const s = analyserShareSummary({ url: 'https://example.com', analysedAt: '2026-12-23T00:00:00Z', score: 80, categories: [{ category: 'SEO basics', score: 90 }], actions: [] } as never);
  assert.match(s, /not a ranking/); assert.doesNotMatch(s, /workspace|@|user_id/i);
  assert.match(growthShareSummary({ business: 'Acme', users: 3, companies: 1, revenue: 50, currency: 'USD' }), /targets are set by the owner/);
  assert.match(shareHtml('Report', '<script>'), /&lt;script&gt;/);
});
