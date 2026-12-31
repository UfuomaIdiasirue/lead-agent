# Lead Agent S0 — owner setup guide

You do these steps once. Muse cannot create accounts or hold your secrets —
and you should never paste passwords, API keys or tokens in chat.

**Time:** about 20–30 minutes. **Cost:** $0 (Supabase + Cloudflare free tiers).

---

## 1. Create a NEW Supabase project

1. Go to https://supabase.com/dashboard and sign in.
2. **New project** → name it `lead-agent` → choose a strong database password
   (store it in your password manager; you rarely need it) → region: pick the
   closest to your users (e.g. EU West / London if no Africa region is offered).
3. Wait for provisioning to finish (~2 minutes).

> Important: this must be a **separate project from BestieConnect**. Lead Agent
> data, users and security rules stay fully isolated. Free tier allows 2
> projects; if you are at the limit, that is a decision point — tell Muse
> before deleting anything.

## 2. Run the database migration

1. In the new project: **SQL Editor → New query**.
2. Open `supabase/migrations/0001_s0_foundation.sql` from this folder, copy
   **all** of it, paste into the editor, click **Run**.
3. Success looks like "Success. No rows returned". The script is safe to
   re-run if you are unsure it completed.
4. Check **Table Editor**: you should see `profiles`, `workspaces`,
   `workspace_members`, `businesses`, `searches`, `leads`, `evidence` and the
   rest (18 tables). Each shows RLS enabled.

## 3. Copy your project URL + anon key (the public one)

1. **Project Settings → API**.
2. Copy **Project URL** and the **`anon` `public`** key.
3. ⚠️ Do **not** copy or share the `service_role` key. It bypasses all
   security and belongs only in server-side secret stores later (S1 jobs).
   The anon key is safe in the frontend only because Row Level Security is
   on for every table.

## 4. Run the app locally

```bash
cd app
npm install
cp .env.example .env.local
# edit .env.local: paste your Project URL and anon key
npm run dev
```

Open http://localhost:5173 — you should see the Lead Agent login screen.
(If you see "Setup needed", the `.env.local` values are missing or the dev
server needs a restart after editing them.)

## 5. Set auth redirect URLs

Magic links and email-confirmation links must be allowed to return to the app:

1. Supabase → **Authentication → URL Configuration**.
2. **Site URL:** `http://localhost:5173` for now (change to the real app URL
   after deploying / buying the domain).
3. **Redirect URLs:** add `http://localhost:5173/**`. Later add your
   Cloudflare Pages URL `https://<project>.pages.dev/**` and eventually
   `https://app.<your-domain>/**`.
4. Optional: **Authentication → Providers → Email** — decide whether email
   confirmation is required. Keeping it ON is safer; turn it off only while
   testing if the built-in email is slow. Supabase's built-in mail is
   rate-limited; custom SMTP (e.g. Resend) comes with the domain.

## 6. Create your account + first two workspaces

1. In the app: **Sign up** with your name, email, password (confirm via email
   if prompted), then log in.
2. Create workspace **BestieConnect** (business model: B2B or SaaS), then add
   its business profile: name, website, description, keywords, ICP fields
   (who uses / pays / decides, pains, geographies).
3. Use **+ New workspace** in the sidebar to create **Staycai**, and add its
   business profile too.
4. Switch between workspaces in the sidebar — dashboard counts, businesses
   and (later) leads/searches are separate per workspace.
5. Log out and back in: your data persists. Try the magic-link login too.

## 7. Prove security with a second account (RLS test)

This is the S0 "done" test — do not skip it.

1. Log out. Sign up with a **second email** you control. Create a workspace
   (e.g. "Test B"). Confirm you cannot see BestieConnect or Staycai anywhere.
2. Get both user IDs: Supabase → **Authentication → Users** → copy the UUID
   for each account.
3. Open `supabase/tests/rls_checks.sql`, replace the two placeholder UUIDs,
   paste the whole file into **SQL Editor**, run it.
4. Every check must print **PASS**. If any prints FAIL, stop and tell Muse
   exactly which check failed — do not invite real users until it passes.

## 8. Deploy the app (Cloudflare Pages)

Follow `app/README.md` → "Deploy on Cloudflare Pages":
root directory `app`, build `npm run build`, output `dist`, env vars
`VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`. Then add the Pages URL to
Supabase redirect URLs (step 5) and repeat the login test on the live URL.

> Note: the marketing site stays on GitHub Pages for now. When you buy the
> domain, the plan is site on the root domain and this app on
> `app.<domain>` — nothing in the code needs to change for that.

## 9. Free-tier gotcha: project pausing

Supabase free projects pause after about a week with no activity; the app
then cannot reach the database until you click **Restore** in the dashboard.
While building, regular use keeps it awake. Before inviting real users,
upgrade to Pro ($25/month) — it also adds daily backups. That decision is in
the Phase 1 plan (§6); no action needed today.

## 10. Daily deadline alerts (alerts worker)

Full exact steps: `supabase/functions/alerts-worker/README.md`. Short form:

1. SQL Editor: run all of `supabase/migrations/0016_alert_queue_claim.sql`
   once. Success says **ON**. (0014 and 0015 are already run.)
2. Invent one long random text. Add it as Edge Function secret
   `ALERTS_CRON_SECRET`, and store the same value in Vault as
   `lead_agent_alerts_cron_secret`. Never paste it in chat.
3. Edge Functions → deploy `alerts-worker` with `index.ts` + `lib.ts`,
   JWT verification **on**. `SUPABASE_URL` and
   `SUPABASE_SERVICE_ROLE_KEY` are automatic; do not add them.
4. SQL Editor: schedule `lead-agent-alerts-daily` at `5 6 * * *`
   (07:05 Lagos) with the exact SQL in the worker README. It reuses the
   existing Vault `lead_agent_service_key`.
5. Verify the cron job is active and check **Finish setup → Alerts
   inbox**. Email reminders go only to the owner's own connected mailbox
   when ticked; Telegram reminders go only to the connected bot chat when
   ticked (section 11); otherwise alerts wait in the inbox or as browser
   reminders. There is no phone push.

## 11. Telegram alerts

1. SQL Editor: run all of
   `supabase/migrations/0017_telegram_alerts.sql` once. Success says
   **ON: Telegram alerts connection is ready**.
2. Edge Functions → deploy a new function named exactly
   `telegram-alerts`, paste
   `supabase/functions/telegram-alerts/index.ts` and add `lib.ts`
   beside it. Keep **JWT verification on**. No extra secrets:
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` and
   `SUPABASE_SERVICE_ROLE_KEY` are automatic.
3. Redeploy `alerts-worker` (`index.ts` + `lib.ts`) so the daily run
   knows the Telegram channel. Keep its existing cron secret/schedule.
4. In Telegram, open the owner's bot (for example
   `@leadagent_alerts_bot`) and press **Start**.
5. Lead Agent → **Finish setup → Telegram alerts**: paste the BotFather
   token there only (never in chat), leave Chat ID blank, click
   **Connect Telegram**. The token is saved encrypted in Vault and is
   never shown again; only the bot name and masked chat ID show.
6. Tick **Telegram reminders**, tick approve, click
   **Send test message**, and confirm it arrives in Telegram.

## What "S0 done" means

- [ ] Migration ran; 18 tables with RLS enabled
- [ ] You can sign up, log in (password + magic link), log out
- [ ] BestieConnect + Staycai workspaces exist with business profiles
- [ ] Second account sees none of the first account's data; RLS checks PASS
- [ ] App deployed on a real URL (Cloudflare Pages) with env vars set there

Next is **S1 — first real discovery**: searches running against free public
sources and filling the leads board with evidence-backed leads.
