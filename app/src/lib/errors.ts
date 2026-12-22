/**
 * Extract a human message from any thrown value. Supabase/PostgREST errors
 * are plain objects ({ message, code, details, hint }), NOT Error instances —
 * checking `instanceof Error` alone hides the real cause behind generics.
 */
export function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object') {
    const e = err as Record<string, unknown>;
    const parts = [e.message, e.details, e.hint]
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0);
    if (parts.length) {
      const code = typeof e.code === 'string' && e.code ? ` (${e.code})` : '';
      return `${parts.join(' — ')}${code}`;
    }
  }
  if (typeof err === 'string' && err.trim()) return err;
  return fallback;
}
