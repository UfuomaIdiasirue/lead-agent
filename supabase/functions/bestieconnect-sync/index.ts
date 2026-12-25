/**
 * Lead Agent <-> BestieConnect bridge.
 *
 * Each workspace connects with a BestieConnect connection key (made in BestieConnect, Integrations, Lead Agent).
 * The key is stored only in Supabase Vault and is never returned to the browser.
 *
 * Actions (all need a signed-in workspace member; changes need a writer, connect/disconnect need owner/admin):
 *  status                          -> {connected, company, connectedAt}
 *  exchange {code, verifier, redirectUri} -> Connect button: one-time code + PKCE swapped for a key
 *  connect {apiKey, apiUrl?}       -> advanced: paste a key by hand
 *  disconnect
 *  employees                       -> BestieConnect people (name, email, role). No wellbeing data.
 *  tasks {entityId?}               -> lead tasks and their status (made in either app)
 *  create_task {item}              -> one task, idempotent (same idempotency_key = same task)
 *  update_task {taskId, patch}     -> status / due_date / assignee / note
 *  push_leads {leads}              -> send leads to BestieConnect (business fields only)
 *  sync {items}                    -> older batch form of create_task
 * Wellbeing fields are rejected in both directions.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';
const FORBIDDEN = /mood|vent|gratitude|addiction|therapist|crisis|relationship|health|burnout/i;
const DEFAULT_URL = 'https://bestieconnect.com/api/ext/v1';
const LEAD_FIELDS = ['entity_id', 'name', 'website', 'stage', 'score', 'country', 'summary', 'url'];
const TASK_FIELDS = ['type', 'title', 'body', 'source', 'entity_id', 'entity_name', 'url', 'idempotency_key', 'assignee_id', 'assignee_email', 'assignee', 'due_date', 'priority', 'weight'];
const PATCH_FIELDS = ['status', 'due_date', 'priority', 'assignee_id', 'assignee_email', 'note'];

const pick = (o: Record<string, unknown>, keys: string[]) => {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (o && o[k] !== undefined && !FORBIDDEN.test(k)) out[k] = o[k];
  return out;
};
const validUrl = (u: string) => /^https:\/\/[^\s]+$/.test(u) && !/localhost|127\.0\.0\.1|\[::1\]/.test(u);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const body = await req.json().catch(() => ({}));
  const anon = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: { user } } = await anon.auth.getUser();
  if (!user) return json({ error: 'Sign in required' }, 401);
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  const ws = String(body.workspaceId ?? '');
  if (!ws) return json({ error: 'workspaceId is required' }, 400);
  const { data: member } = await db.from('workspace_members').select('role').eq('workspace_id', ws).eq('user_id', user.id).maybeSingle();
  if (!member) return json({ error: 'Not a member of this workspace' }, 403);
  const role = String(member.role);
  const writer = role !== 'viewer';
  const admin = role === 'owner' || role === 'admin';

  const { data: conn } = await db.from('bestieconnect_connections').select('*').eq('workspace_id', ws).maybeSingle();
  const action = String(body.action ?? '');

  if (action === 'status') {
    return json({ connected: Boolean(conn), company: conn?.company_name || null, connectedAt: conn?.connected_at || null, canManage: admin });
  }

  if (action === 'exchange') {
    // "Connect BestieConnect" button: swap the one-time code (with its PKCE verifier) for a connection key.
    if (!admin) return json({ error: 'Only workspace owners and admins can connect BestieConnect' }, 403);
    const site = (env('BESTIECONNECT_SITE') || 'https://bestieconnect.com').replace(/\/$/, '');
    const r = await fetch(site + '/api/ext/v1/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: String(body.code ?? ''), code_verifier: String(body.verifier ?? ''), redirect_uri: String(body.redirectUri ?? '') }) }).catch(() => null);
    if (!r) return json({ error: 'Could not reach BestieConnect. Try again.' }, 502);
    const t = await r.json().catch(() => ({}));
    if (!r.ok || !t?.key) return json({ error: 'BestieConnect did not confirm the connection. Click Connect BestieConnect again.' }, 400);
    const { error: vErr } = await db.rpc('bc_secret_store', { p_ws: ws, p_secret: String(t.key) });
    if (vErr) return json({ error: 'Could not store the connection securely. Has migration 0009 been run?' }, 500);
    const row = { workspace_id: ws, api_url: String(t.api_url || site + '/api/ext/v1'), company_name: t?.company?.name ?? t?.owner?.name ?? '', company_id: String(t?.company?.id ?? ''), connected_by: user.id, connected_at: new Date().toISOString(), last_ok_at: new Date().toISOString() };
    const { error: cErr } = await db.from('bestieconnect_connections').upsert(row);
    if (cErr) return json({ error: 'Could not save the connection.' }, 500);
    return json({ connected: true, company: row.company_name });
  }

  if (action === 'connect') {
    if (!admin) return json({ error: 'Only workspace owners and admins can connect BestieConnect' }, 403);
    const key = String(body.apiKey ?? '').trim();
    const url = String(body.apiUrl ?? '').trim().replace(/\/$/, '') || DEFAULT_URL;
    if (!key.startsWith('bc_live_')) return json({ error: 'That does not look like a BestieConnect connection key. It starts with bc_live_.' }, 400);
    if (!validUrl(url)) return json({ error: 'The BestieConnect address must start with https://' }, 400);
    const r = await fetch(url + '/me', { headers: { Authorization: 'Bearer ' + key } }).catch(() => null);
    if (!r) return json({ error: 'Could not reach BestieConnect. Check the address and try again.' }, 502);
    if (r.status === 401) return json({ error: 'BestieConnect did not accept that key. It may be revoked or mistyped.' }, 400);
    if (!r.ok) return json({ error: 'BestieConnect answered with an error (' + r.status + '). Try again.' }, 502);
    const me = await r.json().catch(() => ({}));
    const { error: vErr } = await db.rpc('bc_secret_store', { p_ws: ws, p_secret: key });
    if (vErr) return json({ error: 'Could not store the key securely. Has migration 0009 been run?' }, 500);
    const row = { workspace_id: ws, api_url: url, company_name: me?.company?.name ?? me?.owner?.name ?? '', company_id: String(me?.company?.id ?? ''), connected_by: user.id, connected_at: new Date().toISOString(), last_ok_at: new Date().toISOString() };
    const { error: cErr } = await db.from('bestieconnect_connections').upsert(row);
    if (cErr) return json({ error: 'Could not save the connection.' }, 500);
    return json({ connected: true, company: row.company_name });
  }

  if (action === 'disconnect') {
    if (!admin) return json({ error: 'Only workspace owners and admins can disconnect BestieConnect' }, 403);
    await db.rpc('bc_secret_delete', { p_ws: ws });
    await db.from('bestieconnect_connections').delete().eq('workspace_id', ws);
    return json({ connected: false });
  }

  // Everything below talks to BestieConnect.
  let base = conn?.api_url as string | undefined;
  let key = '';
  if (conn) {
    const { data: secret } = await db.rpc('bc_secret_read', { p_ws: ws });
    key = String(secret ?? '');
  } else if (env('BESTIECONNECT_API_URL') && env('BESTIECONNECT_API_KEY')) {
    base = env('BESTIECONNECT_API_URL'); key = env('BESTIECONNECT_API_KEY'); // older single-workspace setup
  }
  if (!base || !key) return json({ error: 'BestieConnect is not connected for this workspace yet' }, 409);
  const call = async (method: string, path: string, payload?: unknown, idem?: string) => {
    const headers: Record<string, string> = { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
    if (idem) headers['Idempotency-Key'] = idem;
    const r = await fetch(base!.replace(/\/$/, '') + path, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload) }).catch(() => null);
    if (!r) return { status: 502, data: { error: 'Could not reach BestieConnect' } };
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) data.error = 'BestieConnect no longer accepts this key. Reconnect with a new key.';
    return { status: r.status, data };
  };
  const pass = (res: { status: number; data: unknown }) => json(res.data, res.status >= 500 ? 502 : res.status);

  if (action === 'employees') return pass(await call('GET', '/employees'));
  if (action === 'tasks') {
    const q = body.entityId ? '?entity_id=' + encodeURIComponent(String(body.entityId)) : '';
    return pass(await call('GET', '/tasks' + q));
  }
  if (!writer) return json({ error: 'Workspace write access required' }, 403);

  if (action === 'create_task') {
    const item = pick((body.item ?? {}) as Record<string, unknown>, TASK_FIELDS);
    if (!item.title) return json({ error: 'title is required' }, 400);
    return pass(await call('POST', '/tasks', item, String(item.idempotency_key ?? '')));
  }
  if (action === 'update_task') {
    const id = Number(body.taskId);
    if (!Number.isInteger(id) || id <= 0) return json({ error: 'taskId is required' }, 400);
    return pass(await call('PATCH', '/tasks/' + id, pick((body.patch ?? {}) as Record<string, unknown>, PATCH_FIELDS)));
  }
  if (action === 'push_leads') {
    const leads = (Array.isArray(body.leads) ? body.leads : []).slice(0, 100).map((l: Record<string, unknown>) => pick(l, LEAD_FIELDS));
    if (!leads.length) return json({ error: 'No leads to send' }, 400);
    return pass(await call('POST', '/leads', { leads }));
  }
  if (action === 'sync') {
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 50);
    const results = [];
    for (const raw of items) {
      if (Object.keys(raw ?? {}).some((k) => FORBIDDEN.test(k))) { results.push({ entity_id: raw?.entity_id, error: 'forbidden wellbeing field' }); continue; }
      const item = pick(raw, TASK_FIELDS);
      const r = await call('POST', '/tasks', item, String(item.idempotency_key ?? ''));
      results.push({ entity_id: item.entity_id, status: r.status, duplicate: r.status === 200, task_id: (r.data as { task_id?: number })?.task_id });
    }
    return json({ ok: true, results });
  }
  return json({ error: 'Unknown action' }, 400);
});
