-- Spusťte v Supabase: SQL Editor → New query → vložit → Run.
create table if not exists public.items (
  id bigint generated always as identity primary key,
  collection text not null,
  sort integer not null default 0,
  data jsonb not null default '{}'::jsonb
);
create index if not exists items_collection_idx on public.items (collection, sort);
create table if not exists public.settings (
  key text primary key,
  value text not null default ''
);

alter table public.items enable row level security;
alter table public.settings enable row level security;

drop policy if exists "items read" on public.items;
drop policy if exists "items write" on public.items;
drop policy if exists "settings read" on public.settings;
drop policy if exists "settings write" on public.settings;
create policy "items read" on public.items for select using (true);
create policy "items write" on public.items for all to authenticated using (true) with check (true);
create policy "settings read" on public.settings for select using (true);
create policy "settings write" on public.settings for all to authenticated using (true) with check (true);

-- úložiště obrázků
insert into storage.buckets (id, name, public) values ('media', 'media', true) on conflict (id) do nothing;
drop policy if exists "media read" on storage.objects;
drop policy if exists "media insert" on storage.objects;
drop policy if exists "media update" on storage.objects;
drop policy if exists "media delete" on storage.objects;
create policy "media read" on storage.objects for select using (bucket_id = 'media');
create policy "media insert" on storage.objects for insert to authenticated with check (bucket_id = 'media');
create policy "media update" on storage.objects for update to authenticated using (bucket_id = 'media');
create policy "media delete" on storage.objects for delete to authenticated using (bucket_id = 'media');
