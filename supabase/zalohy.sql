-- Automatická záloha: každé pondělí v noci, drží se posledních 8.
create extension if not exists pg_cron;

create table public.zalohy (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  velikost int not null,
  data jsonb not null
);
alter table public.zalohy enable row level security;
revoke all on public.zalohy from anon, authenticated;
grant select on public.zalohy to authenticated;
create policy "zalohy cist" on public.zalohy for select to authenticated using (true);

create function public.zaloha_vytvor() returns bigint
language plpgsql security definer set search_path = '' as $$
declare o jsonb; nid bigint;
begin
  o := jsonb_build_object('vytvoreno', now(), 'verze', 1, 'automaticka', true,
    'items', (select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]') from public.items i),
    'settings', (select coalesce(jsonb_agg(to_jsonb(s) order by s.key), '[]') from public.settings s));
  insert into public.zalohy(velikost, data) values (octet_length(o::text), o) returning id into nid;
  delete from public.zalohy where id not in (select z.id from public.zalohy z order by z.created_at desc, z.id desc limit 8);
  return nid;
end $$;
revoke all on function public.zaloha_vytvor() from public, anon, authenticated;

-- Vrátí vybrané smazané položky i s původním číslem, takže odkazy na ně dál platí.
-- Běží s právy přihlášeného správce. Co na webu existuje, to nemění.
create function public.zaloha_vrat(p_zaloha bigint, p_ids bigint[]) returns int
language plpgsql security invoker set search_path = '' as $$
declare n int;
begin
  insert into public.items(id, collection, sort, data) overriding system value
  select (x->>'id')::bigint, x->>'collection', (x->>'sort')::int, x->'data'
  from public.zalohy z, jsonb_array_elements(z.data->'items') x
  where z.id = p_zaloha and (x->>'id')::bigint = any(p_ids)
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.zaloha_vrat(bigint, bigint[]) from public, anon;
grant execute on function public.zaloha_vrat(bigint, bigint[]) to authenticated;

select cron.schedule('tydenni-zaloha', '30 2 * * 1', 'select public.zaloha_vytvor()');
