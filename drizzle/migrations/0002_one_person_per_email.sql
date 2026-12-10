-- One league person per email. members.user_id is already unique (one membership).
create unique index if not exists users_email_lower_idx on public.users (lower(email));
