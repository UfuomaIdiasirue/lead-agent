# Hosted other-agent access: deploy checklist

Setup-needed until every step is verified. This package is not live by itself.

1. Create a workspace token in Lead Agent Finish setup and copy it once.
2. Hash it with SHA-256 locally. Save only the hash as `LEAD_AGENT_MCP_TOKEN_SHA256` in server secrets.
3. Set `LEAD_AGENT_MCP_WORKSPACES` to the allowed workspace IDs.
4. Set `LEAD_AGENT_MCP_SCOPES` to the smallest scopes needed.
5. Deploy `hosted.mjs` behind a secure address.
6. Open `/health` from outside. It must say configured, with scopes and workspace count, and no secret values.
7. Test one allowed read request, one blocked workspace, one blocked scope and the rate limit.
8. Revoke and replace the token if it is ever shared. No message is auto-sent.
