# BestieConnect × Lead Agent integration (live design, 25 Dec 2026)

Replaces the 23 Dec plan, which was written against an old BestieConnect prototype. The live
BestieConnect (bestieconnect.com) is a Flask + MySQL app with tasks, projects, companies and roles,
and it now ships the API below.

## What each app does with the other
- **Lead Agent → BestieConnect:** send leads (business fields only), create tasks on a lead and give
  them to a BestieConnect person with a due date and priority, change status, due date or assignee,
  add a note (it shows as a task comment).
- **BestieConnect → Lead Agent:** the company's people (name, email, role) for assigning; every lead
  task's live status (Open, Done, Paused), including tasks people add on a lead inside BestieConnect
  (its Leads page). Lead tasks count towards each person's load in BestieConnect.
- **Productivity goals** (day, week, month, with met/missed checks and "what got in the way") are a
  BestieConnect-only feature, under My goals. Lead Agent links to it and does not duplicate it.
- **Never shared:** moods, Burnout Watch, attendance, mood notes, or tasks that did not come from a lead.

## How the connection works
1. In Lead Agent: BestieConnect page → **Connect BestieConnect**. BestieConnect shows an Allow screen; a company admin (or a person
   without a company) gets a connection key `bc_live_…`, shown once. BestieConnect stores only a
   SHA-256 hash. Disconnect there revokes it immediately.
2. In Lead Agent: BestieConnect page → paste the key → Connect. The `bestieconnect-sync` Edge
   Function checks it against BestieConnect `/me`, then stores it in **Supabase Vault**
   (`bc_secret_*` functions, migration 0009). The browser never sees it again.
3. All calls go browser → Edge Function (checks workspace membership and role) → BestieConnect.

## BestieConnect API (`https://bestieconnect.com/api/ext/v1`, `Authorization: Bearer bc_live_…`)
- `GET /me` – company and key owner.
- `GET /employees` – `[{id, name, email, role}]`.
- `POST /tasks` `{title, body, entity_id, entity_name, url, assignee_id|assignee_email, due_date, priority, weight}`
  with `Idempotency-Key` → `201 {task_id, task}` first time, `200 {duplicate: true}` on retry.
- `GET /tasks[?entity_id=]` – lead tasks with status `todo|done|blocked`, assignee, due date, source.
- `PATCH /tasks/{id}` `{status, due_date, priority, assignee_id|assignee_email, note}`.
- `POST /leads` `{leads: [{entity_id, name, website, stage, score, country, summary, url}]}` – upsert, up to 100.
- `GET /leads`, `DELETE /leads/{entity_id}` (archive).

## One-time setup in Supabase (owner)
1. SQL Editor → run `supabase/migrations/0009_bestieconnect_connection.sql`.
2. Deploy the `bestieconnect-sync` Edge Function (code in `supabase/functions/bestieconnect-sync`).
The older `BESTIECONNECT_API_URL` / `BESTIECONNECT_API_KEY` secrets still work as a fallback, but are
no longer needed.
