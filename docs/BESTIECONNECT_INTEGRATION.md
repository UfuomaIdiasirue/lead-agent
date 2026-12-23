# BestieConnect × Lead Agent — integration plan (started 23 Dec 2026)

Owner approved starting integration. Audit-first; BestieConnect existing
features/auth/data/design/stack are preserved. **Nothing in BestieConnect
(repo or live) is modified by this slice** — separate approval required.

## Audit facts that shape the design
Source: `workspace/bestieconnect/audit/BESTIECONNECT_AUDIT.md` (2026-12-21).
- BestieConnect: React 18 + Vite + Tailwind SPA, Supabase only, no router,
  no API layer / Edge Functions, email/password auth, company admin vs
  employee roles derived from data.
- **No tasks, projects, teams, workload or automation tables exist.** The
  sync target must be built (audit Phase 0 safety → Phase 1 foundation).
- Urgent privacy items before any integration data flows: possible
  anon-readable `user_relationship_responses` view; Amplitude Session
  Replay at sample rate 1 on mental-health content; migration set is not
  a reproducible baseline (core wellbeing schema undefined in repo);
  fabricated company analytics must not be surfaced as real.

## Ownership split (spec §23–26)
- Lead Agent owns discovery, qualification, pipeline, campaigns.
- BestieConnect owns team execution (tasks/projects) and wellbeing.
- Linking is explicit, consent-based, scoped, revocable. No passwords
  stored in Lead Agent; API key + webhook secret live in Supabase Secrets.

## Lead Agent side — built now (live)
- `/bestieconnect` page: link company (name/ID/URL, non-secret), choose
  scopes, record consent (who/when), save read-back verified in
  `businesses.icp.bestieconnect` (no migration), unlink by clearing scopes.
- Sync preview: top leads → exact task payloads with deterministic
  idempotency keys; dedupe on retry. Sync button disabled honestly until
  API + secrets exist — no mock success.
- `lib/bestieconnect.ts`: validation, lead→task, campaign→tasks,
  forbidden-field stripping (mood/vent/health/…), wellbeing aggregate
  guard (cohort ≥ 5, else null), readiness checklist, contract strings.
- `supabase/functions/bestieconnect-sync`: status booleans; sync checks
  JWT + workspace writer + saved consent/scope, rejects wellbeing fields,
  forwards with Bearer key + Idempotency-Key; aggregate action refuses
  cohort < 5.

## Contract (for the BestieConnect build, needs approval)
- `POST /tasks {type,title,body,source,entity_id,idempotency_key}`
  → `201 {task_id}` first time, `200 {task_id,duplicate:true}` on retry.
- Webhooks to Lead Agent signed HMAC-SHA256: `task.updated`,
  `wellbeing.aggregate {company_id,cohort_size>=5,metric,value,period}`.
  Individual wellbeing data is rejected at both ends.
- Auth: per-company scoped Bearer key; revoke = unlink. Backoff retries
  reuse the same idempotency key; conflicts return current state.

## Phases
0. BestieConnect safety (approval): fix anon view, session replay,
   schema baseline, remove fabricated metrics.
1. BestieConnect foundation: unified membership/teams/RBAC + tasks/
   projects tables + minimal API (above contract) + webhook signing.
2. Connect: add secrets, deploy `bestieconnect-sync`, test one lead,
   verify retry creates no duplicate, then enable Sync button.
3. Two-way: task status back to pipeline; wellbeing aggregates (≥5)
   into Growth next-best-actions; campaign tasks with approve-before-post.

## Open questions for owner
Live BestieConnect URL/domain and which Supabase project is authoritative;
permission for read-only live schema inspection; Phase 0 approval.
