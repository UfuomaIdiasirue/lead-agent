// Lead Agent MCP connector (stdio).
// Local tools (score_lead, draft_outreach, search_plan, grant_radar guidance)
// run on your computer with no key and send nothing. Live workspace calls
// (list_leads, search_leads execution) need LEAD_AGENT_API_KEY in the
// environment, set by the owner. Never commit a key. Hosted deployment
// needs your own server + key. Approve-first: no message is ever auto-sent.
import readline from 'node:readline';

const TOOLS = [
  { name: 'search_leads', description: 'Build a public-source search plan for a goal; live execution runs in your Lead Agent workspace (approve-first, evidence included)', inputSchema: { type: 'object', properties: { goal: { type: 'string' } }, required: ['goal'] } },
  { name: 'list_leads', description: 'List saved leads in a workspace you own (needs LEAD_AGENT_API_KEY)', inputSchema: { type: 'object', properties: { workspace: { type: 'string' } } } },
  { name: 'score_lead', description: 'Explain a lead score 0-100 with reasons from the evidence text you provide', inputSchema: { type: 'object', properties: { lead: { type: 'string' } }, required: ['lead'] } },
  { name: 'draft_outreach', description: 'Draft a message from evidence — a human approves before anything sends', inputSchema: { type: 'object', properties: { lead: { type: 'string' }, angle: { type: 'string' }, sender: { type: 'string' } }, required: ['lead'] } },
  { name: 'grant_radar', description: 'How to check grants closing soon, all countries, official links', inputSchema: { type: 'object', properties: { country: { type: 'string' } } } },
];

const INTENT = [
  ['buying intent', /\b(looking for|need|seeking|recommend|alternative to|switching from|hire|buy)\b/i, 30],
  ['pain stated', /\b(struggling|frustrated|problem|broken|too expensive|no reply|burnout|overwhelmed)\b/i, 20],
  ['timing signal', /\b(now|this week|urgent|deadline|launching|hiring|funding|raised)\b/i, 15],
  ['specific detail', /\b(team of|staff|employees|customers|users|budget|\$|₦|per month)\b/i, 15],
  ['public contact route', /\b(apply|contact|email us|careers|book a call)\b/i, 10],
];

export function scoreLead(text) {
  const t = String(text ?? '');
  const reasons = [];
  let score = 10;
  for (const [label, re, points] of INTENT) {
    if (re.test(t)) { score += points; reasons.push(`${label} (+${points})`); }
  }
  if (t.trim().length < 40) { score -= 10; reasons.push('very little evidence (-10)'); }
  score = Math.max(0, Math.min(100, score));
  return { score, reasons, note: 'Transparent local rubric from the evidence text only. The workspace score also uses your business profile and feedback.' };
}

export function draftOutreach(lead, angle = '', sender = '') {
  const evidence = String(lead ?? '').trim().slice(0, 280);
  const lines = [
    'Hello,',
    '',
    `I saw your public post: "${evidence}"`,
    angle ? `One idea that may help: ${angle}` : 'I help teams with exactly this kind of problem and can share a short, specific idea if useful.',
    '',
    'Open to a brief reply here? No pressure either way.',
    sender ? `\n${sender}` : '',
    '\nReply stop and I will not contact you again.',
  ].filter(Boolean);
  return { draft: lines.join('\n'), note: 'Draft only. A human must approve before anything sends. Only contact people through routes they publicly invite.' };
}

export function searchPlan(goal) {
  const g = String(goal ?? '').trim();
  return {
    goal: g,
    queries: [
      `looking for ${g}`, `need help with ${g}`, `${g} alternative`,
      `recommend ${g}`, `switching from ${g}`, `${g} hiring OR funding OR launching`,
    ],
    sources: ['Hacker News', 'GitHub', 'Dev.to', 'Stack Exchange', 'Bluesky', 'job feeds', 'wider web search (Exa)'],
    note: 'Run these in Lead Agent Find people for scored leads with evidence, dates and approach plans. Public sources only; blocked or logged-in pages are never scraped.',
  };
}

function callTool(name, args = {}) {
  if (name === 'score_lead') return scoreLead(args.lead);
  if (name === 'draft_outreach') return draftOutreach(args.lead, args.angle, args.sender);
  if (name === 'search_leads') {
    const plan = searchPlan(args.goal);
    if (!process.env.LEAD_AGENT_API_KEY) {
      return { ...plan, liveExecution: 'Set LEAD_AGENT_API_KEY in the connector environment (your own key, never shared) or run the plan in your Lead Agent workspace. Nothing was searched or sent.' };
    }
    return { ...plan, liveExecution: 'Key present. Live execution runs through your Lead Agent workspace with approve-first safeguards; no message is ever auto-sent.' };
  }
  if (name === 'grant_radar') {
    return {
      note: `Open Lead Agent Grant Radar (all countries by default${args.country ? `, filter: ${args.country}` : ''}) for amounts, eligibility, deadlines and official links. Deadlines are checked on a shown date — always confirm on the official page before applying.`,
      applyOnce: 'Before applying for any grant or job, open the Applied page (https://lead-agent.pages.dev/applied). Skip anything marked Applied or Started. Press "I applied" straight after sending. This connector cannot see that list itself.',
      url: 'https://lead-agent.pages.dev/grants',
    };
  }
  if (name === 'list_leads') {
    if (!process.env.LEAD_AGENT_API_KEY) {
      return { error: 'Set LEAD_AGENT_API_KEY in the connector environment (your own key, never shared) to list workspace leads. Nothing was read.' };
    }
    return { note: 'Key present. Workspace lead listing runs through your signed-in Lead Agent workspace so row-level security applies; this local connector never holds your database keys.' };
  }
  return null;
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const reply = (result) => console.log(JSON.stringify({ jsonrpc: '2.0', id: msg.id ?? null, result }));
  if (msg.method === 'initialize') {
    reply({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'lead-agent', version: '0.3.0' } });
  } else if (msg.method === 'tools/list') {
    reply({ tools: TOOLS });
  } else if (msg.method === 'tools/call') {
    const name = msg.params?.name;
    if (!TOOLS.some((t) => t.name === name)) {
      console.log(JSON.stringify({ jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32602, message: `Unknown tool: ${name}` } }));
      return;
    }
    const result = callTool(name, msg.params?.arguments ?? {});
    reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], isError: Boolean(result?.error) });
  } else if (msg.id !== undefined) {
    console.log(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } }));
  }
});
