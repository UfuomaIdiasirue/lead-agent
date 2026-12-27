# Lead Agent

AI-powered opportunity discovery and business intelligence — in development, built in the open by Ufuoma Idiasirue (Nigeria).

**App:** https://lead-agent.pages.dev/
**Website:** https://ufuomaidiasirue.github.io/lead-agent/
**Early access:** open an issue in this repository saying what you would search for first.

## What it is

Describe a goal in plain words. Lead Agent searches public sources to find
customers, users, buyers, sellers, partners, grants, investors and
accelerators; analyses websites, SEO/SEM and AI-search visibility; scores
evidence 0–100 with source links and dates; predicts emerging signals with
confidence labels; and drafts outreach for user approval. It never sends
outreach automatically.

Modules: Customer Finder, Grant Radar, Investor Radar, Accelerator Finder,
Demand Finder (public classifieds/communities/Telegram), SEO & SEM
Intelligence, Website & AI Visibility Analyst, Predictions, Competitor
Watch, Opportunities Calendar, multi-business workspaces, and a
BestieConnect integration for team/task/project execution.

First proof cases: BestieConnect and Staycai.

## Status

- The app is live in early access at https://lead-agent.pages.dev/ with accounts, saved workspaces and live public-source search.
- The website in this folder is static. Its demo uses labelled sample data.
- The grants list is refreshed daily. See `docs/DAILY_GRANTS.md`.
- Email sending, social connections and billing need setup and are labelled in the app.
- No invented users, testimonials, metrics or pricing.

## Safeguards

- Public sources and permitted APIs only; no logged-in scraping of
  LinkedIn/Instagram/Facebook/X; no private Telegram/Discord groups.
- No guessed personal emails, phone numbers or home details.
- No fake reviews, endorsements, stars, backlinks or ranking promises.
- Every outbound message requires user approval; rate limits and a
  do-not-contact list are respected.
- Predictions and inferred opportunities are labelled with evidence and
  confidence, never presented as confirmed facts.

## Roadmap

- **V1:** multi-business workspaces; website onboarding/analysis; core lead
  discovery with scoring, evidence, deduplication and lead board;
  classified + public Telegram sources; initial SEO/SEM prospecting;
  exports and saved searches.
- **V2:** Grant/Investor/Accelerator radars; opportunities calendar and
  alerts; connected email sending with approval; reply detection; deeper
  website and AI-visibility reports.
- **V3:** predictive intelligence; learning lead scores; demand/funding
  forecasts; competitor and website monitoring; revenue scenarios; MCP
  connector and agency mode.

## Preview locally

No build step. From this directory:

```bash
python3 -m http.server 8000
# open http://localhost:8000/
```

## TODO: when the custom domain is bought

The site is deliberately domain-ready: all internal links and assets are
relative. When the domain arrives:

1. Add a `CNAME` file in this directory containing only the domain
   (e.g. `leadagent.example.com`), and configure DNS + the custom domain
   in GitHub Pages settings; enable HTTPS.
2. Replace `https://ufuomaidiasirue.github.io/lead-agent/` with the new
   domain in: `index.html` (canonical, Open Graph, JSON-LD `@id`/`url`),
   `sitemap.xml`, `robots.txt` (Sitemap line), `llms.txt`, and this README.
3. Update the repository website field on GitHub.
4. Verify the old github.io URL redirects and the new domain serves HTTPS.
