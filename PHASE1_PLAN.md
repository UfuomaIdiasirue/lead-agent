# Lead Agent — Phase 1 Build Plan

**Date:** 22 December 2026 · **Owner:** Ufuoma (solo builder, Nigeria) · **Status:** plan only, no code yet
**Spec:** `Lead_Agent_Complete_Product_Specification_v2_3.pdf` (v2.0 + addenda v2.1 universal discovery, v2.2 BestieConnect integration, v2.3 AI search/visibility/GitHub)
**Live today:** marketing site + sample-data demo at https://ufuomaidiasirue.github.io/lead-agent/ (repo `UfuomaIdiasirue/lead-agent`). Domain to be bought later; site is already domain-ready.

## The one-sentence strategy

Build the smallest real version that proves one thing: **a user describes a target in plain words and gets back real, evidence-backed leads they judge useful** — using free sources first, one database, one auth system, and no paid API until free sources are proven insufficient. Everything in the spec that does not serve that proof waits.

Phase 1 in this plan = spec **V1/P0** (workspaces, website onboarding, core discovery, scoring/evidence/dedup/board, export, saved searches) **plus a thin Grant Radar v1** pulled forward from P1 because grants are Ufuoma's own immediate use case and a strong demo. Classifieds/Telegram discovery, SEO/SEM prospecting beyond a basic analyser, and everything V2/V3 are explicitly deferred (see §4.8).

---

## 1. Recommended stack

### 1.1 The stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | **React + Vite + TypeScript + Tailwind** (same as BestieConnect) | Ufuoma already knows it; AI coding help is strongest on it; no new learning curve. App lives in the same `lead-agent` repo under `app/` (marketing site stays at repo root), or a separate repo if that gets messy — decide at S0, default same repo. |
| Auth | **Supabase Auth** (email + password, magic link; Google later) | Already used in BestieConnect; free tier covers 50,000 monthly active users; no auth code to write or secure ourselves. |
| Database | **Supabase Postgres + Row Level Security (RLS)** | One database for everything; RLS gives workspace isolation at the database level, not just in app code. JSONB columns absorb messy source data. |
| Backend / jobs | **Supabase Edge Functions** (Deno/TypeScript) + a **job table** in Postgres + `pg_cron` | Discovery runs as background jobs, not in the browser. Edge Functions keep secrets server-side and sit next to the database. Jobs are chunked (one source, one query batch per invocation) so function time limits don't bite. |
| Hosting (frontend) | **Cloudflare Pages** for the app; marketing site stays on GitHub Pages until the domain arrives, then both move behind the domain (`/` site, `app.` subdomain) | Free, fast, Ufuoma already has Cloudflare interest and Staycai runs on Workers. Pages free: unlimited static requests/bandwidth, 500 builds/month. |
| Email (system) | **Resend** for auth-adjacent/system mail (alerts, digests) once domain exists; Supabase built-in mail until then | Free tier 3,000 emails/month (100/day cap). Outreach email is **drafts only** in Phase 1 — no sending (see §4, S5). |
| AI (extraction/scoring assist) | **One small/cheap model behind a provider-independent adapter**, structured JSON in/out, hard budget caps; rules-only fallback | See §3.5 and §6. The product must work (worse) with AI switched off — scoring rubric is transparent rules first, AI assists extraction/classification. |
| Search APIs | **Free structured sources first** (§3.3); then **Exa** (best free allowance) or Brave as the first paid web-search provider, behind the same connector interface | Spec v2.3 requires provider independence. Don't pay before S1 proves demand. |

### 1.2 Discovery backend: the three options, honestly

| Option | Cost | Limits that matter | Verdict |
|---|---|---|---|
| **Supabase Edge Functions** | Free tier: 500,000 invocations/month included | Per-invocation wall-clock/CPU limits (design for short chunks, ~tens of seconds); Deno runtime; cold starts | **Start here.** Zero new infrastructure, secrets + DB in one place. Chunked job design avoids the limits. |
| **Cloudflare Workers** | Free: 100,000 requests/day but only **10 ms CPU per request** — too tight for parsing/scoring batches. Paid: **$5/month** minimum, 10M requests + 30M CPU-ms included, up to 30 s CPU/request | 128 MB memory; different runtime quirks; another dashboard/secrets store | **First upgrade path** if Edge Functions chafe. $5/month is cheap and Staycai already lives there. |
| **Hostinger VPS** (already owned) | Sunk cost | Root box with 72 pending updates and a pending restart (seen 2026-12-21); unknown what's deployed; Ufuoma becomes the sysadmin: patching, TLS, monitoring, backups, securing a box that holds user data and API keys | **Not for Phase 1.** Revisit only for a long-running crawler/worker later, after it's audited and patched. A solo builder's scarcest resource is attention; a VPS eats it. |

### 1.3 Alternatives rejected

- **Next.js / SSR frameworks** — more moving parts, hosting constraints, no SEO need inside a logged-in app. The marketing site already handles SEO as static HTML.
- **Firebase** — would split knowledge away from BestieConnect's Supabase/Postgres; RLS + SQL fit relational lead/evidence data better than Firestore documents.
- **Custom Node/Python API server from day one** — a server to patch, deploy and pay for before there's a product. Edge Functions + Postgres cover Phase 1.
- **Building on SignalScout's codebase as-is** — it's a frontend-only prototype with synthetic data and heuristic scores. Reuse its board/UX ideas and any clean components, but start the real app fresh so auth, RLS and the data model are right from the first commit (Decision 6).
- **No-code / Bubble-style builders** — discovery engine, scoring and multi-source jobs outgrow them immediately; lock-in risk.
- **Self-hosted Supabase on the VPS** — same sysadmin trap as above, for saving $0–25/month.

---

## 2. Data model

Postgres (Supabase). Every user-owned table carries `workspace_id`; RLS policies check workspace membership. IDs are UUIDs. `created_at`/`updated_at` everywhere. JSONB (`raw`, `metadata`) stores source payloads so new sources don't need migrations.

### 2.1 Core tables

| Table | Key fields | Notes |
|---|---|---|
| `profiles` | `id` (= auth user), `display_name`, `email`, `country`, `plan`, `created_at` | One per Supabase Auth user. |
| `workspaces` | `id`, `owner_id`, `name`, `slug`, `business_model` (B2B/B2C/marketplace/…/mixed), `created_at` | Multi-business from day one (spec §9). BestieConnect and Staycai become Ufuoma's first two workspaces. |
| `workspace_members` | `workspace_id`, `user_id`, `role` (owner/admin/member/viewer), `invited_by`, `joined_at` | Unique (workspace, user). All RLS checks go through this table. |
| `businesses` (products/offers) | `id`, `workspace_id`, `name`, `website_url`, `description`, `icp` (JSONB: who uses/pays/decides, pains, keywords, geographies), `keywords[]`, `competitors[]` | A workspace can have several offers. ICP is user-editable; AI drafts it (S2), never silently overwrites. |
| `searches` | `id`, `workspace_id`, `business_id`, `goal_text` (plain words), `mode` (customers/users/sellers/partners/conversations/emerging/grants), `plan` (JSONB: generated queries + chosen sources), `status`, `is_saved`, `schedule` (null/daily/weekly), `last_run_at`, `budget` (max source calls / AI spend) | The search *plan* is stored and shown to the user before/while running — transparency per spec v2.3. |
| `search_runs` | `id`, `search_id`, `started_at`, `finished_at`, `status`, `stats` (JSONB: per-source counts, errors, cost), `triggered_by` (manual/schedule) | One row per execution; saved searches create runs on schedule and only surface *new* leads. |
| `jobs` | `id`, `type` (discover_source, fetch_page, score_batch, analyse_site, send_digest…), `payload` (JSONB), `status` (queued/running/done/failed), `attempts`, `run_after`, `locked_at`, `error` | The queue. Edge Function worker claims jobs with `FOR UPDATE SKIP LOCKED`. Simple, debuggable, no extra service. |
| `sources` | `id`, `key` (hn_algolia, github, brave…), `name`, `kind` (api/web/directory/curated), `access` (free/keyed/paid), `terms_notes`, `rate_limit`, `enabled` | Registry so source status is explicit (spec: "clear source status"). Seeded, admin-edited. |
| `leads` (prospects/opportunities) | `id`, `workspace_id`, `business_id`, `kind` (organisation/person/opportunity), `name`, `website_url`, `domain` (normalised, for dedup), `country`, `industry`, `classification` (active_buyer/high_intent/potential/future/user/decision_maker/influencer/seller/partner/grant/investor/accelerator), `stage` (new/sent/replied/interested/customer/not_interested), `score` (0–100), `score_breakdown` (JSONB per dimension), `contact_routes` (JSONB: only publicly published routes), `first_seen_at`, `last_seen_at`, `source_keys[]` | Board stages exactly as spec. Grants/investors/accelerators are `kind=opportunity` with extra fields in `metadata` (deadline, amount, eligibility) — one pipeline, not three apps. |
| `evidence` | `id`, `lead_id`, `search_run_id`, `source_key`, `url`, `quote` (short excerpt), `published_at`, `retrieved_at`, `signal_type` (request/complaint/hiring/funding/deadline/mention…), `raw` (JSONB) | **The heart of the product.** No lead without ≥1 evidence row. Quote + link + date, always. |
| `lead_searches` | `lead_id`, `search_id`, `run_id`, `is_new` | Which searches found this lead; powers "only new since last run". |
| `outreach_drafts` | `id`, `lead_id`, `workspace_id`, `channel` (email/linkedin_manual/x_manual…), `subject`, `body`, `status` (draft/approved/sent_manually/discarded), `created_by` (ai/user), `approved_by`, `approved_at` | Phase 1: draft + approve + copy/export only. No auto-send, ever, without a later explicit feature. |
| `do_not_contact` | `id`, `workspace_id`, `match_type` (domain/email/name), `value` (normalised), `reason`, `created_at` | Checked at ingestion *and* before any draft is shown as sendable. Opt-outs land here permanently. |
| `feedback` | `id`, `lead_id`, `workspace_id`, `user_id`, `label` (customer/interested/not_interested/wrong_audience/unqualified/competitor_user/referral), `note`, `created_at` | Spec v2.1 learning loop, workspace-scoped. Phase 1 just collects it cleanly; learning from it is V3. |
| `usage_events` | `id`, `workspace_id`, `kind` (source_call/ai_call/email), `provider`, `units`, `cost_usd`, `search_run_id`, `created_at` | Per-workspace metering + budget caps from day one (spec v2.3). Prevents surprise bills and abuse. |
| `audit_log` | `id`, `workspace_id`, `user_id`, `action`, `entity`, `entity_id`, `details` (JSONB), `created_at` | Who approved what, which provider/query produced a lead, sync events later. |
| `site_analyses` | `id`, `workspace_id`, `business_id`, `url`, `status`, `report` (JSONB: checks, findings, recommendations), `score`, `created_at` | S6 analyser output; dated, repeatable. |
| `grant_programmes` (curated) | `id`, `funder`, `programme`, `url`, `amount_text`, `eligible_countries[]`, `eligibility`, `opens_at`, `deadline_at`, `status` (open/announced/recurring_pattern/unverified), `last_verified_at`, `source_notes` | Grant Radar v1 backbone (S3): curated + verified rows first, automated discovery second. Never label an inferred reopening "open". |

### 2.2 Tenancy & RLS notes

- **RLS on every user table.** Policy pattern: row visible iff `workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid())`; writes additionally check role (viewer = read-only).
- Edge Functions use the service-role key **only** inside job processing, always scoping queries by `workspace_id` from the job payload; user-facing functions forward the user's JWT so RLS applies.
- `sources` and `grant_programmes` are global reference data: readable by all authenticated users, writable only by admin/service role. A workspace's *match* to a grant is a `leads` row in that workspace — the programme catalogue itself is shared.
- Dedup keys: `leads.domain` (normalised registrable domain) for organisations; normalised profile URL for people; `(funder, programme, deadline)` for grants. Unique index per workspace: `(workspace_id, dedup_key)`.
- Soft-delete (`deleted_at`) on leads/workspaces; hard-delete path for account deletion requests (NDPA/GDPR, §5).
- Migrations in the repo (`supabase/migrations/`), applied via Supabase CLI — reproducible baseline, the lesson from the BestieConnect audit.

---

## 3. Discovery engine design

### 3.1 Pipeline (per search run)

```
goal (plain words) + business ICP
  → 1. PLAN      generate queries per source (rules/templates first, AI optional)
  → 2. FETCH     connector per source returns normalised candidate items
  → 3. FILTER    cheap rules: dedup, do-not-contact, date, language, obvious junk
  → 4. ENRICH    fetch promising public pages (robots-respecting), extract text
  → 5. EXTRACT   entities + evidence quotes (rules/regex; AI assist if enabled)
  → 6. CLASSIFY  prospect type + signal type (spec v2.1 taxonomy)
  → 7. SCORE     transparent rubric (§3.5) → 0–100 + breakdown + rationale
  → 8. STORE     upsert leads + evidence; mark new vs seen; update run stats/cost
```

Each stage is a job type; a failing source marks its job failed and the run completes with partial results (spec: multi-source resilience). The user sees per-source status, never a silent empty result.

### 3.2 Query planning from plain words

- Input: goal text + mode + business ICP (keywords, audience, geography, business model).
- **v1 planner is template-based, no AI required:** combine ICP keywords × intent phrases per mode ("looking for", "recommend", "alternative to", "need help with", "hiring", "grant", "deadline"…) × geography terms; cap at ~6–10 queries per source. The generated plan is shown to the user and editable before running — this is also the demo already on the marketing site, made real.
- **AI upgrade (optional, S2+):** small model expands synonyms/problem statements and picks sources; output is the same plan JSON, so nothing downstream changes. If AI is off or over budget, templates run.
- Ambiguity: if geography/audience is missing and materially changes results, the UI asks one short question instead of guessing (spec v2.3 §11.1) — a form field, not a chatbot.

### 3.3 Source connectors

One interface for every source:

```ts
interface SourceConnector {
  key: string;
  planQueries(plan: SearchPlan): SourceQuery[];        // adapt generic queries
  fetch(q: SourceQuery, ctx: RunContext): Promise<CandidateItem[]>;
  // CandidateItem: { title, url, snippet, publishedAt?, author?, org?, raw }
}
```

Connectors handle their own rate limiting, pagination caps, and error reporting; the engine handles dedup/scoring/storage. Adding a source = one new file + one `sources` row.

**First sources — free, no key or free key (S1):**

| Source | Finds | Access | Watch-outs |
|---|---|---|---|
| Hacker News (Algolia API) | Ask HN requests, launches, hiring, complaints | Free, no key | Tech-skewed; great for Staycai/dev tools |
| GitHub API (search issues/repos) | People requesting tools, competitor complaints, OSS partners | Free; read-only PAT raises limit (60/hr unauthenticated → 5,000/hr authenticated) | Respect search rate limits; public data only |
| Dev.to API | Developer articles/discussions, demand signals | Free, no key for reads | Dev audience only |
| Stack Exchange API | Developers describing problems | Free; app key raises quota (300/day → 10,000/day) | Register app key (spec prerequisite) |
| Bluesky public API (AppView) | Public posts by keyword | Free, no auth for public reads | Rate limits; public posts only |
| Remote OK API | Remote companies hiring (potential-buyer signal) | Free JSON feed; attribution expected | Hiring ≠ buying; score as potential, label honestly |
| YC company directory | Startups by industry/remote | No official public API — use only permitted access; check terms before any automated collection | **Verify terms first**; may start as manual/curated import |
| Company websites (direct fetch) | Keywords, contact pages, tech signals | Public pages, robots.txt respected | Only fetch pages surfaced by other sources or user-supplied; no crawling the web at large |

**Keyed/paid web search (add after S1 proves value, S3–S4):**

| Provider | Pricing (checked Dec 2026) | Notes |
|---|---|---|
| **Exa** | $10 free credits/month, no card (~2,500 Lite searches); Lite $4/1,000, Auto $7/1,000, Deep $12/1,000 | **Recommended first paid provider**: biggest free allowance, returns page text/highlights with results (saves separate fetching), semantic search suits "find companies like X". |
| **Brave Search API** | No free plan since Feb 2026; $5 free credit/month per plan (card required, ~1,000 searches), then $5/1,000 requests, 50 req/s | Spec's original choice; good conventional web index. Terms restrict storing/caching results — check what evidence retention is allowed before building on it. |
| **Tavily** | 1,000 free credits/month, no card (1 credit = basic search); pay-as-you-go $0.008/credit ($8/1,000) | Search + extract + crawl in one API; simplest, priciest per search at volume. |

Provider independence (spec v2.3): all three sit behind the connector interface; route by task/cost; per-workspace monthly caps in `usage_events`; automatic stop at budget, never a surprise bill.

**Explicitly not sources (Phase 1):** logged-in scraping of LinkedIn/Instagram/Facebook/X; private Telegram/Discord; Reddit API dependence; classifieds scraping (Craigslist/Gumtree/OLX ToS + anti-bot make this a legal/engineering project of its own — deferred from spec P0 with eyes open, §4.8); guessed-email databases.

### 3.4 Dedup & evidence

- **Dedup:** normalise URL (strip tracking params), domain, and name (lowercase, strip legal suffixes). Same organisation from HN + GitHub + web = one lead, three evidence rows, `source_keys` merged. People dedup by profile URL; never merge people by name alone.
- **Evidence capture:** every candidate that survives filtering stores quote (short excerpt, ≤ ~300 chars), source URL, published date (or "date unknown" — never invented), retrieved date, signal type. Scores must cite evidence; a lead with no quotable evidence is discarded, not scored low.
- **Freshness:** `last_seen_at` updates on re-discovery; stale leads (>180 days, no new evidence) are visually aged on the board, not deleted.

### 3.5 Scoring model v1 — transparent rubric, not fake AI

Weighted dimensions (spec v2.1 §18), each scored from observable evidence, total 0–100. Every dimension shows its reason in the UI ("+25 buying intent: post says 'looking for a tool to…'").

| Dimension | Weight | How it's scored (v1 rules) |
|---|---|---|
| Product relevance | 25 | Keyword/ICP term overlap in evidence + page text |
| Buying intent | 25 | Explicit request phrases ("looking for", "need", "recommend", "budget") > comparison > problem mention > general mention |
| Problem relevance | 15 | Pain-point phrases from ICP present in evidence |
| Recency | 15 | ≤7 days full, decaying to 0 at 180 days; unknown date = half, labelled |
| Geographic fit | 10 | Stated location matches target geography; unknown = neutral |
| Decision authority | 5 | Role words in public profile/post (founder, HR lead, ops manager…) |
| Purchasing evidence | 5 | Public budget/procurement/hiring signals only; absent = 0, never guessed |

- Classification (active buyer / high-intent / potential / future / user / decision-maker / influencer / seller / partner) is rule-derived from signal type + intent phrases; AI may *suggest* reclassification later, user feedback (§2.1 `feedback`) is the ground truth.
- **No conversion-likelihood number in Phase 1** — spec allows it only with sufficient outcome data, which won't exist yet. Showing one would be fake precision.
- AI's Phase 1 jobs, if enabled: ICP drafting from a website (S2), query expansion, entity/evidence extraction from messy pages, outreach draft writing (S5). AI never invents the score; it can propose dimension inputs that rules then weight. All AI output is labelled as AI-generated in the UI.

---

## 4. Slice-by-slice roadmap

Effort = focused days for Ufuoma + AI coding help, assuming decisions in §7 are made. Slices ship to real users (starting with Ufuoma) one at a time; each ends with something usable.

### S0 — Foundation (3–5 days)
- **Goal:** a logged-in empty product with correct bones.
- **Features:** repo structure (`app/` React+Vite+TS+Tailwind), Supabase project (new, separate from BestieConnect), migrations for §2 core tables, RLS policies + tests, Auth (email/password + magic link), workspace create/switch, business create (manual ICP form), app shell (dashboard, board placeholder, settings), Cloudflare Pages deploy, error/empty states.
- **Done when:** Ufuoma signs up, creates BestieConnect + Staycai workspaces, logs out/in, data persists; a second test account cannot see the first's data (RLS proven); app is live on a real URL.

### S1 — First real discovery + lead board (5–8 days) ⭐ the proof slice
- **Goal:** plain-words goal → real leads with evidence, from free sources.
- **Features:** search form (goal, mode, geography), template query planner with visible/editable plan, connectors: HN Algolia, GitHub, Dev.to, Stack Exchange, Bluesky; job queue + worker; dedup; evidence storage; rubric scoring + classification; lead board (spec stages, drag or menu move), lead detail (evidence quotes, links, dates, score breakdown), filters (stage/source/score/date), do-not-contact check, feedback labels.
- **Done when:** for two real goals (e.g. "companies asking for staff-wellbeing tools" for BestieConnect; "developers asking for MCP/agent tools" for Staycai), a run returns ≥10 leads each that Ufuoma rates mostly genuinely relevant, every lead has quoted evidence + working source link, and re-running doesn't duplicate leads.

### S2 — Website onboarding / ICP extraction (3–5 days)
- **Goal:** paste a website → drafted ICP + keywords → user edits → search.
- **Features:** fetch public pages (home/about/pricing, robots-respecting), extract text, AI draft (or rules fallback: title/meta/headings/keyword frequency) into the `businesses.icp` structure, edit-and-confirm UI, competitor list field. Small-model AI adapter + budget caps land here if Decision 4 says yes.
- **Done when:** pasting bestieconnect/staycai URLs produces an ICP Ufuoma accepts with light edits, and a search launched from it works end-to-end.

### S3 — Grant Radar v1 (4–6 days)
- **Goal:** the module Ufuoma will use weekly himself — and the easiest to demo.
- **Features:** curated `grant_programmes` catalogue (seed with the 100-grant research already done in `~/workspace/grants/`, verified deadlines), match programmes to a workspace profile (country, sector, stage, amount) with fit score + reasons, status labels (open/announced/recurring/unverified — never faked), deadline list sorted by urgency, save-to-board as opportunity leads, official application links. Automated discovery (Exa/Brave queries for new calls) only if time remains; curated+verified beats scraped+wrong.
- **Done when:** Ufuoma's own workspace shows his real, current, Nigeria-eligible opportunities with correct deadlines, and stale entries are visibly flagged by `last_verified_at`.

### S4 — Saved searches, alerts, export (3–5 days)
- **Goal:** the product works while you sleep; results leave the product.
- **Features:** save search + schedule (daily/weekly via `pg_cron` → jobs), "new since last run" inbox view, email digest (Resend; needs domain for deliverability — until then in-app alerts only), CSV + Excel export with evidence links, PDF report export (simple template), per-workspace usage/budget dashboard.
- **Done when:** a saved search runs unattended overnight, surfaces only new leads, and an export opens cleanly in Excel with working evidence links.

### S5 — Outreach drafts + approval, no auto-send (3–4 days)
- **Goal:** from lead to a message Ufuoma is proud to send — manually.
- **Features:** draft generation (AI or template) grounded in the lead's evidence ("saw your post about X"), tone/voice settings per workspace, edit/approve/discard flow, copy-to-clipboard + `mailto:` hand-off, stage auto-suggests "Sent" only after user confirms they sent it, follow-up reminder after 5 days (in-app), do-not-contact enforcement in UI.
- **Done when:** Ufuoma sends real outreach to S1 leads using drafts with light edits. **Sending from inside Lead Agent (Gmail/Outlook OAuth, caps, reply detection) is V2** — deliverability and spam-law risk deserve their own phase.

### S6 — Website / SEO / AI-visibility analyser v1 (4–6 days)
- **Goal:** spec §8 + v2.3 §12, the honest subset.
- **Features:** URL → fetch key pages; checks: HTTPS, title/meta, headings, sitemap/robots presence, canonical, broken links (sampled), mobile viewport, structured data presence/validity, content clarity (what/who/pricing/contact findable), `llms.txt` presence; dated report with prioritised fixes (issue, evidence, fix, effort); optional GitHub repo audit (description, topics, licence, README structure) via GitHub API. No ranking claims, no fake scores — checklist results with evidence.
- **Done when:** analysing Staycai + Lead Agent's own site produces a report whose findings Ufuoma agrees are true and actionable.

**Phase 1 total: roughly 25–39 focused days** (5–8 calendar weeks part-time). S0+S1 alone (~2 weeks) already produce a demonstrable real product.

### 4.8 Explicitly deferred (with reasons)

| Deferred | Spec phase | Why |
|---|---|---|
| Investor Radar, Accelerator Finder (full), opportunities calendar + reminders | V2/P1 | Grant Radar v1 proves the opportunity pattern first; same tables extend naturally. |
| Connected email sending, reply detection | V2/P1 | OAuth, deliverability, anti-spam compliance; drafts-first is safer. |
| Classifieds (Craigslist/Gumtree/OLX) + Telegram discovery | Spec P0 → deferred | ToS/anti-bot/legal review per platform; high maintenance. Revisit with permitted access only. |
| SEO/SEM prospecting (finding businesses needing SEO), ads intelligence | P0/V2 | Needs paid data (Semrush/Ahrefs-class) to be truthful; analyser v1 (S6) covers the honest subset. |
| Predictive intelligence, learning scores, revenue scenarios | V3/P2+ | Needs outcome data that doesn't exist yet; spec itself requires confidence + sufficient data. |
| Competitor Watch / continuous monitoring, Rival Watch | V3 | Monitoring infra + alert quality; saved searches (S4) are the seed. |
| BestieConnect integration (tasks/team sync) | v2.2 addendum | BestieConnect is parked by Ufuoma's decision; integration needs its Phase 0 + an API surface. Design leaves room (`audit_log`, external IDs later). |
| MCP connector, agency mode, lookalike/migration finders | V3 | Distribution/advanced features after core proof. |
| Payments/billing | — | Early access is free/invite-only until S1–S3 prove value (Decision 7). Add Stripe/Paystack later; don't build billing for zero users. |

---

## 5. Safeguards & compliance (built in, not bolted on)

- **Public sources only.** Official APIs and public pages; no logged-in scraping (LinkedIn/Instagram/Facebook/X), no private Telegram/Discord, no paywall/CAPTCHA/access-control bypass. Per-source terms recorded in `sources.terms_notes` before a connector ships.
- **Robots & rate limits.** Respect `robots.txt` for page fetches; identify with a clear user-agent + contact URL; per-source rate limits and pagination caps in connectors; exponential backoff; cache where terms allow (note Brave's caching restrictions).
- **People data minimisation.** Work-related public info only: name as publicly shown, public profile link, what they asked for. **No guessed emails/phones/home details, ever.** Contact routes only where the person/organisation published them for contact.
- **Do-not-contact & opt-out.** Checked at ingestion and before drafting; one click from any lead; permanent per workspace; global suppression list considered at V2 sending.
- **Outreach safety.** Drafts only in Phase 1; user approves and sends manually; no bulk anything. When sending arrives (V2): per-user caps (spec: 30–50/day), opt-out handling, anti-spam law review first.
- **Honesty in UI.** Sample vs real data labelled; inferred vs confirmed labelled (grants, future buyers); AI-generated text labelled; scores show breakdowns; "date unknown" instead of invented dates; no conversion predictions without data.
- **Secrets.** API keys only in Supabase/Cloudflare secret stores, never in the repo, never in chat, never in the frontend bundle (only the Supabase anon key + RLS in the browser). Read-only GitHub PAT with minimum scope. Rotate on suspicion; `.env` gitignored; secret scanning on the repo.
- **Abuse/cost control.** Per-workspace quotas (searches/day, source calls, AI spend), signup rate limiting, budget hard-stops in `usage_events`, admin kill-switch per source.
- **Privacy law basics (Nigeria NDPA + GDPR-aware).** Privacy policy + terms before public signup; lawful basis = legitimate interests for public business data, with easy objection/erasure; data minimisation + retention (evidence excerpts short, raw payloads pruned after ~12 months); account/data deletion path; export-my-data; processors list (Supabase, Cloudflare, Resend, AI/search providers); breach-notification readiness. NDPA registration thresholds to check when taking Nigerian users' data at scale. This is a build checklist, not legal advice — a short lawyer review before charging money.
- **Security basics.** RLS everywhere + tests, least-privilege service keys, dependency updates, Supabase backups (Pro plan daily backups when real users arrive), audit log for sensitive actions.

---

## 6. Costs

Prices checked 22 Dec 2026 against provider pages via current pricing reporting (sources at end). All USD/month.

### 6.1 Line items

| Item | Free tier | Paid | Phase 1 need |
|---|---|---|---|
| Supabase | $0: 2 projects, 500 MB DB, 50k MAU, 500k Edge Function invocations, 5 GB egress; **pauses after ~1 week idle**, no backups | Pro from **$25** (one project included, 8 GB disk, 100k MAU, 2M invocations, daily backups 7 days, no pausing) | Free while building; Pro when real users/data matter |
| Cloudflare Pages/Workers | Pages static free/unlimited, 500 builds/mo; Workers free 100k req/day, 10 ms CPU | Workers Paid **$5** (10M req, 30M CPU-ms) | $0; $5 only if discovery moves to Workers |
| GitHub | Public repo + Pages free | — | $0 |
| Web search API | Exa $10 credit/mo (~2,500 Lite searches, no card); Tavily 1,000 credits/mo; Brave $5 credit/mo (card required, ~1,000 searches) | Exa Lite $4/1k, Auto $7/1k; Brave $5/1k; Tavily $8/1k PAYG | $0 through S1–S2 (free sources); Exa free allowance likely covers S3–S4 |
| AI model (small) | Some providers offer free tiers (e.g. Gemini Flash-Lite class) | Small models ~$0.10–0.30 / 1M input, $0.40–2.50 / 1M output (e.g. Claude Haiku 5.5 / GPT-6 Luna $0.10/$0.50; Gemini Flash-Lite $0.10–0.30/$0.40–2.50) | Pennies at prototype scale — see estimate below |
| Email (Resend) | 3,000/mo, 100/day cap, 3 domains | Pro $20 (50,000/mo) | $0 until digests scale |
| Domain | — | ~$10–15/year typical .com (registrar-dependent) | When Ufuoma buys it; unlocks email deliverability + app subdomain |
| VPS | Already owned | — | $0 marginal; not used in Phase 1 |

### 6.2 Monthly estimates

**Prototype (Ufuoma + a few testers): $0–5/month.**
Free Supabase (accept pausing, or keep it warm with scheduled jobs), free Pages, free sources, Exa free credit, AI ≈ $1–3 (a few hundred ICP/draft/extraction calls), Resend free. Optional Workers Paid $5 if needed.

**100 active users — assumptions:** each runs ~20 searches/month; a search = ~8 source queries, of which ~3 hit paid web search (rest free sources) → 6,000 paid searches; ~30 leads scored per search with AI extraction batched 10 leads/call → ~6,000 AI calls (~2k tokens in / 500 out each ≈ 12M in / 3M out).

| Item | Estimate |
|---|---|
| Supabase Pro | $25 |
| Cloudflare Workers Paid (if used) | $0–5 |
| Web search: 6,000 Exa Lite searches − $10 free credit | ~$14 (Brave equivalent ~$25; Tavily ~$40) |
| AI small model (12M in / 3M out @ $0.10/$0.50) | ~$3 (even at 5× the price, ~$15) |
| Resend (digests/alerts; free tier may still cover) | $0–20 |
| **Total** | **≈ $45–85/month** |

Key insight: **search API calls, not AI, are the variable cost** — hence free sources first, query caps per search, caching, and per-workspace budgets. At these numbers, even a $10–20/month paid plan needs only a handful of paying users to cover infrastructure; Ufuoma's time is the real cost.

---

## 7. Decisions Ufuoma must make before coding

Each with a recommendation — most can be answered "go with your recommendation" in one message.

1. **Stack confirm** — React/Vite/TS/Tailwind + Supabase (Auth/Postgres/RLS/Edge Functions) + Cloudflare Pages, app in the `lead-agent` repo under `app/`?
   **Recommendation: yes.** Reuses BestieConnect skills, $0 to start, no server to babysit.
2. **Discovery backend home** — Supabase Edge Functions now, Cloudflare Workers ($5/mo) as upgrade path, VPS left alone?
   **Recommendation: yes.** Don't put user data/keys on the unpatched VPS.
3. **First niche to prove (S1's test goals)** — BestieConnect customers (HR/wellbeing buyers), Staycai users (developers/agent builders), or grants for Ufuoma himself?
   **Recommendation: prove with Staycai/dev sources first** (HN/GitHub/Dev.to/Bluesky are free and rich — fastest honest proof), **Grant Radar second** (S3, personal weekly value + demo), BestieConnect customers third (buyers are harder to find in free dev sources; needs web search/Exa). All three become workspaces; order is about proof speed.
4. **AI provider + budget** — small model via one provider (e.g. Gemini Flash-Lite class for free tier, or Claude Haiku/GPT Luna class ~$0.10/$0.50 per 1M), hard cap e.g. $10/month while prototyping, rules-only fallback always available?
   **Recommendation: yes — start with whichever key Ufuoma can get fastest without a card; cap $10/month; adapter keeps switching trivial.** AI assists extraction/drafting; scoring stays transparent rules.
5. **Domain timing** — buy now (unlocks app subdomain, Resend email, credibility) or after S1 proof?
   **Recommendation: after S1, before inviting outside users.** Building doesn't need it; email deliverability and trust do. Budget ~$10–15/year.
6. **SignalScout** — fresh app reusing ideas/components, SignalScout repo archived as prototype?
   **Recommendation: yes, fresh.** Its data model has no auth/tenancy; retrofitting costs more than rewriting the board UI.
7. **Early-access model** — free invite-only (waitlist via GitHub issues/site CTA) until S3, then decide pricing with real usage data?
   **Recommendation: yes.** No billing code in Phase 1. If pricing later: per-workspace subscription with search quotas (costs are per-search, §6) — decide after 10+ active testers.
8. **Paid search provider timing** — Exa free allowance from S3, Brave only if Exa quality disappoints (card required)?
   **Recommendation: yes.** Also register the free keys early: GitHub read-only PAT, Stack Exchange app key (spec prerequisites) — Ufuoma creates them, stores them in Supabase secrets, never pastes them in chat.

---

## 8. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Leads aren't useful** (the core risk) | Product has no value regardless of features | S1 is a proof slice with a pass/fail bar before building S2+; feedback labels from day one; tune queries/scoring on Ufuoma's real goals; kill/pivot cheaply if free sources can't surface quality |
| Source terms change / APIs close (Reddit precedent; Brave already killed its free plan) | Discovery degrades | Connector interface + multiple sources; no single-source dependence (spec principle); terms recorded per source; Exa/Brave/Tavily interchangeable |
| Scraping temptation (classifieds/Telegram/LinkedIn) | Legal/ToS exposure, bans, maintenance sink | Explicitly deferred; permitted-access only; public APIs first |
| Spam/abuse by users (bulk outreach, scraping via Lead Agent) | Provider bans, legal, reputation | Drafts-only Phase 1; quotas; do-not-contact; audit log; terms of use; kill-switches |
| Cost blowout (search/AI loops, abuse) | Surprise bills | Per-workspace budgets with hard stops, query caps, usage metering from S0, provider spend alerts |
| RLS/tenancy bug leaks workspace data | Trust-ending | RLS tests in S0 done-criteria; service-role key only in jobs; security review before public signup |
| Supabase free-tier pausing / no backups | Demo down, data loss | Scheduled keep-warm jobs while prototyping; Pro ($25) before real users; migrations + export path keep exit open |
| Scope creep (spec is huge: 12 modules) | Nothing ships | Slice discipline; §4.8 deferral list agreed up front; each slice demoable; new ideas go to V2 list, not current slice |
| Solo-builder bandwidth / BestieConnect + grants competing | Slow progress, context switching | Slices sized in days; S0+S1 = standalone proof in ~2 weeks; plan assumes part-time pace |
| AI hallucination in extraction/drafts | Fake evidence, embarrassing outreach | AI never creates evidence/scores; quotes come from source text; drafts grounded in stored evidence; user approves everything; AI output labelled |
| Privacy complaints (people found in leads) | NDPA/GDPR exposure | Minimisation, public-work-data only, objection/erasure path, do-not-contact, privacy policy before public launch |
| VPS compromise if used prematurely | Keys/user data breach | VPS excluded from Phase 1; audit + patch before any future use |

---

## Sources (pricing, checked 22 Dec 2026)

- Brave Search API: $5/1,000 requests, $5 monthly credit, card required, no free plan since Feb 2026 — https://api.market/blog/clawifi/web-search-reader/brave-search-api-pricing (read from Brave's pages 21 Dec 2026); corroborated https://serplify.io/blog/brave-search-api-pricing/
- Supabase: Free $0 (500 MB, 50k MAU, 500k Edge invocations, pauses when idle), Pro from $25 — https://stacksmesh.com/resources/supabase-pricing (checked 8 Dec 2026)
- Exa/Tavily: Exa $10 free credit/mo (~2,500 Lite), Lite $4/1k, Auto $7/1k; Tavily 1,000 free credits/mo, $0.008/credit PAYG — https://exa.ai/blog/best-free-web-search-apis (verified 23 Nov 2026); https://devshot.co/blog/tavily-vs-exa (read 9 Nov 2026)
- Cloudflare: Pages static free/unlimited, 500 builds/mo; Workers Free 100k req/day + 10 ms CPU, Paid $5/mo (10M req, 30M CPU-ms) — https://cloudzyro.com/guides/cloudflare-pages-pricing (checked 10 Dec 2026)
- Small LLM prices: Haiku 5.5 / GPT-6 Luna $0.10/$0.50 per 1M in/out; Gemini Flash-Lite $0.10–0.30/$0.40–2.50 — https://www.jsonhouse.com/posts/llm-api-pricing-2026/ (collected 14 Dec 2026)
- Resend: Free 3,000/mo (100/day), Pro $20/50k — https://www.turbostarter.dev/blog/resend-pricing (read 7 Dec 2026)

*Prices change; re-verify before committing to any paid plan. Spec references are to Lead Agent Specification v2.3 (22 Dec 2026).*
