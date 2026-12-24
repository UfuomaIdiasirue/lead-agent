/**
 * Lead Agent — connect-your-own-email + approved send Edge Function.
 * Any user connects their own custom mailbox (Spacemail, Titan, Gmail,
 * Outlook, any SMTP). The password is verified by a login test, then stored
 * ONLY in Supabase Vault (encrypted); it is never returned to the browser,
 * never logged, and never stored in plain text. Metadata lives in
 * public.email_connections (migration 0005, service-role only).
 * Actions:
 *  {action:"status"}      -> this user's connection metadata (no password)
 *  {action:"connect", provider, host, port, security, fromEmail, fromName,
 *           username, password, dailyCap} -> verify login, save encrypted
 *  {action:"disconnect"}  -> delete connection + vault secret
 *  {action:"test", to, approved:true} -> one test to self only
 *  {action:"send", workspaceId, draftId, to} -> approved draft only,
 *           public recipient only, do-not-contact + opt-out + daily cap
 * Legacy: the owner's pre-existing SMTP_USER/SMTP_PASS secrets still work,
 * but ONLY for the user whose sign-in email matches SMTP_USER — nobody else
 * can send from the owner's mailbox.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...CORS,'Content-Type':'application/json'}});
const env=(k:string)=>Deno.env.get(k)??'';
const EMAIL_RE=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const HOST_RE=/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;

interface Mailbox{host:string;port:number;security:string;username:string;password:string;fromEmail:string;fromName:string;dailyCap:number|null;legacy?:boolean}

/** Minimal SMTP client: implicit TLS (465) or STARTTLS (587), AUTH LOGIN. */
async function smtpSession(m:Mailbox,fn:(cmd:(c:string,expect:string)=>Promise<string>)=>Promise<void>){
  const enc=new TextEncoder(),dec=new TextDecoder();
  let conn:Deno.Conn = m.security==='starttls'
    ? await Deno.connect({hostname:m.host,port:m.port})
    : await Deno.connectTls({hostname:m.host,port:m.port});
  let buf='';
  const readReply=async():Promise<string>=>{
    for(;;){
      const lines=buf.split('\r\n');
      for(let i=0;i<lines.length-1;i++){
        if(/^\d{3} /.test(lines[i])){const out=lines.slice(0,i+1).join('\n');buf=lines.slice(i+1).join('\r\n');return out;}
      }
      const b=new Uint8Array(4096);const n=await conn.read(b);
      if(!n)throw new Error('Mail server closed the connection');
      buf+=dec.decode(b.subarray(0,n));
    }
  };
  const cmd=async(c:string,expect:string)=>{
    await conn.write(enc.encode(c+'\r\n'));const r=await readReply();
    if(!r.startsWith(expect))throw new Error('Mail server said: '+r.slice(0,140));
    return r;
  };
  try{
    const greet=await readReply();
    if(!greet.startsWith('220'))throw new Error('Mail server said: '+greet.slice(0,140));
    await cmd('EHLO lead-agent','250');
    if(m.security==='starttls'){
      await cmd('STARTTLS','220');
      conn=await Deno.startTls(conn as Deno.TcpConn,{hostname:m.host});
      buf='';
      await cmd('EHLO lead-agent','250');
    }
    await cmd('AUTH LOGIN','334');
    await cmd(btoa(m.username),'334');
    await cmd(btoa(m.password),'235');
    await fn(cmd);
    await cmd('QUIT','221').catch(()=>{});
  }finally{try{conn.close();}catch{/* already closed */}}
}
async function smtpVerify(m:Mailbox){await smtpSession(m,async()=>{});}
async function smtpSend(m:Mailbox,to:string,subject:string,body:string){
  await smtpSession(m,async(cmd)=>{
    await cmd(`MAIL FROM:<${m.fromEmail}>`,'250');
    await cmd(`RCPT TO:<${to}>`,'250');
    await cmd('DATA','354');
    const from=m.fromName?`${m.fromName.replace(/[\r\n<>"]/g,' ')} <${m.fromEmail}>`:m.fromEmail;
    const msg=`From: ${from}\r\nReply-To: ${m.fromEmail}\r\nTo: ${to}\r\nSubject: ${subject.replace(/[\r\n]/g,' ')}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body.replace(/\n\./g,'\n..')}\r\n.`;
    await cmd(msg,'250');
  });
}

Deno.serve(async(req)=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:CORS});
  const auth=req.headers.get('Authorization')??'';
  const anon=createClient(env('SUPABASE_URL'),env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}});
  const {data:{user}}=await anon.auth.getUser();
  if(!user)return json({error:'Sign in required'},401);
  const body=await req.json().catch(()=>({}));
  const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'));
  const legacyOwner=Boolean(env('SMTP_USER')&&env('SMTP_PASS')&&user.email&&user.email.toLowerCase()===env('SMTP_USER').toLowerCase());

  async function loadMailbox():Promise<Mailbox|null>{
    const {data:row,error}=await db.from('email_connections').select('*').eq('user_id',user!.id).maybeSingle();
    if(!error&&row){
      const {data:secret}=await db.rpc('email_secret_read',{p_user:user!.id});
      if(secret)return{host:row.host,port:row.port,security:row.security,username:row.username,password:String(secret),fromEmail:row.from_email,fromName:row.from_name??'',dailyCap:row.daily_cap??null};
    }
    if(legacyOwner)return{host:env('SMTP_HOST')||'mail.spacemail.com',port:Number(env('SMTP_PORT'))||465,security:'ssl',username:env('SMTP_USER'),password:env('SMTP_PASS'),fromEmail:env('SMTP_USER'),fromName:'',dailyCap:null,legacy:true};
    return null;
  }
  const setupError='Email connect is not switched on yet (database step pending). You can still use “I send myself”.';


  async function sendWithCap(mailbox:Mailbox,to:string,subject:string,text:string):Promise<string|null>{
    if(!mailbox.legacy&&mailbox.dailyCap){
      const today=new Date().toISOString().slice(0,10);
      const {data:row}=await db.from('email_connections').select('sent_today,sent_day').eq('user_id',user!.id).maybeSingle();
      const sent=row&&row.sent_day===today?row.sent_today:0;
      if(sent>=mailbox.dailyCap)return `Daily cap reached (${mailbox.dailyCap}). Raise it in Connected accounts or send tomorrow.`;
      await smtpSend(mailbox,to,subject,text);
      await db.from('email_connections').update({sent_today:sent+1,sent_day:today}).eq('user_id',user!.id);
      return null;
    }
    await smtpSend(mailbox,to,subject,text);
    return null;
  }

  if(body.action==='status'){
    const {data:row,error}=await db.from('email_connections').select('provider,host,port,security,from_email,from_name,daily_cap,verified_at').eq('user_id',user.id).maybeSingle();
    if(error)return json({connected:legacyOwner,legacy:legacyOwner,fromEmail:legacyOwner?env('SMTP_USER'):null,setupPending:true});
    if(row)return json({connected:true,provider:row.provider,host:row.host,port:row.port,security:row.security,fromEmail:row.from_email,fromName:row.from_name,dailyCap:row.daily_cap,verifiedAt:row.verified_at});
    return json({connected:legacyOwner,legacy:legacyOwner,fromEmail:legacyOwner?env('SMTP_USER'):null});
  }

  if(body.action==='connect'){
    const host=String(body.host??'').trim().toLowerCase(),port=Number(body.port)||465;
    const security=body.security==='starttls'?'starttls':'ssl';
    const fromEmail=String(body.fromEmail??'').trim().toLowerCase();
    const username=String(body.username??'').trim(),password=String(body.password??'');
    const dailyCap=body.dailyCap==null||body.dailyCap===''?null:Number(body.dailyCap);
    if(!HOST_RE.test(host))return json({error:'Sending server looks wrong — check it with your provider.'},422);
    if(!EMAIL_RE.test(fromEmail))return json({error:'Valid from-email required.'},422);
    if(!username||!password)return json({error:'Username and password/app password are required.'},422);
    if(port<1||port>65535)return json({error:'Port looks wrong — usually 465 or 587.'},422);
    if(dailyCap!==null&&(!Number.isInteger(dailyCap)||dailyCap<1||dailyCap>200))return json({error:'Daily cap should be 1–200 or blank.'},422);
    const mailbox:Mailbox={host,port,security,username,password,fromEmail,fromName:String(body.fromName??'').slice(0,80),dailyCap};
    try{await smtpVerify(mailbox);}
    catch(e){return json({error:'Could not sign in to that mailbox. Check server, port, username and app password. ('+String((e as Error)?.message??e).slice(0,140)+')'},502);}
    const {data:secretId,error:secErr}=await db.rpc('email_secret_store',{p_user:user.id,p_secret:password});
    if(secErr)return json({error:setupError},503);
    const {error:upErr}=await db.from('email_connections').upsert({
      user_id:user.id,provider:String(body.provider??'custom').slice(0,40),host,port,security,username,
      from_email:fromEmail,from_name:mailbox.fromName,daily_cap:dailyCap,secret_id:secretId,
      verified_at:new Date().toISOString(),updated_at:new Date().toISOString(),
    },{onConflict:'user_id'});
    if(upErr)return json({error:setupError},503);
    return json({ok:true,connected:true,fromEmail});
  }

  if(body.action==='disconnect'){
    await db.rpc('email_secret_delete',{p_user:user.id});
    await db.from('email_connections').delete().eq('user_id',user.id);
    return json({ok:true,connected:false});
  }

  if(body.action==='test'){
    if(body.approved!==true)return json({error:'Approve the test recipient first'},422);
    const mailbox=await loadMailbox();
    if(!mailbox)return json({error:'Connect your email first, then send a test.'},503);
    const to=String(body.to??'').trim().toLowerCase();
    if(!EMAIL_RE.test(to))return json({error:'Valid recipient required'},422);
    const self=[mailbox.fromEmail.toLowerCase(),String(user.email??'').toLowerCase()];
    if(!self.includes(to))return json({error:'Test email can only go to yourself (your mailbox or sign-in email)'},403);
    try{
      await smtpSend(mailbox,to,'Lead Agent test email','Hello,\n\nThis is one test email from Lead Agent through your own mailbox. If you can read this, sending works. Nothing else was sent.\n\nOpt out: reply STOP and no more messages will be sent.');
    }catch(e){return json({error:'Test email failed: '+String((e as Error)?.message??e).slice(0,160)},502);}
    return json({ok:true,sentTo:to,test:true,fromEmail:mailbox.fromEmail});
  }


  if(body.action==='send_list_one'){
    // User's own imported list: one recipient per call, consent + approval
    // attested in UI, opt-out + do-not-contact + daily cap enforced here.
    if(body.approved!==true||body.consent!==true)return json({error:'Approve the messages and confirm permission first.'},422);
    const mailbox=await loadMailbox();
    if(!mailbox)return json({error:'Connect your email first (Connected accounts).'},503);
    const {data:member}=await db.from('workspace_members').select('role').eq('workspace_id',body.workspaceId).eq('user_id',user.id).maybeSingle();
    if(!member||member.role==='viewer')return json({error:'Workspace write access required'},403);
    const to=String(body.to??'').trim().toLowerCase();
    if(!EMAIL_RE.test(to))return json({error:'Valid recipient required'},422);
    const subject=String(body.subject??'Hello').slice(0,200),text=String(body.body??'').slice(0,8000);
    if(!text.trim())return json({error:'Message is empty.'},422);
    if(!/opt.out|unsubscribe|reply stop|no thanks/i.test(text))return json({error:'Keep the opt-out line in every message.'},422);
    const domain=to.split('@')[1];
    const {data:dncRows}=await db.from('do_not_contact').select('value').eq('workspace_id',body.workspaceId);
    if((dncRows??[]).some((r)=>{const v=String(r.value).trim().toLowerCase();return v===to||v===domain;}))
      return json({error:'Recipient is on do-not-contact list'},403);
    try{
      const capError=await sendWithCap(mailbox,to,subject,text);
      if(capError)return json({error:capError},429);
    }catch(e){return json({error:'Send failed: '+String((e as Error)?.message??e).slice(0,160)},502);}
    return json({ok:true,sentTo:to,fromEmail:mailbox.fromEmail});
  }

  if(body.action!=='send')return json({error:'Unknown action'},400);
  const mailbox=await loadMailbox();
  if(!mailbox)return json({error:'Connect your email first (Connected accounts), or use “I send myself”.'},503);
  const {data:member}=await db.from('workspace_members').select('role').eq('workspace_id',body.workspaceId).eq('user_id',user.id).maybeSingle();
  if(!member||member.role==='viewer')return json({error:'Workspace write access required'},403);
  const {data:draft}=await db.from('outreach_drafts').select('*').eq('id',body.draftId).eq('workspace_id',body.workspaceId).maybeSingle();
  if(!draft)return json({error:'Draft not found'},404);
  if(draft.status!=='approved')return json({error:'Draft must be approved before sending'},409);
  const text=String(draft.body??'');
  if(!/opt.out|unsubscribe|reply stop|no thanks/i.test(text))return json({error:'Draft needs an opt-out line'},422);
  const to=String(body.to??'');
  if(!EMAIL_RE.test(to))return json({error:'Valid recipient required'},422);
  // No guessed emails: recipient must be publicly stated for this lead.
  const {data:leadRow}=await db.from('leads').select('metadata').eq('id',draft.lead_id).maybeSingle();
  const {data:evRows}=await db.from('evidence').select('quote').eq('lead_id',draft.lead_id);
  const published=new Set<string>(((leadRow?.metadata?.enrichment?.emails??[]) as string[]).map((e)=>String(e).toLowerCase()));
  for(const r of evRows??[])for(const m of String(r.quote??'').match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)??[])published.add(m.toLowerCase());
  if(!published.has(to.toLowerCase()))return json({error:'Recipient email was not published by this lead. Lead Agent never guesses emails.'},422);
  const {data:dnc}=await db.from('do_not_contact').select('id').eq('workspace_id',body.workspaceId).ilike('value',to).maybeSingle();
  if(dnc)return json({error:'Recipient is on do-not-contact list'},403);
  const capError=await sendWithCap(mailbox,to,String(draft.subject??'Hello'),text);
  if(capError)return json({error:capError},429);
  await db.from('outreach_drafts').update({status:'sent_manually'}).eq('id',draft.id);
  return json({ok:true,sentTo:to,fromEmail:mailbox.fromEmail});
});
