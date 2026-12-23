// telegram-bot: status only until secrets configured. JWT check required in production deploy.
Deno.serve(()=>new Response(JSON.stringify({ok:true,configured:false,note:'Add secrets in Supabase, then implement provider calls'}),{headers:{'content-type':'application/json'}}));
