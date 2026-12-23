/**
 * Pure server-discovery helpers (no Supabase import) — unit-testable.
 * Used by serverDiscovery.ts client and the Searches UI.
 */
import type { RunSummary } from './runDiscovery';

export interface ServerStatus {
  deployed: boolean;
  connectors: { brave: boolean; exa: boolean; 'exa-mcp': boolean; reddit: boolean; scheduled: boolean };
  message: string | null;
}

/** Pure: does this invoke error mean "function not deployed yet"? */
export function classifyInvokeError(message: string, status?: number): 'not-deployed' | 'unreachable' | 'other' {
  const m = message.toLowerCase();
  if (status === 404 || m.includes('not found') || m.includes('function not found')
    || m.includes('requested function was not found')) return 'not-deployed';
  if (m.includes('failed to fetch') || m.includes('network') || m.includes('fetcherror')
    || m.includes('functionsfetcherror')) return 'unreachable';
  return 'other';
}

export function parseServerStatus(data: unknown): ServerStatus | null {
  const d = data as { deployed?: unknown; connectors?: Record<string, unknown> } | null;
  if (!d || d.deployed !== true || !d.connectors) return null;
  return {
    deployed: true,
    connectors: {
      brave: d.connectors.brave === true,
      exa: d.connectors.exa === true,
      'exa-mcp': d.connectors['exa-mcp'] === true,
      reddit: d.connectors.reddit === true,
      scheduled: d.connectors.scheduled === true,
    },
    message: null,
  };
}

/** Pure: validate/normalise the summary the function returns. */
export function parseRunSummary(data: unknown): RunSummary | null {
  const s = (data as { summary?: Record<string, unknown> } | null)?.summary;
  if (!s || typeof s.runId !== 'string') return null;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const perSource: RunSummary['perSource'] = {};
  if (s.perSource && typeof s.perSource === 'object') {
    for (const [k, v] of Object.entries(s.perSource as Record<string, { found?: unknown; error?: unknown }>)) {
      perSource[k] = {
        found: num(v?.found),
        error: typeof v?.error === 'string' ? v.error : null,
      };
    }
  }
  return {
    runId: s.runId,
    status: s.status === 'failed' ? 'failed' : s.status === 'partial' ? 'partial' : 'done',
    found: num(s.found), kept: num(s.kept),
    newLeads: num(s.newLeads), updatedLeads: num(s.updatedLeads),
    saveErrors: num(s.saveErrors), weakLeads: num(s.weakLeads),
    droppedOld: num(s.droppedOld), oldKept: num(s.oldKept),
    firstSaveError: typeof s.firstSaveError === 'string' ? s.firstSaveError : null,
    perSource,
  };
}

