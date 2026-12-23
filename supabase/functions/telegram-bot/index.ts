/**
 * Lead Agent — Telegram Lead Finder (code ready, setup-dependent).
 * Public channels only, authorised bot only, private groups never scraped.
 * Secrets (Supabase Secrets only, never chat/code):
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_ALLOWED_CHAT_IDS
 * Actions:
 *   {action:"status"} -> booleans only, no secret values.
 *   Telegram webhook POST with header x-telegram-bot-api-secret-token:
 *     classifies public channel posts for buying intent and, only when the
 *     chat is on the allow-list, sends one alert back to that same chat.
 * Nothing is stored here; alerts are approve-first in Lead Agent.
 */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-telegram-bot-api-secret-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';

const INTENT = /\b(looking for|need|seeking|recommend|alternative|switching|hire|hiring|buy|budget|urgent)\b/i;

export function classifyPost(text: string): { intent: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (INTENT.test(text)) reasons.push('buying-intent words');
  if (/\b(struggling|frustrated|problem|broken|too expensive|burnout)\b/i.test(text)) reasons.push('pain stated');
  if (/\b(now|this week|deadline|launching|funding)\b/i.test(text)) reasons.push('timing signal');
  return { intent: reasons.length > 0, reasons };
}

async function sendAlert(chatId: number, text: string) {
  const token = env('TELEGRAM_BOT_TOKEN');
  if (!token) return false;
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 1000), disable_web_page_preview: true }),
  });
  return res.ok;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const body = await req.json().catch(() => ({}));

  if (body.action === 'status') {
    return json({
      ok: true,
      configured: Boolean(env('TELEGRAM_BOT_TOKEN') && env('TELEGRAM_WEBHOOK_SECRET')),
      allowListSet: Boolean(env('TELEGRAM_ALLOWED_CHAT_IDS')),
      note: 'Public channels only. Private groups are never scraped.',
    });
  }

  // Telegram webhook path: secret header must match, chat must be allow-listed.
  const secret = req.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (!env('TELEGRAM_WEBHOOK_SECRET') || secret !== env('TELEGRAM_WEBHOOK_SECRET')) {
    return json({ error: 'Webhook secret not set or does not match' }, 401);
  }
  const post = body.channel_post ?? body.message ?? {};
  const chatId = Number(post.chat?.id);
  const text = String(post.text ?? post.caption ?? '');
  const allowed = env('TELEGRAM_ALLOWED_CHAT_IDS').split(',').map((s) => s.trim()).filter(Boolean);
  if (!chatId || !allowed.includes(String(chatId))) {
    return json({ ok: true, ignored: 'chat not on allow-list' });
  }
  const verdict = classifyPost(text);
  if (!verdict.intent) return json({ ok: true, intent: false });
  const sent = await sendAlert(
    chatId,
    `Lead Agent alert: possible buying intent (${verdict.reasons.join(', ')}).\n"${text.slice(0, 280)}"\nOpen Lead Agent, check the evidence, and approve any reply yourself. Nothing was auto-sent to the poster.`,
  );
  return json({ ok: true, intent: true, alertSent: sent });
});
