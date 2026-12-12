-- One display name per league, case-insensitive and trimmed.
-- Existing duplicates keep the earliest row and suffix the rest so the index can be created.
do $$
declare
  rec record;
  n int;
  candidate text;
begin
  for rec in
    select id, display_name,
           row_number() over (
             partition by lower(trim(display_name))
             order by created_at, id
           ) as rn
    from public.users
    where display_name is not null and trim(display_name) <> ''
  loop
    if rec.rn = 1 then
      update public.users
      set display_name = trim(regexp_replace(rec.display_name, '\s+', ' ', 'g'))
      where id = rec.id;
    else
      n := rec.rn;
      loop
        candidate := trim(regexp_replace(rec.display_name, '\s+', ' ', 'g')) || ' ' || n;
        exit when char_length(candidate) <= 40 and not exists (
          select 1 from public.users
          where id <> rec.id and lower(trim(display_name)) = lower(candidate)
        );
        n := n + 1;
        exit when n > 1000;
      end loop;
      update public.users set display_name = candidate where id = rec.id;
    end if;
  end loop;
end $$;

create unique index if not exists users_display_name_lower_idx
  on public.users (lower(trim(display_name)))
  where display_name is not null and trim(display_name) <> '';
