import {useState} from "react";import {Card,Field,Button} from "../components/ui";import {SOCIAL,SPACEMAIL} from "../lib/integrations";
import { cleanInline } from '../lib/markdown';
export default function IntegrationsPage(){const[cap,setCap]=useState("");const[from,setFrom]=useState("");
return <div className="space-y-6"><header><h1>Connected accounts</h1><p className="mt-1 max-w-2xl text-sm text-mist-300">Link your email and social accounts so Lead Agent can send and post only what you approve. Nothing sends by itself.</p></header>
<Card><h2 className="font-semibold">Your Spacemail</h2>
<p className="mt-1 text-sm text-mist-300">Send approved messages from your own mailbox, and see replies here. {SPACEMAIL.limits}.</p>
<ul className="mt-2 list-disc pl-5 text-sm text-mist-300">{SPACEMAIL.notes.map(n=><li key={n}>{cleanInline(n)}</li>)}</ul>
<div className="mt-4 grid gap-4 sm:grid-cols-3">
<Field label="Your email address"><input value={from} onChange={e=>setFrom(e.target.value)} placeholder="you@yourdomain.com"/></Field>
<Field label="Daily send cap (you set it)"><input inputMode="numeric" value={cap} onChange={e=>setCap(e.target.value)} placeholder="Leave blank until you decide"/></Field></div>
<p className="mt-3 text-sm text-mist-300">Settings (official Spaceship guide, checked 23 Dec 2026): sending server {SPACEMAIL.smtpHost} port {SPACEMAIL.smtpPort} SSL; receiving server {SPACEMAIL.imapHost} port {SPACEMAIL.imapPort} SSL. Username: {SPACEMAIL.username.toLowerCase()}.</p><ol className="mt-4 list-decimal pl-5 text-sm text-mist-300">
<li>Finish the one-time setup in Settings, Advanced setup.</li>
<li>Approve a message, then send one test email to yourself first.</li>
<li>Every send needs your approval, includes an opt-out line, and stops at your daily cap.</li></ol>
<Button disabled className="mt-4 opacity-50">Send test email (after setup)</Button></Card>
<details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-5 py-2"><summary>Social accounts you can connect</summary><div className="grid gap-4 pb-4 md:grid-cols-2">{SOCIAL.map(s=><Card key={s.id}><h2 className="font-semibold">{cleanInline(String(s.name ?? ''))}</h2>
<p className="mt-1 text-sm text-mist-300">{cleanInline(String(s.enables ?? ''))}.</p><p className="mt-1 text-sm text-mist-300">Search and mentions: {cleanInline(s.search)}.</p>
<p className="mt-1 text-sm text-mist-300">Approval: {cleanInline(String(s.approval ?? ''))}.</p>
<Button disabled className="mt-3 opacity-50">Connect {cleanInline(s.name)} (after setup)</Button></Card>)}</div></details>
<p className="text-xs text-mist-400">Checked 23 Dec 2026. Each platform has its own approval rules — check before applying.</p></div>}
