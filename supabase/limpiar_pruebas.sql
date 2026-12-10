-- BORRA TODOS LOS TORNEOS (y sus jugadores, partidas, resultados y calendarios). Usalo solo para empezar de cero después de las pruebas.
-- No toca cuentas, personal ni perfiles. No se puede deshacer.
delete from public.tournaments;
select 'Torneos de prueba borrados' as resultado;
