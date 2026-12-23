/**
 * Extract a human message from any thrown value. Supabase/PostgREST errors
 * are plain objects ({ message, code, details, hint }), NOT Error instances —
 * checking `instanceof Error` alone hides the real cause behind generics.
 */
const TECH = /supabase|postgrest|row-level|\brls\b|jwt|api key|service_role|migration|relation .* does not exist|permission denied|42501|PGRST|function .* not found/i;
function plain(msg: string, fallback: string): string {
  const clean = msg.replace(/\s*\([A-Z0-9_]{3,}\)\s*$/,'').trim();
  if (!clean || TECH.test(clean)) return fallback;
  return clean;
}
export function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return plain(err.message, fallback);
  if (err && typeof err === 'object') {
    const e = err as Record<string, unknown>;
    const parts = [e.message, e.details, e.hint]
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0);
    if (parts.length) return plain(parts.join(' — '), fallback);
  }
  if (typeof err === 'string' && err.trim()) return plain(err, fallback);
  return fallback;
}
