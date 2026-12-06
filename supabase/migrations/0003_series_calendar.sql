-- Etapa 2: series con partidas individuales (invitaciones y plazos) y calendario automático.
-- Ejecutar completo en Supabase > SQL Editor (se puede repetir sin romper nada).

alter table public.tournaments add column if not exists planned_start timestamptz;
alter table public.tournaments add column if not exists schedule_published_at timestamptz;
alter table public.match_results add column if not exists note text;
alter table public.match_results drop constraint if exists match_results_source_check;
alter table public.match_results add constraint match_results_source_check check (source in ('api', 'manual', 'games'));

create table if not exists public.match_schedule (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  match_id text not null,
  scheduled_at timestamptz not null,
  conditional boolean not null default false,
  primary key (tournament_id, match_id)
);

create table if not exists public.games (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  match_id text not null,
  game_no int not null check (game_no between 1 and 5),
  inviter uuid not null references public.participants (id),
  ready_at timestamptz not null,
  invited_at timestamptz,
  accepted_at timestamptz,
  winner uuid references public.participants (id),
  status text not null check (status in ('pending', 'invited', 'accepted', 'played', 'forfeit_invite', 'forfeit_accept')),
  decided_at timestamptz,
  source text check (source in ('manual', 'api', 'deadline')),
  review boolean not null default false,
  note text,
  primary key (tournament_id, match_id, game_no),
  check ((winner is null) = (decided_at is null))
);

alter table public.match_schedule enable row level security;
alter table public.games enable row level security;
drop policy if exists "ver" on public.match_schedule;
drop policy if exists "ver" on public.games;
-- Solo lectura desde el sitio: se escriben desde las funciones del servidor, que validan con el motor y dejan registro.
create policy "ver" on public.match_schedule for select using (true);
create policy "ver" on public.games for select using (true);

grant select on public.match_schedule, public.games to anon, authenticated;
grant all on public.match_schedule, public.games to service_role;

-- El calendario publicado y la fecha prevista no se pueden tocar a escondidas
create or replace function public.fn_guard_tournament() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'Un torneo iniciado no se puede borrar'; end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.start_at is not null or new.finished_at is not null or new.champion_id is not null
       or new.runner_up_id is not null or new.schedule_published_at is not null then
      raise exception 'Un torneo nuevo debe empezar en borrador';
    end if;
    return new;
  end if;
  if old.status = 'finished' then raise exception 'Un torneo finalizado es historial y no se puede modificar'; end if;
  if new.status = 'finished' or new.champion_id is distinct from old.champion_id or new.runner_up_id is distinct from old.runner_up_id or new.finished_at is distinct from old.finished_at then
    raise exception 'El campeón y el cierre del torneo los define el sistema';
  end if;
  if new.schedule_published_at is distinct from old.schedule_published_at then
    raise exception 'El calendario se publica desde la acción de calendario';
  end if;
  if old.status = 'live' and (new.status <> 'live' or new.size <> old.size or new.start_at is distinct from old.start_at
     or new.bo_overrides is distinct from old.bo_overrides or new.planned_start is distinct from old.planned_start) then
    raise exception 'Un torneo en curso no puede volver a borrador ni cambiar su tamaño, inicio, formatos o fecha prevista';
  end if;
  if old.planned_start is distinct from new.planned_start and old.schedule_published_at is not null then
    raise exception 'Con el calendario publicado, la fecha prevista solo se cambia regenerando el calendario';
  end if;
  if old.status = 'draft' and new.status = 'live' then
    select count(*) into n from public.participants where tournament_id = new.id;
    if n < 2 then raise exception 'Se necesitan al menos 2 participantes para iniciar'; end if;
    new.start_at := now();
  end if;
  return new;
end $$;

do $$ begin
  begin alter publication supabase_realtime add table public.games; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.match_schedule; exception when duplicate_object then null; end;
end $$;
