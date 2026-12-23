/** Lead Agent AI optional LLM adapter. Secrets (one): OPENAI_API_KEY / ANTHROPIC_API_KEY / GEMINI_API_KEY. AI_DAILY_BUDGET_USD cap label; structured JSON {text,actions[]}; fallback: client rules brain. Approve-before-action enforced client-side; no send/post here. */
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...CORS,'Content-Type':'application/json'}});const env=(k:string)=>Deno.env.get(k)??'';
Deno.serve(async(req)=>{if(req.method==='OPTIONS')return new Response(null,{headers:CORS});
const auth=req.headers.get('Authorization')??'';const anon=createClient(env('SUPABASE_URL'),env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}});const{data:{user}}=await anon.auth.getUser();if(!user)return json({error:'Sign in required'},401);
const body=await req.json().catch(()=>({}));
if(body.action==='status')return json({openai:Boolean(env('OPENAI_API_KEY')),anthropic:Boolean(env('ANTHROPIC_API_KEY')),gemini:Boolean(env('GEMINI_API_KEY')),budgetCap:env('AI_DAILY_BUDGET_USD')||null});
const prompt=String(body.prompt??'').slice(0,4000);if(!prompt)return json({error:'prompt required'},400);
const sys='You are Lead Agent AI. Plain words. No invented facts. Never send/post/apply; propose actions user approves. Reply JSON {"text":"...","actions":[{"label":"...","href":"/searches","needsApproval":true}]}';
try{
 if(env('OPENAI_API_KEY')){const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${env('OPENAI_API_KEY')}`,'Content-Type':'application/json'},body:JSON.stringify({model:env('AI_MODEL')||'gpt-4o-mini',response_format:{type:'json_object'},messages:[{role:'system',content:sys},{role:'user',content:prompt}]})});const d=await r.json();return json(JSON.parse(d.choices[0].message.content));}
 if(env('ANTHROPIC_API_KEY')){const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'x-api-key':env('ANTHROPIC_API_KEY'),'anthropic-version':'2023-06-01','Content-Type':'application/json'},body:JSON.stringify({model:env('AI_MODEL')||'claude-3-5-haiku-latest',max_tokens:800,system:sys,messages:[{role:'user',content:prompt}]})});const d=await r.json();return json(JSON.parse(d.content[0].text));}
 if(env('GEMINI_API_KEY')){const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env('AI_MODEL')||'gemini-1.5-flash'}:generateContent?key=${env('GEMINI_API_KEY')}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({systemInstruction:{parts:[{text:sys}]},contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json'}})});const d=await r.json();return json(JSON.parse(d.candidates[0].content.parts[0].text));}
 return json({error:'No LLM secret set — rules brain fallback',fallback:true},503);
}catch(e){return json({error:String(e).slice(0,200),fallback:true},502)}});
