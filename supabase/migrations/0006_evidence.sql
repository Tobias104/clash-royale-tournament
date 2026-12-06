-- Etapa 5: copia de cada batalla detectada (la API solo conserva las últimas 25), para poder revisar cómo se decidió un resultado.
create table if not exists public.battle_snapshots (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  match_id text not null,
  battle_time timestamptz not null,
  winner uuid references public.participants (id),
  crowns_a int not null,
  crowns_b int not null,
  battle_type text,
  used boolean not null default false,
  detected_at timestamptz not null default now(),
  primary key (tournament_id, match_id, battle_time)
);
alter table public.battle_snapshots enable row level security;
drop policy if exists "ver personal" on public.battle_snapshots;
create policy "ver personal" on public.battle_snapshots for select using (public.fn_is_staff());
grant select on public.battle_snapshots to authenticated;
grant all on public.battle_snapshots to service_role;
