# Pasos para publicar todo (en este orden)

1. **Supabase → SQL Editor:** ejecutar, uno por uno y en orden, los archivos de `supabase/migrations/`: `0003_series_calendar.sql`, `0004_profiles.sql`, `0005_visual.sql`, `0006_evidence.sql`. (El 0002 ya está ejecutado.)
2. **Supabase → Edge Functions:** crear o actualizar las cinco funciones pegando el contenido de cada archivo de `supabase/dashboard/`: `result`, `game`, `schedule`, `sync`, `player`. En cada una, dejar **desactivada** la verificación de JWT.
3. **Supabase → Edge Functions → Secrets:** crear `CR_API_KEY` (clave de developer.clashroyale.com con la IP 45.79.218.79) y `CRON_SECRET` (una frase larga cualquiera).
4. **Supabase → SQL Editor:** abrir `supabase/cron.sql`, reemplazar `TU_REF` y `TU_CRON_SECRET`, y ejecutarlo (hace que `sync` corra cada minuto).
5. **GitHub:** subir las carpetas `src`, `supabase` y `tests` y los archivos `README.md` y `PASOS.md` (Add file → Upload files). Esperar la tilde verde en Actions.
6. **Prueba de permisos (opcional):** ejecutar `supabase/tests/permisos.sql`; al final debe decir "PERMISOS OK".
