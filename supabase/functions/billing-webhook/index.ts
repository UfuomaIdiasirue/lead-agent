/**
 * Billing webhook draft for Flutterwave and Stripe.
 * Checkout stays disabled until owner prices, provider keys and owner-on.
 * Secrets only: FLUTTERWAVE_WEBHOOK_SECRET_HASH, STRIPE_WEBHOOK_SECRET.
 * Signature is verified server-side before any plan change. No prices here.
 */
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';
async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function hmacHex(secret: string, text: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const equal = (a: string, b: string) => a.length === b.length && [...a].every((c, i) => c === b[i]);

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const provider = url.searchParams.get('provider') ?? '';
  const raw = await req.text();
  if (provider === 'flutterwave') {
    const expected = env('FLUTTERWAVE_WEBHOOK_SECRET_HASH');
    if (!expected) return json({ ok: false, note: 'Setup needed: Flutterwave webhook secret hash in server secrets.' }, 503);
    const got = await sha256Hex(req.headers.get('verif-hash') ?? '');
    if (!equal(got, expected.toLowerCase())) return json({ ok: false, error: 'Invalid signature.' }, 401);
  } else if (provider === 'stripe') {
    const secret = env('STRIPE_WEBHOOK_SECRET');
    if (!secret) return json({ ok: false, note: 'Setup needed: Stripe webhook secret in server secrets.' }, 503);
    const header = req.headers.get('stripe-signature') ?? '';
    const timestamp = header.match(/t=(\d+)/)?.[1] ?? '';
    const signature = header.match(/v1=([a-f0-9]+)/)?.[1] ?? '';
    if (!timestamp || !signature || !equal(await hmacHex(secret, `${timestamp}.${raw}`), signature)) {
      return json({ ok: false, error: 'Invalid signature.' }, 401);
    }
  } else return json({ ok: false, error: 'Choose provider flutterwave or stripe.' }, 400);
  let event: Record<string, unknown> = {}; try { event = JSON.parse(raw || '{}'); } catch { return json({ ok: false, error: 'Send JSON.' }, 400); }
  return json({ ok: true, provider, eventType: String(event.event ?? event.type ?? 'not stated'),
    note: 'Verified. Plan change applies only after owner prices and checkout are turned on.' });
});
