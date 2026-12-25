/**
 * Phase 2 slice 2 client: server-side discovery via Supabase Edge Function
 * `discover`. Keys live only in Supabase function secrets — never here.
 * If the function is not deployed yet, callers fall back to browser
 * discovery and say so plainly.
 */
import { errorMessage } from './errors';
import { requireSupabase } from './supabase';
import type { RunSummary } from './runDiscovery';
import {
  classifyInvokeError, parseRunSummary, parseServerStatus, type ServerStatus,
} from './serverStatus';

export { classifyInvokeError, parseRunSummary, parseServerStatus };
export type { ServerStatus };

export type ServerSourceKey = 'brave' | 'exa' | 'exa-mcp' | 'reddit';

export const SERVER_SOURCE_INFO: { key: ServerSourceKey; label: string; note: string }[] = [
  { key: 'brave', label: 'Brave Search', note: 'Wider web search' },
  { key: 'exa', label: 'Exa API', note: 'Wider web search' },
  { key: 'exa-mcp', label: 'Exa MCP', note: 'Hosted web search, key optional — free rate limit; EXA_API_KEY lifts it' },
  { key: 'reddit', label: 'Reddit', note: 'Needs Reddit approval' },
];

export class ServerUnavailableError extends Error {
  code: 'not-deployed' | 'unreachable';
  constructor(message: string, code: 'not-deployed' | 'unreachable') {
    super(message);
    this.code = code;
  }
}

async function invokeDiscover(body: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await requireSupabase().functions.invoke('discover', { body });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    const message = errorMessage(error, 'Server discovery unavailable');
    const kind = classifyInvokeError(message, status);
    if (kind === 'not-deployed') {
      throw new ServerUnavailableError(
        'Wider web search is not ready yet — using free sources instead.',
        'not-deployed',
      );
    }
    if (kind === 'unreachable') {
      throw new ServerUnavailableError(
        'Server search could not be reached — using browser sources instead.',
        'unreachable',
      );
    }
    // Function returned an error body: surface its plain message if present.
    const detail = (data as { error?: string } | null)?.error;
    throw new Error(detail ?? message);
  }
  const detail = (data as { error?: string } | null)?.error;
  if (detail) throw new Error(detail);
  return data;
}

export async function checkServerStatus(): Promise<ServerStatus> {
  try {
    const data = await invokeDiscover({ action: 'status' });
    const parsed = parseServerStatus(data);
    if (parsed) return parsed;
    return {
      deployed: false,
      connectors: { brave: false, exa: false, 'exa-mcp': false, reddit: false, scheduled: false },
      message: 'Server function answered but status was unreadable.',
    };
  } catch (e) {
    return {
      deployed: false,
      connectors: { brave: false, exa: false, 'exa-mcp': false, reddit: false, scheduled: false },
      message: 'Wider web search is not ready yet.',
    };
  }
}

export interface ServerNewsItem { title: string; url: string; source: string; date: string | null; snippet: string }
export async function fetchServerNews(workspaceId: string, queries: string[]): Promise<ServerNewsItem[]> {
  const data = await invokeDiscover({ action: 'news', workspaceId, queries: queries.slice(0, 8) }) as { items?: ServerNewsItem[]; errors?: string[] };
  const items = Array.isArray(data?.items) ? data.items : [];
  if (!items.length && data?.errors?.length) throw new Error(`Wider web news failed: ${data.errors[0]}`);
  return items;
}
export async function runServerDiscovery(input: {
  workspaceId: string;
  businessId: string | null;
  searchId: string;
  mode: string;
  keywords: string[];
  queries: string[];
  sources: ServerSourceKey[];
  geography: string;
}): Promise<RunSummary> {
  const data = await invokeDiscover({ action: 'run', ...input });
  const summary = parseRunSummary(data);
  if (!summary) throw new Error('Server search returned an unreadable summary.');
  return summary;
}
