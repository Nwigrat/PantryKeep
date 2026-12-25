-- Keep the immutable JSON in imports. Project current instructions through RLS-aware views.
alter table public.profiles add column timezone text default 'Africa/Casablanca';
create table public.prep_events (
  owner uuid not null references auth.users on delete cascade,
  id text not null, week text not null, task text not null,
  done boolean not null, at timestamptz not null,
  primary key(owner,id),
  foreign key(owner,week) references public.weeks(owner,id) deferrable initially deferred
);
create index on public.prep_events(owner,week,task,at desc);
alter table public.prep_events enable row level security;
revoke all on public.prep_events from anon,authenticated;
grant select on public.prep_events to authenticated;
create policy own_rows on public.prep_events for select to authenticated using((select auth.uid())=owner);

create table public.receipts (
  owner uuid not null references auth.users on delete cascade, id text not null,
  week text not null, content jsonb not null,
  identifier text, fingerprint text, trip text, expenses jsonb not null,
  confirmed timestamptz,
  primary key(owner,id), unique(owner,identifier),unique(owner,trip),
  foreign key(owner,week) references public.weeks(owner,id) deferrable initially deferred,
  foreign key(owner,trip) references public.trips(owner,id) deferrable initially deferred,
  check(jsonb_typeof(content->'lines')='array' and content->>'week'=week and content->>'id'=id),
  check((confirmed is null)=(fingerprint is null))
);
create index on public.receipts(owner,week);
create unique index receipts_unidentified on public.receipts(owner,md5(fingerprint)) where identifier is null and confirmed is not null;
alter table public.receipts enable row level security;
revoke all on public.receipts from anon,authenticated;
grant select on public.receipts to authenticated;
create policy own_rows on public.receipts for select to authenticated using((select auth.uid())=owner);

-- Total is authoritative. A promotion can leave a fraction of a centime per package.
alter table public.purchases drop constraint purchases_check,
  add constraint purchases_check check(total>=0 and packages>0 and price=(total+packages/2)/packages);

create view public.current_preparation with (security_invoker=true) as
 select distinct on(owner,week) owner,week,content->'postShoppingPlan' as plan
 from public.imports order by owner,week,at desc;
create view public.storage_guidance with(security_invoker=true) as
 select owner,week,g->>'productId' as product_id,g as guidance
 from public.current_preparation cross join lateral jsonb_array_elements(plan->'storageGuidance') g;
create view public.planned_portions with(security_invoker=true) as
 select owner,week,product_id,p as portion
 from public.storage_guidance cross join lateral jsonb_array_elements(guidance->'portions') p;
create view public.preparation_tasks with(security_invoker=true) as
 select owner,week,t->>'id' as task_id,t as instructions
 from public.current_preparation cross join lateral jsonb_array_elements(plan->'tasks') t;
create view public.receipt_lines with(security_invoker=true) as
 select owner,week,id as receipt_id,confirmed,l as line
 from public.receipts cross join lateral jsonb_array_elements(content->'lines') l;
-- Existing products.aliases stores only expressly saved aliases.
revoke all on public.current_preparation,public.storage_guidance,public.planned_portions,public.preparation_tasks,public.receipt_lines from anon,authenticated;
grant select on public.current_preparation,public.storage_guidance,public.planned_portions,public.preparation_tasks,public.receipt_lines to authenticated;

create or replace function public.read_household(account uuid) returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('version',coalesce((select version from public.revisions where owner=account),0),'data',jsonb_build_object(
  'profiles',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.profiles t where owner=account),'[]'::jsonb),
  'categories',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.categories t where owner=account),'[]'::jsonb),
  'cycles',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.cycles t where owner=account),'[]'::jsonb),
  'allocations',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.allocations t where owner=account),'[]'::jsonb),
  'goals',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.goals t where owner=account),'[]'::jsonb),
  'recurring',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.recurring t where owner=account),'[]'::jsonb),
  'expenses',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.expenses t where owner=account),'[]'::jsonb),
  'transfers',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.transfers t where owner=account),'[]'::jsonb),
  'weeks',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.weeks t where owner=account),'[]'::jsonb),
  'imports',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.imports t where owner=account),'[]'::jsonb),
  'products',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.products t where owner=account),'[]'::jsonb),
  'recipes',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.recipes t where owner=account),'[]'::jsonb),
  'ingredients',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.ingredients t where owner=account),'[]'::jsonb),
  'reviews',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.reviews t where owner=account),'[]'::jsonb),
  'meals',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.meals t where owner=account),'[]'::jsonb),
  'shopping',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.shopping t where owner=account),'[]'::jsonb),
  'estimates',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.estimates t where owner=account),'[]'::jsonb),
  'trips',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.trips t where owner=account),'[]'::jsonb),
  'purchases',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.purchases t where owner=account),'[]'::jsonb),
  'inventory',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.inventory t where owner=account),'[]'::jsonb),
  'prep_events',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.prep_events t where owner=account),'[]'::jsonb),
  'receipts',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.receipts t where owner=account),'[]'::jsonb),
  'movements',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.movements t where owner=account),'[]'::jsonb)
));
$$;
create or replace function public.write_household(account uuid, expected integer, changes jsonb, removed jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
  tab text;
  ver integer;
begin
  insert into public.revisions(owner) values(account) on conflict do nothing;
  update public.revisions set version=version+1 where owner=account and version=expected returning version into ver;
  if not found then raise exception 'Stale household revision' using errcode='40001'; end if;
  foreach tab in array array['profiles','categories','cycles','allocations','goals','recurring','expenses','transfers','weeks','imports','products','recipes','ingredients','reviews','meals','shopping','estimates','trips','purchases','inventory','movements','prep_events','receipts'] loop
    if removed ? tab or changes ? tab then
      execute format('delete from public.%I where owner=$1 and id in (select jsonb_array_elements_text($2) union all select el->>''id'' from jsonb_array_elements($3) el)',tab)
        using account,removed->tab,changes->tab;
      execute format('insert into public.%I select (jsonb_populate_record(null::public.%I,el||jsonb_build_object(''owner'',$1))).* from jsonb_array_elements($2) el',tab,tab)
        using account,changes->tab;
    end if;
  end loop;
  return ver;
end;
$$;
revoke all on function public.read_household(uuid), public.write_household(uuid,integer,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.read_household(uuid), public.write_household(uuid,integer,jsonb,jsonb) to service_role;
