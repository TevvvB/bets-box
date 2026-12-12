-- Seasons are optional date-range tags. Bankrolls are continuous per member.
-- Ledger rows are append-only, so existing grant keys are left in place.
-- The app treats a starting_bankroll or weekly_allowance row as already paid.

alter table public.markets alter column season_id drop not null;
alter table public.ledger_entries alter column season_id drop not null;
alter table public.stakes alter column season_id drop not null;

drop view if exists public.net_worth;
drop view if exists public.points_at_risk;
drop view if exists public.bankrolls;

create view public.bankrolls
with (security_invoker = true) as
select
  user_id,
  coalesce(sum(amount), 0)::integer as bankroll
from public.ledger_entries
where occurred_at <= now()
group by user_id;

create view public.points_at_risk
with (security_invoker = true) as
select
  s.user_id,
  coalesce(sum(s.amount), 0)::integer as at_risk
from public.stakes s
join public.markets m on m.id = s.market_id
where m.status in ('open', 'grace', 'locked', 'awaiting_result', 'ruling')
group by s.user_id;

create view public.net_worth
with (security_invoker = true) as
select
  coalesce(b.user_id, r.user_id) as user_id,
  coalesce(b.bankroll, 0) as bankroll,
  coalesce(r.at_risk, 0) as at_risk,
  coalesce(b.bankroll, 0) + coalesce(r.at_risk, 0) as net_worth
from public.bankrolls b
full outer join public.points_at_risk r on r.user_id = b.user_id;

grant select on public.bankrolls, public.points_at_risk, public.net_worth
  to authenticated, service_role;
