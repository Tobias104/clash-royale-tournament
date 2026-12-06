-- Etapa 4: país y logo del clan de cada participante + almacenamiento de logos. Se puede repetir sin romper nada.
alter table public.participants add column if not exists country text check (country is null or country ~ '^[A-Z]{2}$');
alter table public.participants add column if not exists clan_logo_url text check (clan_logo_url is null or clan_logo_url ~ '^https://');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clan-logos', 'clan-logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists "clan-logos ver" on storage.objects;
drop policy if exists "clan-logos subir" on storage.objects;
drop policy if exists "clan-logos cambiar" on storage.objects;
drop policy if exists "clan-logos borrar" on storage.objects;
create policy "clan-logos ver" on storage.objects for select using (bucket_id = 'clan-logos');
create policy "clan-logos subir" on storage.objects for insert to authenticated with check (bucket_id = 'clan-logos' and public.fn_can_organize());
create policy "clan-logos cambiar" on storage.objects for update to authenticated using (bucket_id = 'clan-logos' and public.fn_can_organize()) with check (bucket_id = 'clan-logos' and public.fn_can_organize());
create policy "clan-logos borrar" on storage.objects for delete to authenticated using (bucket_id = 'clan-logos' and public.fn_can_organize());
