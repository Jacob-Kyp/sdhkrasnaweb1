-- Historie změn: kdo, kdy a co upravil. Spusťte v SQL Editoru (nebo přes migraci).
create table if not exists public.changes (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_email text not null default 'systém',
  action text not null check (action in ('insert','update','delete')),
  tbl text not null check (tbl in ('items','settings')),
  ref text,
  title text,
  before jsonb,
  after jsonb
);
create index if not exists changes_at_idx on public.changes (at desc);
alter table public.changes enable row level security;
drop policy if exists "changes read" on public.changes;
create policy "changes read" on public.changes for select to authenticated using (true);

create or replace function public.log_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who text := coalesce(nullif(auth.jwt() ->> 'email', ''), 'systém');
  d jsonb;
  t text;
  r text;
begin
  if tg_table_name = 'items' then
    d := case when tg_op = 'DELETE' then old.data else new.data end;
    t := coalesce(d ->> 'title', d ->> 'name', d ->> 'text', d ->> 'year', d ->> 'date', d ->> 'role');
    r := (case when tg_op = 'DELETE' then old.id else new.id end)::text;
    insert into public.changes(user_email, action, tbl, ref, title, before, after)
    values (who, lower(tg_op), 'items', r, left(t, 120),
      case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
      case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  else
    r := case when tg_op = 'DELETE' then old.key else new.key end;
    insert into public.changes(user_email, action, tbl, ref, title, before, after)
    values (who, lower(tg_op), 'settings', r, r,
      case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
      case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  end if;
  return null;
end $$;
revoke all on function public.log_change() from public, anon, authenticated;

drop trigger if exists items_log_ins on public.items;
drop trigger if exists items_log_upd on public.items;
drop trigger if exists items_log_del on public.items;
create trigger items_log_ins after insert on public.items for each row execute function public.log_change();
create trigger items_log_upd after update on public.items for each row when (old.* is distinct from new.*) execute function public.log_change();
create trigger items_log_del after delete on public.items for each row execute function public.log_change();
drop trigger if exists settings_log_ins on public.settings;
drop trigger if exists settings_log_upd on public.settings;
drop trigger if exists settings_log_del on public.settings;
create trigger settings_log_ins after insert on public.settings for each row execute function public.log_change();
create trigger settings_log_upd after update on public.settings for each row when (old.* is distinct from new.*) execute function public.log_change();
create trigger settings_log_del after delete on public.settings for each row execute function public.log_change();
