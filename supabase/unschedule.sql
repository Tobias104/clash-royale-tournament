-- Detiene la revisión automática (ya no se usa: los resultados se cargan a mano). Ejecutar una vez en el SQL Editor.
do $$ begin
  begin perform cron.unschedule('sync-torneo'); exception when others then null; end;
end $$;
select 'Revisión automática detenida' as resultado;
