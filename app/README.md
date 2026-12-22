# Lead Agent app (S0 + S1 discovery + S2 website onboarding)

React + Vite + TypeScript + Tailwind v4 + Supabase (Auth, Postgres, RLS).
This is the logged-in product app; the marketing site lives at the repo root.

**S0:** sign up / log in / magic link, workspaces, businesses with a manual
ICP form, app shell (dashboard, leads board, searches, settings).

**S1 — first real discovery:** plain-words goal -> editable template query
plan -> free public sources fetched in the browser (Hacker News Algolia,
GitHub issues unauthenticated, Dev.to, Stack Exchange, Bluesky public,
Remote OK) -> dedup + do-not-contact filter -> transparent rules rubric
(25/25/15/15/10/5/5) -> leads + quoted evidence stored under RLS.
Re-runs merge instead of duplicating. No sample data, no auto-outreach,
no API keys in the frontend. Moving fetches to Supabase Edge Functions
(with keyed GitHub/Stack Exchange quotas) is a later hardening step.

**S2 — website onboarding / ICP extraction:** paste a website URL in the
business form -> the page is read in the browser (direct fetch where CORS
allows, else a public readable-text endpoint, else paste the page text
manually; robots.txt blanket disallow is honoured when readable) ->
rule-based draft of name/description/keywords/competitors/who-uses/pains/
geographies with evidence quotes from the page -> user edits and approves
before anything is saved to `businesses` under RLS. Unknown fields stay
blank; no AI key required. Saved keywords feed the discovery planner.

## Run locally

```bash
cd app
npm install
cp .env.example .env.local   # fill in Supabase URL + anon key (see ../SETUP.md)
npm run dev                  # http://localhost:5173
```

Without `.env.local` values the app shows a friendly "Setup needed" screen
instead of crashing.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Typecheck (`tsc --noEmit`) + production build to `dist/` |
| `npm run preview` | Preview the production build |
| `npm run typecheck` | TypeScript check only |
| `npm test` | Discovery + ICP extractor tests |

## Environment variables

| Variable | Where to get it |
|---|---|
| `VITE_SUPABASE_URL` | Supabase dashboard → Project Settings → API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | Same page → `anon` `public` key |

The anon key is safe in the frontend **only because Row Level Security is
enabled on every table**. Never put the `service_role` key in this app, in
the repo, or in chat.

## Deploy on Cloudflare Pages

1. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git
   → choose the `lead-agent` repo.
2. Build settings:
   - **Root directory:** `app`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Environment variables (Production + Preview): `VITE_SUPABASE_URL`,
   `VITE_SUPABASE_ANON_KEY`.
4. Deploy. `public/_redirects` gives SPA routing fallback on Pages.
5. In Supabase → Authentication → URL Configuration, add the Pages URL
   (and later `app.<your-domain>`) to **Redirect URLs**, and set the
   **Site URL** to the app URL. Magic links and email confirmation need this.

## Structure

```
src/
  lib/        supabase client, shared types
  context/    AuthContext, WorkspaceContext
  components/ AppShell, forms (workspace/business), UI primitives
  pages/      Auth, Onboarding, Dashboard, Leads, Searches, Settings
```
