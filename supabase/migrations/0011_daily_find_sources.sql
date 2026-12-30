-- ============================================================================
-- Lead Agent: extra places for the site's own daily search to look.
-- Run after 0010_daily_finds.sql and after deploying the current `discover`
-- function. Safe to run again: it never changes rows you have edited.
-- {year} in a query becomes the year being searched for.
-- The search is pointed at these places; other sites can still come back.
-- ============================================================================
create table if not exists public.daily_find_sources (
  site     text primary key,
  name     text not null,
  kind     text not null check (kind in
             ('grant','credits','investor','accelerator','scholarship','embassy_grant','tender')),
  query    text not null check (length(query) between 5 and 300),
  active   boolean not null default true,
  added_at timestamptz not null default now()
);

-- Only the server and the project owner can see or change these.
alter table public.daily_find_sources enable row level security;
revoke all on public.daily_find_sources from anon, authenticated;
grant select, insert, update, delete on public.daily_find_sources to service_role;

insert into public.daily_find_sources (site, name, kind, query) values
  ('fundobrasil.org.br', 'Fundo Brasil de Direitos Humanos', 'grant', 'fundobrasil.org.br edital {year} inscrições abertas prazo organizações Brasil'),
  ('anid.cl', 'ANID Chile', 'grant', 'anid.cl concursos {year} postulaciones abiertas fecha de cierre'),
  ('caribelevate.com', 'CaribElevate', 'grant', 'caribelevate.com Caribbean grant {year} deadline apply'),
  ('theafj.org', 'American Friends of Jamaica', 'grant', 'theafj.org American Friends of Jamaica grant applications {year}'),
  ('cdb.submittable.com', 'Caribbean Development Bank', 'grant', 'Caribbean Development Bank grant call {year} submittable apply deadline'),
  ('pactbelize.org', 'Protected Areas Conservation Trust, Belize', 'grant', 'pactbelize.org PACT Belize call for proposals {year} conservation grant deadline'),
  ('capitaai.com.br', 'Capitaai', 'grant', 'capitaai.com.br edital aberto {year} projetos sociais prazo inscrições'),
  ('forumccnts.org', 'FórumCCNTs', 'grant', 'forumccnts.org edital {year} ONGs saúde projetos prazo inscrições'),
  ('opportunitiesforyouth.org', 'Opportunities for Youth', 'grant', 'opportunitiesforyouth.org grants {year} apply deadline funding')
on conflict (site) do nothing;

select count(*) filter (where active) as sources_on from public.daily_find_sources;
