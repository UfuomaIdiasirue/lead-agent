/**
 * One deduped lead dataset for every count.
 *
 * Home, Leads, Pipeline, Revenue and the daily brief must never disagree
 * because one page counted raw rows, another hid duplicates, and a third
 * used a different "hot" rule. Everything display-time goes through here:
 * dedupe once, gate once, count once.
 */
import { dedupeLeads, isFundingOpportunity } from './cardFormats';
import { categoryCounts, salesGate, salesView, type LeadCategory, type SalesGate, type SalesView } from './salesFocus';
import type { Evidence, Lead } from './types';

export interface LeadDataset {
  /** Deduped leads, order of first appearance (highest-scored copy kept). */
  leads: Lead[];
  duplicatesHidden: number;
  views: Map<string, SalesView>;
  gates: Map<string, SalesGate>;
  /** Deduped total — the only lead total any page may show. */
  total: number;
  /** Canonical hot: gated Hot with real intent (or replied), not a customer. */
  hotCount: number;
  hotLeads: Lead[];
  categories: Record<LeadCategory, number>;
}

export function buildLeadDataset(
  rawLeads: Lead[],
  evidence: Record<string, Evidence[]> = {},
  offer = '',
  searchModes: Record<string, string | null | undefined> = {},
  now = new Date(),
): LeadDataset {
  const leads = dedupeLeads(rawLeads, evidence);
  const views = new Map<string, SalesView>();
  const gates = new Map<string, SalesGate>();
  for (const lead of leads) {
    const ev = evidence[lead.id] ?? [];
    const mode = searchModes[lead.id];
    let view = salesView(lead, ev, offer, now, mode);
    let gate = salesGate(lead, ev, offer, now, mode);
    // Funding chances are never sales leads, whatever an older search
    // filed them under — same override Leads has always shown.
    if (isFundingOpportunity(lead, ev) && view.category !== 'grants') {
      view = {
        ...view, category: 'grants', heat: 'Cold',
        salesScore: Math.min(view.salesScore, 25),
        reasons: [...view.reasons, 'Funding opportunity — belongs in Grants, not Sales'],
      };
      gate = { ...gate, eligible: false, hot: false, category: 'grants', view };
    }
    views.set(lead.id, view);
    gates.set(lead.id, gate);
  }
  const hotLeads = leads
    .filter((l) => l.stage !== 'customer' && l.stage !== 'not_interested' && gates.get(l.id)?.hot)
    .sort((a, b) => (views.get(b.id)?.salesScore ?? 0) - (views.get(a.id)?.salesScore ?? 0));
  return {
    leads,
    duplicatesHidden: rawLeads.length - leads.length,
    views,
    gates,
    total: leads.length,
    hotCount: hotLeads.length,
    hotLeads,
    categories: categoryCounts([...views.values()]),
  };
}

/** Deduped total only (workspace lists, master totals). */
export const dedupedLeadCount = (
  leads: Lead[], evidence: Record<string, Evidence[]> = {},
): number => dedupeLeads(leads, evidence).length;
