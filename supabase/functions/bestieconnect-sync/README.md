# bestieconnect-sync (readiness)

Deploy in Supabase: Edge Functions → Deploy new function → name `bestieconnect-sync`, paste `index.ts`, keep Verify JWT ON.
Secrets (Edge Functions → Secrets, never in chat): `BESTIECONNECT_API_URL`, `BESTIECONNECT_API_KEY`, `BESTIECONNECT_WEBHOOK_SECRET`.
Status action returns booleans only. Sync requires: signed-in workspace writer, saved consent + scope in Lead Agent, no wellbeing/individual fields, idempotency key per item (safe retries, no duplicates).
Setup-dependent: BestieConnect has no tasks/projects API yet (audit 2026-12-21). Do not deploy against BestieConnect live until its Phase 0 privacy fixes + API are approved and built.
