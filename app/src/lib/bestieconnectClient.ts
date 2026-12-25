import { requireSupabase } from './supabase';
import { errorMessage } from './errors';

/** Call the bestieconnect-sync Edge Function. Throws a plain-language Error on failure. */
export async function bcCall<T = Record<string, unknown>>(workspaceId: string, action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await requireSupabase().functions.invoke('bestieconnect-sync', { body: { workspaceId, action, ...payload } });
  if (error) {
    let msg = '';
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') msg = String(((await ctx.json()) as { error?: string })?.error ?? '');
    } catch { /* keep the generic message */ }
    const status = (error as { context?: { status?: number } }).context?.status;
    if (!msg && (status === 404 || /not found|failed to send/i.test(String((error as Error).message)))) {
      msg = 'The BestieConnect connection is not set up on the server yet (the bestieconnect-sync function needs deploying).';
    }
    throw new Error(msg || errorMessage(error, 'Could not reach BestieConnect.'));
  }
  if (data && typeof data === 'object' && 'error' in data && (data as { error?: string }).error) throw new Error(String((data as { error: string }).error));
  return data as T;
}
