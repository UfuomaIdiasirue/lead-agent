/**
 * Lead Agent alerts worker.
 *
 * Runs on a daily timer (pg_cron). It reads each workspace owner's
 * Finish setup choices from businesses.icp.sync.setupCentre, queues
 * deadline reminders due in 30/14/7/1 days and high-priority competitor
 * alerts into public.alert_queue, then emails queued email alerts.
 *
 * Safety rules:
 * - Caller must send x-cron-secret matching ALERTS_CRON_SECRET.
 * - Email only when the owner ticked Email reminders AND a verified
 *   mailbox is connected in email_connections. The email goes only to
 *   that mailbox's own from-address, never to a lead.
 * - Telegram only when the owner ticked Telegram reminders AND a
 *   verified bot chat is connected in telegram_connections. The bot
 *   token is read from Vault server-side and never logged or returned.
 * - No connected channel chosen: browser channel when chosen,
 *   otherwise the in-app inbox. There is no phone push.
 * - Rows are deduped and email rows are claimed before sending, so a
 *   repeat run cannot send the same alert twice.
 * - SUPABASE_SERVICE_ROLE_KEY is used server-side only and is provided
 *   by Supabase automatically. Never put it in the app or in chat.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  alertEmailBody, alertTelegramText, competitorAlertRows, deadlineAlertRows, dedupeAlertRows,
  readSetupCentreAlerts, secretMatches, type AlertRow,
} from './lib.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
});
const env = (key: string) => Deno.env.get(key) ?? '';

interface Mailbox {
  host: string; port: number; security: string; username: string;
  password: string; fromEmail: string; fromName: string; dailyCap: number | null;
}

/** Minimal SMTP send: implicit TLS (465) or STARTTLS (587), AUTH LOGIN.
 *  Same approach as the send-email function. */
async function smtpSend(m: Mailbox, to: string, subject: string, body: string) {
  const enc = new TextEncoder(); const dec = new TextDecoder();
  let conn: Deno.Conn = m.security === 'starttls'
    ? await Deno.connect({ hostname: m.host, port: m.port })
    : await Deno.connectTls({ hostname: m.host, port: m.port });
  let buf = '';
  const readReply = async (): Promise<string> => {
    for (;;) {
      const lines = buf.split('\r\n');
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3} /.test(lines[i])) {
          const out = lines.slice(0, i + 1).join('\n');
          buf = lines.slice(i + 1).join('\r\n');
          return out;
        }
      }
      const chunk = new Uint8Array(4096);
      const n = await conn.read(chunk);
      if (!n) throw new Error('Mail server closed the connection');
      buf += dec.decode(chunk.subarray(0, n));
    }
  };
  const cmd = async (command: string, expect: string) => {
    await conn.write(enc.encode(command + '\r\n'));
    const reply = await readReply();
    if (!reply.startsWith(expect)) throw new Error('Mail server said: ' + reply.slice(0, 140));
    return reply;
  };
  try {
    const greet = await readReply();
    if (!greet.startsWith('220')) throw new Error('Mail server said: ' + greet.slice(0, 140));
    await cmd('EHLO lead-agent', '250');
    if (m.security === 'starttls') {
      await cmd('STARTTLS', '220');
      conn = await Deno.startTls(conn as Deno.TcpConn, { hostname: m.host });
      buf = '';
      await cmd('EHLO lead-agent', '250');
    }
    await cmd('AUTH LOGIN', '334');
    await cmd(btoa(m.username), '334');
    await cmd(btoa(m.password), '235');
    await cmd(`MAIL FROM:<${m.fromEmail}>`, '250');
    await cmd(`RCPT TO:<${to}>`, '250');
    await cmd('DATA', '354');
    const from = m.fromName ? `${m.fromName.replace(/[\r\n<>"]/g, ' ')} <${m.fromEmail}>` : m.fromEmail;
    const message = `From: ${from}\r\nReply-To: ${m.fromEmail}\r\nTo: ${to}\r\n`
      + `Subject: ${subject.replace(/[\r\n]/g, ' ')}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n`
      + `${body.replace(/\n\./g, '\n..')}\r\n.`;
    await cmd(message, '250');
    await cmd('QUIT', '221').catch(() => {});
  } finally {
    try { conn.close(); } catch { /* already closed */ }
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: false, error: 'POST only.' }, 405);
  const secret = env('ALERTS_CRON_SECRET');
  if (!secret) {
    return json({ ok: false, setupNeeded: true,
      note: 'Setup needed: add ALERTS_CRON_SECRET in Edge Function secrets.' }, 503);
  }
  if (!secretMatches(req.headers.get('x-cron-secret'), secret)) {
    return json({ ok: false, error: 'Invalid cron secret.' }, 401);
  }
  if (!env('SUPABASE_URL') || !env('SUPABASE_SERVICE_ROLE_KEY')) {
    return json({ ok: false, setupNeeded: true,
      note: 'Setup needed: Supabase server settings are missing.' }, 503);
  }
  const body = await req.json().catch(() => ({}));
  if (body?.action && body.action !== 'run') {
    return json({ ok: false, error: 'Unknown action. Use {"action":"run"}.' }, 400);
  }

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });
  const now = new Date();

  // 1. Read Finish setup choices per business, with the workspace owner
  //    as the alert recipient.
  const { data: businesses, error: bizError } = await db
    .from('businesses')
    .select('id, workspace_id, icp, workspaces!inner(owner_id, deleted_at)')
    .limit(500);
  if (bizError) return json({ ok: false, error: bizError.message }, 500);

  type Biz = {
    id: string; workspace_id: string; icp: unknown;
    workspaces: { owner_id: string; deleted_at: string | null }
      | { owner_id: string; deleted_at: string | null }[];
  };
  const active = ((businesses ?? []) as Biz[]).flatMap((biz) => {
    const ws = Array.isArray(biz.workspaces) ? biz.workspaces[0] : biz.workspaces;
    if (!ws?.owner_id || ws.deleted_at) return [];
    return [{ biz, ownerId: ws.owner_id }];
  });

  // 2. Verified connected mailboxes, checked server-side. The tick in
  //    Finish setup alone never counts as connected.
  const ownerIds = [...new Set(active.map((a) => a.ownerId))];
  const mailboxByUser = new Map<string, Record<string, unknown>>();
  if (ownerIds.length) {
    const { data: connections, error: connError } = await db
      .from('email_connections')
      .select('user_id, host, port, security, username, from_email, from_name, daily_cap, sent_today, sent_day, verified_at')
      .in('user_id', ownerIds)
      .not('verified_at', 'is', null);
    if (connError) return json({ ok: false, error: connError.message }, 500);
    for (const row of connections ?? []) mailboxByUser.set(row.user_id, row);
  }

  const telegramByUser = new Map<string, { chat_id: string }>();
  if (ownerIds.length) {
    const { data: tgRows } = await db
      .from('telegram_connections')
      .select('user_id, chat_id, verified_at')
      .in('user_id', ownerIds)
      .not('verified_at', 'is', null);
    // Missing table (migration 0017 not run yet) simply means no
    // Telegram channel yet; email/browser/inbox still run.
    for (const row of tgRows ?? []) telegramByUser.set(row.user_id, row);
  }

  // 3. Build due deadline rows, plus competitor rows where opted in.
  const rows: AlertRow[] = [];
  let emailFallbacks = 0; let telegramFallbacks = 0;
  for (const { biz, ownerId } of active) {
    const setup = readSetupCentreAlerts(biz.icp);
    const mailboxConnected = mailboxByUser.has(ownerId);
    const telegramConnected = telegramByUser.has(ownerId);
    if (setup.alerts.email && !mailboxConnected) emailFallbacks++;
    if (setup.alerts.telegram && !telegramConnected) telegramFallbacks++;
    rows.push(...deadlineAlertRows({
      workspaceId: biz.workspace_id, businessId: biz.id, userId: ownerId,
      deadlines: setup.deadlines, prefs: setup.alerts, mailboxConnected, telegramConnected, today: now,
    }));
    if (!setup.alerts.competitor) continue;
    const since = new Date(now.getTime() - 48 * 3600000).toISOString();
    const { data: leads, error: leadError } = await db
      .from('leads')
      .select('id, name, score, classification, first_seen_at')
      .eq('workspace_id', biz.workspace_id)
      .eq('classification', 'competitor')
      .gte('score', 80)
      .gte('first_seen_at', since)
      .is('deleted_at', null)
      .limit(20);
    if (leadError) return json({ ok: false, error: leadError.message }, 500);
    rows.push(...competitorAlertRows({
      workspaceId: biz.workspace_id, businessId: biz.id, userId: ownerId,
      leads: leads ?? [], prefs: setup.alerts, mailboxConnected, telegramConnected, today: now,
    }));
  }

  // 4. Queue with dedupe. Only newly inserted rows are counted.
  const uniqueRows = dedupeAlertRows(rows);
  let inserted = 0;
  if (uniqueRows.length) {
    const { data, error } = await db
      .from('alert_queue')
      .upsert(uniqueRows, { onConflict: 'workspace_id,user_id,dedupe_key', ignoreDuplicates: true })
      .select('id');
    if (error) {
      const hint = /attempts|claimed_at|idx_alert_queue_user_dedupe|on conflict/i.test(error.message)
        ? ' Run migration 0016_alert_queue_claim.sql once, then try again.' : '';
      return json({ ok: false, error: error.message + hint }, 500);
    }
    inserted = data?.length ?? 0;
  }

  // 5. Send queued email alerts. Claim first (queued -> sending) so a
  //    second run cannot send the same row. Recipient is always the
  //    connected mailbox's own from-address.
  const { data: queuedEmail, error: queueError } = await db
    .from('alert_queue')
    .select('id, user_id, title, attempts')
    .eq('channel', 'email')
    .eq('status', 'queued')
    .order('created_at')
    .limit(20);
  if (queueError) return json({ ok: false, error: queueError.message }, 500);

  let emailed = 0; let emailFailed = 0; let emailSetupNeeded = 0;
  for (const alert of queuedEmail ?? []) {
    const { data: claimed } = await db
      .from('alert_queue')
      .update({ status: 'sending', claimed_at: now.toISOString(), attempts: (alert.attempts ?? 0) + 1 })
      .eq('id', alert.id)
      .eq('status', 'queued')
      .select('id')
      .maybeSingle();
    if (!claimed) continue; // another run claimed it

    const connection = mailboxByUser.get(alert.user_id)
      ?? (await db.from('email_connections')
        .select('user_id, host, port, security, username, from_email, from_name, daily_cap, sent_today, sent_day, verified_at')
        .eq('user_id', alert.user_id)
        .not('verified_at', 'is', null)
        .maybeSingle()).data;
    if (!connection) {
      // Mailbox was disconnected after queueing: fall back to inbox.
      await db.from('alert_queue')
        .update({ status: 'queued', channel: 'inbox', claimed_at: null,
          last_error: 'Mailbox not connected. Shown in alerts inbox instead.' })
        .eq('id', alert.id);
      emailSetupNeeded++;
      continue;
    }

    const todayKey = now.toISOString().slice(0, 10);
    const sentToday = connection.sent_day === todayKey ? Number(connection.sent_today ?? 0) : 0;
    const dailyCap = connection.daily_cap == null ? 200 : Number(connection.daily_cap);
    if (sentToday >= dailyCap) {
      await db.from('alert_queue')
        .update({ status: 'queued', claimed_at: null,
          last_error: 'Daily mailbox cap reached. Will retry on the next run.' })
        .eq('id', alert.id);
      continue;
    }

    const { data: password, error: secretError } = await db.rpc('email_secret_read', { p_user: alert.user_id });
    if (secretError || !password) {
      await db.from('alert_queue')
        .update({ status: 'queued', channel: 'inbox', claimed_at: null,
          last_error: 'Mailbox secret unavailable. Shown in alerts inbox instead.' })
        .eq('id', alert.id);
      emailSetupNeeded++;
      continue;
    }

    try {
      await smtpSend({
        host: String(connection.host), port: Number(connection.port) || 465,
        security: String(connection.security), username: String(connection.username),
        password: String(password), fromEmail: String(connection.from_email),
        fromName: String(connection.from_name ?? ''), dailyCap,
      }, String(connection.from_email), `Lead Agent reminder: ${alert.title}`, alertEmailBody(alert.title));
      await db.from('alert_queue')
        .update({ status: 'sent', sent_at: new Date().toISOString(), last_error: null })
        .eq('id', alert.id);
      await db.from('email_connections')
        .update({ sent_today: sentToday + 1, sent_day: todayKey })
        .eq('user_id', alert.user_id);
      connection.sent_today = sentToday + 1;
      connection.sent_day = todayKey;
      emailed++;
    } catch (error) {
      await db.from('alert_queue')
        .update({ status: 'failed', claimed_at: null,
          last_error: String((error as Error)?.message ?? error).slice(0, 200) })
        .eq('id', alert.id);
      emailFailed++;
    }
  }

  // 6. Send queued Telegram alerts, claimed the same way as email so
  //    a repeat run cannot send the same alert twice. The token is
  //    read from Vault per user and never appears in errors/logs.
  const { data: queuedTelegram } = await db
    .from('alert_queue')
    .select('id, user_id, title, attempts')
    .eq('channel', 'telegram')
    .eq('status', 'queued')
    .order('created_at')
    .limit(20);
  let telegramSent = 0; let telegramFailed = 0; let telegramSetupNeeded = 0;
  for (const alert of queuedTelegram ?? []) {
    const { data: claimed } = await db
      .from('alert_queue')
      .update({ status: 'sending', claimed_at: now.toISOString(), attempts: (alert.attempts ?? 0) + 1 })
      .eq('id', alert.id)
      .eq('status', 'queued')
      .select('id')
      .maybeSingle();
    if (!claimed) continue;
    const connection = telegramByUser.get(alert.user_id)
      ?? (await db.from('telegram_connections')
        .select('user_id, chat_id, verified_at')
        .eq('user_id', alert.user_id)
        .not('verified_at', 'is', null)
        .maybeSingle()).data;
    const { data: token } = connection
      ? await db.rpc('telegram_secret_read', { p_user: alert.user_id })
      : { data: null };
    if (!connection || !token) {
      await db.from('alert_queue')
        .update({ status: 'queued', channel: 'inbox', claimed_at: null,
          last_error: 'Telegram not connected. Shown in alerts inbox instead.' })
        .eq('id', alert.id);
      telegramSetupNeeded++;
      continue;
    }
    try {
      const res = await fetch(`https://api.telegram.org/bot${String(token)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: connection.chat_id,
          text: alertTelegramText(alert.title),
          disable_web_page_preview: true,
        }),
      });
      const data = await res.json().catch(() => null) as { ok?: boolean; description?: string } | null;
      if (!res.ok || !data?.ok) {
        throw new Error(String(data?.description ?? 'Telegram did not accept the message.')
          .replace(/\d{5,}:[A-Za-z0-9_-]{20,}/g, '[hidden]').slice(0, 160));
      }
      await db.from('alert_queue')
        .update({ status: 'sent', sent_at: new Date().toISOString(), last_error: null })
        .eq('id', alert.id);
      telegramSent++;
    } catch (error) {
      await db.from('alert_queue')
        .update({ status: 'failed', claimed_at: null,
          last_error: String((error as Error)?.message ?? error)
            .replace(/\d{5,}:[A-Za-z0-9_-]{20,}/g, '[hidden]').slice(0, 200) })
        .eq('id', alert.id);
      telegramFailed++;
    }
  }

  return json({
    ok: true,
    businessesChecked: active.length,
    due: uniqueRows.length,
    queuedNew: inserted,
    duplicatesSkipped: uniqueRows.length - inserted,
    emailed,
    emailFailed,
    emailFallbacks,
    emailSetupNeeded,
    telegramSent,
    telegramFailed,
    telegramFallbacks,
    telegramSetupNeeded,
    note: 'Email alerts go only to the connected mailbox owner. Telegram alerts go only to the connected bot chat. '
      + 'Browser and inbox alerts wait in Finish setup. No phone push is sent.',
  });
});
