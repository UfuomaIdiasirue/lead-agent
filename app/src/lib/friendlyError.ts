/** Plain words for errors. Never show raw database/tech messages to the user. */
export function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : (e as {message?:string}|null)?.message ?? '';
  const t = raw.toLowerCase();
  if (/duplicate|already exists|unique/.test(t)) return 'That already exists. Nothing was changed.';
  if (/permission|row-level|rls|not authorized|unauthorized|jwt|session|auth/.test(t)) return 'Your sign-in needs refreshing. Sign in again, then try once more.';
  if (/network|fetch|timeout|timed out|failed to fetch/.test(t)) return 'The connection dropped. Check your internet and try again.';
  if (/not found|no rows|0 rows/.test(t)) return 'That item could not be found. Reload the page and try again.';
  if (/invalid|violates|constraint|check/.test(t)) return 'Some details were not accepted. Check the fields and try again.';
  return 'Something went wrong. Nothing was sent. Try again, or reload the page.';
}
