import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canCopy, canMarkSent, dailyCounts, draftExportRows, generateDraft,
  liveDraftsForLead,
} from './outreach';
import { isDoNotContact } from './s4';

const base = {
  leadName: 'Acme HR thread',
  evidenceQuote: 'We are struggling with staff burnout and need better tools',
  evidenceUrl: 'https://example.com/post',
  businessName: 'BestieConnect',
  businessDescription: 'Team wellbeing and workload visibility for managers.',
  keywords: ['staff wellbeing', 'burnout'],
  senderName: 'Ufuoma',
};

test('email draft uses only evidence/business/sender, placeholder + opt-out', () => {
  const d = generateDraft({ ...base, tone: 'friendly', channel: 'email' });
  assert.match(d.subject ?? '', /BestieConnect/);
  assert.match(d.body, /\[Name\]/);
  assert.match(d.body, /staff burnout/);
  assert.match(d.body, /Ufuoma/);
  assert.match(d.body, /no thanks/);
  assert.doesNotMatch(d.body, /\d+%|guarantee|customers|revenue/i);
});

test('DM short variant has no subject, still opt-out', () => {
  const d = generateDraft({ ...base, tone: 'short', channel: 'other_manual' });
  assert.equal(d.subject, null);
  assert.match(d.body, /will not follow up/);
});

test('missing facts become placeholders, never invented', () => {
  const d = generateDraft({ leadName: 'X', tone: 'professional', channel: 'email' });
  assert.match(d.body, /\[Your name\]/);
  assert.match(d.body, /\[Your business\]/);
});

test('do-not-contact blocks by name/domain/url', () => {
  const lead = { name: 'Acme', domain: 'acme.com', website_url: 'https://acme.com/about' };
  assert.equal(isDoNotContact(lead, [{ match_type: 'name', value: 'acme' }]), true);
  assert.equal(isDoNotContact(lead, [{ match_type: 'domain', value: 'acme.com' }]), true);
  assert.equal(isDoNotContact(lead, [{ match_type: 'url', value: 'https://acme.com' }]), true);
  assert.equal(isDoNotContact(lead, [{ match_type: 'name', value: 'Other' }]), false);
});

test('approval gates copy/mark-sent; duplicates + daily warning', () => {
  assert.equal(canCopy('draft'), false);
  assert.equal(canCopy('approved'), true);
  assert.equal(canMarkSent('draft'), false);
  assert.equal(canMarkSent('approved'), true);
  const now = new Date();
  const drafts = Array.from({ length: 10 }, (_, i) => ({
    lead_id: 'l1', status: 'approved' as const,
    created_at: now.toISOString(), approved_at: now.toISOString(), id: i,
  }));
  assert.equal(liveDraftsForLead(drafts, 'l1').length, 10);
  assert.match(dailyCounts(drafts, now).warning ?? '', /spam/);
});

test('export rows label status plainly', () => {
  const rows = draftExportRows([{
    lead_id: 'l1', channel: 'email', status: 'discarded', subject: 'Hi',
    body: 'Body', created_at: '2026-12-23', approved_at: null,
  }], { l1: 'Acme' });
  assert.equal(rows[0].lead, 'Acme');
  assert.equal(rows[0].status, 'Rejected');
});
