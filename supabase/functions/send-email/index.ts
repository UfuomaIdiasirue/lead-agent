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
  const body=await req.json().catch(()=>({}));
  const cronOk=Boolean(env('CRON_SECRET')&&req.headers.get('x-cron-secret')===env('CRON_SECRET'));
  const {data:{user}}=await anon.auth.getUser();
  if(!user&&!(cronOk&&['queue_cron','reply_cron'].includes(body.action)))return json({error:'Sign in required'},401);
  const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'));
  const legacyOwner=Boolean(env('SMTP_USER')&&env('SMTP_PASS')&&user?.email&&user.email.toLowerCase()===env('SMTP_USER').toLowerCase());

  async function loadMailbox(uid=user?.id):Promise<Mailbox|null>{ if(!uid)return null;
    const {data:row,error}=await db.from('email_connections').select('*').eq('user_id',uid).maybeSingle();
    if(!error&&row){
      const {data:secret}=await db.rpc('email_secret_read',{p_user:uid});
      if(secret)return{host:row.host,port:row.port,security:row.security,username:row.username,password:String(secret),fromEmail:row.from_email,fromName:row.from_name??'',dailyCap:row.daily_cap??null};
    }
    if(uid===user?.id&&legacyOwner)return{host:env('SMTP_HOST')||'mail.spacemail.com',port:Number(env('SMTP_PORT'))||465,security:'ssl',username:env('SMTP_USER'),password:env('SMTP_PASS'),fromEmail:env('SMTP_USER'),fromName:'',dailyCap:null,legacy:true};
    return null;
  }
  const setupError='Email connect is not switched on yet (database step pending). You can still use “I send myself”.';


  async function sendWithCap(mailbox:Mailbox,to:string,subject:string,text:string,uid=user?.id):Promise<string|null>{
    if(!mailbox.legacy&&mailbox.dailyCap){
      const today=new Date().toISOString().slice(0,10);
      const {data:row}=await db.from('email_connections').select('sent_today,sent_day').eq('user_id',uid).maybeSingle();
      const sent=row&&row.sent_day===today?row.sent_today:0;
      if(sent>=mailbox.dailyCap)return `Daily cap reached (${mailbox.dailyCap}). Raise it in Connected accounts or send tomorrow.`;
      await smtpSend(mailbox,to,subject,text);
      await db.from('email_connections').update({sent_today:sent+1,sent_day:today}).eq('user_id',uid);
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
    if(dailyCap!==null&&(!Number.isInteger(dailyCap)||dailyCap<1||dailyCap>5000))return json({error:'Daily cap should be 1–5000 or blank.'},422);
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




  // ---- Reply detection: read recent inbox headers over IMAP (TLS 993). ----
  function imapHost(m:Mailbox){const h=m.host.toLowerCase();
    if(h.includes('gmail'))return'imap.gmail.com'; if(h.includes('office365')||h.includes('outlook'))return'outlook.office365.com';
    if(h.includes('yahoo'))return'imap.mail.yahoo.com'; if(h.includes('zoho'))return'imap.zoho.com';
    if(h.includes('titan'))return'imap.titan.email'; if(h.startsWith('smtp.'))return'imap.'+h.slice(5); return h;}
  function classifyReply(subject:string){const t=subject.toLowerCase();
    if(/undeliverable|delivery|mailbox|bounce/.test(t))return'bounce';
    if(/out of office|auto.?reply|on leave/.test(t))return'auto_reply';
    if(/\bstop\b|unsubscribe|opt.?out|remove me/.test(t))return'opt_out';
    if(/not interested|no thanks/.test(t))return'not_interested';
    if(/interested|pricing|demo|book|call/.test(t))return'interested'; return'replied';}
  async function checkReplies(uid:string,workspaceId?:string){
    const m=await loadMailbox(uid); if(!m)return{error:'Connect your email first, then check replies.'};
    const host=imapHost(m); const enc=new TextEncoder(),dec=new TextDecoder();
    const conn=await Deno.connectTls({hostname:host,port:993}); let buf='';
    const readUntil=async(tag:string)=>{for(;;){if(buf.includes(`\r\n${tag} `)||buf.startsWith(`${tag} `)){const out=buf;buf='';return out;}
      const b=new Uint8Array(8192);const n=await conn.read(b);if(!n)throw new Error('Mailbox closed connection');buf+=dec.decode(b.subarray(0,n));}};
    const cmd=async(tag:string,c:string)=>{await conn.write(enc.encode(`${tag} ${c}\r\n`));const r=await readUntil(tag);
      if(!new RegExp(`${tag} OK`).test(r))throw new Error('Mailbox said: '+r.slice(-160));return r;};
    const q=(v:string)=>'"'+v.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
    try{
      await readUntil('*'); // greeting (untagged)
      await cmd('a1',`LOGIN ${q(m.username)} ${q(m.password)}`);
      await cmd('a2','SELECT INBOX');
      const since=new Date(Date.now()-14*864e5).toUTCString().slice(5,16).replace(/ /g,'-');
      const found=await cmd('a3',`SEARCH SINCE ${since}`);
      const ids=(found.match(/\* SEARCH([0-9 ]*)/)?.[1]??'').trim().split(/\s+/).filter(Boolean).slice(-50);
      const replies:any[]=[];
      for(const id of ids){
        const raw=await cmd('a4',`FETCH ${id} (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])`);
        const from=(raw.match(/From:[^\r\n]*?([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i)?.[1]??'').toLowerCase();
        const subject=(raw.match(/Subject:\s*([^\r\n]+)/i)?.[1]??'').trim().slice(0,200);
        const date=(raw.match(/Date:\s*([^\r\n]+)/i)?.[1]??'').trim();
        if(!from||from===m.fromEmail.toLowerCase())continue;
        replies.push({from,subject,date,kind:classifyReply(subject)});
      }
      await cmd('a5','LOGOUT').catch(()=>{});
      let moved=0,optedOut=0;
      if(workspaceId){
        const {data:leads}=await db.from('leads').select('id,stage,metadata,contact_routes').eq('workspace_id',workspaceId).limit(1000);
        for(const r of replies){
          const lead=(leads??[]).find((l:any)=>JSON.stringify([l.metadata,l.contact_routes]).toLowerCase().includes(r.from));
          if(r.kind==='opt_out'){await db.from('do_not_contact').upsert({workspace_id:workspaceId,match_type:'email',value:r.from},{onConflict:'workspace_id,match_type,value'}).then(()=>{},()=>{});optedOut++;}
          if(lead&&['new','sent'].includes(lead.stage)){await db.from('leads').update({stage:r.kind==='interested'?'interested':r.kind==='not_interested'?'not_interested':'replied'}).eq('id',lead.id);moved++;}
        }
      }
      return{ok:true,checked:ids.length,replies:replies.reverse(),moved,optedOut};
    }finally{try{conn.close();}catch{}}
  }
  if(body.action==='reply_check'){
    const {data:member}=await db.from('workspace_members').select('role').eq('workspace_id',body.workspaceId).eq('user_id',user.id).maybeSingle(); if(!member||member.role==='viewer')return json({error:'Workspace write access required'},403);
    try{const r:any=await checkReplies(user.id,body.workspaceId);return json(r,r.error?503:200);}
    catch(e){return json({error:'Could not read inbox. Check IMAP is on for this mailbox. ('+String((e as Error)?.message??e).slice(0,140)+')'},502);}
  }
  if(body.action==='reply_cron'){
    if(!cronOk)return json({error:'Cron secret required'},401);
    const {data:rows}=await db.from('email_connections').select('user_id').limit(20);
    const results=[];for(const r of rows??[]){try{results.push({user:r.user_id,...await checkReplies(r.user_id)});}catch(e){results.push({user:r.user_id,error:String((e as Error)?.message??e).slice(0,120)});}}
    return json({ok:true,results});
  }

  const queueSetup='Email queue needs one database step (migration 0006) by the site owner.';
  async function queueCounts(batchId:string){
    const counts:Record<string,number>={queued:0,sending:0,sent:0,failed:0,skipped:0};
    for(const st of Object.keys(counts)){
      const {count}=await db.from('email_queue_items').select('id',{count:'exact',head:true}).eq('batch_id',batchId).eq('status',st);
      counts[st]=count??0;
    } return counts;
  }
  async function queueView(batch:any){
    return {batchId:batch.id,status:batch.status,total:batch.total,nextRunAt:batch.next_run_at,counts:await queueCounts(batch.id)};
  }
  async function processBatch(batch:any,limit=5){
    if(!['queued','sending','cap_wait'].includes(batch.status))return {...await queueView(batch),processed:0};
    if(batch.status==='cap_wait'&&new Date(batch.next_run_at).getTime()>Date.now())
      return {...await queueView(batch),processed:0,capWait:true,message:'Daily/provider cap reached. Remaining emails stay queued for tomorrow.'};
    const mailbox=await loadMailbox(batch.user_id);
    if(!mailbox){await db.from('email_queue_batches').update({status:'paused',updated_at:new Date().toISOString()}).eq('id',batch.id);
      return {...await queueView({...batch,status:'paused'}),processed:0,message:'Connect your email first. Queue paused, nothing lost.'};}
    if(mailbox.dailyCap==null)mailbox.dailyCap=200; // safe default; provider may allow less
    await db.from('email_queue_batches').update({status:'sending',updated_at:new Date().toISOString()}).eq('id',batch.id);
    const {data:dncRows}=await db.from('do_not_contact').select('value').eq('workspace_id',batch.workspace_id);
    const dnc=new Set((dncRows??[]).map((r:any)=>String(r.value).trim().toLowerCase()));
    let processed=0,capWait=false;
    for(let n=0;n<limit;n++){
      const {data:fresh}=await db.from('email_queue_batches').select('status').eq('id',batch.id).maybeSingle();
      if(!fresh||['paused','stopped'].includes(fresh.status))break;
      const {data:item}=await db.from('email_queue_items').select('*').eq('batch_id',batch.id).eq('status','queued').order('created_at').limit(1).maybeSingle();
      if(!item)break;
      const {data:claimed}=await db.from('email_queue_items').update({status:'sending',attempts:(item.attempts??0)+1}).eq('id',item.id).eq('status','queued').select('id').maybeSingle();
      if(!claimed)continue;
      processed++;
      const domain=String(item.email).split('@')[1];
      if(dnc.has(item.email)||dnc.has(domain)){
        await db.from('email_queue_items').update({status:'skipped',error:'On do-not-contact list'}).eq('id',item.id); continue;
      }
      try{
        const capError=await sendWithCap(mailbox,item.email,item.subject,item.body,batch.user_id);
        if(capError){capWait=true;
          await db.from('email_queue_items').update({status:'queued',error:capError}).eq('id',item.id); break;}
        await db.from('email_queue_items').update({status:'sent',error:null,sent_at:new Date().toISOString()}).eq('id',item.id);
      }catch(e){
        const msg=String((e as Error)?.message??e).slice(0,200);
        if(/rate|limit|quota|too many|421|450|451|452|550.*limit/i.test(msg)){capWait=true;
          await db.from('email_queue_items').update({status:'queued',error:'Provider limit: '+msg}).eq('id',item.id); break;}
        await db.from('email_queue_items').update({status:'failed',error:msg}).eq('id',item.id);
      }
      await new Promise((r)=>setTimeout(r,800));
    }
    const counts=await queueCounts(batch.id);
    const tomorrow=new Date(); tomorrow.setUTCDate(tomorrow.getUTCDate()+1); tomorrow.setUTCHours(7,0,0,0);
    const status=capWait?'cap_wait':(counts.queued===0&&counts.sending===0?'done':'sending');
    const {data:updated}=await db.from('email_queue_batches').update({status,next_run_at:capWait?tomorrow.toISOString():new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',batch.id).select('*').single();
    return {...await queueView(updated??{...batch,status}),processed,capWait,
      message:capWait?'Daily/provider cap reached. Remaining emails stay queued and continue tomorrow.':undefined};
  }
  if(body.action==='queue_cron'){
    if(!cronOk)return json({error:'Cron secret required'},401);
    const {data:batches}=await db.from('email_queue_batches').select('*').in('status',['queued','sending','cap_wait']).lte('next_run_at',new Date().toISOString()).order('created_at').limit(5);
    const results=[]; for(const b of batches??[])results.push(await processBatch(b,10));
    return json({ok:true,results});
  }
  if(String(body.action??'').startsWith('queue_')){
    if(!user)return json({error:'Sign in required'},401);
    if(body.action==='queue_create'||body.action==='queue_append'){
      if(body.approved!==true||body.consent!==true)return json({error:'Approve the messages and confirm these are your own contacts first.'},422);
      const {data:member}=await db.from('workspace_members').select('role').eq('workspace_id',body.workspaceId).eq('user_id',user.id).maybeSingle();
      if(!member||member.role==='viewer')return json({error:'Workspace write access required'},403);
      const items=Array.isArray(body.items)?body.items:[];
      if(!items.length||items.length>250)return json({error:'Send the list in chunks of up to 250.'},422);
      let batch:any;
      if(body.action==='queue_create'){
        const total=Number(body.total);
        if(!Number.isInteger(total)||total<1||total>5000)return json({error:'A queue can hold 1 to 5,000 emails.'},422);
        const {data,error}=await db.from('email_queue_batches').insert({user_id:user.id,workspace_id:body.workspaceId,total,consent:true,approved:true,status:'queued'}).select('*').single();
        if(error)return json({error:queueSetup},503); batch=data;
      }else{
        const {data,error}=await db.from('email_queue_batches').select('*').eq('id',body.batchId).eq('user_id',user.id).maybeSingle();
        if(error||!data||data.workspace_id!==body.workspaceId)return json({error:'Queue not found in this workspace.'},404); if(!['queued','sending','cap_wait','paused'].includes(data.status))return json({error:'This queue is finished. Start a new queue.'},409); const {count:existing}=await db.from('email_queue_items').select('id',{count:'exact',head:true}).eq('batch_id',data.id); if((existing??0)+items.length>data.total||(existing??0)+items.length>5000)return json({error:'Queue would exceed its approved total.'},422); batch=data;
      }
      const seen=new Set<string>(); const rows=[];
      for(const it of items){
        const email=String(it.email??'').trim().toLowerCase();
        if(!EMAIL_RE.test(email)||seen.has(email))continue; seen.add(email);
        const text=String(it.body??'').slice(0,8000);
        if(!/opt.out|unsubscribe|reply stop|no thanks/i.test(text))return json({error:'Keep the opt-out line in every message.'},422);
        rows.push({batch_id:batch.id,user_id:user.id,workspace_id:body.workspaceId,email,
          name:String(it.name??'').slice(0,120),company:String(it.company??'').slice(0,160),
          subject:String(it.subject??'Hello').slice(0,200),body:text});
      }
      const {error:insErr}=await db.from('email_queue_items').upsert(rows,{onConflict:'batch_id,email',ignoreDuplicates:true});
      if(insErr)return json({error:queueSetup},503);
      return json({ok:true,...await queueView(batch)});
    }
    const {data:batch,error:bErr}=body.batchId
      ? await db.from('email_queue_batches').select('*').eq('id',body.batchId).eq('user_id',user.id).maybeSingle()
      : await db.from('email_queue_batches').select('*').eq('user_id',user.id).order('created_at',{ascending:false}).limit(1).maybeSingle();
    if(bErr)return json({error:queueSetup},503);
    if(!batch)return json({ok:true,batchId:null,counts:{queued:0,sending:0,sent:0,failed:0,skipped:0}});
    if(body.action==='queue_status')return json({ok:true,...await queueView(batch)});
    if(body.action==='queue_process')return json({ok:true,...await processBatch(batch,5)});
    if(body.action==='queue_control'){
      const ctl=String(body.control??'');
      if(ctl==='retry_failed'){
        await db.from('email_queue_items').update({status:'queued',error:null}).eq('batch_id',batch.id).eq('status','failed');
        await db.from('email_queue_batches').update({status:'queued',next_run_at:new Date().toISOString()}).eq('id',batch.id);
      }else if(['pause','resume','stop'].includes(ctl)){
        const status=ctl==='pause'?'paused':ctl==='stop'?'stopped':'queued';
        if(ctl==='resume')await db.from('email_queue_items').update({status:'queued'}).eq('batch_id',batch.id).eq('status','sending');
        await db.from('email_queue_batches').update({status,next_run_at:new Date().toISOString()}).eq('id',batch.id);
      }else return json({error:'Unknown queue control.'},422);
      const {data:updated}=await db.from('email_queue_batches').select('*').eq('id',batch.id).single();
      return json({ok:true,...await queueView(updated)});
    }
    return json({error:'Unknown queue action.'},400);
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
