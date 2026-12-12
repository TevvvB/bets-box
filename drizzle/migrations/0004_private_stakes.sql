-- Stake identity is private until the market is settled, cancelled, or void.
-- The app role bypasses RLS, so the server redacts too. These policies cover the Supabase client.

drop policy if exists stakes_select on public.stakes;
create policy stakes_select on public.stakes
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.markets m
      where m.id = stakes.market_id
        and (m.status in ('settled', 'cancelled') or m.settled_outcome = 'void')
    )
  );

drop policy if exists ledger_entries_select on public.ledger_entries;
create policy ledger_entries_select on public.ledger_entries
  for select to authenticated
  using (
    user_id = auth.uid()
    or market_id is null
    or exists (
      select 1 from public.markets m
      where m.id = ledger_entries.market_id
        and (m.status in ('settled', 'cancelled') or m.settled_outcome = 'void')
    )
  );

drop policy if exists market_events_select on public.market_events;
create policy market_events_select on public.market_events
  for select to authenticated
  using (
    public.is_member()
    and (
      actor_id = auth.uid()
      or type not in ('staked', 'raised')
      or exists (
        select 1 from public.markets m
        where m.id = market_events.market_id
          and (m.status in ('settled', 'cancelled') or m.settled_outcome = 'void')
      )
    )
  );
