-- Etapa 3: perfil de usuario (país, zona horaria y Player Tag propio). Se puede repetir sin romper nada.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  timezone text check (timezone is null or timezone ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+)*$'),
  player_tag text check (player_tag is null or player_tag ~ '^#[0-9A-Z]{3,15}$'),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "ver propio" on public.profiles;
drop policy if exists "crear propio" on public.profiles;
drop policy if exists "editar propio" on public.profiles;
-- Cada persona ve y edita únicamente su propio perfil
create policy "ver propio" on public.profiles for select using (user_id = auth.uid());
create policy "crear propio" on public.profiles for insert with check (user_id = auth.uid());
create policy "editar propio" on public.profiles for update using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
