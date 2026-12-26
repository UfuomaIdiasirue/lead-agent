# Daily grants update

The Grants page reads `app/src/lib/grants.json`. A daily run searches the web and edits **only that file**.

## Rules
- Add only programmes seen on the funder's own page or a dated listing. Never invent an amount, deadline or country.
- `where`: confirmed countries or regions (names in `app/src/lib/grantCountries.ts`), or `Worldwide`. Leave it out if not confirmed. `only: true` means nobody else can apply.
- `topics`: ids from `GRANT_TOPICS` in `app/src/lib/grants.ts`. Free compute and credits use `credits`.
- `status_open_closed_unknown`: `open`, `closed` or `unknown`. By invitation is never `open`.
- `rolling_or_deadline`: `Rolling`, or a date such as `25 January 2027`.
- Set `date_checked` only on entries really checked that day.
- `fit_notes` is a public tip for any reader. Never personal.
- No duplicates by funder and programme, or by link.
- Run `npm run build` and `npm test` in `app`. Publish only if both pass.
