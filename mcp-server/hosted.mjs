// Hosted Lead Agent other-agent access package. Deploy behind HTTPS.
// Server secrets only: LEAD_AGENT_MCP_TOKEN_SHA256 (hex hash, never the token),
// LEAD_AGENT_MCP_WORKSPACES=workspace-id-1,workspace-id-2 (required allowlist),
// LEAD_AGENT_MCP_SCOPES=read_leads,read_grants,create_draft_searches,create_message_drafts
// Optional legacy: LEAD_AGENT_MCP_TOKEN (plain, hashed in memory at startup).
// This file alone is not a live deployment. No message is auto-sent.
import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';

const hash = (v) => createHash('sha256').update(v).digest('hex');
const expectedHash = (process.env.LEAD_AGENT_MCP_TOKEN_SHA256 || '').trim().toLowerCase()
  || (process.env.LEAD_AGENT_MCP_TOKEN ? hash(process.env.LEAD_AGENT_MCP_TOKEN) : '');
const workspaces = new Set((process.env.LEAD_AGENT_MCP_WORKSPACES || '').split(',').map((s) => s.trim()).filter(Boolean));
const scopes = new Set((process.env.LEAD_AGENT_MCP_SCOPES || 'read_leads,read_grants').split(',').map((s) => s.trim()).filter(Boolean));
const limit = scopes.size > 2 ? 60 : 30;
const hits = new Map();
const TOOL_SCOPES = { search_leads: 'read_leads', list_leads: 'read_leads', score_lead: 'read_leads',
  draft_outreach: 'create_message_drafts', grant_radar: 'read_grants', create_draft_search: 'create_draft_searches' };

function tokenOk(header) {
  if (!expectedHash || !header?.startsWith('Bearer ')) return false;
  const got = Buffer.from(hash(header.slice(7))); const want = Buffer.from(expectedHash);
  return got.length === want.length && timingSafeEqual(got, want);
}
function rateOk(key) {
  const now = Date.now(); const rows = (hits.get(key) || []).filter((t) => now - t < 60000);
  if (rows.length >= limit) return false; rows.push(now); hits.set(key, rows); return true;
}
const configured = () => Boolean(expectedHash && workspaces.size && scopes.size);

const server = http.createServer(async (req, res) => {
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (req.url === '/health') return send(200, { ok: true, configured: configured(), scopes: [...scopes],
    workspacesConfigured: workspaces.size, rateLimitPerMinute: limit,
    note: configured() ? 'Configured. Verify from outside after deploy.' : 'Setup needed: token hash, workspace allowlist and scopes in server secrets.' });
  if (!configured()) return send(503, { error: 'Setup needed: token hash, workspace allowlist and scopes in server secrets.' });
  if (!tokenOk(req.headers.authorization)) return send(401, { error: 'Invalid token.' });
  if (!rateOk(req.socket.remoteAddress || 'unknown')) return send(429, { error: 'Rate limit reached. Wait one minute.' });
  let body = ''; for await (const chunk of req) body += chunk;
  let msg = {}; try { msg = JSON.parse(body || '{}'); } catch { return send(400, { error: 'Send JSON.' }); }
  const workspace = msg.params?.arguments?.workspace || msg.workspace || '';
  if (!workspace || !workspaces.has(workspace)) return send(403, { error: 'Workspace not permitted for this token.' });
  if (msg.method === 'tools/list') return send(200, { tools: Object.keys(TOOL_SCOPES).filter((t) => scopes.has(TOOL_SCOPES[t])), scopes: [...scopes] });
  const tool = msg.params?.name || msg.tool || '';
  if (tool && !(TOOL_SCOPES[tool] && scopes.has(TOOL_SCOPES[tool]))) return send(403, { error: 'Scope not permitted for this token.' });
  return send(200, { note: 'Authenticated. Live workspace execution stays approve-first in Lead Agent; no message is auto-sent.', scopes: [...scopes] });
});
server.listen(Number(process.env.PORT || 8787), () => console.log('Lead Agent hosted other-agent package listening'));
