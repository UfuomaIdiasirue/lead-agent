/**
 * S1 run engine: plan -> fetch free sources -> filter/dedup -> score ->
 * store leads + evidence + lead_searches under RLS (user's own JWT).
 * Re-running merges into existing leads; it never duplicates them.
 * No outreach is sent or drafted here.
 */
import {
  classify, dedupKeyFor, filterCandidates, signalType,
  type SearchPlan,
} from './discovery';
import { fetchAllSources } from './sources';
import { errorMessage } from './errors';
import { requireSupabase } from './supabase';

export interface RunSummary {
  runId: string;
  status: 'done' | 'partial' | 'failed';
  found: number;
  kept: number;
  newLeads: number;
  updatedLeads: number;
  perSource: Record<string, { found: number; error: string | null }>;
}

export async function runDiscovery(input: {
  workspaceId: string;
  businessId: string | null;
  searchId: string;
  mode: string;
  plan: SearchPlan;
}): Promise<RunSummary> {
  const db = requireSupabase();
  const { workspaceId, businessId, searchId, mode, plan } = input;

  await db.from('searches')
    .update({ status: 'running', plan: plan as unknown as Record<string, unknown> })
    .eq('id', searchId);

  const { data: run, error: runErr } = await db
    .from('search_runs')
    .insert({
      workspace_id: workspaceId, search_id: searchId,
      status: 'running', triggered_by: 'manual',
      started_at: new Date().toISOString(),
    })
    .select('id')
    .single();
  if (runErr || !run) throw new Error(runErr?.message ?? 'Could not start run');
  const runId = run.id as string;

  try {
    const [results, dncRes] = await Promise.all([
      fetchAllSources(plan),
      db.from('do_not_contact').select('match_type, value').eq('workspace_id', workspaceId),
    ]);
    const dnc = (dncRes.data ?? []) as { match_type: string; value: string }[];
    const isBlocked = (name: string, url: string) =>
      dnc.some((d) => {
        const v = d.value.toLowerCase();
        return d.match_type === 'name'
          ? name.toLowerCase() === v
          : url.toLowerCase().includes(v);
      });

    const perSource: RunSummary['perSource'] = {};
    const all = results.flatMap((r) => {
      perSource[r.sourceKey] = { found: r.candidates.length, error: r.error };
      return r.candidates;
    });
    const kept = filterCandidates(all, plan)
      .filter(({ candidate }) => !isBlocked(candidate.name, candidate.url))
      .slice(0, 60);

    let newLeads = 0;
    let updatedLeads = 0;
    for (const { candidate, score } of kept) {
      const dedupKey = dedupKeyFor(candidate);
      const { data: existing } = await db
        .from('leads')
        .select('id, score, source_keys')
        .eq('workspace_id', workspaceId)
        .eq('dedup_key', dedupKey)
        .is('deleted_at', null)
        .maybeSingle();

      let leadId: string;
      let isNew = false;
      if (existing) {
        leadId = existing.id as string;
        const keys = Array.from(
          new Set([...((existing.source_keys as string[]) ?? []), candidate.sourceKey]),
        );
        await db.from('leads').update({
          last_seen_at: new Date().toISOString(),
          score: Math.max(Number(existing.score ?? 0), score.total),
          score_breakdown: score as unknown as Record<string, unknown>,
          source_keys: keys,
        }).eq('id', leadId);
        updatedLeads += 1;
      } else {
        const { data: inserted, error: insErr } = await db
          .from('leads')
          .insert({
            workspace_id: workspaceId,
            business_id: businessId,
            kind: candidate.kind,
            name: candidate.name.slice(0, 200),
            website_url: candidate.url,
            dedup_key: dedupKey,
            country: candidate.location ?? null,
            classification: classify(candidate, score, mode),
            stage: 'new',
            score: score.total,
            score_breakdown: score as unknown as Record<string, unknown>,
            source_keys: [candidate.sourceKey],
            metadata: { title: candidate.title, author: candidate.author ?? null },
          })
          .select('id')
          .single();
        if (insErr || !inserted) continue; // one bad row never kills the run
        leadId = inserted.id as string;
        isNew = true;
        newLeads += 1;
      }

      await db.from('evidence').upsert(
        {
          workspace_id: workspaceId,
          lead_id: leadId,
          search_run_id: runId,
          source_key: candidate.sourceKey,
          url: candidate.url,
          quote: candidate.quote,
          signal_type: signalType(candidate, score),
          published_at: candidate.publishedAt,
        },
        { onConflict: 'lead_id,url', ignoreDuplicates: true },
      );
      await db.from('lead_searches').upsert(
        {
          workspace_id: workspaceId, lead_id: leadId,
          search_id: searchId, run_id: runId, is_new: isNew,
        },
        { onConflict: 'lead_id,search_id,run_id', ignoreDuplicates: true },
      );
    }

    const anyError = results.some((r) => r.error);
    const allError = results.length > 0 && results.every((r) => r.error);
    const status: RunSummary['status'] = allError ? 'failed' : anyError ? 'partial' : 'done';
    const stats = {
      found: all.length, kept: kept.length, new_leads: newLeads,
      updated_leads: updatedLeads, per_source: perSource,
    };
    await db.from('search_runs').update({
      status, stats, finished_at: new Date().toISOString(),
    }).eq('id', runId);
    await db.from('searches').update({
      status: status === 'failed' ? 'failed' : 'done',
      last_run_at: new Date().toISOString(),
    }).eq('id', searchId);

    return {
      runId, status, found: all.length, kept: kept.length,
      newLeads, updatedLeads, perSource,
    };
  } catch (e) {
    await db.from('search_runs').update({
      status: 'failed',
      stats: { error: errorMessage(e, 'Run failed') },
      finished_at: new Date().toISOString(),
    }).eq('id', runId);
    await db.from('searches').update({ status: 'failed' }).eq('id', searchId);
    throw e;
  }
}
