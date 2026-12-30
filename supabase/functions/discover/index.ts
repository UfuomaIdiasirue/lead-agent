/**
 * Lead Agent — server-side discovery Edge Function (Phase 2 slice 2).
 *
 * Actions:
 *  - { action: "status" }  signed-in user -> which connectors have secrets
 *                          set (booleans only, never secret values).
 *  - { action: "run", ... } signed-in user, workspace member (not viewer)
 *                          -> Brave/Exa/Reddit server search, leads+evidence
 *                          saved to that workspace only.
 *  - { action: "scheduled_due" } + header x-cron-secret == CRON_SECRET
 *                          -> runs due daily/weekly saved searches (max 5).
 *                          Called by pg_cron + pg_net once set up (README).
 *  - { action: "daily_finds" } + the same x-cron-secret
 *                          -> the site's own search for grants, credits,
 *                          investors and more, shared with every user.
 *
 * Security: user JWT verified with the anon client; workspace membership
 * checked BEFORE any service-role write; service role is used only for
 * writes scoped to the verified workspace_id. Secrets come from function
 * env (Supabase dashboard -> Edge Functions -> Secrets), never from the
 * request body and never returned. Craigslist is not scraped (terms).
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  classify, collectDailyFinds, dedupKeyFor, fetchBrave, fetchExa, fetchExaMcp, fetchReddit, filterCandidates,
  isSearchDue, pacedQueries, parseGrantsRadar, redditAccessToken, signalType,
  validateDiscoverRequest,
  type DiscoverRequest, type FetchFn, type FindKind, type ServerCandidate, type ServerSourceKey,
} from './lib.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status, headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

const env = (k: string) => Deno.env.get(k) ?? '';
const SUPABASE_URL = env('SUPABASE_URL');
const ANON_KEY = env('SUPABASE_ANON_KEY');
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');

function connectorStatus() {
  return {
    brave: Boolean(env('BRAVE_API_KEY')),
    exa: Boolean(env('EXA_API_KEY')),
    'exa-mcp': true, // keyless free rate limit; EXA_API_KEY lifts it
    reddit: Boolean(env('REDDIT_CLIENT_ID') && env('REDDIT_CLIENT_SECRET')),
    scheduled: Boolean(env('CRON_SECRET')),
  };
}

const fetchFn: FetchFn = async (url, init) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    return { ok: res.ok, status: res.status, json: () => res.json(), text: () => res.text() };
  } finally {
    clearTimeout(timer);
  }
};

interface RunSummary {
  runId: string; status: 'done' | 'partial' | 'failed';
  found: number; kept: number; newLeads: number; updatedLeads: number;
  saveErrors: number; weakLeads: number; firstSaveError: string | null;
  perSource: Record<string, { found: number; error: string | null }>;
  engine: 'server';
}

// deno-lint-ignore no-explicit-any
async function executeRun(db: any, req: DiscoverRequest, triggeredBy: 'manual' | 'schedule'): Promise<RunSummary> {
  const { workspaceId, searchId, businessId, mode } = req;
  await db.from('searches').update({
    status: 'running',
    plan: {
      keywords: req.keywords, queries: req.queries, sources: req.sources,
      geography: req.geography, mode, engine: 'server',
      generatedAt: new Date().toISOString(), warnings: [], tooVague: false,
    },
  }).eq('id', searchId).eq('workspace_id', workspaceId);

  const { data: run, error: runErr } = await db.from('search_runs').insert({
    workspace_id: workspaceId, search_id: searchId, status: 'running',
    triggered_by: triggeredBy, started_at: new Date().toISOString(),
  }).select('id').single();
  if (runErr || !run) throw new Error(`Could not start run: ${runErr?.message ?? 'unknown'}`);
  const runId = run.id as string;

  try {
    const perSource: RunSummary['perSource'] = {};
    const all: ServerCandidate[] = [];
    const status = connectorStatus();
    let redditToken: string | null = null;

    for (const source of req.sources) {
      try {
        if (!status[source]) {
          throw new Error(`${source} secret not set in Supabase Edge Function secrets`);
        }
        // Cap server queries per source; paced sequentially (rate-limit polite).
        // planQueries orders best-first, then everywhere queries, so the
        // first 12 cover intent + Wellfound/YC/Fortune, social, universities,
        // embassies/countries and directories.
        const queries = req.queries.slice(0, 12); // search everywhere: companies, social, universities, embassies, directories
        const batches = await pacedQueries(queries, 700, async (q) => {
          if (source === 'brave') return fetchBrave(q, env('BRAVE_API_KEY'), fetchFn);
          if (source === 'exa') return fetchExa(q, env('EXA_API_KEY'), fetchFn);
          if (source === 'exa-mcp') return fetchExaMcp(q, env('EXA_API_KEY'), fetchFn);
          if (!redditToken) {
            redditToken = await redditAccessToken({
              clientId: env('REDDIT_CLIENT_ID'),
              clientSecret: env('REDDIT_CLIENT_SECRET'),
              username: env('REDDIT_USERNAME') || undefined,
              password: env('REDDIT_PASSWORD') || undefined,
              userAgent: env('REDDIT_USER_AGENT') || 'web:lead-agent:0.1 (by /u/lead-agent)',
            }, fetchFn);
          }
          return fetchReddit(q, redditToken, env('REDDIT_USER_AGENT') || 'web:lead-agent:0.1', fetchFn);
        });
        const found = batches.flat();
        perSource[source] = { found: found.length, error: null };
        all.push(...found);
      } catch (e) {
        perSource[source] = {
          found: 0,
          error: e instanceof Error ? e.message : 'source failed',
        };
      }
    }

    const { data: dncRows } = await db.from('do_not_contact')
      .select('match_type, value').eq('workspace_id', workspaceId);
    const dnc = (dncRows ?? []) as { match_type: string; value: string }[];
    const isBlocked = (name: string, url: string) => dnc.some((d) => {
      const v = d.value.toLowerCase();
      return d.match_type === 'name' ? name.toLowerCase() === v : url.toLowerCase().includes(v);
    });

    const kept = filterCandidates(all, req.keywords, req.geography, new Date(), mode)
      .filter(({ candidate }) => !isBlocked(candidate.name, candidate.url))
      .slice(0, 40);

    let newLeads = 0, updatedLeads = 0, saveErrors = 0;
    let firstSaveError: string | null = null;
    const noteError = (where: string, e: unknown) => {
      saveErrors += 1;
      if (!firstSaveError) {
        firstSaveError = `${where}: ${e instanceof Error ? e.message : String(e)}`;
      }
    };

    for (const { candidate, score } of kept) {
      const dedupKey = dedupKeyFor(candidate);
      const { data: existing, error: selErr } = await db.from('leads')
        .select('id, score, source_keys')
        .eq('workspace_id', workspaceId).eq('dedup_key', dedupKey)
        .is('deleted_at', null).maybeSingle();
      if (selErr) { noteError('Lead lookup', selErr); continue; }
      let leadId: string;
      let isNew = false;
      if (existing) {
        leadId = existing.id as string;
        const keys = [...new Set([...(existing.source_keys ?? []), candidate.sourceKey])];
        const { error } = await db.from('leads').update({
          last_seen_at: new Date().toISOString(),
          score: Math.max(Number(existing.score ?? 0), score.total),
          score_breakdown: score, source_keys: keys, classification: classify(candidate, score, mode),
        }).eq('id', leadId).eq('workspace_id', workspaceId);
        if (error) { noteError('Lead update', error); continue; }
        updatedLeads += 1;
      } else {
        const { data: inserted, error: insErr } = await db.from('leads').insert({
          workspace_id: workspaceId, business_id: businessId,
          kind: candidate.kind, name: candidate.name.slice(0, 200),
          website_url: candidate.url, dedup_key: dedupKey,
          country: candidate.location ?? null,
          classification: classify(candidate, score, mode),
          stage: 'new', score: score.total, score_breakdown: score,
          source_keys: [candidate.sourceKey],
          metadata: {
            title: candidate.title, author: candidate.author ?? null,
            weak_match: score.weak ?? false, engine: 'server', search_mode: mode, competitor_review: mode === 'competitor_reviews',
          },
        }).select('id').single();
        if (insErr || !inserted) { noteError('Lead insert', insErr ?? new Error('no row')); continue; }
        leadId = inserted.id as string;
        isNew = true;
        newLeads += 1;
      }
      const { error: evErr } = await db.from('evidence').upsert({
        workspace_id: workspaceId, lead_id: leadId, search_run_id: runId,
        source_key: candidate.sourceKey, url: candidate.url, quote: candidate.quote,
        signal_type: signalType(score), published_at: candidate.publishedAt,
      }, { onConflict: 'lead_id,url', ignoreDuplicates: true });
      if (evErr) noteError('Evidence save', evErr);
      const { error: lsErr } = await db.from('lead_searches').upsert({
        workspace_id: workspaceId, lead_id: leadId, search_id: searchId,
        run_id: runId, is_new: isNew,
      }, { onConflict: 'lead_id,search_id,run_id', ignoreDuplicates: true });
      if (lsErr) noteError('Lead-search link', lsErr);
    }

    const sourceErrors = Object.values(perSource).filter((s) => s.error).length;
    const allError = sourceErrors > 0 && sourceErrors === req.sources.length;
    const statusOut: RunSummary['status'] =
      allError ? 'failed' : (sourceErrors > 0 || saveErrors > 0) ? 'partial' : 'done';
    await db.from('search_runs').update({
      status: statusOut,
      stats: {
        found: all.length, kept: kept.length, new_leads: newLeads,
        updated_leads: updatedLeads, save_errors: saveErrors,
        first_save_error: firstSaveError, per_source: perSource, engine: 'server',
      },
      finished_at: new Date().toISOString(),
    }).eq('id', runId);
    await db.from('searches').update({
      status: statusOut === 'failed' ? 'failed' : 'done',
      last_run_at: new Date().toISOString(),
    }).eq('id', searchId).eq('workspace_id', workspaceId);

    return {
      runId, status: statusOut, found: all.length, kept: kept.length,
      newLeads, updatedLeads, saveErrors, firstSaveError, perSource,
      weakLeads: kept.filter((k) => k.score.weak).length, engine: 'server',
    };
  } catch (e) {
    await db.from('search_runs').update({
      status: 'failed', stats: { error: e instanceof Error ? e.message : 'run failed' },
      finished_at: new Date().toISOString(),
    }).eq('id', runId);
    await db.from('searches').update({ status: 'failed' })
      .eq('id', searchId).eq('workspace_id', workspaceId);
    throw e;
  }
}

/** Free web search first in line that works. No AI model is used anywhere here. */
async function searchForFinds(q: string): Promise<ServerCandidate[]> {
  const key = env('EXA_API_KEY');
  const brave = env('BRAVE_API_KEY');
  const tries: (() => Promise<ServerCandidate[]>)[] = [];
  if (key) tries.push(() => fetchExa(q, key, fetchFn, 1500));
  // Without the key on purpose: a used-up plan must not stop the free search too.
  tries.push(() => fetchExaMcp(q, '', fetchFn, 1500));
  if (brave) tries.push(() => fetchBrave(q, brave, fetchFn, 1500));
  const errors: string[] = [];
  for (const t of tries) {
    try {
      const found = await t();
      if (found.length) return found;
    } catch (e) { errors.push(e instanceof Error ? e.message : 'search failed'); }
  }
  if (errors.length) throw new Error(errors.join(' | '));
  return [];
}

// deno-lint-ignore no-explicit-any
async function runDailyFinds(db: any): Promise<void> {
  const { data: last } = await db.from('daily_find_runs')
    .select('next_index').order('started_at', { ascending: false }).limit(1).maybeSingle();
  const startIndex = Number(last?.next_index ?? 0);
  const { data: run, error: runErr } = await db.from('daily_find_runs')
    .insert({ next_index: startIndex }).select('id').single();
  if (runErr || !run) throw new Error(`Could not start daily finds: ${runErr?.message ?? 'unknown'}`);
  try {
    // Extra places to look, kept in the database so they can change without a new deploy.
    const { data: rows, error: srcErr } = await db.from('daily_find_sources')
      .select('*').eq('active', true).order('site').limit(60);
    // Sources with a feed are read directly. The rest are searched for.
    const feeds = (rows ?? []).filter((r: { feed_url?: string }) => r.feed_url?.startsWith('https://'));
    const sources = (rows ?? []).filter((r: { feed_url?: string }) => !r.feed_url).map((r: { kind: FindKind; query: string }) => ({ kind: r.kind, q: r.query }));
    const out = await collectDailyFinds({ startIndex, maxQueries: 8, maxMs: 90_000, search: searchForFinds, sources });
    for (const feed of feeds) {
      try {
        const res = await fetch(feed.feed_url, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const found = parseGrantsRadar(await res.text());
        out.seen += found.length;
        out.finds.push(...found.filter((f) => !out.finds.some((k) => k.url_key === f.url_key)));
      } catch (e) { out.errors.push(`${feed.name}: ${e instanceof Error ? e.message : 'could not be read'}`); }
    }
    if (srcErr) out.errors.push(`Sources: ${srcErr.message}`);
    const seenAt = new Date().toISOString();
    let saveError: string | null = null;
    if (out.finds.length) {
      // first_seen_at and hidden are left out, so repeats keep their first date and stay hidden.
      const { error } = await db.from('daily_finds')
        .upsert(out.finds.map((f) => ({ ...f, last_seen_at: seenAt })), { onConflict: 'url_key' });
      saveError = error?.message ?? null;
    }
    const today = seenAt.slice(0, 10);
    const old = new Date(Date.now() - 60 * 86_400_000).toISOString();
    await db.from('daily_finds').delete().eq('hidden', false).lt('deadline', today);
    await db.from('daily_finds').delete().eq('hidden', false).lt('last_seen_at', old);
    await db.from('daily_find_runs').delete().lt('started_at', old);
    const errors = [...out.errors, ...(saveError ? [`Save: ${saveError}`] : [])];
    await db.from('daily_find_runs').update({
      // Not saved means not done: the next run repeats this slice.
      next_index: saveError ? startIndex : out.nextIndex,
      searched: out.searched, seen: out.seen, kept: saveError ? 0 : out.finds.length,
      ok: out.searched > 0 && !saveError, error: errors.join(' | ').slice(0, 1000) || null,
      finished_at: new Date().toISOString(),
    }).eq('id', run.id);
  } catch (e) {
    await db.from('daily_find_runs').update({
      ok: false, error: e instanceof Error ? e.message.slice(0, 1000) : 'failed', finished_at: new Date().toISOString(),
    }).eq('id', run.id);
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
    return json({ error: 'Function env missing SUPABASE_URL/ANON/SERVICE keys' }, 500);
  }
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'Invalid JSON body' }, 400); }

  const service = createClient(SUPABASE_URL, SERVICE_KEY);

  // The site's own daily search. Answers at once and works on in the background,
  // because the database timer stops waiting after a few seconds.
  if (body.action === 'daily_finds') {
    if (!timingSafeEqual(req.headers.get('x-cron-secret') ?? '', env('CRON_SECRET'))) {
      return json({ error: 'Invalid cron secret' }, 401);
    }
    const work = runDailyFinds(service).catch((e) => console.error('daily_finds', e));
    // deno-lint-ignore no-explicit-any
    const runtime = (globalThis as any).EdgeRuntime;
    if (runtime?.waitUntil) runtime.waitUntil(work); else await work;
    return json({ ok: true, action: 'daily_finds', started: true }, 202);
  }

  // Scheduled path: cron secret, no user. Runs due saved searches only.
  if (body.action === 'scheduled_due' || body.action === 'daily_refresh') {
    if (!timingSafeEqual(req.headers.get('x-cron-secret') ?? '', env('CRON_SECRET'))) {
      return json({ error: 'Invalid cron secret' }, 401);
    }
    const { data: searches, error } = await service.from('searches')
      .select('id, workspace_id, business_id, goal_text, mode, plan, schedule, last_run_at')
      .not('schedule', 'is', null).order('last_run_at', { ascending: true }).limit(50);
    if (error) return json({ error: error.message }, 500);
    const due = (searches ?? []).filter((s: Record<string, unknown>) => {
      const plan = (s.plan ?? {}) as { saved?: { paused?: boolean } };
      return isSearchDue(s.schedule as string, s.last_run_at as string | null, Boolean(plan.saved?.paused));
    }).slice(0, 5);
    const results: unknown[] = [];
    for (const s of due) {
      const plan = (s.plan ?? {}) as {
        keywords?: string[]; queries?: string[]; geography?: string; mode?: string;
      };
      const validation = validateDiscoverRequest({
        action: 'run', workspaceId: s.workspace_id, searchId: s.id,
        businessId: s.business_id, mode: plan.mode || s.mode,
        keywords: plan.keywords ?? [], queries: plan.queries ?? [],
        // Scheduled runs use whichever server connectors are configured.
        sources: (Object.entries(connectorStatus())
          .filter(([k, v]) => v && ['brave', 'exa', 'exa-mcp', 'reddit'].includes(k))
          .map(([k]) => k)) as ServerSourceKey[],
        geography: plan.geography ?? '',
      });
      if (!validation.ok) {
        results.push({ searchId: s.id, skipped: validation.error });
        continue;
      }
      try {
        results.push({ searchId: s.id, summary: await executeRun(service, validation.value, 'schedule') });
      } catch (e) {
        results.push({ searchId: s.id, error: e instanceof Error ? e.message : 'failed' });
      }
    }
    return json({ ok: true, action: body.action, due: due.length, results, refreshedAt: new Date().toISOString() });
  }

  // User path: verify JWT, then membership, before any service-role write.
  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Sign in required' }, 401);
  const anon = createClient(SUPABASE_URL, ANON_KEY);
  const { data: userData, error: userErr } = await anon.auth.getUser(token);
  if (userErr || !userData.user) return json({ error: 'Invalid or expired session' }, 401);
  const userId = userData.user.id;

  if (body.action === 'status') {
    return json({ deployed: true, connectors: connectorStatus() });
  }

  if (body.action === 'news') {
    const workspaceId = String(body.workspaceId ?? '');
    const queries = Array.isArray(body.queries)
      ? body.queries.filter((q): q is string => typeof q === 'string' && q.trim().length > 2).slice(0, 8)
      : [];
    if (!workspaceId || !queries.length) return json({ error: 'workspaceId and queries are required' }, 400);
    const { data: member } = await service.from('workspace_members')
      .select('role').eq('workspace_id', workspaceId).eq('user_id', userId).maybeSingle();
    if (!member) return json({ error: 'You are not a member of this workspace' }, 403);
    const items: unknown[] = []; const errors: string[] = [];
    for (const q of queries) {
      try {
        const found = env('EXA_API_KEY')
          ? await fetchExa(q, env('EXA_API_KEY'), fetchFn)
          : await fetchExaMcp(q, '', fetchFn);
        for (const c of found) items.push({
          title: c.title, url: c.url, source: c.name || 'Exa web search',
          date: c.publishedAt ? String(c.publishedAt).slice(0, 10) : null,
          snippet: c.quote ?? '',
        });
      } catch (e) { errors.push(e instanceof Error ? e.message : 'news search failed'); }
    }
    return json({ ok: true, items, errors, refreshedAt: new Date().toISOString() });
  }

  const validation = validateDiscoverRequest(body);
  if (!validation.ok) return json({ error: validation.error }, 400);
  const input = validation.value;

  const { data: member, error: memberErr } = await service.from('workspace_members')
    .select('role').eq('workspace_id', input.workspaceId).eq('user_id', userId).maybeSingle();
  if (memberErr) return json({ error: memberErr.message }, 500);
  if (!member) return json({ error: 'You are not a member of this workspace' }, 403);
  if (member.role === 'viewer') return json({ error: 'Viewers cannot run discovery' }, 403);

  const { data: search, error: searchErr } = await service.from('searches')
    .select('id, workspace_id').eq('id', input.searchId).maybeSingle();
  if (searchErr) return json({ error: searchErr.message }, 500);
  if (!search || search.workspace_id !== input.workspaceId) {
    return json({ error: 'Search does not belong to this workspace' }, 403);
  }

  try {
    const summary = await executeRun(service, input, 'manual');
    return json({ ok: true, summary });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Server discovery failed' }, 500);
  }
});
