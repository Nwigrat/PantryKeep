-- Amounts are integer MAD centimes. All relationships are tenant-scoped.
begin;
create table public.revisions(owner uuid primary key references auth.users(id) on delete cascade, version integer not null default 0);
alter table public.revisions enable row level security;
revoke all on public.revisions from anon, authenticated;

create table public.profiles (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "name" text not null,
  "day" integer not null,
  "store" text not null,
  "shoppingDay" integer not null,
  "servings" integer not null,
  "diet" text not null,
  "rollover" boolean not null,
  "theme" text not null,
  primary key(owner,id),
  check(day between 1 and 31)
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
create policy own_rows on public.profiles for select to authenticated using ((select auth.uid()) = owner);


create table public.categories (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "name" text not null,
  "archived" boolean not null,
  primary key(owner,id)
);
alter table public.categories enable row level security;
revoke all on public.categories from anon, authenticated;
grant select on public.categories to authenticated;
create policy own_rows on public.categories for select to authenticated using ((select auth.uid()) = owner);


create table public.cycles (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "start" date not null,
  "end" date not null,
  "opening" bigint not null,
  primary key(owner,id),
  check("end">=start and opening>=0)
);
alter table public.cycles enable row level security;
revoke all on public.cycles from anon, authenticated;
grant select on public.cycles to authenticated;
create policy own_rows on public.cycles for select to authenticated using ((select auth.uid()) = owner);
create index on public.cycles(owner,"start");
create index on public.cycles(owner,"end");

create table public.allocations (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "cycle" text not null,
  "category" text not null,
  "amount" bigint not null,
  primary key(owner,id),
  foreign key(owner,"cycle") references public.cycles(owner,id) deferrable initially deferred,
  foreign key(owner,"category") references public.categories(owner,id) deferrable initially deferred,
  unique(owner,cycle,category), check(amount>=0)
);
alter table public.allocations enable row level security;
revoke all on public.allocations from anon, authenticated;
grant select on public.allocations to authenticated;
create policy own_rows on public.allocations for select to authenticated using ((select auth.uid()) = owner);
create index on public.allocations(owner,"cycle");
create index on public.allocations(owner,"category");

create table public.goals (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "name" text not null,
  "target" bigint not null,
  "due" date not null,
  primary key(owner,id)
);
alter table public.goals enable row level security;
revoke all on public.goals from anon, authenticated;
grant select on public.goals to authenticated;
create policy own_rows on public.goals for select to authenticated using ((select auth.uid()) = owner);
create index on public.goals(owner,"due");

create table public.recurring (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "name" text not null,
  "amount" bigint not null,
  "day" integer not null,
  "start" date not null,
  "category" text,
  "goal" text,
  "excluded" boolean not null,
  "active" boolean not null,
  primary key(owner,id),
  foreign key(owner,"category") references public.categories(owner,id) deferrable initially deferred,
  foreign key(owner,"goal") references public.goals(owner,id) deferrable initially deferred,
  check((goal is null) <> (category is null))
);
alter table public.recurring enable row level security;
revoke all on public.recurring from anon, authenticated;
grant select on public.recurring to authenticated;
create policy own_rows on public.recurring for select to authenticated using ((select auth.uid()) = owner);
create index on public.recurring(owner,"start");
create index on public.recurring(owner,"category");
create index on public.recurring(owner,"goal");

create table public.expenses (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "name" text not null,
  "date" date not null,
  "category" text not null,
  "amount" bigint not null,
  "occurrence" text,
  primary key(owner,id),
  foreign key(owner,"category") references public.categories(owner,id) deferrable initially deferred,
  unique(owner,occurrence), check(amount>=0)
);
alter table public.expenses enable row level security;
revoke all on public.expenses from anon, authenticated;
grant select on public.expenses to authenticated;
create policy own_rows on public.expenses for select to authenticated using ((select auth.uid()) = owner);
create index on public.expenses(owner,"date");
create index on public.expenses(owner,"category");

create table public.transfers (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "date" date not null,
  "goal" text not null,
  "amount" bigint not null,
  "excluded" boolean not null,
  "occurrence" text,
  primary key(owner,id),
  foreign key(owner,"goal") references public.goals(owner,id) deferrable initially deferred,
  unique(owner,occurrence)
);
alter table public.transfers enable row level security;
revoke all on public.transfers from anon, authenticated;
grant select on public.transfers to authenticated;
create policy own_rows on public.transfers for select to authenticated using ((select auth.uid()) = owner);
create index on public.transfers(owner,"date");
create index on public.transfers(owner,"goal");

create table public.weeks (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "start" date not null,
  "end" date not null,
  "store" text not null,
  "groceries" bigint not null,
  "personal" bigint not null,
  "checked" date,
  primary key(owner,id),
  check("end">=start)
);
alter table public.weeks enable row level security;
revoke all on public.weeks from anon, authenticated;
grant select on public.weeks to authenticated;
create policy own_rows on public.weeks for select to authenticated using ((select auth.uid()) = owner);
create index on public.weeks(owner,"start");
create index on public.weeks(owner,"end");
create index on public.weeks(owner,"checked");

create table public.imports (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "filename" text not null,
  "at" timestamptz not null,
  "week" text not null,
  "content" jsonb not null,
  primary key(owner,id),
  foreign key(owner,"week") references public.weeks(owner,id) deferrable initially deferred
);
alter table public.imports enable row level security;
revoke all on public.imports from anon, authenticated;
grant select on public.imports to authenticated;
create policy own_rows on public.imports for select to authenticated using ((select auth.uid()) = owner);
create index on public.imports(owner,"at");
create index on public.imports(owner,"week");

create table public.products (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "name" text not null,
  "brand" text not null,
  "barcode" text not null,
  "aliases" jsonb not null,
  "category" text not null,
  "packageQuantity" numeric not null,
  "packageUnit" text not null,
  "store" text not null,
  primary key(owner,id),
  check("packageQuantity">0)
);
alter table public.products enable row level security;
revoke all on public.products from anon, authenticated;
grant select on public.products to authenticated;
create policy own_rows on public.products for select to authenticated using ((select auth.uid()) = owner);


create table public.recipes (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "name" text not null,
  "description" text not null,
  "cuisine" text,
  "prepMinutes" integer not null,
  "cookMinutes" integer not null,
  "servings" integer not null,
  "instructions" jsonb not null,
  "dietaryTags" jsonb not null,
  "nutrition" jsonb,
  "imageUrl" text,
  "preparationNotes" text,
  primary key(owner,id)
);
alter table public.recipes enable row level security;
revoke all on public.recipes from anon, authenticated;
grant select on public.recipes to authenticated;
create policy own_rows on public.recipes for select to authenticated using ((select auth.uid()) = owner);


create table public.ingredients (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "recipeId" text not null,
  "productId" text not null,
  "position" integer not null,
  "name" text not null,
  "quantity" numeric not null,
  "unit" text not null,
  "preparationNotes" text,
  primary key(owner,id),
  foreign key(owner,"recipeId") references public.recipes(owner,id) deferrable initially deferred,
  foreign key(owner,"productId") references public.products(owner,id) deferrable initially deferred,
  check(quantity>0)
);
alter table public.ingredients enable row level security;
revoke all on public.ingredients from anon, authenticated;
grant select on public.ingredients to authenticated;
create policy own_rows on public.ingredients for select to authenticated using ((select auth.uid()) = owner);
create index on public.ingredients(owner,"recipeId");
create index on public.ingredients(owner,"productId");

create table public.reviews (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "recipeId" text not null,
  "notes" text not null,
  "rating" integer,
  "favorite" boolean not null,
  primary key(owner,id),
  foreign key(owner,"recipeId") references public.recipes(owner,id) deferrable initially deferred,
  check(rating between 1 and 5)
);
alter table public.reviews enable row level security;
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to authenticated;
create policy own_rows on public.reviews for select to authenticated using ((select auth.uid()) = owner);
create index on public.reviews(owner,"recipeId");

create table public.meals (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "week" text not null,
  "recipeId" text not null,
  "originalRecipeId" text not null,
  "date" date not null,
  "mealType" text not null,
  "servings" integer not null,
  "status" text not null,
  "notes" text not null,
  "modified" boolean not null,
  "consumed" boolean not null,
  primary key(owner,id),
  foreign key(owner,"week") references public.weeks(owner,id) deferrable initially deferred,
  foreign key(owner,"recipeId") references public.recipes(owner,id) deferrable initially deferred,
  foreign key(owner,"originalRecipeId") references public.recipes(owner,id) deferrable initially deferred,
  check(servings>0 and status in ('planned','completed','replaced','skipped'))
);
alter table public.meals enable row level security;
revoke all on public.meals from anon, authenticated;
grant select on public.meals to authenticated;
create policy own_rows on public.meals for select to authenticated using ((select auth.uid()) = owner);
create index on public.meals(owner,"week");
create index on public.meals(owner,"recipeId");
create index on public.meals(owner,"originalRecipeId");
create index on public.meals(owner,"date");

create table public.shopping (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "week" text not null,
  "productId" text not null,
  "state" text not null,
  "packages" integer not null,
  "price" bigint,
  "substitute" text,
  "unplanned" boolean not null,
  primary key(owner,id),
  foreign key(owner,"week") references public.weeks(owner,id) deferrable initially deferred,
  foreign key(owner,"productId") references public.products(owner,id) deferrable initially deferred,
  foreign key(owner,"substitute") references public.products(owner,id) deferrable initially deferred,
  check(packages>0 and price>=0 and state in ('open','checked','skipped','purchased'))
);
alter table public.shopping enable row level security;
revoke all on public.shopping from anon, authenticated;
grant select on public.shopping to authenticated;
create policy own_rows on public.shopping for select to authenticated using ((select auth.uid()) = owner);
create index on public.shopping(owner,"week");
create index on public.shopping(owner,"productId");
create index on public.shopping(owner,"substitute");

create table public.estimates (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "week" text not null,
  "productId" text not null,
  "checked" date,
  "estimate" jsonb not null,
  primary key(owner,id),
  foreign key(owner,"week") references public.weeks(owner,id) deferrable initially deferred,
  foreign key(owner,"productId") references public.products(owner,id) deferrable initially deferred
);
alter table public.estimates enable row level security;
revoke all on public.estimates from anon, authenticated;
grant select on public.estimates to authenticated;
create policy own_rows on public.estimates for select to authenticated using ((select auth.uid()) = owner);
create index on public.estimates(owner,"week");
create index on public.estimates(owner,"productId");
create index on public.estimates(owner,"checked");

create table public.trips (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "week" text not null,
  "date" date not null,
  "store" text not null,
  "expense" text not null,
  primary key(owner,id),
  foreign key(owner,"week") references public.weeks(owner,id) deferrable initially deferred,
  foreign key(owner,"expense") references public.expenses(owner,id) deferrable initially deferred,
  unique(owner,expense)
);
alter table public.trips enable row level security;
revoke all on public.trips from anon, authenticated;
grant select on public.trips to authenticated;
create policy own_rows on public.trips for select to authenticated using ((select auth.uid()) = owner);
create index on public.trips(owner,"week");
create index on public.trips(owner,"date");
create index on public.trips(owner,"expense");

create table public.purchases (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "trip" text not null,
  "shopping" text not null,
  "productId" text not null,
  "name" text not null,
  "packages" integer not null,
  "packageQuantity" numeric not null,
  "packageUnit" text not null,
  "price" bigint not null,
  "total" bigint not null,
  "estimate" bigint,
  "normalized" bigint not null,
  "baseUnit" text not null,
  primary key(owner,id),
  foreign key(owner,"trip") references public.trips(owner,id) deferrable initially deferred,
  foreign key(owner,"shopping") references public.shopping(owner,id) deferrable initially deferred,
  foreign key(owner,"productId") references public.products(owner,id) deferrable initially deferred,
  unique(owner,shopping),check(price>=0 and packages>0 and total=price*packages)
);
alter table public.purchases enable row level security;
revoke all on public.purchases from anon, authenticated;
grant select on public.purchases to authenticated;
create policy own_rows on public.purchases for select to authenticated using ((select auth.uid()) = owner);
create index on public.purchases(owner,"trip");
create index on public.purchases(owner,"shopping");
create index on public.purchases(owner,"productId");

create table public.inventory (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "productId" text not null,
  "quantity" numeric not null,
  "unit" text not null,
  "location" text not null,
  "purchased" date not null,
  "expiry" date,
  primary key(owner,id),
  foreign key(owner,"productId") references public.products(owner,id) deferrable initially deferred,
  check(quantity>=0)
);
alter table public.inventory enable row level security;
revoke all on public.inventory from anon, authenticated;
grant select on public.inventory to authenticated;
create policy own_rows on public.inventory for select to authenticated using ((select auth.uid()) = owner);
create index on public.inventory(owner,"productId");
create index on public.inventory(owner,"purchased");
create index on public.inventory(owner,"expiry");

create table public.movements (
  owner uuid not null references auth.users(id) on delete cascade,
  id text not null,
  "stock" text not null,
  "meal" text,
  "purchase" text,
  "delta" numeric not null,
  "date" date not null,
  "reason" text not null,
  primary key(owner,id),
  foreign key(owner,"stock") references public.inventory(owner,id) deferrable initially deferred,
  foreign key(owner,"meal") references public.meals(owner,id) deferrable initially deferred,
  foreign key(owner,"purchase") references public.purchases(owner,id) deferrable initially deferred,
  unique(owner,purchase)
);
alter table public.movements enable row level security;
revoke all on public.movements from anon, authenticated;
grant select on public.movements to authenticated;
create policy own_rows on public.movements for select to authenticated using ((select auth.uid()) = owner);
create index on public.movements(owner,"stock");
create index on public.movements(owner,"meal");
create index on public.movements(owner,"purchase");
create index on public.movements(owner,"date");

-- A purchase row is the source of truth for confirmed price history.
create view public.price_history with(security_invoker=true) as
select p.*,t.store,t.date from public.purchases p join public.trips t on (t.owner,t.id)=(p.owner,p.trip);
grant select on public.price_history to authenticated;

-- Only the trusted server can invoke these functions. No user-supplied identifiers in dynamic SQL.
create function public.read_household(account uuid) returns jsonb language sql stable security definer set search_path='' as $$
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
  'movements',coalesce((select jsonb_agg(to_jsonb(t)-'owner' order by id) from public.movements t where owner=account),'[]'::jsonb)
));
$$;
create function public.write_household(account uuid, expected integer, changes jsonb, removed jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
  tab text;
  ver integer;
begin
  insert into public.revisions(owner) values(account) on conflict do nothing;
  update public.revisions set version=version+1 where owner=account and version=expected returning version into ver;
  if not found then raise exception 'Stale household revision' using errcode='40001'; end if;
  foreach tab in array array['profiles','categories','cycles','allocations','goals','recurring','expenses','transfers','weeks','imports','products','recipes','ingredients','reviews','meals','shopping','estimates','trips','purchases','inventory','movements'] loop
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
commit;
