-- Etapa 6: resultados 100 % manuales, tiempos estimados personalizables, código y color de fondo del logo del clan.
-- Se puede repetir sin romper nada.

-- 1) Detiene la revisión automática si estaba activada
do $$ begin
  begin perform cron.unschedule('sync-torneo'); exception when others then null; end;
end $$;

-- 2) Tiempos estimados (en minutos) que usa el calendario
alter table public.tournaments add column if not exists est_bo3_min int not null default 30 check (est_bo3_min between 5 and 240);
alter table public.tournaments add column if not exists est_bo5_min int not null default 50 check (est_bo5_min between 5 and 400);

-- 3) Clan: código y color de fondo del logo (para rellenar los bordes sin que se noten)
alter table public.participants add column if not exists clan_tag text check (clan_tag is null or clan_tag ~ '^#[0-9A-Z]{3,15}$');
alter table public.participants add column if not exists clan_logo_bg text check (clan_logo_bg is null or clan_logo_bg ~ '^#[0-9a-fA-F]{6}$');

-- 4) Las partidas de cada serie solo las ven los administradores y colaboradores
drop policy if exists "ver" on public.games;
drop policy if exists "ver admin" on public.games;
create policy "ver admin" on public.games for select using (public.fn_can_admin());
revoke select on public.games from anon;
