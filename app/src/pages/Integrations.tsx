import {useState} from "react";import {Card,Field,Button} from "../components/ui";import {SOCIAL,TITAN} from "../lib/integrations";
export default function IntegrationsPage(){const[cap,setCap]=useState("");const[from,setFrom]=useState("");
return <div className="space-y-6"><header><h1 className="text-2xl font-bold">Integrations</h1><p className="mt-1 max-w-2xl text-sm text-mist-300">Link social accounts and your Titan email so Lead Agent can post and send only what you approve. Nothing auto-posts or auto-sends. Secrets go in Supabase Edge Functions Secrets - never in chat, never in this page.</p></header>
<Card><h2 className="font-semibold">Titan email - send from your own mailbox</h2>
<p className="mt-1 text-sm text-mist-300">SMTP {TITAN.smtpHost} port {TITAN.smtpPort} SSL (or {TITAN.smtpAltPort} STARTTLS). IMAP {TITAN.imapHost} port {TITAN.imapPort} SSL for reply detection. {TITAN.limits}.</p>
<ul className="mt-2 list-disc pl-5 text-sm text-mist-300">{TITAN.notes.map(n=><li key={n}>{n}</li>)}</ul>
<div className="mt-4 grid gap-4 sm:grid-cols-3">
<Field label="From address (non-secret)"><input value={from} onChange={e=>setFrom(e.target.value)} placeholder="you@yourdomain.com"/></Field>
<Field label="SMTP host"><input defaultValue={TITAN.smtpHost}/></Field>
<Field label="Daily send cap (you set it)"><input inputMode="numeric" value={cap} onChange={e=>setCap(e.target.value)} placeholder="Leave blank until you decide"/></Field></div>
<ol className="mt-4 list-decimal pl-5 text-sm text-mist-300">
<li>In Supabase: Edge Functions, Secrets - add TITAN_SMTP_USER (full address) and TITAN_SMTP_PASS (mailbox or app password).</li>
<li>Deploy the send-email function from the repo (supabase/functions/send-email).</li>
<li>Approve a draft in Outreach, then send one test email to yourself first.</li>
<li>Every send needs your approval, includes an opt-out line, respects do-not-contact, and stops at your daily cap. Replies are detected via IMAP readiness once the function is deployed.</li></ol>
<Button disabled className="mt-4 opacity-50">Send test email (disabled until secrets + function deployed)</Button></Card>
<div className="grid gap-4 md:grid-cols-2">{SOCIAL.map(s=><Card key={s.id}><h2 className="font-semibold">{s.name}</h2>
<p className="mt-1 text-sm text-mist-300">{s.enables}.</p><p className="mt-1 text-sm text-mist-300">Search/mentions: {s.search}.</p>
<p className="mt-1 text-sm text-mist-300">Approval: {s.approval}.</p>
<p className="mt-1 text-xs text-mist-400">Supabase secrets needed: {s.secretNames.join(", ")}</p>
<Button disabled className="mt-3 opacity-50">Connect {s.name} (disabled until secrets set)</Button></Card>)}</div>
<p className="text-xs text-mist-400">Checked 23 Dec 2026 against platform documentation summaries. Approvals, pricing and limits change - verify on each platform developer page before applying.</p></div>}
