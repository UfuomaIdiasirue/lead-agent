/**
 * Lead Agent — Spacemail send Edge Function (readiness).
 * Actions: {action:"status"} booleans only. {action:"test",to,approved:true} one test to self, no draft/business.
 * {action:"send", workspaceId, draftId, to} — signed-in workspace member,
 * draft must already be APPROVED in outreach_drafts, do-not-contact checked,
 * opt-out line required in body. No auto-send, no bulk loop: one recipient.
 * Secrets: SMTP_USER, SMTP_PASS (generic names, Supabase Secrets only).
 * SMTP: mail.spacemail.com:465 SSL (implicit TLS), AUTH LOGIN. IMAP for replies: mail.spacemail.com:993 SSL.
 * Optional overrides: SMTP_HOST, SMTP_PORT. Username is the full Spacemail address.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...CORS,'Content-Type':'application/json'}});
const env=(k:string)=>Deno.env.get(k)??'';
async function smtpSend(to:string,subject:string,body:string){
  const user=env('SMTP_USER'),pass=env('SMTP_PASS');
  const conn=await Deno.connectTls({hostname:env('SMTP_HOST')||'mail.spacemail.com',port:Number(env('SMTP_PORT'))||465});
  const enc=new TextEncoder(),dec=new TextDecoder();let buf='';
  const read=async()=>{const b=new Uint8Array(4096);const n=await conn.read(b);buf+=dec.decode(b.subarray(0,n??0));const out=buf;buf='';return out;};
  const cmd=async(c:string,expect:string)=>{await conn.write(enc.encode(c+'\r\n'));const r=await read();if(!r.startsWith(expect))throw new Error('SMTP: '+r.slice(0,120));return r;};
  await read();await cmd('EHLO lead-agent','250');await cmd('AUTH LOGIN','334');
  await cmd(btoa(user),'334');await cmd(btoa(pass),'235');
  await cmd(`MAIL FROM:<${user}>`,'250');await cmd(`RCPT TO:<${to}>`,'250');await cmd('DATA','354');
  const msg=`From: ${user}\r\nTo: ${to}\r\nSubject: ${subject.replace(/[\r\n]/g,' ')}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body.replace(/\n\./g,'\n..')}\r\n.`;
  await cmd(msg,'250');await cmd('QUIT','221');conn.close();
}
Deno.serve(async(req)=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:CORS});
  const auth=req.headers.get('Authorization')??'';
  const anon=createClient(env('SUPABASE_URL'),env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}});
  const {data:{user}}=await anon.auth.getUser();
  if(!user)return json({error:'Sign in required'},401);
  const body=await req.json().catch(()=>({}));
  if(body.action==='status')return json({provider:'spacemail',smtp:Boolean(env('SMTP_USER')&&env('SMTP_PASS')),smtpHost:env('SMTP_HOST')||'mail.spacemail.com',imapHost:'mail.spacemail.com',imapReady:Boolean(env('SMTP_USER'))});
  if(body.action==='test'){
    // Send test to self: no business/draft/workspace gate. Approval + self only, one email.
    if(!env('SMTP_USER')||!env('SMTP_PASS'))return json({error:'Email setup not finished: SMTP_USER / SMTP_PASS missing in Supabase Secrets'},503);
    if(body.approved!==true)return json({error:'Approve the test recipient first'},422);
    const to=String(body.to??'').trim().toLowerCase();
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to))return json({error:'Valid recipient required'},422);
    const self=[env('SMTP_USER').toLowerCase(),String(user.email??'').toLowerCase()];
    if(!self.includes(to))return json({error:'Test email can only go to yourself (your mailbox or sign-in email)'},403);
    try{
      await smtpSend(to,'Lead Agent test email','Hello,\n\nThis is one test email from Lead Agent through your Spacemail mailbox. If you can read this, sending works. Nothing else was sent.\n\nOpt out: reply STOP and no more messages will be sent.');
    }catch(e){return json({error:'Test email failed: '+String((e as Error)?.message??e).slice(0,160)},502);}
    return json({ok:true,sentTo:to,test:true});
  }
  if(body.action!=='send')return json({error:'Unknown action'},400);
  if(!env('SMTP_USER')||!env('SMTP_PASS'))return json({error:'SMTP_USER / SMTP_PASS not set in Supabase Secrets'},503);
  const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'));
  const {data:member}=await db.from('workspace_members').select('role').eq('workspace_id',body.workspaceId).eq('user_id',user.id).maybeSingle();
  if(!member||member.role==='viewer')return json({error:'Workspace write access required'},403);
  const {data:draft}=await db.from('outreach_drafts').select('*').eq('id',body.draftId).eq('workspace_id',body.workspaceId).maybeSingle();
  if(!draft)return json({error:'Draft not found'},404);
  if(draft.status!=='approved')return json({error:'Draft must be approved before sending'},409);
  const text=String(draft.body??'');
  if(!/opt.out|unsubscribe|reply stop/i.test(text))return json({error:'Draft needs an opt-out line'},422);
  const to=String(body.to??'');
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to))return json({error:'Valid recipient required'},422);
  // No guessed emails: recipient must be publicly stated for this lead.
  const {data:leadRow}=await db.from('leads').select('metadata').eq('id',draft.lead_id).maybeSingle();
  const {data:evRows}=await db.from('evidence').select('quote').eq('lead_id',draft.lead_id);
  const published=new Set<string>(((leadRow?.metadata?.enrichment?.emails??[]) as string[]).map((e)=>String(e).toLowerCase()));
  for(const r of evRows??[])for(const m of String(r.quote??'').match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)??[])published.add(m.toLowerCase());
  if(!published.has(to.toLowerCase()))return json({error:'Recipient email was not published by this lead. Lead Agent never guesses emails.'},422);
  const {data:dnc}=await db.from('do_not_contact').select('id').eq('workspace_id',body.workspaceId).ilike('value',to).maybeSingle();
  if(dnc)return json({error:'Recipient is on do-not-contact list'},403);
  await smtpSend(to,String(draft.subject??'Hello'),text);
  await db.from('outreach_drafts').update({status:'sent_manually'}).eq('id',draft.id);
  return json({ok:true,sentTo:to});
});
