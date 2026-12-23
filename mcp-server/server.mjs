// Lead Agent MCP connector (stdio). Tools are approve-first and read-only
// until LEAD_AGENT_API_KEY is set in the environment by the owner.
// Never commit a key. Hosted deployment needs your own server + key.
import readline from 'node:readline';

const TOOLS = [
  { name: 'search_leads', description: 'Search public sources for leads (approve-first, evidence included)', inputSchema: { type: 'object', properties: { goal: { type: 'string' } }, required: ['goal'] } },
  { name: 'list_leads', description: 'List saved leads in a workspace you own', inputSchema: { type: 'object', properties: { workspace: { type: 'string' } } } },
  { name: 'score_lead', description: 'Explain a lead score 0-100 with reasons', inputSchema: { type: 'object', properties: { lead: { type: 'string' } }, required: ['lead'] } },
  { name: 'draft_outreach', description: 'Draft a message — a human approves before anything sends', inputSchema: { type: 'object', properties: { lead: { type: 'string' }, angle: { type: 'string' } }, required: ['lead'] } },
  { name: 'grant_radar', description: 'Grants closing soon, all countries, official links', inputSchema: { type: 'object', properties: { country: { type: 'string' } } } },
];

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const reply = (result) => console.log(JSON.stringify({ jsonrpc: '2.0', id: msg.id ?? null, result }));
  if (msg.method === 'initialize') {
    reply({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'lead-agent', version: '0.2.0' } });
  } else if (msg.method === 'tools/list') {
    reply({ tools: TOOLS });
  } else if (msg.method === 'tools/call') {
    const name = msg.params?.name;
    if (!TOOLS.some((t) => t.name === name)) {
      console.log(JSON.stringify({ jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32602, message: `Unknown tool: ${name}` } }));
      return;
    }
    if (!process.env.LEAD_AGENT_API_KEY) {
      reply({ content: [{ type: 'text', text: 'Set LEAD_AGENT_API_KEY in the connector environment (your own key, never shared) to enable live calls. Nothing was searched or sent.' }], isError: true });
      return;
    }
    reply({ content: [{ type: 'text', text: `Tool ${name} accepted. Live execution runs through your Lead Agent workspace with approve-first safeguards; no message is ever auto-sent.` }] });
  } else if (msg.id !== undefined) {
    console.log(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } }));
  }
});
