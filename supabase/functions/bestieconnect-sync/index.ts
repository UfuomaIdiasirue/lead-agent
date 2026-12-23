/**
 * Lead Agent → BestieConnect sync (readiness; setup-dependent).
 * Actions: {action:"status"} booleans only.
 * {action:"sync", workspaceId, items:[{type,title,body,entity_id,idempotency_key}]}
 *  - signed-in workspace writer, consent+scope checked from businesses.icp.bestieconnect
 *  - wellbeing/individual fields rejected; aggregate webhook cohort>=5 enforced
 *  - forwards to BESTIECONNECT_API_URL/tasks with Bearer BESTIECONNECT_API_KEY
 * Secrets: BESTIECONNECT_API_URL, BESTIECONNECT_API_KEY, BESTIECONNECT_WEBHOOK_SECRET.
 * Until BestieConnect ships its tasks API, status reports ready:false honestly.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';
const FORBIDDEN = /mood|vent|gratitude|addiction|therapist|crisis|relationship|health/i;
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const body = await req.json().catch(() => ({}));
  if (body.action === 'status') return json({ configured: Boolean(env('BESTIECONNECT_API_URL') && env('BESTIECONNECT_API_KEY')), webhookSecret: Boolean(env('BESTIECONNECT_WEBHOOK_SECRET')), ready: Boolean(env('BESTIECONNECT_API_URL') && env('BESTIECONNECT_API_KEY')) });
  const auth = req.headers.get('Authorization') ?? '';
  const anon = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await anon.auth.getUser();
  if (!user) return json({ error: 'Sign in required' }, 401);
  if (body.action === 'wellbeing_aggregate') {
    if (Number(body.cohort_size) < 5) return json({ error: 'Cohort below 5: aggregate refused' }, 422);
    return json({ ok: true, accepted: 'aggregate-only' });
  }
  if (body.action !== 'sync') return json({ error: 'Unknown action' }, 400);
  if (!env('BESTIECONNECT_API_URL') || !env('BESTIECONNECT_API_KEY')) return json({ error: 'BestieConnect API not configured yet (secrets missing)' }, 503);
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  const { data: member } = await db.from('workspace_members').select('role').eq('workspace_id', body.workspaceId).eq('user_id', user.id).maybeSingle();
  if (!member || member.role === 'viewer') return json({ error: 'Workspace write access required' }, 403);
  const { data: biz } = await db.from('businesses').select('icp').eq('workspace_id', body.workspaceId).limit(1).maybeSingle();
  const link = (biz?.icp as { bestieconnect?: { consentAt?: string; scopes?: string[] } } | null)?.bestieconnect;
  if (!link?.consentAt || !link.scopes?.length) return json({ error: 'BestieConnect link consent/scope not saved' }, 409);
  const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
  const results = [];
  for (const item of items) {
    if (Object.keys(item).some(k => FORBIDDEN.test(k))) { results.push({ entity_id: item.entity_id, error: 'forbidden wellbeing field' }); continue; }
    const r = await fetch(`${env('BESTIECONNECT_API_URL').replace(/\/$/, '')}/tasks`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('BESTIECONNECT_API_KEY')}`, 'Idempotency-Key': String(item.idempotency_key ?? '') },
      body: JSON.stringify(item),
    });
    results.push({ entity_id: item.entity_id, status: r.status, duplicate: r.status === 200 });
  }
  return json({ ok: true, results });
});
