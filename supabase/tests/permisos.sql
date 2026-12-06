-- PRUEBA DE PERMISOS (opcional, recomendada). Se ejecuta en Supabase > SQL Editor.
-- Simula distintos usuarios y comprueba que cada uno solo pueda lo que le corresponde.
-- No deja nada guardado: todo se deshace al final. Si algo falla, aparece un error que empieza con "FALLA".
-- Requisito: que no haya un torneo activo (borrador o en curso), porque la prueba crea uno de mentira.
begin;

do $$ begin
  if exists (select 1 from public.tournaments where status in ('draft', 'live')) then
    raise exception 'Antes de probar, terminá o borrá el torneo activo (la prueba crea uno de mentira y lo deshace).';
  end if;
end $$;

-- Datos de prueba (como administrador de la base)
insert into public.staff (email, role) values
  ('t-owner@prueba.test', 'owner'), ('t-admin@prueba.test', 'admin'), ('t-org@prueba.test', 'organizer'), ('t-mod@prueba.test', 'moderator');
insert into public.tournaments (name, size) values ('__fixture__', 8);
insert into public.participants (tournament_id, slot, display_name, player_tag)
  select id, 0, 'Uno', '#AAA1' from public.tournaments where name = '__fixture__';
insert into public.participants (tournament_id, slot, display_name, player_tag)
  select id, 1, 'Dos', '#BBB2' from public.tournaments where name = '__fixture__';

-- ===== 1) Usuario común (sin rol) =====
select set_config('request.jwt.claims', '{"role":"authenticated","email":"comun@prueba.test","sub":"00000000-0000-0000-0000-0000000000aa"}', true);
set local role authenticated;
do $$
declare blocked boolean; n int;
begin
  blocked := false; begin insert into public.tournaments (name, size) values ('x', 8); exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: un usuario común pudo crear un torneo'; end if;
  blocked := false; begin insert into public.staff (email, role) values ('x@x.test', 'admin'); exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: un usuario común pudo darse un rol'; end if;
  blocked := false; begin insert into public.match_results (tournament_id, match_id, winner, score_a, score_b) values (gen_random_uuid(), 'x', gen_random_uuid(), 2, 0); exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: un usuario común pudo cargar un resultado'; end if;
  select count(*) into n from public.staff; if n <> 0 then raise exception 'FALLA: un usuario común ve la lista del personal'; end if;
  select count(*) into n from public.audit_log; if n <> 0 then raise exception 'FALLA: un usuario común ve el registro de cambios'; end if;
  update public.tournaments set name = 'hackeado'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: un usuario común pudo modificar un torneo'; end if;
  update public.participants set display_name = 'hackeado'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: un usuario común pudo modificar un participante'; end if;
  select count(*) into n from public.tournaments; if n < 1 then raise exception 'FALLA: un usuario común no puede ver los torneos'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ===== 2) Moderador =====
select set_config('request.jwt.claims', '{"role":"authenticated","email":"t-mod@prueba.test","sub":"00000000-0000-0000-0000-0000000000bb"}', true);
set local role authenticated;
do $$
declare blocked boolean; n int;
begin
  select count(*) into n from public.staff; if n < 4 then raise exception 'FALLA: el moderador no ve al personal'; end if;
  perform count(*) from public.audit_log;
  blocked := false; begin insert into public.participants (tournament_id, slot, display_name, player_tag) select id, 2, 'X', '#MOD1' from public.tournaments where name = '__fixture__'; exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: el moderador pudo cargar un participante'; end if;
  blocked := false; begin insert into public.staff (email, role) values ('m@x.test', 'admin'); exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: el moderador pudo agregar personal'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ===== 3) Organizador: carga el torneo en borrador =====
select set_config('request.jwt.claims', '{"role":"authenticated","email":"t-org@prueba.test","sub":"00000000-0000-0000-0000-0000000000cc"}', true);
set local role authenticated;
do $$
declare blocked boolean; n int; tid uuid;
begin
  select id into tid from public.tournaments where name = '__fixture__';
  blocked := false; begin insert into public.tournaments (name, size) values ('otro', 8); exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: se pudo crear un segundo torneo activo'; end if;
  blocked := false; begin insert into public.participants (tournament_id, slot, display_name, player_tag) values (tid, 2, 'Repetido', '#AAA1'); exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: se aceptó un Player Tag repetido'; end if;
  blocked := false; begin insert into public.participants (tournament_id, slot, display_name, player_tag) values (tid, 9, 'Fuera', '#ZZZ9'); exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: se aceptó un lugar que no existe en un torneo de 8'; end if;
  insert into public.participants (tournament_id, slot, display_name, player_tag) values (tid, 2, 'Tres', '#CCC3');
  update public.staff set role = 'admin' where email = 't-mod@prueba.test'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: un organizador pudo cambiar roles'; end if;
  blocked := false; begin update public.tournaments set status = 'finished' where id = tid; exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: se pudo cerrar un torneo a mano'; end if;
  blocked := false; begin update public.tournaments set champion_id = (select id from public.participants limit 1) where id = tid; exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: se pudo elegir un campeón a mano'; end if;
  update public.tournaments set status = 'live' where id = tid;
  select count(*) into n from public.tournaments where id = tid and status = 'live' and start_at is not null;
  if n <> 1 then raise exception 'FALLA: no se pudo iniciar el torneo'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ===== 4) Torneo en curso: lo que ya no se puede tocar =====
select set_config('request.jwt.claims', '{"role":"authenticated","email":"t-org@prueba.test","sub":"00000000-0000-0000-0000-0000000000cc"}', true);
set local role authenticated;
do $$
declare blocked boolean; tid uuid;
begin
  select id into tid from public.tournaments where name = '__fixture__';
  blocked := false; begin delete from public.participants where tournament_id = tid and slot = 0; exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: un organizador quitó a un participante con el torneo iniciado'; end if;
  blocked := false; begin update public.participants set display_name = 'Cambiado' where tournament_id = tid and slot = 0; exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: un organizador editó a un participante con el torneo iniciado'; end if;
  blocked := false; begin update public.tournaments set size = 16 where id = tid; exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: se cambió el tamaño de un torneo iniciado'; end if;
  blocked := false; begin update public.tournaments set status = 'draft' where id = tid; exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: un torneo iniciado volvió a borrador'; end if;
  blocked := false; begin delete from public.tournaments where id = tid; exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: se borró un torneo iniciado'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ===== 5) Administrador =====
select set_config('request.jwt.claims', '{"role":"authenticated","email":"t-admin@prueba.test","sub":"00000000-0000-0000-0000-0000000000dd"}', true);
set local role authenticated;
do $$
declare blocked boolean; n int; tid uuid;
begin
  select id into tid from public.tournaments where name = '__fixture__';
  update public.participants set clan_name = 'Clan de prueba' where tournament_id = tid and slot = 0; get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALLA: un administrador no pudo corregir a un participante'; end if;
  blocked := false; begin insert into public.participants (tournament_id, slot, display_name, player_tag) values (tid, 3, 'Tarde', '#DDD4'); exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: se agregó un participante con el torneo iniciado'; end if;
  blocked := false; begin insert into public.staff (email, role) values ('y@y.test', 'admin'); exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: un administrador pudo agregar personal'; end if;
  blocked := false; begin insert into public.match_results (tournament_id, match_id, winner, score_a, score_b) values (tid, 'W1.1', (select id from public.participants limit 1), 2, 0); exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: se cargó un resultado sin pasar por el servidor'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ===== 6) Dueño =====
select set_config('request.jwt.claims', '{"role":"authenticated","email":"t-owner@prueba.test","sub":"00000000-0000-0000-0000-0000000000ee"}', true);
set local role authenticated;
do $$
declare blocked boolean; n int;
begin
  insert into public.staff (email, role) values ('nuevo@prueba.test', 'organizer');
  update public.staff set role = 'moderator' where email = 'nuevo@prueba.test'; get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALLA: el dueño no pudo cambiar un rol'; end if;
  blocked := false; begin insert into public.staff (email, role) values ('otro-dueno@prueba.test', 'owner'); exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: se creó un segundo dueño'; end if;
  delete from public.staff where email = 't-owner@prueba.test'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: se pudo borrar al dueño'; end if;
  delete from public.staff where email = 'nuevo@prueba.test'; get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALLA: el dueño no pudo quitar a alguien del personal'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ===== 7) Un torneo finalizado es historial =====
update public.tournaments set status = 'finished', finished_at = now() where name = '__fixture__';
select set_config('request.jwt.claims', '{"role":"authenticated","email":"t-admin@prueba.test","sub":"00000000-0000-0000-0000-0000000000dd"}', true);
set local role authenticated;
do $$
declare blocked boolean;
begin
  blocked := false; begin update public.tournaments set name = 'cambiado' where name = '__fixture__'; exception when others then blocked := true; end;
  if not blocked then raise exception 'FALLA: se modificó un torneo finalizado'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

rollback;
select 'PERMISOS OK: todas las pruebas pasaron y no quedó nada guardado' as resultado;
