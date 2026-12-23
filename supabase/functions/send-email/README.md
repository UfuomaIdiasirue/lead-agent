# send-email (Titan)

Deploy in Supabase: Edge Functions → Deploy new function → name `send-email`, paste `index.ts`, keep Verify JWT ON.
Secrets (Edge Functions → Secrets): `TITAN_SMTP_USER` = full Titan mailbox address, `TITAN_SMTP_PASS` = mailbox/app password. Never in chat.
Titan: enable "Titan on other apps" in webmail; SMTP smtp.titan.email:465 SSL, IMAP imap.titan.email:993 SSL (reply detection readiness).
Rules enforced: signed-in workspace writer, draft status approved, opt-out line, do-not-contact, one recipient per call, no auto-send.
Daily cap is user-set in Integrations; stay below your Titan plan hourly/daily limit.
