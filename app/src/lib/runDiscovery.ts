/**
 * S1 run engine: plan -> fetch free sources -> filter/dedup -> score ->
 * store leads + evidence + lead_searches under RLS (user's own JWT).
 * Re-running merges into existing leads; it never duplicates them.
 * No outreach is sent or drafted here.
 *
 * UX contract (bugfix 22 Dec 2026, "run discovery, nothing happens"):
 * every stage reports progress, every source fetch times out, and every
 * database error is counted + surfaced — never silently swallowed.
 */
import { cleanInline, stripMarkdown } from './markdown';
import {
  classify, dedupKeyFor, filterCandidatesWithStats, signalType, SOURCES,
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
  saveErrors: number;
  weakLeads: number;
  droppedOld: number;
  oldKept: number;
  firstSaveError: string | null;
  perSource: Record<string, { found: number; error: string | null }>;
}

export type ProgressFn = (step: string) => void;

export async function runDiscovery(input: {
  workspaceId: string;
  businessId: string | null;
  searchId: string;
  mode: string;
  plan: SearchPlan;
  onProgress?: ProgressFn;
}): Promise<RunSummary> {
  const db = requireSupabase();
  const { workspaceId, businessId, searchId, mode, plan } = input;
  const progress = input.onProgress ?? (() => {});

  progress('Saving search…');
  const { error: updErr } = await db.from('searches')
    .update({ status: 'running', plan: plan as unknown as Record<string, unknown> })
    .eq('id', searchId);
  if (updErr) throw new Error(`Could not update search: ${errorMessage(updErr, 'unknown error')}`);

  const { data: run, error: runErr } = await db
    .from('search_runs')
    .insert({
      workspace_id: workspaceId, search_id: searchId,
      status: 'running', triggered_by: 'manual',
      started_at: new Date().toISOString(),
    })
    .select('id')
    .single();
  if (runErr || !run) {
    throw new Error(`Could not start run: ${errorMessage(runErr, 'unknown error')}`);
  }
  const runId = run.id as string;

  try {
    progress(`Fetching ${plan.sources.length} public sources…`);
    const [results, dncRes] = await Promise.all([
      fetchAllSources(plan, (r) => {
        const label = SOURCES.find((s) => s.key === r.sourceKey)?.label ?? r.sourceKey;
        progress(r.error
          ? `${label}: failed (${r.error}) — continuing with other sources`
          : `${label}: ${r.candidates.length} posts found`);
      }),
      db.from('do_not_contact').select('match_type, value').eq('workspace_id', workspaceId),
    ]);
    if (dncRes.error) {
      progress(`Do-not-contact check failed (${errorMessage(dncRes.error, 'unknown error')}) — continuing without it`);
    }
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

    progress(`Scoring ${all.length} posts against your goal…`);
    const filtered = filterCandidatesWithStats(all, plan);
    const kept = filtered.kept
      .filter(({ candidate }) => !isBlocked(candidate.name, candidate.url))
      .slice(0, 40);
    if (filtered.droppedOld > 0) {
      progress(`${filtered.droppedOld} older posts hidden by your date filter.`);
    }
    if (filtered.droppedJunk > 0) {
      progress(`${filtered.droppedJunk} spam/junk results removed.`);
    }

    let newLeads = 0;
    let updatedLeads = 0;
    let saveErrors = 0;
    let firstSaveError: string | null = null;
    const noteError = (where: string, e: unknown) => {
      saveErrors += 1;
      if (!firstSaveError) firstSaveError = `${where}: ${errorMessage(e, 'unknown error')}`;
    };

    progress(`Saving ${kept.length} leads with evidence…`);
    // Save in small parallel batches so a run finishes in seconds, not minutes.
    for (let i = 0; i < kept.length; i += 5) {
      await Promise.all(kept.slice(i, i + 5).map(async ({ candidate, score }) => {
        const dedupKey = dedupKeyFor(candidate);
        const { data: existing, error: selErr } = await db
          .from('leads')
          .select('id, score, source_keys')
          .eq('workspace_id', workspaceId)
          .eq('dedup_key', dedupKey)
          .is('deleted_at', null)
          .maybeSingle();
        if (selErr) { noteError('Lead lookup', selErr); return; }

        let leadId: string;
        let isNew = false;
        if (existing) {
          leadId = existing.id as string;
          const keys = Array.from(
            new Set([...((existing.source_keys as string[]) ?? []), candidate.sourceKey]),
          );
          const { error } = await db.from('leads').update({
            last_seen_at: new Date().toISOString(),
            score: Math.max(Number(existing.score ?? 0), score.total),
            score_breakdown: score as unknown as Record<string, unknown>,
            source_keys: keys, classification: classify(candidate, score, mode),
          }).eq('id', leadId);
          if (error) { noteError('Lead update', error); return; }
          updatedLeads += 1;
        } else {
          const { data: inserted, error: insErr } = await db
            .from('leads')
            .insert({
              workspace_id: workspaceId,
              business_id: businessId,
              kind: candidate.kind,
              name: cleanInline(candidate.name).slice(0, 200),
              website_url: candidate.url,
              dedup_key: dedupKey,
              country: candidate.location ?? null,
              classification: classify(candidate, score, mode),
              stage: 'new',
              score: score.total,
              score_breakdown: score as unknown as Record<string, unknown>,
              source_keys: [candidate.sourceKey],
              metadata: { title: cleanInline(candidate.title), author: candidate.author ?? null, weak_match: score.weak ?? false, published_at: candidate.publishedAt, competitor_review: mode === 'competitor_reviews', search_mode: mode },
            })
            .select('id')
            .single();
          if (insErr || !inserted) { noteError('Lead insert', insErr ?? new Error('no row returned')); return; }
          leadId = inserted.id as string;
          isNew = true;
          newLeads += 1;
        }

        const { error: evErr } = await db.from('evidence').upsert(
          {
            workspace_id: workspaceId,
            lead_id: leadId,
            search_run_id: runId,
            source_key: candidate.sourceKey,
            url: candidate.url,
            quote: stripMarkdown(candidate.quote),
            signal_type: signalType(candidate, score),
            published_at: candidate.publishedAt,
          },
          { onConflict: 'lead_id,url', ignoreDuplicates: true },
        );
        if (evErr) noteError('Evidence save', evErr);

        const { error: lsErr } = await db.from('lead_searches').upsert(
          {
            workspace_id: workspaceId, lead_id: leadId,
            search_id: searchId, run_id: runId, is_new: isNew,
          },
          { onConflict: 'lead_id,search_id,run_id', ignoreDuplicates: true },
        );
        if (lsErr) noteError('Lead-search link', lsErr);
      }));
      progress(`Saved ${Math.min(i + 5, kept.length)} of ${kept.length} leads…`);
    }

    const anyError = results.some((r) => r.error) || saveErrors > 0;
    const allError = results.length > 0 && results.every((r) => r.error);
    const status: RunSummary['status'] = allError ? 'failed' : anyError ? 'partial' : 'done';
    const stats = {
      found: all.length, kept: kept.length, new_leads: newLeads,
      updated_leads: updatedLeads, save_errors: saveErrors,
      first_save_error: firstSaveError, per_source: perSource,
    };
    const { error: finErr } = await db.from('search_runs').update({
      status, stats, finished_at: new Date().toISOString(),
    }).eq('id', runId);
    if (finErr) noteError('Run finish', finErr);
    const { error: sErr } = await db.from('searches').update({
      status: status === 'failed' ? 'failed' : 'done',
      last_run_at: new Date().toISOString(),
    }).eq('id', searchId);
    if (sErr) noteError('Search finish', sErr);

    progress('Done.');
    return {
      runId, status, found: all.length, kept: kept.length,
      newLeads, updatedLeads, saveErrors, firstSaveError, perSource,
      weakLeads: kept.filter((k) => k.score.weak).length,
      droppedOld: filtered.droppedOld, oldKept: filtered.oldKept,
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
