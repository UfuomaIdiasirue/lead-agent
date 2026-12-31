# Lead Agent MCP connector

Runs locally over stdio: `node mcp-server/server.mjs`

Tools: `search_leads` (search plan; live execution in your workspace),
`list_leads` (needs your key), `score_lead` (transparent local rubric),
`draft_outreach` (draft only, human approves), `grant_radar` (guidance +
official links). Local tools need no key and send nothing.

Copy-paste configs for Claude Desktop, Cursor and VS Code are in the app:
Setup and extras → "Lead Agent in other AI tools". The key in configs is a
placeholder — replace it with your own `LEAD_AGENT_API_KEY`, never commit it,
never share it in chat. Hosted deployment needs your own server + key; never
expose a database service-role key through this connector.

Hosted readiness: `node mcp-server/hosted.mjs` behind HTTPS, with
`LEAD_AGENT_MCP_TOKEN`, optional `LEAD_AGENT_MCP_WORKSPACES`, and
`LEAD_AGENT_MCP_SCOPES` in server secrets. Token auth, workspace allowlist,
scopes and per-minute rate limits are enforced. Not live until deployed and
verified at its public HTTPS address.
