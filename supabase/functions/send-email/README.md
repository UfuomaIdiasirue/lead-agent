# send-email (Spacemail)

Deploy in Supabase: Edge Functions → Deploy new function → name `send-email`,
paste `index.ts`, keep Verify JWT ON. Redeploy after this provider change.

Secrets (Edge Functions → Secrets, never in chat):
- `SMTP_USER` = your full Spacemail address
- `SMTP_PASS` = that mailbox's password
- Optional overrides: `SMTP_HOST`, `SMTP_PORT` (defaults below)

Official Spacemail settings (Spaceship knowledgebase, checked 23 Dec 2026:
https://www.spaceship.com/en-GB/knowledgebase/connect-spacemail-to-email-client/):
- SMTP (sending): `mail.spacemail.com`, port 465, SSL
- IMAP (receiving/replies): `mail.spacemail.com`, port 993, SSL
- POP3: `mail.spacemail.com`, port 995, SSL
- Username: full Spacemail address. Password: mailbox password.
- IMAP/SMTP access is enabled by default; check in Spacemail Manager
  (mailbox menu → IMAP/POP3/SMTP) or webmail Settings → IMAP/SMTP/POP3.

Rules enforced: signed-in workspace writer, draft status approved, opt-out
line, do-not-contact, one recipient per call, no auto-send.
Daily cap is user-set in Connected accounts; stay below your Spacemail
plan sending limits. Status action returns booleans/hosts only.
