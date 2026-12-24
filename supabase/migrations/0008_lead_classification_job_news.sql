-- Allow every lead classification used by browser/server discovery.
alter table public.leads drop constraint if exists leads_classification_check;
alter table public.leads add constraint leads_classification_check
  check (classification is null or classification in
    ('active_buyer','high_intent','potential','future','user',
     'decision_maker','influencer','seller','partner',
     'grant','investor','accelerator','job','news','company','individual','competitor','sales'));
