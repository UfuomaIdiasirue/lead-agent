// Hosted Lead Agent MCP readiness endpoint.
// Deploy behind HTTPS with LEAD_AGENT_MCP_TOKEN set in server secrets.
// Optional: LEAD_AGENT_MCP_WORKSPACES=workspace-id-1,workspace-id-2
// Optional: LEAD_AGENT_MCP_SCOPES=read_leads,read_grants,create_drafts
// Never put tokens in chat or code. This file alone is not a live deployment.
import http from 'node:http';
const token = process.env.LEAD_AGENT_MCP_TOKEN || '';
const workspaces = new Set((process.env.LEAD_AGENT_MCP_WORKSPACES || '').split(',').map((s) => s.trim()).filter(Boolean));
const scopes = new Set((process.env.LEAD_AGENT_MCP_SCOPES || 'read_leads,read_grants').split(',').map((s) => s.trim()).filter(Boolean));
const hits = new Map();
function rateOk(key) { const now = Date.now(); const rows = (hits.get(key) || []).filter((t) => now - t < 60000);
  if (rows.length >= (scopes.size > 2 ? 60 : 30)) return false; rows.push(now); hits.set(key, rows); return true; }
const server = http.createServer(async (req, res) => {
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (req.url === '/health') return send(200, { ok: true, hostedConfigured: Boolean(token), scopes: [...scopes] });
  if (!token) return send(503, { error: 'Setup needed: set LEAD_AGENT_MCP_TOKEN in server secrets.' });
  if (req.headers.authorization !== `Bearer ${token}`) return send(401, { error: 'Invalid token.' });
  if (!rateOk(req.socket.remoteAddress || 'unknown')) return send(429, { error: 'Rate limit reached. Wait one minute.' });
  let body = ''; for await (const chunk of req) body += chunk;
  let msg = {}; try { msg = JSON.parse(body || '{}'); } catch { return send(400, { error: 'Send JSON.' }); }
  const workspace = msg.params?.arguments?.workspace || msg.workspace || '';
  if (workspaces.size && workspace && !workspaces.has(workspace)) return send(403, { error: 'Workspace not permitted for this token.' });
  if (msg.method === 'tools/list') return send(200, { tools: ['search_leads','list_leads','score_lead','draft_outreach','grant_radar'], scopes: [...scopes] });
  return send(200, { note: 'Authenticated. Live workspace execution stays approve-first in Lead Agent; no message is auto-sent.', scopes: [...scopes] });
});
server.listen(Number(process.env.PORT || 8787), () => console.log('Lead Agent MCP hosted readiness endpoint listening'));
