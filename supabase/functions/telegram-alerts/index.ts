/**
 * Lead Agent — Telegram alerts connection Edge Function.
 *
 * The owner pastes their own BotFather token once in Finish setup.
 * It is verified with Telegram (getMe + getChat), then stored ONLY in
 * Supabase Vault (encrypted) via migration 0017 — never returned to
 * the browser, never logged, never in an error message. Metadata
 * (bot username, chat ID, verified time) lives in
 * public.telegram_connections (service-role only, no client policies).
 *
 * Actions (signed-in user only):
 *  {action:"status"}                     -> connection state, no token
 *  {action:"connect", token, chatId?}    -> verify + save encrypted.
 *       Blank chatId: found from the latest private /start message,
 *       so the owner only has to press Start on their bot first.
 *  {action:"disconnect"}                 -> delete connection + secret
 *  {action:"test", approved:true}        -> one test message to the
 *       connected chat only, after the owner's approve tick.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  TELEGRAM_TEST_TEXT, chatIdFromUpdates, maskChatId, telegramChatIdProblem,
  telegramErrorNote, telegramTokenProblem,
} from './lib.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), {
  status: s, headers: { ...CORS, 'Content-Type': 'application/json' },
});
const env = (k: string) => Deno.env.get(k) ?? '';

/** Call Telegram. The token goes in the URL path server-side only;
 *  errors are reduced to Telegram's description, never the URL. */
async function telegramCall(token: string, method: string, payload?: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload ?? {}),
  });
  const data = await res.json().catch(() => null) as
    { ok?: boolean; result?: unknown; description?: string } | null;
  if (!res.ok || !data?.ok) {
    throw new Error(telegramErrorNote(data?.description));
  }
  return data.result;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only.' }, 405);
  if (!env('SUPABASE_URL') || !env('SUPABASE_ANON_KEY') || !env('SUPABASE_SERVICE_ROLE_KEY')) {
    return json({ error: 'Telegram setup is not switched on yet. One owner setup step is still needed.' }, 503);
  }
  const auth = req.headers.get('Authorization') ?? '';
  const anon = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: auth } },
  });
  const { data: { user } } = await anon.auth.getUser();
  if (!user) return json({ error: 'Sign in required.' }, 401);
  const body = await req.json().catch(() => ({}));
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });
  const setupError = 'Telegram setup is not switched on yet. One owner setup step is still needed (migration 0017).';

  async function loadConnection() {
    const { data, error } = await db.from('telegram_connections')
      .select('bot_username, chat_id, verified_at')
      .eq('user_id', user!.id).maybeSingle();
    return { row: data, error };
  }
  const statusOf = (row: { bot_username: string; chat_id: string; verified_at: string | null } | null) => row
    ? {
      connected: true, botUsername: row.bot_username,
      chatIdMasked: maskChatId(row.chat_id), verifiedAt: row.verified_at,
    }
    : { connected: false };

  if (body.action === 'status') {
    const { row, error } = await loadConnection();
    if (error) return json({ connected: false, setupPending: true });
    return json(statusOf(row));
  }

  if (body.action === 'connect') {
    const token = String(body.token ?? '').trim();
    const chatIdInput = String(body.chatId ?? '').trim();
    const problem = telegramTokenProblem(token) ?? telegramChatIdProblem(chatIdInput);
    if (problem) return json({ error: problem }, 422);
    let botUsername = '';
    let chatId = chatIdInput;
    try {
      const me = await telegramCall(token, 'getMe') as { username?: string };
      botUsername = String(me?.username ?? '').slice(0, 64);
      if (!chatId) {
        const updates = await telegramCall(token, 'getUpdates', { limit: 50 });
        const found = chatIdFromUpdates(updates);
        if (!found) {
          return json({
            error: `No chat found yet. Open @${botUsername || 'your bot'} in Telegram, press Start, then connect again.`,
          }, 422);
        }
        chatId = found.chatId;
      }
      // Prove the bot can reach this chat before saving anything.
      await telegramCall(token, 'getChat', { chat_id: chatId });
    } catch (e) {
      return json({ error: String((e as Error)?.message ?? 'Telegram check failed.') }, 502);
    }
    const { data: secretId, error: secErr } = await db.rpc('telegram_secret_store', {
      p_user: user.id, p_secret: token,
    });
    if (secErr) return json({ error: setupError }, 503);
    const { error: upErr } = await db.from('telegram_connections').upsert({
      user_id: user.id, bot_username: botUsername, chat_id: chatId,
      secret_id: secretId, verified_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });
    if (upErr) return json({ error: setupError }, 503);
    return json({
      ok: true, connected: true, botUsername,
      chatIdMasked: maskChatId(chatId),
      note: 'Telegram connected. The token is saved encrypted and is never shown again.',
    });
  }

  if (body.action === 'disconnect') {
    await db.rpc('telegram_secret_delete', { p_user: user.id });
    await db.from('telegram_connections').delete().eq('user_id', user.id);
    return json({ ok: true, connected: false });
  }

  if (body.action === 'test') {
    if (body.approved !== true) return json({ error: 'Tick approve first, then send the test.' }, 422);
    const { row, error } = await loadConnection();
    if (error) return json({ error: setupError }, 503);
    if (!row?.verified_at) return json({ error: 'Connect Telegram first, then send a test.' }, 503);
    const { data: token, error: secretError } = await db.rpc('telegram_secret_read', { p_user: user.id });
    if (secretError || !token) return json({ error: setupError }, 503);
    try {
      await telegramCall(String(token), 'sendMessage', {
        chat_id: row.chat_id, text: TELEGRAM_TEST_TEXT, disable_web_page_preview: true,
      });
    } catch (e) {
      return json({ error: String((e as Error)?.message ?? 'Test message failed.') }, 502);
    }
    return json({
      ok: true, test: true, botUsername: row.bot_username,
      chatIdMasked: maskChatId(row.chat_id),
      note: 'Test message sent to your Telegram chat. Check Telegram.',
    });
  }

  return json({ error: 'Unknown action.' }, 400);
});
