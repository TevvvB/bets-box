-- Bets Box M1 schema. Bankrolls are a view over the append-only ledger.
-- Time zone rules live in the app (America/New_York); columns store timestamptz.
-- DATABASE_URL must be a role that bypasses RLS. Authenticated clients cannot write the ledger.

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

create schema if not exists auth;

-- Hosted Supabase already owns auth.users and does not grant CREATE there.
-- Local Postgres has no auth schema, so create the stub only when it is missing.
do $$
begin
  if not exists (
    select 1
    from information_schema.tables
    where table_schema = 'auth' and table_name = 'users'
  ) then
    create table auth.users (
      id uuid primary key,
      email text
    );
  end if;
exception
  when insufficient_privilege then
    raise notice 'Skipping auth.users; the hosted auth schema already owns it.';
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'auth' and p.proname = 'uid'
  ) then
    execute $fn$
      create function auth.uid()
      returns uuid
      language sql
      stable
      as $body$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $body$
    $fn$;
  end if;
end $$;

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  constraint users_display_name_length check (
    display_name is null or char_length(display_name) between 1 and 40
  )
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  constraint members_role_check check (role in ('admin', 'member'))
);

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  starting_bankroll integer not null default 1000,
  weekly_allowance integer not null default 100,
  forfeit text,
  playoff_week_enabled boolean not null default false,
  created_by uuid not null references public.users (id),
  created_at timestamptz not null default now(),
  constraint seasons_window_check check (ends_at > starts_at),
  constraint seasons_name_length check (char_length(name) between 1 and 80),
  constraint seasons_forfeit_length check (forfeit is null or char_length(forfeit) <= 200)
);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  created_by uuid not null references public.users (id),
  expires_at timestamptz,
  max_uses integer,
  use_count integer not null default 0,
  created_at timestamptz not null default now(),
  constraint invites_uses_check check (use_count >= 0 and (max_uses is null or max_uses > 0))
);

create table public.markets (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id),
  proposer_id uuid not null references public.users (id),
  question text not null,
  category text,
  proposer_side text not null,
  entry_closes_at timestamptz not null,
  resolves_at timestamptz not null,
  status text not null default 'open',
  judge_user_id uuid references public.users (id),
  judge_status text not null default 'none',
  needs_judge boolean not null default false,
  ruling_mode text,
  vote_opens_at timestamptz,
  vote_closes_at timestamptz,
  claim_open_at timestamptz,
  settled_outcome text,
  vetoes_used integer not null default 0,
  created_at timestamptz not null default now(),
  constraint markets_question_length check (char_length(question) between 1 and 500),
  constraint markets_side_check check (proposer_side in ('yes', 'no')),
  constraint markets_dates_check check (resolves_at > entry_closes_at),
  constraint markets_status_check check (
    status in ('open', 'grace', 'locked', 'awaiting_result', 'ruling', 'settled', 'cancelled')
  ),
  constraint markets_judge_status_check check (
    judge_status in ('none', 'invited', 'accepted', 'declined', 'vetoed')
  ),
  constraint markets_ruling_mode_check check (
    ruling_mode is null or ruling_mode in ('judge', 'community')
  ),
  constraint markets_outcome_check check (
    settled_outcome is null or settled_outcome in ('yes', 'no', 'void')
  ),
  constraint markets_vetoes_check check (vetoes_used >= 0)
);

create index markets_status_entry_idx on public.markets (status, entry_closes_at);

create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id),
  season_id uuid not null references public.seasons (id),
  market_id uuid references public.markets (id),
  amount integer not null,
  kind text not null,
  idempotency_key text not null unique,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint ledger_amount_nonzero check (amount <> 0),
  constraint ledger_kind_check check (
    kind in ('starting_bankroll', 'weekly_allowance', 'stake', 'refund', 'payout')
  )
);

create index ledger_entries_user_season_idx on public.ledger_entries (user_id, season_id);

create table public.stakes (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.markets (id),
  user_id uuid not null references public.users (id),
  season_id uuid not null references public.seasons (id),
  side text not null,
  amount integer not null,
  created_at timestamptz not null default now(),
  constraint stakes_side_check check (side in ('yes', 'no')),
  constraint stakes_amount_check check (amount >= 10)
);

create index stakes_market_user_idx on public.stakes (market_id, user_id);

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.markets (id),
  user_id uuid not null references public.users (id),
  body text not null,
  created_at timestamptz not null default now(),
  constraint claims_body_length check (char_length(body) between 1 and 4000)
);

create table public.judge_volunteers (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.markets (id),
  user_id uuid not null references public.users (id),
  created_at timestamptz not null default now(),
  constraint judge_volunteers_unique unique (market_id, user_id)
);

create table public.votes (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.markets (id),
  user_id uuid not null references public.users (id),
  choice text not null,
  created_at timestamptz not null default now(),
  constraint votes_choice_check check (choice in ('yes', 'no', 'void', 'not_yet'))
);

create index votes_market_user_idx on public.votes (market_id, user_id, created_at);

create table public.rulings (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.markets (id),
  judge_id uuid not null references public.users (id),
  outcome text not null,
  explanation text not null,
  created_at timestamptz not null default now(),
  constraint rulings_outcome_check check (outcome in ('yes', 'no', 'void')),
  constraint rulings_explanation_length check (char_length(explanation) between 1 and 4000)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.markets (id),
  user_id uuid not null references public.users (id),
  body text not null,
  created_at timestamptz not null default now(),
  constraint comments_body_length check (char_length(body) between 1 and 2000)
);

create table public.market_events (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.markets (id),
  actor_id uuid references public.users (id),
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index market_events_market_idx on public.market_events (market_id, created_at);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id),
  market_id uuid references public.markets (id),
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at);

create or replace function public.reject_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = '55000';
end;
$$;

create trigger ledger_entries_append_only
  before update or delete on public.ledger_entries
  for each row execute function public.reject_mutation();

create trigger stakes_append_only
  before update or delete on public.stakes
  for each row execute function public.reject_mutation();

create trigger claims_append_only
  before update or delete on public.claims
  for each row execute function public.reject_mutation();

create trigger judge_volunteers_append_only
  before update or delete on public.judge_volunteers
  for each row execute function public.reject_mutation();

create trigger votes_append_only
  before update or delete on public.votes
  for each row execute function public.reject_mutation();

create trigger rulings_append_only
  before update or delete on public.rulings
  for each row execute function public.reject_mutation();

create trigger comments_append_only
  before update or delete on public.comments
  for each row execute function public.reject_mutation();

create trigger market_events_append_only
  before update or delete on public.market_events
  for each row execute function public.reject_mutation();

create or replace function public.stakes_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  market_proposer uuid;
  market_side text;
  market_judge uuid;
  market_judge_status text;
begin
  if exists (
    select 1 from public.stakes s
    where s.market_id = new.market_id
      and s.user_id = new.user_id
      and s.side <> new.side
  ) then
    raise exception 'a user can only stake one side of a bet';
  end if;

  select m.proposer_id, m.proposer_side, m.judge_user_id, m.judge_status
    into market_proposer, market_side, market_judge, market_judge_status
  from public.markets m
  where m.id = new.market_id;

  if market_proposer is null then
    raise exception 'market not found';
  end if;

  if new.user_id = market_proposer and new.side <> market_side then
    raise exception 'the proposer stakes their own side';
  end if;

  if new.user_id = market_judge and market_judge_status in ('invited', 'accepted') then
    raise exception 'the judge cannot stake on this bet';
  end if;

  return new;
end;
$$;

create trigger stakes_guard
  before insert on public.stakes
  for each row execute function public.stakes_guard();

-- Sum of the ledger. Not a stored balance.
create view public.bankrolls
with (security_invoker = true) as
select
  user_id,
  season_id,
  coalesce(sum(amount), 0)::integer as bankroll
from public.ledger_entries
where occurred_at <= now()
group by user_id, season_id;

create view public.points_at_risk
with (security_invoker = true) as
select
  s.user_id,
  s.season_id,
  coalesce(sum(s.amount), 0)::integer as at_risk
from public.stakes s
join public.markets m on m.id = s.market_id
join public.seasons se on se.id = s.season_id
where m.status in ('open', 'grace', 'locked', 'awaiting_result', 'ruling')
  and (now() < se.ends_at or m.resolves_at <= se.ends_at)
group by s.user_id, s.season_id;

create view public.net_worth
with (security_invoker = true) as
select
  coalesce(b.user_id, r.user_id) as user_id,
  coalesce(b.season_id, r.season_id) as season_id,
  coalesce(b.bankroll, 0) as bankroll,
  coalesce(r.at_risk, 0) as at_risk,
  coalesce(b.bankroll, 0) + coalesce(r.at_risk, 0) as net_worth
from public.bankrolls b
full outer join public.points_at_risk r
  on r.user_id = b.user_id and r.season_id = b.season_id;

create view public.market_roles
with (security_invoker = true) as
with totals as (
  select
    market_id,
    user_id,
    side,
    sum(amount)::integer as amount,
    min(created_at) as first_staked_at
  from public.stakes
  group by market_id, user_id, side
),
first_taker as (
  select distinct on (t.market_id)
    t.market_id,
    t.user_id as taker_id
  from totals t
  join public.markets m on m.id = t.market_id
  where t.side <> m.proposer_side
  order by t.market_id, t.first_staked_at, t.user_id
)
select
  t.market_id,
  t.user_id,
  case
    when t.user_id = m.proposer_id then 'proposer'
    when ft.taker_id = t.user_id then 'taker'
    when t.side = m.proposer_side then 'backer'
    else 'opposer'
  end as role,
  t.side,
  t.amount
from totals t
join public.markets m on m.id = t.market_id
left join first_taker ft on ft.market_id = t.market_id
union all
select
  m.id as market_id,
  m.judge_user_id as user_id,
  'judge' as role,
  null::text as side,
  null::integer as amount
from public.markets m
where m.judge_user_id is not null
  and m.judge_status = 'accepted'
  and not exists (
    select 1 from totals t
    where t.market_id = m.id and t.user_id = m.judge_user_id
  );

create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.members m where m.user_id = auth.uid()
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.members m
    where m.user_id = auth.uid() and m.role = 'admin'
  );
$$;

revoke all on function public.is_member() from public;
revoke all on function public.is_admin() from public;
grant execute on function public.is_member() to authenticated;
grant execute on function public.is_admin() to authenticated;

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select on all tables in schema public to anon;
grant select on public.bankrolls, public.points_at_risk, public.net_worth, public.market_roles
  to authenticated, service_role;

revoke insert, update, delete on public.ledger_entries from anon, authenticated;
revoke update, delete on public.stakes from anon, authenticated;
revoke update, delete on public.claims from anon, authenticated;
revoke update, delete on public.judge_volunteers from anon, authenticated;
revoke update, delete on public.votes from anon, authenticated;
revoke update, delete on public.rulings from anon, authenticated;
revoke update, delete on public.comments from anon, authenticated;
revoke insert, update, delete on public.market_events from anon, authenticated;
revoke insert, delete on public.notifications from anon, authenticated;
revoke insert, update, delete on public.users from anon;
revoke insert, delete on public.members from anon, authenticated;
revoke delete on public.seasons from anon, authenticated;
revoke delete on public.invites from anon, authenticated;
revoke delete on public.markets from anon, authenticated;
revoke insert, update, delete on public.seasons from anon;
revoke insert, update, delete on public.invites from anon;
revoke insert, update, delete on public.markets from anon;
revoke insert, update, delete on public.stakes from anon;
revoke insert, update, delete on public.claims from anon;
revoke insert, update, delete on public.judge_volunteers from anon;
revoke insert, update, delete on public.votes from anon;
revoke insert, update, delete on public.rulings from anon;
revoke insert, update, delete on public.comments from anon;
revoke insert, update, delete on public.notifications from anon;

alter table public.users enable row level security;
alter table public.members enable row level security;
alter table public.seasons enable row level security;
alter table public.invites enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.markets enable row level security;
alter table public.stakes enable row level security;
alter table public.claims enable row level security;
alter table public.judge_volunteers enable row level security;
alter table public.votes enable row level security;
alter table public.rulings enable row level security;
alter table public.comments enable row level security;
alter table public.market_events enable row level security;
alter table public.notifications enable row level security;

create policy users_select on public.users
  for select to authenticated
  using (id = auth.uid() or public.is_member());

create policy users_insert on public.users
  for insert to authenticated
  with check (id = auth.uid());

create policy users_update on public.users
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy members_select on public.members
  for select to authenticated
  using (user_id = auth.uid() or public.is_member());

create policy members_update on public.members
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy seasons_select on public.seasons
  for select to authenticated
  using (public.is_member());

create policy seasons_insert on public.seasons
  for insert to authenticated
  with check (public.is_admin());

create policy seasons_update on public.seasons
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy invites_select on public.invites
  for select to authenticated
  using (public.is_admin());

create policy invites_insert on public.invites
  for insert to authenticated
  with check (public.is_admin());

create policy invites_update on public.invites
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy ledger_entries_select on public.ledger_entries
  for select to authenticated
  using (public.is_member());

create policy markets_select on public.markets
  for select to authenticated
  using (public.is_member());

create policy markets_insert on public.markets
  for insert to authenticated
  with check (public.is_member() and proposer_id = auth.uid());

create policy markets_update on public.markets
  for update to authenticated
  using (public.is_member() and (proposer_id = auth.uid() or public.is_admin()))
  with check (public.is_member() and (proposer_id = auth.uid() or public.is_admin()));

create policy stakes_select on public.stakes
  for select to authenticated
  using (public.is_member());

create policy stakes_insert on public.stakes
  for insert to authenticated
  with check (public.is_member() and user_id = auth.uid());

create policy claims_select on public.claims
  for select to authenticated
  using (public.is_member());

create policy claims_insert on public.claims
  for insert to authenticated
  with check (
    public.is_member()
    and user_id = auth.uid()
    and exists (
      select 1 from public.stakes s
      where s.market_id = claims.market_id and s.user_id = auth.uid()
    )
  );

create policy judge_volunteers_select on public.judge_volunteers
  for select to authenticated
  using (public.is_member());

create policy judge_volunteers_insert on public.judge_volunteers
  for insert to authenticated
  with check (
    public.is_member()
    and user_id = auth.uid()
    and not exists (
      select 1 from public.stakes s
      where s.market_id = judge_volunteers.market_id and s.user_id = auth.uid()
    )
  );

create policy votes_select on public.votes
  for select to authenticated
  using (public.is_member());

create policy votes_insert on public.votes
  for insert to authenticated
  with check (public.is_member() and user_id = auth.uid());

create policy rulings_select on public.rulings
  for select to authenticated
  using (public.is_member());

create policy rulings_insert on public.rulings
  for insert to authenticated
  with check (
    judge_id = auth.uid()
    and exists (
      select 1 from public.markets m
      where m.id = rulings.market_id
        and m.judge_user_id = auth.uid()
        and m.judge_status = 'accepted'
    )
  );

create policy comments_select on public.comments
  for select to authenticated
  using (public.is_member());

create policy comments_insert on public.comments
  for insert to authenticated
  with check (public.is_member() and user_id = auth.uid());

create policy market_events_select on public.market_events
  for select to authenticated
  using (public.is_member());

create policy notifications_select on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

create policy notifications_update on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

do $$
declare
  tbl text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array array['markets', 'stakes', 'votes', 'comments', 'notifications']
    loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = tbl
      ) then
        execute format('alter publication supabase_realtime add table public.%I', tbl);
      end if;
    end loop;
  end if;
end $$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is not null then
    insert into public.users (id, email)
    values (new.id, new.email)
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

do $$
begin
  drop trigger if exists on_auth_user_created on auth.users;
  create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();
exception
  when insufficient_privilege then
    raise notice 'Skipping auth.users trigger; sign-in upserts public.users.';
end $$;
