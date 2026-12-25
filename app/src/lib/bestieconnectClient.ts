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

export const BC_SITE = 'https://bestieconnect.com';
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Start the Connect button flow: send the person to BestieConnect's Allow screen with a PKCE challenge. */
export async function startBcConnect(workspaceId: string, workspaceName: string) {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  sessionStorage.setItem('bc-connect', JSON.stringify({ state, verifier, workspaceId }));
  const redirect = window.location.origin + '/bestieconnect';
  const q = new URLSearchParams({ redirect_uri: redirect, state, code_challenge: challenge, code_challenge_method: 'S256', workspace_name: workspaceName.slice(0, 80) });
  window.location.href = BC_SITE + '/connect/lead-agent?' + q.toString();
}

/** Finish the flow when BestieConnect sends the person back. Returns a message, or null if there was nothing to finish. */
export async function finishBcConnect(): Promise<{ ok: boolean; message: string } | null> {
  const p = new URLSearchParams(window.location.search);
  if (!p.get('code') && !p.get('error')) return null;
  const saved = JSON.parse(sessionStorage.getItem('bc-connect') || 'null') as { state: string; verifier: string; workspaceId: string } | null;
  sessionStorage.removeItem('bc-connect');
  window.history.replaceState(null, '', window.location.pathname);
  if (p.get('error')) return { ok: false, message: 'Connection cancelled. Nothing was shared.' };
  if (!saved || saved.state !== p.get('state')) return { ok: false, message: 'That connection could not be confirmed. Click Connect BestieConnect again.' };
  const r = await bcCall<{ company: string }>(saved.workspaceId, 'exchange', { code: p.get('code'), verifier: saved.verifier, redirectUri: window.location.origin + '/bestieconnect' });
  return { ok: true, message: `Connected to ${r.company || 'BestieConnect'}. Your BestieConnect people and lead tasks now show below.` };
}
