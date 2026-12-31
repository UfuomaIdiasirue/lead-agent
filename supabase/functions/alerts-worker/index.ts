/**
 * Alerts worker draft. Generates due deadline reminders (30/14/7/1) and
 * high-priority competitor alerts into public.alert_queue (migration 0015).
 * Email channel is chosen only with reminder opt-in + connected mailbox;
 * otherwise browser/inbox fallback. This worker never sends email itself:
 * the connected-mailbox send path stays approve/opt-in gated in send-email.
 * Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ALERTS_CRON_SECRET.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';
const REMINDER_DAYS = [30, 14, 7, 1];

export function dueReminders(deadlines: { name: string; date: string }[], today = new Date()) {
  return deadlines.flatMap((d) => {
    const target = new Date(d.date); if (Number.isNaN(target.getTime())) return [];
    const days = Math.ceil((Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate())
      - Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) / 86400000);
    return REMINDER_DAYS.includes(days) ? [{ name: d.name, date: d.date, days }] : [];
  });
}

Deno.serve(async (req) => {
  const secret = env('ALERTS_CRON_SECRET');
  if (!secret) return json({ ok: false, note: 'Setup needed: ALERTS_CRON_SECRET in server secrets.' }, 503);
  if (req.headers.get('x-cron-secret') !== secret) return json({ ok: false, error: 'Invalid cron secret.' }, 401);
  const body = await req.json().catch(() => ({}));
  const prefs = body.prefs ?? {};
  const channel = prefs.email && prefs.mailboxConnected ? 'email' : prefs.browser ? 'browser' : 'inbox';
  const rows = dueReminders(body.deadlines ?? []).map((r: { name: string; date: string; days: number }) => ({
    workspace_id: body.workspaceId ?? null, user_id: body.userId ?? null, kind: 'deadline',
    dedupe_key: `deadline:${r.name}:${r.date}:${r.days}`,
    title: `${r.name} closes in ${r.days} day${r.days === 1 ? '' : 's'}`,
    channel, status: prefs.email && !prefs.mailboxConnected && !prefs.browser ? 'setup-needed' : 'queued',
  }));
  if (prefs.competitorOptIn) for (const c of body.competitorChanges ?? []) {
    if (c.priority !== 'high') continue;
    rows.push({ workspace_id: body.workspaceId ?? null, user_id: body.userId ?? null, kind: 'competitor',
      dedupe_key: `competitor:${c.competitor}:${c.change}`, title: `${c.competitor}: ${c.change}`,
      channel: prefs.browser ? 'browser' : 'inbox', status: 'queued' });
  }
  if (!env('SUPABASE_URL') || !env('SUPABASE_SERVICE_ROLE_KEY')) {
    return json({ ok: true, queued: 0, preview: rows, note: 'Preview only. Save server secrets and run migration 0015 to queue.' });
  }
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  const { error } = await db.from('alert_queue').upsert(rows, { onConflict: 'workspace_id,dedupe_key', ignoreDuplicates: true });
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true, queued: rows.length, note: 'Queued. Email sends only through connected mailbox with opt-in.' });
});
